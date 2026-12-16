// Editor de composições da tela Fundo - ProjectionManager
// A composição é desenhada num "palco" de 1920x1080 (o telão), em escala.
// O mesmo código desenha o editor (modo=editor), o telão e a prévia (modo=projecao).
'use strict';

const W = 1920, H = 1080;
const MODO = new URLSearchParams(location.search).get('modo') || 'editor';
// camada: 'fundo' (tela Fundo) ou 'sobreposicao' (tela Imagens, por cima do fundo, com fundo transparente)
const CAMADA = new URLSearchParams(location.search).get('camada') || 'fundo';
const SOBREPOSICAO = CAMADA === 'sobreposicao';
const BASE_IMAGENS = window.BASE_IMAGENS || 'https://composicoes.projectionmanager.example/';
const $ = s => document.querySelector(s);

// ---------- comunicação com o programa (WebView2) ----------
const host = window.chrome && window.chrome.webview;
function enviarHost(msg) { if (host) host.postMessage(msg); }
if (host && MODO === 'editor') host.addEventListener('message', e => receberHost(e.data));

// ---------- documento ----------
// sobreposição: cor de fundo + opacidade (0 = totalmente transparente, deixa ver o fundo por baixo);
// começa com transparência 0% (a cor cobre o fundo)
function novoDoc() { return SOBREPOSICAO ? { versao: 1, fundo: '#000000', fundoOpacidade: 1, elementos: [] } : { versao: 1, fundo: '#000000', elementos: [] }; }
// cor do palco: composições antigas usam fundo = 'transparent' ou só a cor (opaca)
function corFundo(d) {
  if (!d.fundo || d.fundo === 'transparent') return d.fundo === 'transparent' ? 'transparent' : '#000';
  return d.fundoOpacidade == null ? d.fundo : rgba(d.fundo, d.fundoOpacidade);
}
// converte o formato antigo da sobreposição ('transparent') para cor + opacidade
function normalizarFundo(d) {
  if (!SOBREPOSICAO) return;
  if (d.fundo === 'transparent' || !d.fundo) { d.fundo = '#000000'; d.fundoOpacidade = 0; }
  else if (d.fundoOpacidade == null) d.fundoOpacidade = 1;
}
let doc = novoDoc();
let seq = 1;
const novoId = () => 'e' + Date.now().toString(36) + (seq++);

function elTexto(x, y, texto) {
  return { id: novoId(), tipo: 'texto', x: x, y: y, w: 1000, h: 120, rot: 0, opacidade: 1, texto: texto || '',
    fonte: 'Calibri', tamanho: 80, negrito: true, italico: false, sublinhado: false, cor: '#ffffff',
    alinhamento: 'center', linha: 1.15, fundoCor: '#000000', fundoOpacidade: 0, raio: 14, margem: 18,
    sombra: true, contornoCor: '#000000', contornoLargura: 0 };
}
function elImagem(src, larg, alt) {
  let w = 1280, h = 720;
  if (larg > 0 && alt > 0) { const k = Math.min(1600 / larg, 900 / alt); w = Math.round(larg * k); h = Math.round(alt * k); }
  return { id: novoId(), tipo: 'imagem', x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w: w, h: h, rot: 0, opacidade: 1,
    src: src || '', ajuste: 'cobrir', bordaLargura: 0, bordaCor: '#ffffff', raio: 0, sombra: false };
}
// Aniversariantes: texto especial preenchido pelo programa com a lista da planilha (semana ou mês)
function elAniversariantes() {
  const e = elTexto(260, 120, '');
  return Object.assign(e, { w: 1400, tamanho: 70, aniver: { periodo: 'parcial', deslocamento: 0, formato: 'nome-data', titulo: true },
    tituloTexto: '', tituloTam: 1.25, colunas: 1, itens: [], arquivo: '' });
}
function linhaAniver(e, i) {
  return e.aniver.formato === 'data-nome' ? i.data + '  –  ' + i.nome : i.nome + '  –  ' + i.data;
}
// texto simples equivalente (para quem lê só "texto")
function textoAniver(e) {
  const l = (e.itens || []).map(i => linhaAniver(e, i));
  return (e.aniver.titulo && e.tituloTexto ? e.tituloTexto + '\n' : '') + (l.length ? l.join('\n') : 'Nenhum aniversariante neste período.');
}
function desenharAniver(t, e) {
  t.innerHTML = '';
  if (e.aniver.titulo && e.tituloTexto) {
    const ti = document.createElement('div');
    ti.className = 'ani-tit'; ti.textContent = e.tituloTexto;
    ti.style.fontSize = (e.tituloTam || 1.25) + 'em';
    t.appendChild(ti);
  }
  const l = document.createElement('div');
  l.className = 'ani-lista';
  l.style.columnCount = Math.max(1, e.colunas || 1);
  const itens = e.itens || [];
  for (const i of itens) { const d = document.createElement('div'); d.textContent = linhaAniver(e, i); l.appendChild(d); }
  if (!itens.length) { const d = document.createElement('div'); d.className = 'ani-vazio'; d.textContent = 'Nenhum aniversariante neste período.'; l.appendChild(d); }
  t.appendChild(l);
}
function elForma() {
  return { id: novoId(), tipo: 'forma', x: 0, y: 760, w: W, h: 240, rot: 0, opacidade: 0.6,
    cor: '#000000', raio: 0, bordaLargura: 0, bordaCor: '#ffffff' };
}

function rgba(hex, a) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '#000000') || [0, '00', '00', '00'];
  return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})`;
}
function urlImagem(src) {
  if (!src) return '';
  if (/^(https?:|data:|blob:)/i.test(src)) return src;
  return BASE_IMAGENS + src.split('/').map(encodeURIComponent).join('/');
}

// ---------- desenho ----------
function criarPalco(d) {
  const p = document.createElement('div');
  p.className = 'palco';
  p.style.background = corFundo(d);
  for (const e of d.elementos) p.appendChild(criarEl(e));
  return p;
}
function criarEl(e) {
  const n = document.createElement('div');
  n.className = 'el';
  n.dataset.id = e.id;
  aplicarEl(n, e);
  return n;
}
function filho(n, classe) {
  let f = n.querySelector(':scope > .' + classe);
  if (!f) { f = document.createElement('div'); f.className = classe; n.appendChild(f); }
  return f;
}
function aplicarEl(n, e) {
  n.style.left = e.x + 'px';
  n.style.top = e.y + 'px';
  n.style.width = e.w + 'px';
  n.style.height = e.tipo === 'texto' ? 'auto' : e.h + 'px';
  n.style.transform = e.rot ? `rotate(${e.rot}deg)` : '';
  n.style.opacity = e.opacidade == null ? 1 : e.opacidade;
  if (e.tipo === 'imagem') {
    const i = filho(n, 'img');
    i.style.backgroundImage = e.src ? `url("${urlImagem(e.src)}")` : 'none';
    i.style.backgroundColor = e.src ? 'transparent' : '#333';
    i.style.backgroundSize = e.ajuste === 'conter' ? 'contain' : e.ajuste === 'esticar' ? '100% 100%' : 'cover';
    i.style.border = e.bordaLargura > 0 ? `${e.bordaLargura}px solid ${e.bordaCor}` : (e.src ? 'none' : '4px dashed #888');
    i.style.borderRadius = (e.raio || 0) + 'px';
    i.style.boxShadow = e.sombra ? '0 14px 44px rgba(0,0,0,.8)' : 'none';
  } else if (e.tipo === 'forma') {
    const f = filho(n, 'forma');
    f.style.background = e.cor;
    f.style.border = e.bordaLargura > 0 ? `${e.bordaLargura}px solid ${e.bordaCor}` : 'none';
    f.style.borderRadius = (e.raio || 0) + 'px';
  } else if (e.tipo === 'texto') {
    const t = filho(n, 'txt');
    if (e.aniver) { e.texto = textoAniver(e); desenharAniver(t, e); }
    else if (t.contentEditable !== 'true' && t.contentEditable !== 'plaintext-only' && t.textContent !== e.texto) t.textContent = e.texto;
    t.style.fontFamily = `"${String(e.fonte).replace(/"/g, '')}", Calibri, Arial, sans-serif`;
    t.style.fontSize = e.tamanho + 'px';
    t.style.fontWeight = e.negrito ? 'bold' : 'normal';
    t.style.fontStyle = e.italico ? 'italic' : 'normal';
    t.style.textDecoration = e.sublinhado ? 'underline' : 'none';
    t.style.color = e.cor;
    t.style.textAlign = e.alinhamento;
    t.style.lineHeight = e.linha;
    t.style.background = e.fundoOpacidade > 0 ? rgba(e.fundoCor, e.fundoOpacidade) : 'transparent';
    t.style.borderRadius = (e.raio || 0) + 'px';
    t.style.padding = (e.margem || 0) + 'px';
    t.style.textShadow = e.sombra ? '0 4px 16px rgba(0,0,0,.85), 0 2px 3px rgba(0,0,0,.9)' : 'none';
    t.style.webkitTextStroke = e.contornoLargura > 0 ? `${e.contornoLargura}px ${e.contornoCor}` : '';
    t.style.paintOrder = 'stroke fill';
  }
}

// Desenha a composição ocupando o contêiner (barras pretas se a proporção for diferente)
function encaixar(palco, cont, margem) {
  const cw = cont.clientWidth, ch = cont.clientHeight, m = margem || 0;
  const k = Math.max(0.01, Math.min((cw - 2 * m) / W, (ch - 2 * m) / H));
  palco.style.transform = `translate(${(cw - W * k) / 2}px, ${(ch - H * k) / 2}px) scale(${k})`;
  return k;
}
// ---------- modo projeção (telão e prévia) ----------
// desenha uma ou mais camadas empilhadas (fundo embaixo, sobreposição por cima); null = camada desligada
function renderizarCamadas(...camadas) {
  const c = $('#projecao');
  c.innerHTML = '';
  for (let d of camadas) {
    if (!d) continue;
    if (typeof d === 'string') d = JSON.parse(d);
    const p = criarPalco(d);
    c.appendChild(p);
    encaixar(p, c, 0);
  }
}
function renderizar(d) { renderizarCamadas(d); }
function limpar() { $('#projecao').innerHTML = ''; }
window.renderizarCamadas = renderizarCamadas;
window.renderizar = renderizar;
window.limpar = limpar;

// ======================================================================
//                               EDITOR
// ======================================================================
let palco = null, camadaSel = null, escala = 1, selId = null, editandoId = null;
let alterado = false;
let historico = [], posHist = -1;
let fontes = ['Calibri', 'Arial', 'Segoe UI', 'Times New Roman', 'Georgia', 'Verdana', 'Tahoma', 'Impact'];
let referencia = null, palcoRef = null; // fundo atual, só para visualizar (sobreposição)
const porId = id => doc.elementos.find(e => e.id === id);
const noDe = id => palco && palco.querySelector(`.el[data-id="${id}"]`);
const selecionado = () => porId(selId);

function montarPalco() {
  const area = $('#palcoEditor');
  area.innerHTML = '';
  palco = criarPalco(doc);
  // seleção e guias ficam numa camada por cima, sem o corte das bordas do palco
  camadaSel = document.createElement('div');
  camadaSel.className = 'palco camada-sel';
  // sobreposição: o fundo atual aparece por baixo, só como referência (não é salvo junto)
  palcoRef = null;
  if (SOBREPOSICAO) {
    palcoRef = referencia ? criarPalco(referencia) : criarPalco({ fundo: '#000000', elementos: [] });
    palcoRef.classList.add('camada-ref');
    area.appendChild(palcoRef);
    palco.classList.add('transparente');
  }
  area.append(palco, camadaSel);
  reencaixar();
  medirTextos();
  desenharSelecao();
}
function reencaixar() {
  escala = encaixar(palco, $('#palcoEditor'), 18);
  camadaSel.style.transform = palco.style.transform;
  if (palcoRef) palcoRef.style.transform = palco.style.transform;
}
function medirTextos() {
  for (const e of doc.elementos) if (e.tipo === 'texto') { const n = noDe(e.id); if (n) e.h = Math.round(n.offsetHeight); }
}
function atualizarEl(e) {
  const n = noDe(e.id);
  if (!n) return;
  aplicarEl(n, e);
  if (e.tipo === 'texto') e.h = Math.round(n.offsetHeight);
  if (e.id === selId) desenharSelecao();
}

// ---------- seleção e alças ----------
const ALCAS = { nw: [-1, -1], n: [0, -1], ne: [1, -1], e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0] };
function desenharSelecao() {
  if (!palco) return;
  camadaSel.querySelectorAll('.selecao').forEach(x => x.remove()); // as guias são limpas pelo arraste
  const e = selecionado();
  if (!e) return;
  const s = document.createElement('div');
  s.className = 'selecao';
  s.style.left = e.x + 'px'; s.style.top = e.y + 'px';
  s.style.width = e.w + 'px'; s.style.height = e.h + 'px';
  s.style.transform = e.rot ? `rotate(${e.rot}deg)` : '';
  s.style.borderWidth = (2 / escala) + 'px';
  const tam = 14 / escala;
  const nomes = e.tipo === 'texto' ? ['e', 'w'] : Object.keys(ALCAS);
  for (const a of nomes.concat(['rot'])) {
    const h = document.createElement('div');
    h.className = 'alca' + (a === 'rot' ? ' rot' : '');
    h.dataset.alca = a;
    h.style.width = h.style.height = tam + 'px';
    h.style.borderWidth = (2 / escala) + 'px';
    const [sx, sy] = a === 'rot' ? [0, -1] : ALCAS[a];
    h.style.left = `calc(${(sx + 1) * 50}% - ${tam / 2}px)`;
    h.style.top = a === 'rot' ? `${-tam - 40 / escala}px` : `calc(${(sy + 1) * 50}% - ${tam / 2}px)`;
    h.style.cursor = a === 'rot' ? 'grab' : ({ nw: 'nwse', se: 'nwse', ne: 'nesw', sw: 'nesw', n: 'ns', s: 'ns', e: 'ew', w: 'ew' })[a] + '-resize';
    if (a === 'rot') h.style.setProperty('--haste', (40 / escala) + 'px');
    s.appendChild(h);
  }
  camadaSel.appendChild(s);
}
function selecionar(id) {
  if (editandoId && editandoId !== id) sairEdicao();
  selId = id;
  desenharSelecao();
  montarPainel();
}

// ---------- histórico (desfazer/refazer) e "ao vivo" ----------
function registrar() {
  const s = JSON.stringify(doc);
  if (historico[posHist] === s) return;
  historico = historico.slice(0, posHist + 1);
  historico.push(s);
  if (historico.length > 150) historico.shift();
  posHist = historico.length - 1;
  marcarAlterado(true);
  aoVivoAgora();
}
function reiniciarHistorico() { historico = [JSON.stringify(doc)]; posHist = 0; atualizarBotoesHist(); }
function irHistorico(passo) {
  const novo = posHist + passo;
  if (novo < 0 || novo >= historico.length) return;
  posHist = novo;
  doc = JSON.parse(historico[posHist]);
  if (!porId(selId)) selId = null;
  editandoId = null;
  montarPalco(); montarPainel(); marcarAlterado(true); aoVivoAgora();
}
function atualizarBotoesHist() {
  $('#bDesfazer').disabled = posHist <= 0;
  $('#bRefazer').disabled = posHist >= historico.length - 1;
}
function marcarAlterado(sim) {
  alterado = sim;
  atualizarBotoesHist();
}
let timerVivo = null;
function aoVivo() { // durante o arraste: no máximo ~8 envios por segundo
  if (!$('#aoVivo').checked || timerVivo) return;
  timerVivo = setTimeout(() => { timerVivo = null; aoVivoAgora(); }, 120);
}
function aoVivoAgora() {
  if ($('#aoVivo').checked) enviarHost({ acao: 'aoVivo', docJson: JSON.stringify(doc) });
}

// ---------- mouse: mover, redimensionar, girar ----------
function pontoPalco(ev) {
  const r = palco.getBoundingClientRect();
  return { x: (ev.clientX - r.left) / escala, y: (ev.clientY - r.top) / escala };
}
let arraste = null;

function iniciarArraste(ev) {
  if (ev.button !== 0) return;
  // tira o foco de campos do painel, para as setas e o Delete agirem na tela
  const ae = document.activeElement;
  if (ae && ae !== document.body && !ae.closest('.txt')) ae.blur();
  const alca = ev.target.closest('.alca');
  const no = ev.target.closest('.el');
  if (alca) {
    const e = selecionado();
    arraste = { tipo: alca.dataset.alca === 'rot' ? 'girar' : 'redimensionar', alca: alca.dataset.alca, e: e, ini: { ...e }, p0: pontoPalco(ev) };
  } else if (no) {
    const id = no.dataset.id;
    if (id === editandoId) return; // clique dentro do texto em edição: posiciona o cursor
    if (id !== selId) selecionar(id);
    const e = porId(id);
    arraste = { tipo: 'mover', e: e, ini: { ...e }, p0: pontoPalco(ev) };
  } else {
    if (editandoId) sairEdicao();
    selecionar(null);
    return;
  }
  palco.setPointerCapture(ev.pointerId);
  ev.preventDefault();
}

function moverArraste(ev) {
  if (!arraste) return;
  const p = pontoPalco(ev), a = arraste, e = a.e, i = a.ini;
  const dx = p.x - a.p0.x, dy = p.y - a.p0.y;
  camadaSel.querySelectorAll('.guia').forEach(g => g.remove());
  if (a.tipo === 'mover') {
    let x = i.x + dx, y = i.y + dy;
    if (!ev.altKey) [x, y] = encaixarGuias(e, x, y);
    e.x = Math.round(x); e.y = Math.round(y);
  } else if (a.tipo === 'redimensionar') {
    const [sx, sy] = ALCAS[a.alca];
    const ang = (i.rot || 0) * Math.PI / 180, cos = Math.cos(ang), sin = Math.sin(ang);
    const lx = dx * cos + dy * sin, ly = -dx * sin + dy * cos; // deslocamento no eixo do elemento
    let w = i.w + sx * lx, h = i.h + sy * ly;
    const travar = (e.tipo === 'imagem') !== ev.shiftKey; // imagem mantém a proporção (Shift solta)
    if (travar && sx !== 0 && sy !== 0) {
      const k = Math.max(w / i.w, h / i.h);
      w = i.w * k; h = i.h * k;
    }
    w = Math.max(30, w); h = e.tipo === 'texto' ? i.h : Math.max(30, h);
    // a borda oposta fica parada
    const mx = sx * (w - i.w) / 2, my = sy * (h - i.h) / 2;
    const cx = i.x + i.w / 2 + mx * cos - my * sin, cy = i.y + i.h / 2 + mx * sin + my * cos;
    e.w = Math.round(w); if (e.tipo !== 'texto') e.h = Math.round(h);
    e.x = Math.round(cx - w / 2); e.y = Math.round(cy - h / 2);
  } else if (a.tipo === 'girar') {
    const cx = i.x + i.w / 2, cy = i.y + i.h / 2;
    let ang = Math.atan2(p.y - cy, p.x - cx) * 180 / Math.PI + 90;
    if (ev.shiftKey) ang = Math.round(ang / 15) * 15;
    else for (const alvo of [0, 90, 180, 270, 360, -90]) if (Math.abs(ang - alvo) < 4) ang = alvo;
    ang = ((Math.round(ang) % 360) + 360) % 360;
    e.rot = ang > 180 ? ang - 360 : ang;
  }
  atualizarEl(e);
  atualizarCamposPosicao();
  aoVivo();
}

function terminarArraste() {
  if (!arraste) return;
  arraste = null;
  camadaSel.querySelectorAll('.guia').forEach(g => g.remove());
  registrar();
}

// Guias de alinhamento: bordas e centro da tela e dos outros elementos
function encaixarGuias(e, x, y) {
  const lim = 10 / escala;
  const vx = [0, W / 2, W], vy = [0, H / 2, H];
  for (const o of doc.elementos) {
    if (o === e || o.rot) continue;
    vx.push(o.x, o.x + o.w / 2, o.x + o.w);
    vy.push(o.y, o.y + o.h / 2, o.y + o.h);
  }
  const melhor = (pos, tam, linhas) => {
    let m = null;
    for (const [k, off] of [[0, 0], [1, tam / 2], [2, tam]]) for (const l of linhas) {
      const d = l - (pos + off);
      if (Math.abs(d) <= lim && (!m || Math.abs(d) < Math.abs(m.d))) m = { d: d, l: l };
    }
    return m;
  };
  const mx = melhor(x, e.w, vx), my = melhor(y, e.h, vy);
  if (mx) { x += mx.d; guia(mx.l, null); }
  if (my) { y += my.d; guia(null, my.l); }
  return [x, y];
}
function guia(x, y) {
  const g = document.createElement('div');
  g.className = 'guia';
  const t = 2 / escala;
  if (x != null) Object.assign(g.style, { left: (x - t / 2) + 'px', top: 0, width: t + 'px', height: H + 'px' });
  else Object.assign(g.style, { top: (y - t / 2) + 'px', left: 0, height: t + 'px', width: W + 'px' });
  camadaSel.appendChild(g);
}

// ---------- edição do texto no lugar ----------
function entrarEdicao(id) {
  const e = porId(id);
  if (!e || e.tipo !== 'texto' || e.aniver) return; // aniversariantes: o texto vem da planilha
  selecionar(id);
  editandoId = id;
  const t = noDe(id).querySelector('.txt');
  try { t.contentEditable = 'plaintext-only'; } catch (x) { t.contentEditable = 'true'; }
  if (t.contentEditable !== 'plaintext-only') t.contentEditable = 'true';
  t.focus();
  const r = document.createRange(); r.selectNodeContents(t);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  $('#status').textContent = 'Editando o texto: Enter quebra a linha, Esc ou clique fora termina.';
}
function sairEdicao() {
  const id = editandoId;
  editandoId = null;
  const n = noDe(id), e = porId(id);
  if (!n || !e) return;
  const t = n.querySelector('.txt');
  e.texto = t.innerText.replace(/\n$/, '');
  t.contentEditable = 'false';
  t.blur();
  atualizarEl(e);
  $('#status').textContent = 'Pronto.';
  registrar();
  montarPainel();
}
function textoDigitado(ev) {
  const t = ev.target.closest('.txt');
  if (!t || !editandoId) return;
  const e = porId(editandoId);
  e.texto = t.innerText.replace(/\n$/, '');
  e.h = Math.round(noDe(editandoId).offsetHeight);
  desenharSelecao();
  aoVivo();
}

// ---------- operações ----------
function adicionar(e) {
  doc.elementos.push(e);
  montarPalco();
  selecionar(e.id);
  registrar();
}
function remover() {
  if (!selId) return;
  doc.elementos = doc.elementos.filter(e => e.id !== selId);
  selId = null; editandoId = null;
  montarPalco(); montarPainel(); registrar();
}
function duplicar() {
  const e = selecionado();
  if (!e) return;
  const c = JSON.parse(JSON.stringify(e));
  c.id = novoId(); c.x += 40; c.y += 40;
  adicionar(c);
}
function camada(onde) {
  const e = selecionado();
  if (!e) return;
  const l = doc.elementos, i = l.indexOf(e);
  l.splice(i, 1);
  const pos = onde === 'frente' ? l.length : onde === 'tras' ? 0 : onde === 'subir' ? Math.min(l.length, i + 1) : Math.max(0, i - 1);
  l.splice(pos, 0, e);
  montarPalco(); registrar();
}
function centralizar(eixo) {
  const e = selecionado();
  if (!e) return;
  if (eixo !== 'v') e.x = Math.round((W - e.w) / 2);
  if (eixo !== 'h') e.y = Math.round((H - e.h) / 2);
  atualizarEl(e); atualizarCamposPosicao(); registrar();
}
function abrirDoc(d) {
  doc = (typeof d === 'string') ? JSON.parse(d) : JSON.parse(JSON.stringify(d));
  if (!doc.elementos) doc.elementos = [];
  normalizarFundo(doc);
  for (const e of doc.elementos) if (!e.id) e.id = novoId();
  selId = null; editandoId = null;
  montarPalco(); montarPainel(); reiniciarHistorico(); marcarAlterado(false);
  aoVivoAgora();
}
// "Limpar": recomeça a sobreposição (dá para voltar com Ctrl+Z)
function limparTudo() {
  if (doc.elementos.length && !confirm('Remover todos os itens da sobreposição?')) return;
  if (editandoId) sairEdicao();
  doc = novoDoc(); selId = null;
  montarPalco(); montarPainel(); registrar();
}

// ---------- painel de propriedades ----------
function campo(rotulo, el) {
  const d = document.createElement('div');
  d.className = 'linha';
  const s = document.createElement('span');
  s.textContent = rotulo;
  d.append(s, el);
  return d;
}
// cria um controle ligado a uma propriedade do elemento (ou do documento)
function controle(obj, prop, tipo, op) {
  op = op || {};
  let el;
  if (tipo === 'select') {
    el = document.createElement('select');
    for (const [v, t] of op.opcoes) { const o = document.createElement('option'); o.value = v; o.textContent = t; el.appendChild(o); }
    if (![...el.options].some(o => o.value === String(obj[prop]))) { const o = document.createElement('option'); o.value = obj[prop]; o.textContent = obj[prop]; el.appendChild(o); }
    el.value = obj[prop];
  } else if (tipo === 'check') {
    el = document.createElement('input'); el.type = 'checkbox'; el.checked = !!obj[prop];
  } else {
    el = document.createElement('input'); el.type = tipo;
    if (op.min != null) el.min = op.min;
    if (op.max != null) el.max = op.max;
    if (op.passo != null) el.step = op.passo;
    el.value = obj[prop];
  }
  el.dataset.prop = prop;
  const ler = () => tipo === 'check' ? el.checked : (tipo === 'number' || tipo === 'range') ? Number(el.value) : el.value;
  el.addEventListener('input', () => {
    if (tipo === 'number' && el.value === '') return;
    obj[prop] = ler();
    if (obj === doc) { palco.style.background = corFundo(doc); aoVivo(); return; }
    atualizarEl(op.el || obj); // op.el: elemento dono da propriedade (ex.: opções dos aniversariantes)
    aoVivo();
  });
  el.addEventListener('change', registrar);
  return el;
}
function botao(texto, titulo, acao) {
  const b = document.createElement('button');
  b.textContent = texto; b.title = titulo || ''; b.onclick = acao;
  return b;
}
function grupo(titulo, ...itens) {
  const f = document.createElement('fieldset');
  const l = document.createElement('legend'); l.textContent = titulo;
  f.append(l, ...itens);
  return f;
}
function montarPainel() {
  const p = $('#painel');
  p.innerHTML = '';
  const e = selecionado();
  if (!e) {
    const h = document.createElement('h3'); h.textContent = SOBREPOSICAO ? 'Sobreposição' : 'Composição';
    p.appendChild(h);
    if (SOBREPOSICAO) {
      // transparência da cor de fundo: 100% deixa ver a imagem de fundo; 0% cobre tudo com a cor
      normalizarFundo(doc);
      const transp = document.createElement('input');
      Object.assign(transp, { type: 'range', min: 0, max: 100, step: 5, value: Math.round((1 - doc.fundoOpacidade) * 100) });
      const pct = document.createElement('span'); pct.className = 'valor'; pct.textContent = transp.value + '%';
      const caixa = document.createElement('div'); caixa.className = 'deslizante'; caixa.append(transp, pct);
      transp.oninput = () => { doc.fundoOpacidade = 1 - Number(transp.value) / 100; pct.textContent = transp.value + '%'; palco.style.background = corFundo(doc); aoVivo(); };
      transp.onchange = registrar;
      const linhaT = campo('Transparência', caixa);
      linhaT.classList.add('larga'); // rótulo maior que os demais
      p.appendChild(grupo('Fundo', linhaT, campo('Cor de fundo', controle(doc, 'fundo', 'color'))));
      if (!referencia) { const r = document.createElement('p'); r.className = 'dica'; r.textContent = 'Nenhum fundo enviado para a projeção ainda (aparece preto aqui).'; p.appendChild(r); }
    } else {
      p.appendChild(grupo('Tela', campo('Cor de fundo', controle(doc, 'fundo', 'color'))));
    }
    const d = document.createElement('p'); d.className = 'dica';
    d.textContent = 'Use os botões + Imagem, + Texto e + Forma, ou arraste imagens do computador para a tela. Duplo clique numa área vazia cria um texto.';
    p.appendChild(d);
    return;
  }
  const h = document.createElement('h3');
  h.textContent = e.aniver ? 'Aniversariantes' : { texto: 'Texto', imagem: 'Imagem', forma: 'Forma' }[e.tipo];
  p.appendChild(h);
  p.appendChild(grupo('Organizar', Object.assign(document.createElement('div'), { className: 'botoes' })));
  p.lastChild.lastChild.append(
    botao('Frente', 'Trazer para a frente', () => camada('frente')),
    botao('Trás', 'Enviar para trás', () => camada('tras')),
    botao('▲', 'Subir uma camada', () => camada('subir')),
    botao('▼', 'Descer uma camada', () => camada('descer')),
    botao('⇔', 'Centralizar na horizontal', () => centralizar('h')),
    botao('⇕', 'Centralizar na vertical', () => centralizar('v')),
    botao('Duplicar', 'Ctrl+D', duplicar),
    botao('Excluir', 'Delete', remover));
  if (e.tipo === 'texto') {
    const opFontes = fontes.map(f => [f, f]);
    const estilos = Object.assign(document.createElement('div'), { className: 'botoes' });
    for (const [prop, rot, tit] of [['negrito', 'N', 'Negrito'], ['italico', 'I', 'Itálico'], ['sublinhado', 'S', 'Sublinhado']]) {
      const b = botao(rot, tit, () => { e[prop] = !e[prop]; b.classList.toggle('ativo', e[prop]); atualizarEl(e); registrar(); });
      b.classList.toggle('ativo', !!e[prop]);
      estilos.appendChild(b);
    }
    for (const [v, rot] of [['left', '⯇'], ['center', '≡'], ['right', '⯈']]) {
      const b = botao(rot, { left: 'Alinhar à esquerda', center: 'Centralizar', right: 'Alinhar à direita' }[v], () => {
        e.alinhamento = v; estilos.querySelectorAll('.al').forEach(x => x.classList.toggle('ativo', x === b)); atualizarEl(e); registrar(); });
      b.classList.add('al'); b.classList.toggle('ativo', e.alinhamento === v);
      estilos.appendChild(b);
    }
    const editar = e.aniver ? painelAniver(e) : grupo('Texto', botao('Editar texto', 'Ou duplo clique no texto', () => entrarEdicao(e.id)));
    p.append(
      editar,
      grupo('Fonte',
        campo('Fonte', controle(e, 'fonte', 'select', { opcoes: opFontes })),
        campo('Tamanho', controle(e, 'tamanho', 'number', { min: 8, max: 600 })),
        campo('Cor', controle(e, 'cor', 'color')),
        estilos,
        campo('Entrelinha', controle(e, 'linha', 'number', { min: 0.6, max: 3, passo: 0.05 }))),
      grupo('Fundo do texto',
        campo('Cor', controle(e, 'fundoCor', 'color')),
        campo('Opacidade', controle(e, 'fundoOpacidade', 'range', { min: 0, max: 1, passo: 0.05 })),
        campo('Cantos', controle(e, 'raio', 'number', { min: 0, max: 300 })),
        campo('Margem', controle(e, 'margem', 'number', { min: 0, max: 200 }))),
      grupo('Efeitos',
        campo('Sombra', controle(e, 'sombra', 'check')),
        campo('Contorno', controle(e, 'contornoLargura', 'number', { min: 0, max: 30 })),
        campo('Cor contorno', controle(e, 'contornoCor', 'color'))));
  } else if (e.tipo === 'imagem') {
    p.append(
      grupo('Imagem',
        botao('Trocar imagem…', '', () => enviarHost({ acao: 'escolherImagem', trocar: e.id })),
        campo('Ajuste', controle(e, 'ajuste', 'select', { opcoes: [['cobrir', 'Preencher (corta)'], ['conter', 'Mostrar inteira'], ['esticar', 'Esticar']] })),
        botao('Tamanho original', 'Volta à proporção da imagem', () => proporcaoOriginal(e))),
      grupo('Borda',
        campo('Largura', controle(e, 'bordaLargura', 'number', { min: 0, max: 120 })),
        campo('Cor', controle(e, 'bordaCor', 'color')),
        campo('Cantos', controle(e, 'raio', 'number', { min: 0, max: 600 })),
        campo('Sombra', controle(e, 'sombra', 'check'))));
  } else {
    p.append(grupo('Forma',
      campo('Cor', controle(e, 'cor', 'color')),
      campo('Cantos', controle(e, 'raio', 'number', { min: 0, max: 600 })),
      campo('Borda', controle(e, 'bordaLargura', 'number', { min: 0, max: 120 })),
      campo('Cor borda', controle(e, 'bordaCor', 'color'))));
  }
  p.append(grupo('Posição e tamanho',
    campo('X', controle(e, 'x', 'number')),
    campo('Y', controle(e, 'y', 'number')),
    campo('Largura', controle(e, 'w', 'number', { min: 30 })),
    e.tipo === 'texto' ? document.createTextNode('') : campo('Altura', controle(e, 'h', 'number', { min: 30 })),
    campo('Rotação', controle(e, 'rot', 'number', { min: -180, max: 180 })),
    campo('Opacidade', controle(e, 'opacidade', 'range', { min: 0, max: 1, passo: 0.05 }))));
}
// ---------- aniversariantes ----------
function pedirAniver(e, escolher) {
  const a = e ? e.aniver : { periodo: 'parcial', deslocamento: 0 };
  enviarHost({ acao: 'aniversariantes', id: e ? e.id : '', periodo: a.periodo, deslocamento: a.deslocamento, escolher: !!escolher });
  $('#status').textContent = 'Lendo a planilha de aniversariantes…';
}
function painelAniver(e) {
  const per = document.createElement('select');
  for (const [v, t] of [['parcial:0', 'Semana parcial (até hoje)'], ['semana:0', 'Esta semana'], ['semana:1', 'Próxima semana'], ['semana:-1', 'Semana passada'],
                        ['mes:0', 'Este mês'], ['mes:1', 'Próximo mês'], ['mes:-1', 'Mês passado']]) {
    const o = document.createElement('option'); o.value = v; o.textContent = t; per.appendChild(o);
  }
  per.value = e.aniver.periodo + ':' + e.aniver.deslocamento;
  per.onchange = () => { const [p, d] = per.value.split(':'); e.aniver.periodo = p; e.aniver.deslocamento = Number(d); pedirAniver(e); };
  const botoes = Object.assign(document.createElement('div'), { className: 'botoes' });
  botoes.append(botao('Atualizar', 'Lê a planilha de novo', () => pedirAniver(e)),
                botao('Trocar planilha…', 'Escolher outro arquivo do Excel', () => pedirAniver(e, true)));
  const info = document.createElement('p'); info.className = 'dica';
  info.textContent = (e.arquivo ? 'Planilha: ' + e.arquivo + ' · ' : '') + (e.itens || []).length + ' aniversariante(s). Semana: segunda a domingo.';
  return grupo('Aniversariantes',
    campo('Período', per),
    campo('Formato', controle(e.aniver, 'formato', 'select', { el: e, opcoes: [['nome-data', 'Nome – Qui-16/12'], ['data-nome', 'Qui-16/12 – Nome']] })),
    campo('Título', controle(e.aniver, 'titulo', 'check', { el: e })),
    campo('Tam. título', controle(e, 'tituloTam', 'number', { min: 0.5, max: 3, passo: 0.05 })),
    campo('Colunas', controle(e, 'colunas', 'number', { min: 1, max: 4 })),
    botoes,
    info);
}
function atualizarCamposPosicao() {
  const e = selecionado();
  if (!e) return;
  for (const prop of ['x', 'y', 'w', 'h', 'rot']) {
    const c = $(`#painel [data-prop="${prop}"]`);
    if (c && document.activeElement !== c) c.value = e[prop];
  }
}
function proporcaoOriginal(e) {
  const img = new Image();
  img.onload = () => {
    const k = Math.min(e.w / img.naturalWidth, 2000);
    const cx = e.x + e.w / 2, cy = e.y + e.h / 2;
    e.h = Math.round(img.naturalHeight * k);
    e.x = Math.round(cx - e.w / 2); e.y = Math.round(cy - e.h / 2);
    atualizarEl(e); montarPainel(); registrar();
  };
  img.src = urlImagem(e.src);
}

// ---------- imagens: escolhidas no computador ou arrastadas ----------
function inserirImagens(srcs, trocar) {
  for (const src of srcs) {
    const img = new Image();
    img.onload = img.onerror = () => {
      const alvo = trocar && porId(trocar);
      if (alvo) {
        alvo.src = src;
        if (img.naturalWidth > 0) { // mantém a largura e ajusta a altura à nova proporção
          const cy = alvo.y + alvo.h / 2;
          alvo.h = Math.round(alvo.w * img.naturalHeight / img.naturalWidth);
          alvo.y = Math.round(cy - alvo.h / 2);
        }
        montarPalco(); selecionar(alvo.id); registrar();
      } else {
        adicionar(elImagem(src, img.naturalWidth, img.naturalHeight));
      }
    };
    img.src = urlImagem(src);
    trocar = null;
  }
}
function soltarArquivos(ev) {
  ev.preventDefault();
  const arquivos = [...(ev.dataTransfer && ev.dataTransfer.files || [])].filter(f => /^image\//.test(f.type));
  for (const f of arquivos) {
    const r = new FileReader();
    r.onload = () => enviarHost({ acao: 'salvarImagem', nome: f.name, dados: String(r.result).split(',')[1] });
    r.readAsDataURL(f);
  }
  if (arquivos.length && !host) inserirImagens(arquivos.map(f => URL.createObjectURL(f)));
}

// ---------- apresentação de fotos (botão "Apresentar Fotos") ----------
let modoFotos = false, fotos = { lista: [], indice: 0, total: 0, tocando: true, ligado: false, opcoes: {} };
function alternarFotos(sim) {
  modoFotos = sim;
  if (sim && editandoId) sairEdicao();
  for (const g of document.querySelectorAll('#barra .grupo')) g.hidden = g.classList.contains('fotos-barra') ? !sim : sim;
  $('#area').hidden = sim; $('#painel').hidden = sim;
  $('#fotosArea').hidden = !sim; $('#fotosPainel').hidden = !sim;
  $('#status').textContent = sim ? 'Apresentação de fotos: escolha a pasta, ajuste a exibição e clique em "Apresentar na projeção".' : 'Pronto.';
  if (sim) enviarHost({ acao: 'fotosAbrir' });
  else if (palco) { reencaixar(); desenharSelecao(); }
}
function montarGradeFotos() {
  const g = $('#fotosGrade');
  g.innerHTML = '';
  fotos.lista.forEach((f, i) => {
    const d = document.createElement('div');
    d.className = 'foto-mini'; d.dataset.i = i; d.title = f.nome;
    const img = document.createElement('img'); img.loading = 'lazy'; img.decoding = 'async'; img.src = f.url; img.alt = '';
    const n = document.createElement('span'); n.textContent = (i + 1) + '. ' + f.nome;
    d.append(img, n);
    d.onclick = () => enviarHost({ acao: 'fotosIr', indice: i });
    g.appendChild(d);
  });
  $('#fotosVazio').hidden = fotos.lista.length > 0;
  $('#fotosVazio').textContent = fotos.pasta ? 'Nenhuma foto (JPG, PNG, BMP, GIF ou WEBP) nesta pasta.' : 'Escolha uma pasta com fotos (botão "Escolher pasta…" ao lado).';
}
function atualizarFotos() {
  const o = fotos.opcoes || {};
  $('#fPastaNome').textContent = fotos.pasta ? fotos.nomePasta + ' · ' + fotos.total + ' foto(s)' : 'Nenhuma pasta escolhida.';
  $('#fPastaNome').title = fotos.pasta || '';
  $('#fSubpastas').checked = !!o.subpastas;
  for (const [id, k] of [['#fTempo', 'tempo'], ['#fTransicao', 'transicao'], ['#fRetrato', 'retrato'], ['#fPaisagem', 'paisagem'], ['#fOrdem', 'ordem']])
    if (document.activeElement !== $(id) && o[k] != null) $(id).value = o[k];
  $('#fMovimento').checked = !!o.movimento; $('#fRepetir').checked = !!o.repetir;
  $('#fContador').textContent = fotos.total ? (fotos.indice + 1) + ' / ' + fotos.total : '';
  const atual = fotos.lista[fotos.indice];
  $('#fNome').textContent = atual ? atual.nome : '';
  $('#fTocar').textContent = fotos.tocando ? '⏸' : '▶';
  $('#fTocar').title = fotos.tocando ? 'Parar de passar sozinha (Espaço)' : 'Passar sozinha (Espaço)';
  $('#fLigado').checked = !!fotos.ligado; $('#fDesligado').checked = !fotos.ligado;
  for (const b of ['#fPrimeira', '#fAnterior', '#fTocar', '#fProxima']) $(b).disabled = !fotos.total;
  document.querySelectorAll('.foto-mini.atual').forEach(x => x.classList.remove('atual'));
  const m = document.querySelector(`.foto-mini[data-i="${fotos.indice}"]`);
  if (m) { m.classList.add('atual'); m.scrollIntoView({ block: 'nearest' }); }
}
function receberFotos(m) {
  if (m.fotos) fotos.lista = m.fotos;
  Object.assign(fotos, { indice: m.indice, total: m.total, tocando: m.tocando, ligado: m.ligado, opcoes: m.opcoes, pasta: m.pasta, nomePasta: m.nomePasta });
  if (m.fotos) montarGradeFotos();
  atualizarFotos();
}
function enviarOpcoesFotos() {
  enviarHost({ acao: 'fotosOpcoes', opcoes: {
    tempo: Math.max(2, Number($('#fTempo').value) || 6), transicao: $('#fTransicao').value, movimento: $('#fMovimento').checked,
    retrato: $('#fRetrato').value, paisagem: $('#fPaisagem').value, ordem: $('#fOrdem').value,
    repetir: $('#fRepetir').checked, subpastas: $('#fSubpastas').checked } });
}
function iniciarFotos() {
  $('#bFotos').onclick = () => alternarFotos(true);
  $('#fVoltar').onclick = () => alternarFotos(false);
  $('#fPasta').onclick = () => enviarHost({ acao: 'fotosPasta' });
  $('#fPrimeira').onclick = () => enviarHost({ acao: 'fotosIr', indice: 0 });
  $('#fAnterior').onclick = () => enviarHost({ acao: 'fotosPassar', passo: -1 });
  $('#fProxima').onclick = () => enviarHost({ acao: 'fotosPassar', passo: 1 });
  $('#fTocar').onclick = () => enviarHost({ acao: 'fotosTocar', tocar: !fotos.tocando });
  $('#fApresentar').onclick = () => { enviarHost({ acao: 'fotosTocar', tocar: true }); enviarHost({ acao: 'fotosLigar', ligado: true }); };
  for (const r of ['#fLigado', '#fDesligado']) $(r).onchange = () => enviarHost({ acao: 'fotosLigar', ligado: $('#fLigado').checked });
  for (const id of ['#fTransicao', '#fRetrato', '#fPaisagem', '#fOrdem', '#fMovimento', '#fRepetir', '#fSubpastas', '#fTempo'])
    $(id).addEventListener('change', enviarOpcoesFotos);
}

// ---------- mensagens do programa ----------
function receberHost(m) {
  if (typeof m === 'string') { try { m = JSON.parse(m); } catch (x) { return; } }
  if (!m || !m.tipo) return;
  if (m.tipo === 'iniciar') {
    if (m.fontes && m.fontes.length) fontes = m.fontes;
    $('#opLigado').checked = !!m.ligado; $('#opDesligado').checked = !m.ligado;
    try { referencia = m.referencia ? JSON.parse(m.referencia) : null; } catch (x) { referencia = null; }
    if (m.atual && m.atual.docJson) abrirDoc(m.atual.docJson); else montarPalco();
    montarPainel();
  } else if (m.tipo === 'referencia') { // o fundo mudou enquanto a tela estava aberta
    try { referencia = m.referencia ? JSON.parse(m.referencia) : null; } catch (x) { referencia = null; }
    montarPalco(); if (!selId) montarPainel();
  } else if (m.tipo === 'imagens') {
    inserirImagens(m.srcs || [], m.trocar);
  } else if (m.tipo === 'aniversariantes') {
    if (m.cancelado) { $('#status').textContent = 'Nenhuma planilha escolhida.'; return; }
    let e = m.id && porId(m.id);
    const novo = !e;
    if (novo) e = elAniversariantes();
    e.aniver.periodo = m.periodo || e.aniver.periodo;
    if (m.deslocamento != null) e.aniver.deslocamento = Number(m.deslocamento);
    e.tituloTexto = m.titulo || ''; e.itens = m.itens || []; e.arquivo = m.arquivo || '';
    if (novo) adicionar(e); else { atualizarEl(e); montarPainel(); registrar(); }
    $('#status').textContent = 'Aniversariantes: ' + e.itens.length + ' encontrado(s).';
  } else if (m.tipo === 'ligado') {
    $('#opLigado').checked = !!m.ligado; $('#opDesligado').checked = !m.ligado;
  } else if (m.tipo === 'fotos') {
    receberFotos(m);
  } else if (m.tipo === 'erro') {
    alert(m.mensagem);
  }
}

// ---------- início ----------
function iniciarEditor() {
  $('#editor').hidden = false;
  montarPalco(); montarPainel(); reiniciarHistorico(); marcarAlterado(false);
  new ResizeObserver(() => { if (palco) { reencaixar(); desenharSelecao(); } }).observe($('#area'));

  const area = $('#palcoEditor');
  area.addEventListener('pointerdown', ev => { if (palco && (palco.contains(ev.target) || camadaSel.contains(ev.target))) iniciarArraste(ev); else if (ev.button === 0) { if (editandoId) sairEdicao(); selecionar(null); } });
  area.addEventListener('pointermove', moverArraste);
  area.addEventListener('pointerup', terminarArraste);
  area.addEventListener('pointercancel', terminarArraste);
  area.addEventListener('dblclick', ev => {
    const no = ev.target.closest('.el');
    if (no) { const x = porId(no.dataset.id); if (x.tipo === 'texto' && !x.aniver) entrarEdicao(no.dataset.id); return; }
    if (!palco || !palco.contains(ev.target)) return;
    const p = pontoPalco(ev), e = elTexto(0, 0, '');
    e.x = Math.round(p.x - e.w / 2); e.y = Math.round(p.y - 60);
    adicionar(e); entrarEdicao(e.id);
  });
  area.addEventListener('input', textoDigitado);
  // sai da edição ao clicar fora do texto (mas não ao usar o painel de formatação)
  area.addEventListener('focusout', ev => {
    if (!editandoId || !ev.target.closest('.txt')) return;
    setTimeout(() => {
      const a = document.activeElement, n = editandoId && noDe(editandoId);
      if (n && !n.contains(a) && !$('#painel').contains(a)) sairEdicao();
    }, 0);
  });
  $('#area').addEventListener('dragover', ev => ev.preventDefault());
  $('#area').addEventListener('drop', soltarArquivos);
  // arquivo solto fora da tela: não deixa o navegador abrir o arquivo no lugar do editor
  document.addEventListener('dragover', ev => ev.preventDefault());
  document.addEventListener('drop', ev => ev.preventDefault());

  $('#bLimpar').onclick = limparTudo;
  $('#bImagem').onclick = () => enviarHost({ acao: 'escolherImagem' });
  $('#bTexto').onclick = () => { const e = elTexto(460, 440, 'Novo texto'); adicionar(e); entrarEdicao(e.id); };
  $('#bForma').onclick = () => adicionar(elForma());
  $('#bAniver').onclick = () => pedirAniver(null);
  $('#bDesfazer').onclick = () => irHistorico(-1);
  $('#bRefazer').onclick = () => irHistorico(1);
  $('#bEnviar').onclick = () => {
    if (editandoId) sairEdicao();
    enviarHost({ acao: 'enviar', docJson: JSON.stringify(doc) });
    $('#status').textContent = 'Composição enviada para a projeção.';
  };
  $('#aoVivo').onchange = aoVivoAgora;
  for (const r of ['#opLigado', '#opDesligado']) $(r).onchange = () => enviarHost({ acao: 'operacao', ligado: $('#opLigado').checked, docJson: JSON.stringify(doc) });

  iniciarFotos();
  document.addEventListener('keydown', ev => {
    if (modoFotos) { // atalhos da apresentação de fotos
      const ae = document.activeElement;
      if (/^(SELECT|INPUT|TEXTAREA)$/.test(ae.tagName) && ae.type !== 'checkbox') return;
      if (ev.key === 'ArrowRight' || ev.key === 'PageDown') { ev.preventDefault(); enviarHost({ acao: 'fotosPassar', passo: 1 }); }
      else if (ev.key === 'ArrowLeft' || ev.key === 'PageUp') { ev.preventDefault(); enviarHost({ acao: 'fotosPassar', passo: -1 }); }
      else if (ev.key === ' ') { ev.preventDefault(); enviarHost({ acao: 'fotosTocar', tocar: !fotos.tocando }); }
      else if (ev.key === 'Home') { ev.preventDefault(); enviarHost({ acao: 'fotosIr', indice: 0 }); }
      return;
    }
    if (ev.key === 'Escape') { if (editandoId) sairEdicao(); else selecionar(null); return; }
    const ae = document.activeElement;
    const emCampo = editandoId || /^(SELECT|TEXTAREA)$/.test(ae.tagName) ||
      (ae.tagName === 'INPUT' && !/^(checkbox|radio|range|color|button)$/.test(ae.type));
    const ctrl = ev.ctrlKey || ev.metaKey, k = ev.key.toLowerCase();
    if (emCampo) return;
    if (ctrl && k === 'z') { ev.preventDefault(); irHistorico(ev.shiftKey ? 1 : -1); }
    else if (ctrl && k === 'y') { ev.preventDefault(); irHistorico(1); }
    else if (ctrl && k === 'd') { ev.preventDefault(); duplicar(); }
    else if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); remover(); }
    else if (ev.key === 'Enter' && selecionado() && selecionado().tipo === 'texto') { ev.preventDefault(); entrarEdicao(selId); }
    else if (ev.key.startsWith('Arrow') && selecionado()) {
      ev.preventDefault();
      const e = selecionado(), p = ev.shiftKey ? 10 : 1;
      if (ev.key === 'ArrowLeft') e.x -= p; if (ev.key === 'ArrowRight') e.x += p;
      if (ev.key === 'ArrowUp') e.y -= p; if (ev.key === 'ArrowDown') e.y += p;
      atualizarEl(e); atualizarCamposPosicao(); aoVivo();
      clearTimeout(window.timerSeta); window.timerSeta = setTimeout(registrar, 400);
    }
  });
  enviarHost({ acao: 'iniciar' });
}

if (MODO === 'projecao') {
  $('#projecao').hidden = false;
  window.addEventListener('resize', () => { for (const p of document.querySelectorAll('#projecao .palco')) encaixar(p, $('#projecao'), 0); });
} else if (MODO === 'editor') {
  iniciarEditor();
} // modo=fundo: a página fundo.html usa só as funções de desenho daqui
