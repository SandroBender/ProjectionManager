// Tela de projeção - ProjectionManager
// O programa chama aplicar(estado) com tudo o que deve aparecer; a página só desenha.
'use strict';

const PREVIA = new URLSearchParams(location.search).get('previa') === '1';
const $ = s => document.querySelector(s);
const host = window.chrome && window.chrome.webview;
const avisarHost = m => { if (host) host.postMessage(m); };

// os quadros internos (fundo/sobreposição e Bíblia) podem ainda estar carregando: espera por eles
function quandoCarregar(iframe) {
  return new Promise(ok => {
    const pronto = () => { try { return iframe.contentWindow.document.readyState === 'complete'; } catch (x) { return false; } };
    if (pronto()) ok(); else iframe.addEventListener('load', () => ok(), { once: true });
  });
}
const camadasProntas = quandoCarregar($('#camadas'));
const bibliaPronta = quandoCarregar($('#biblia'));

function mostrar(el, sim) { el.classList.toggle('visivel', !!sim); }

// ---------- fundo e sobreposição ----------
let ultimasCamadas = '';
async function aplicarCamadas(fundo, sobre) {
  const chave = (fundo || '') + '\u0000' + (sobre || '');
  mostrar($('#camadas'), fundo || sobre);
  if (chave === ultimasCamadas) return;
  ultimasCamadas = chave;
  await camadasProntas;
  const w = $('#camadas').contentWindow;
  if (fundo || sobre) w.renderizarCamadas(fundo || null, sobre || null); else w.limpar();
}

// ---------- imagem da tela Áudio/Vídeo ----------
function aplicarImagem(url) {
  const el = $('#imagem');
  if (url) el.style.backgroundImage = `url("${url}")`;
  mostrar(el, url);
}

// ---------- vídeo / áudio ----------
const video = $('#midia');
let midiaAtual = '', midiaInfo = null, tentativa = 1, erro1 = null;
function aplicarMidia(m, pausado) {
  if (PREVIA) { mostrar(video, false); return; } // a prévia não toca (só mostra o aviso)
  if (!m || !m.url) {
    if (midiaAtual) { midiaAtual = ''; midiaInfo = null; video.pause(); video.removeAttribute('src'); video.load(); }
    mostrar(video, false);
    return;
  }
  video.classList.toggle('somente-audio', !m.video);
  mostrar(video, true);
  if (m.url !== midiaAtual) {
    midiaAtual = m.url; midiaInfo = m; tentativa = 1; erro1 = null;
    video.src = m.url;
    video.currentTime = 0;
  }
  if (pausado) video.pause();
  else video.play().catch(() => {}); // um erro de formato é avisado pelo evento "error"
}
// se o 1º caminho (disco liberado) falhar, tenta o 2º (o programa entrega o arquivo); se os dois falharem, avisa com detalhes
video.addEventListener('error', () => {
  if (!midiaAtual || !midiaInfo) return;
  const c = video.error ? video.error.code : 0, d = video.error ? (video.error.message || '') : '';
  if (tentativa === 1 && midiaInfo.url2) {
    tentativa = 2; erro1 = { codigo: c, detalhe: d };
    video.src = midiaInfo.url2;
    video.play().catch(() => {});
    return;
  }
  avisarHost({ acao: 'midiaErro', url: midiaInfo.url, url2: midiaInfo.url2 || '',
    codigo1: erro1 ? erro1.codigo : c, detalhe1: erro1 ? erro1.detalhe : d,
    codigo: tentativa === 2 ? c : '', detalhe: tentativa === 2 ? d : '(não havia 2º caminho)' });
});

// ---------- apresentação de fotos ----------
// f: {url, proxima, seq, direcao, tempo (s), tocando, transicao: dissolver|deslizar|zoom|nenhuma, movimento,
//     retrato: percorrer|desfocado|preto, paisagem: inteira|preencher}
const TRANSICAO = 1000; // ms
const ZOOM_RETRATO = 1.3; // aproximação máxima das fotos em retrato ("Zoom e percorrer")
let fotoSeq = null, fotoLamina = null, fotoAnims = [], fotoPausada = false, fotoPedido = 0;
const preCarga = new Image();
function pararAnims(lista) { for (const a of lista) try { a.cancel(); } catch (x) {} }
// posição da imagem (escala + deslocamento) para cada enquadramento
function enquadrar(w, h, W, H, tipo, ancora) {
  if (tipo === 'cobrir') { // preenche a tela (corta o que sobra)
    const s = Math.max(W / w, H / h);
    return { s: s, x: (W - w * s) / 2, y: (H - h * s) / 2 };
  }
  if (tipo === 'largura') { // ocupa a largura; ancora 0 = topo, 1 = base
    const s = W / w;
    return { s: s, x: 0, y: (H - h * s) * ancora };
  }
  const s = Math.min(W / w, H / h); // inteira
  return { s: s, x: (W - w * s) / 2, y: (H - h * s) / 2 };
}
const tf = p => `translate(${p.x}px, ${p.y}px) scale(${p.s})`;
// leve aproximação em volta do centro (movimento suave)
function aproximar(p, w, h, W, H, k) {
  const cx = W / 2, cy = H / 2;
  return { s: p.s * k, x: cx - (cx - p.x) * k, y: cy - (cy - p.y) * k };
}
function montarLamina(f, img) {
  const W = window.innerWidth, H = window.innerHeight, w = img.naturalWidth || 1, h = img.naturalHeight || 1;
  const retrato = h > w * 1.05;
  const lam = document.createElement('div'); lam.className = 'lamina';
  const modo = retrato ? f.retrato : f.paisagem;
  if (modo === 'desfocado' || modo === 'inteira' || modo === 'percorrer') {
    const d = document.createElement('div'); d.className = 'desfoque';
    d.style.backgroundImage = `url("${f.url}")`; lam.appendChild(d);
  }
  img.style.width = w + 'px'; img.style.height = h + 'px';
  lam.appendChild(img);
  const dur = f.tempo * 1000 + TRANSICAO;
  let quadros;
  if (retrato && modo === 'percorrer' && h * (W / w) > H * 1.02) {
    // mostra inteira, aproxima um pouco (no máximo 30%, pode sobrar borda) e desce devagar até a base,
    // usando o tempo todo da foto (o programa já dá mais tempo às fotos em retrato)
    const ini = enquadrar(w, h, W, H, 'inteira');
    const s = ini.s * Math.min(ZOOM_RETRATO, (W / w) / ini.s), x = (W - w * s) / 2;
    const topo = { s: s, x: x, y: 0 }, base = { s: s, x: x, y: H - h * s };
    const suave = 'ease-in-out';
    quadros = [{ transform: tf(ini), offset: 0, easing: suave }, { transform: tf(ini), offset: 0.06, easing: suave },
               { transform: tf(topo), offset: 0.4, easing: suave }, { transform: tf(base), offset: 0.94 }, { transform: tf(base), offset: 1 }];
  } else {
    const p = enquadrar(w, h, W, H, modo === 'preencher' ? 'cobrir' : 'inteira');
    quadros = f.movimento ? [{ transform: tf(p) }, { transform: tf(aproximar(p, w, h, W, H, 1.08)) }] : [{ transform: tf(p) }, { transform: tf(p) }];
  }
  img.style.transform = quadros[0].transform;
  return { lam: lam, quadros: quadros, dur: dur };
}
function animarEntrada(lam, f) {
  const t = f.transicao, d = f.direcao < 0 ? -1 : 1;
  if (t === 'nenhuma' || !fotoLamina) return [];
  if (t === 'deslizar') return [lam.animate([{ transform: `translateX(${100 * d}%)` }, { transform: 'translateX(0)' }], { duration: TRANSICAO, easing: 'ease-in-out' }),
                                fotoLamina.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-100 * d}%)` }], { duration: TRANSICAO, easing: 'ease-in-out', fill: 'forwards' })];
  if (t === 'zoom') return [lam.animate([{ opacity: 0, transform: 'scale(1.25)' }, { opacity: 1, transform: 'scale(1)' }], { duration: TRANSICAO, easing: 'ease-out' })];
  return [lam.animate([{ opacity: 0 }, { opacity: 1 }], { duration: TRANSICAO, easing: 'ease-in-out' })];
}
function pausarFotos(sim) {
  fotoPausada = sim;
  for (const a of fotoAnims) try { sim ? a.pause() : a.play(); } catch (x) {}
}
async function aplicarFotos(f) {
  const box = $('#fotos');
  if (!f || !f.url) {
    fotoPedido++; fotoSeq = null; pararAnims(fotoAnims); fotoAnims = [];
    mostrar(box, false);
    setTimeout(() => { if (fotoSeq === null) { box.innerHTML = ''; fotoLamina = null; } }, 500);
    return;
  }
  mostrar(box, true);
  if (f.seq === fotoSeq) { pausarFotos(!f.tocando); return; } // mesma foto: só retoma/pausa o movimento
  fotoSeq = f.seq;
  const pedido = ++fotoPedido;
  const img = new Image();
  img.decoding = 'async';
  img.src = f.url;
  try { await img.decode(); } catch (x) { /* foto que não abre: mostra o que der */ }
  if (pedido !== fotoPedido) return; // já pediram outra foto
  const m = montarLamina(f, img);
  box.appendChild(m.lam);
  const anterior = fotoLamina, animsAnteriores = fotoAnims;
  const entrada = animarEntrada(m.lam, f);
  const mov = img.animate(m.quadros, { duration: m.dur, easing: m.quadros.length > 2 ? 'linear' : 'ease-in-out', fill: 'forwards' });
  fotoLamina = m.lam;
  fotoAnims = [mov];
  if (!f.tocando || fotoPausada) { mov.pause(); fotoPausada = !f.tocando || fotoPausada; }
  // a anterior sai depois da transição
  setTimeout(() => { if (anterior && anterior !== fotoLamina) { pararAnims(animsAnteriores); anterior.remove(); } }, entrada.length ? TRANSICAO + 50 : 0);
  if (f.proxima) preCarga.src = f.proxima; // a próxima já fica pronta
}
window.fotos = function (f) {
  if (typeof f === 'string') f = JSON.parse(f);
  if (ultimoEstado) ultimoEstado.fotos = f;
  if (!ultimoEstado || ultimoEstado.ativo) aplicarFotos(f);
};

// ---------- Harpa ----------
function tamanhoQueCabe(texto, base, fracao) {
  const m = $('#medidaHarpa'), lim = window.innerHeight * fracao;
  m.textContent = texto;
  let t = base;
  for (let n = 0; n < 80; n++) { m.style.fontSize = t + 'pt'; if (m.scrollHeight <= lim || t < 10) break; t *= 0.95; }
  return t;
}
function aplicarHarpa(h) {
  const el = $('#harpa');
  if (h && h.texto) {
    const t = $('#harpaTexto');
    t.textContent = h.texto;
    el.classList.toggle('topo', h.posicao === 'topo');
    t.style.fontSize = tamanhoQueCabe(h.texto, h.fonte || 54, h.posicao === 'topo' ? 0.9 : 0.92) + 'pt';
  }
  mostrar(el, h && h.texto);
}

// ---------- Bíblia (slide com imagem, em biblia.html) ----------
let bibliaVisivel = false;
async function aplicarBiblia(b) {
  await bibliaPronta;
  const w = $('#biblia').contentWindow;
  if (b) { w.mostrar(b); bibliaVisivel = true; }
  else if (bibliaVisivel) { w.esconder(); bibliaVisivel = false; }
  mostrar($('#biblia'), b);
}

// ---------- aviso (só na prévia) ----------
function aplicarAviso(texto) {
  const a = $('#aviso');
  a.textContent = texto || '';
  a.classList.toggle('visivel', PREVIA && !!texto);
}

// ---------- entrada principal ----------
let ultimoEstado = null;
window.aplicar = function (estado) {
  const e = (typeof estado === 'string') ? JSON.parse(estado) : estado;
  ultimoEstado = e;
  if (!e.ativo) { // Neutra/Fechada: tela preta
    aplicarCamadas(null, null); aplicarImagem(null); aplicarMidia(null); aplicarFotos(null); aplicarHarpa(null); aplicarBiblia(null); aplicarAviso(null);
    return;
  }
  aplicarCamadas(e.fundo, e.sobreposicao);
  aplicarImagem(e.imagem);
  aplicarMidia(e.midia, false);
  fotoPausada = false;
  aplicarFotos(e.fotos);
  aplicarHarpa(e.harpa);
  aplicarBiblia(e.biblia);
  aplicarAviso(e.aviso);
};
// Pausada: congela o que está na tela e pausa o vídeo/áudio
window.pausar = function () {
  if (!PREVIA && midiaAtual) video.pause();
  pausarFotos(true);
  if (ultimoEstado && ultimoEstado.ativo && ultimoEstado.aviso) aplicarAviso(ultimoEstado.aviso + '  (PAUSADO)');
};

window.addEventListener('resize', () => { if (ultimoEstado && ultimoEstado.harpa) aplicarHarpa(ultimoEstado.harpa); });
if (PREVIA) document.body.style.cursor = 'default';
