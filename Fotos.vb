Imports System.IO
Imports System.Runtime.InteropServices
Imports System.Web.Script.Serialization

'Apresentação de fotos (tela Imagens, botão "Apresentar Fotos"): mostra em sequência as fotos de uma pasta.
'O programa controla a vez de cada foto (o telão e a prévia andam juntos); a página de projeção
'(Web\projecao.js) faz as transições, o movimento suave e o percurso das fotos em retrato.
Public Module Fotos

    Public FotosOn As Boolean                      'apresentação ligada na projeção
    Public Lista As New List(Of String)            'caminhos das fotos, na ordem escolhida
    Public Indice As Integer                       'foto atual
    Public Tocando As Boolean = True               'passa sozinha (False = só pelos botões)
    Private Seq As Integer                         'muda a cada troca de foto (a página só troca quando muda)
    Private Direcao As Integer = 1                 '1 = avançou, -1 = voltou (sentido do "deslizar")

    Private ReadOnly Json As New JavaScriptSerializer With {.MaxJsonLength = Integer.MaxValue}
    Private ReadOnly Extensoes As New HashSet(Of String)({".jpg", ".jpeg", ".png", ".bmp", ".gif", ".webp", ".jfif"}, StringComparer.OrdinalIgnoreCase)
    Private WithEvents Relogio As New Windows.Forms.Timer()

    '---- opções (lembradas em My.Settings.FotosOpcoes) ----
    Public Function OpcoesPadrao() As Dictionary(Of String, Object)
        Return New Dictionary(Of String, Object) From {
            {"tempo", 6}, {"transicao", "dissolver"}, {"movimento", True},
            {"retrato", "percorrer"}, {"paisagem", "inteira"},
            {"ordem", "nome"}, {"repetir", True}, {"subpastas", False}}
    End Function

    Private _Opcoes As Dictionary(Of String, Object)
    Public Function Opcoes() As Dictionary(Of String, Object)
        If _Opcoes Is Nothing Then
            _Opcoes = OpcoesPadrao()
            Try
                If My.Settings.FotosOpcoes <> "" Then
                    For Each Par In Json.Deserialize(Of Dictionary(Of String, Object))(My.Settings.FotosOpcoes)
                        If _Opcoes.ContainsKey(Par.Key) Then _Opcoes(Par.Key) = Par.Value
                    Next
                End If
            Catch
            End Try
        End If
        Return _Opcoes
    End Function
    Private Function Opcao(Chave As String) As Object
        Return Opcoes()(Chave)
    End Function
    Private Function TempoSegundos() As Integer
        Return Math.Max(2, Math.Min(600, CInt(Val(Opcao("tempo")))))
    End Function

    '---- fotos em retrato: ficam mais tempo no modo "Zoom e percorrer" (o movimento fica mais lento) ----
    Public Const FatorTempoRetrato As Double = 1.5
    Private ReadOnly Retratos As New Dictionary(Of String, Boolean)(StringComparer.OrdinalIgnoreCase)

    'Lê só o cabeçalho da imagem (rápido), considerando a rotação gravada pela câmera (EXIF)
    Private Function EhRetrato(Caminho As String) As Boolean
        Dim R As Boolean
        If Retratos.TryGetValue(Caminho, R) Then Return R
        Try
            Using Fluxo As New FileStream(Caminho, FileMode.Open, FileAccess.Read, FileShare.ReadWrite),
                  Img As Image = Image.FromStream(Fluxo, False, False)
                Dim W As Integer = Img.Width, H As Integer = Img.Height
                If Img.PropertyIdList.Contains(&H112) Then
                    Dim Giro As Integer = Img.GetPropertyItem(&H112).Value(0)
                    If Giro >= 5 AndAlso Giro <= 8 Then Dim T As Integer = W : W = H : H = T
                End If
                R = H > W * 1.05
            End Using
        Catch
            R = False
        End Try
        Retratos(Caminho) = R
        Return R
    End Function

    'Segundos da foto (retrato no modo "Zoom e percorrer" fica mais tempo)
    Private Function TempoDaFoto(I As Integer) As Double
        Dim T As Double = TempoSegundos()
        If I >= 0 AndAlso I < Lista.Count AndAlso Opcao("retrato").ToString() = "percorrer" AndAlso EhRetrato(Lista(I)) Then T *= FatorTempoRetrato
        Return T
    End Function

    'Grava as opções vindas do editor. Recarrega a lista se a ordem ou as subpastas mudaram.
    Public Sub DefinirOpcoes(Novas As Dictionary(Of String, Object))
        Dim Antes As String = Opcao("ordem").ToString() & "|" & Opcao("subpastas").ToString()
        For Each Par In Novas
            If Opcoes().ContainsKey(Par.Key) Then Opcoes()(Par.Key) = Par.Value
        Next
        My.Settings.FotosOpcoes = Json.Serialize(Opcoes())
        My.Settings.Save()
        If Antes <> Opcao("ordem").ToString() & "|" & Opcao("subpastas").ToString() Then CarregarPasta(My.Settings.FotosPasta, True)
        ReiniciarRelogio()
        EnviarFotos(False)
    End Sub

    '---- pasta e lista ----
    <DllImport("shlwapi.dll", CharSet:=CharSet.Unicode)>
    Private Function StrCmpLogicalW(A As String, B As String) As Integer 'ordem do Explorador: foto2 antes de foto10
    End Function
    Private Class OrdemNatural
        Implements IComparer(Of String)
        Public Function Compare(A As String, B As String) As Integer Implements IComparer(Of String).Compare
            Try
                Return StrCmpLogicalW(A, B)
            Catch
                Return String.Compare(A, B, StringComparison.CurrentCultureIgnoreCase)
            End Try
        End Function
    End Class

    Private Sub Procurar(Pasta As String, Subpastas As Boolean, Achadas As List(Of String))
        Try
            Achadas.AddRange(Directory.EnumerateFiles(Pasta).Where(Function(a) Extensoes.Contains(Path.GetExtension(a))))
        Catch
            Exit Sub 'pasta sem permissão: ignora
        End Try
        If Not Subpastas Then Exit Sub
        Try
            For Each Sub1 As String In Directory.EnumerateDirectories(Pasta)
                If (New DirectoryInfo(Sub1).Attributes And (FileAttributes.Hidden Or FileAttributes.System)) = 0 Then Procurar(Sub1, True, Achadas)
            Next
        Catch
        End Try
    End Sub

    'Lê as fotos da pasta. Manter = tenta continuar na mesma foto (quando só a ordem mudou).
    Public Sub CarregarPasta(Pasta As String, Optional Manter As Boolean = False)
        Dim Atual As String = If(Indice >= 0 AndAlso Indice < Lista.Count, Lista(Indice), "")
        Dim Achadas As New List(Of String)
        If Pasta <> "" AndAlso Directory.Exists(Pasta) Then Procurar(Pasta, CBool(Opcao("subpastas")), Achadas)
        Select Case Opcao("ordem").ToString()
            Case "data" : Achadas = Achadas.OrderBy(Function(a) File.GetLastWriteTime(a)).ThenBy(Function(a) a, New OrdemNatural()).ToList()
            Case "aleatoria"
                Dim Sorteio As New Random()
                Achadas = Achadas.OrderBy(Function(a) Sorteio.Next()).ToList()
            Case Else : Achadas.Sort(New OrdemNatural())
        End Select
        Lista = Achadas
        Indice = If(Manter AndAlso Atual <> "", Math.Max(0, Lista.IndexOf(Atual)), 0)
        Seq += 1
        AvisarEditores(True)
    End Sub

    'Ao abrir a tela pela primeira vez: a última pasta usada
    Public Sub CarregarSeVazio()
        If Lista.Count = 0 AndAlso My.Settings.FotosPasta <> "" Then CarregarPasta(My.Settings.FotosPasta)
    End Sub

    Public Sub EscolherPasta(Dono As IWin32Window)
        Using Dlg As New FolderBrowserDialog With {.Description = "Pasta com as fotos para apresentar", .ShowNewFolderButton = False}
            If My.Settings.FotosPasta <> "" AndAlso Directory.Exists(My.Settings.FotosPasta) Then Dlg.SelectedPath = My.Settings.FotosPasta
            If Dlg.ShowDialog(Dono) <> DialogResult.OK Then Exit Sub
            My.Settings.FotosPasta = Dlg.SelectedPath
            My.Settings.Save()
        End Using
        CarregarPasta(My.Settings.FotosPasta)
        EnviarFotos(False)
    End Sub

    '---- navegação ----
    Public Sub IrPara(Novo As Integer, Optional Sentido As Integer = 0)
        If Lista.Count = 0 Then Exit Sub
        Novo = ((Novo Mod Lista.Count) + Lista.Count) Mod Lista.Count
        Direcao = If(Sentido <> 0, Sentido, If(Novo >= Indice, 1, -1))
        Indice = Novo
        Seq += 1
        ReiniciarRelogio() 'a foto escolhida fica o tempo inteiro
        EnviarFotos(True)
    End Sub

    Public Sub Passar(Passo As Integer)
        IrPara(Indice + Passo, Math.Sign(Passo))
    End Sub

    Public Sub DefinirTocando(Sim As Boolean)
        Tocando = Sim
        ReiniciarRelogio()
        EnviarFotos(False)
    End Sub

    Public Sub DefinirLigado(Sim As Boolean)
        FotosOn = Sim AndAlso Lista.Count > 0
        FormPrincipal.chkImagens.Checked = SobreposicaoOn OrElse FotosOn
        ReiniciarRelogio()
        AtualizaApresentacao()
        AvisarEditores(False)
    End Sub

    Private Sub ReiniciarRelogio()
        Relogio.Stop()
        Relogio.Interval = CInt(TempoDaFoto(Indice) * 1000)
        If FotosOn AndAlso Tocando AndAlso Lista.Count > 1 Then Relogio.Start()
    End Sub

    Private Sub Relogio_Tick(sender As Object, e As EventArgs) Handles Relogio.Tick
        If Not FotosOn OrElse Not Tocando OrElse Lista.Count < 2 Then Relogio.Stop() : Exit Sub
        If Not FormPrincipal.rbAtivada.Checked Then Exit Sub 'Pausada/Neutra: espera
        If Indice >= Lista.Count - 1 AndAlso Not CBool(Opcao("repetir")) Then 'última foto: para nela
            Tocando = False
            Relogio.Stop()
            AvisarEditores(False)
            Exit Sub
        End If
        Indice = (Indice + 1) Mod Lista.Count
        Direcao = 1
        Seq += 1
        ReiniciarRelogio() 'o tempo da nova foto (retrato fica mais)
        EnviarFotos(True)
    End Sub

    '---- para a projeção ----
    'Dados da foto atual (Nothing = apresentação desligada)
    Public Function DadosFotos() As Dictionary(Of String, Object)
        If Not FotosOn OrElse Lista.Count = 0 Then Return Nothing
        If Indice < 0 OrElse Indice >= Lista.Count Then Indice = 0
        Dim Proxima As String = If(Lista.Count > 1, UrlArquivo(Lista((Indice + 1) Mod Lista.Count)), "")
        Return New Dictionary(Of String, Object) From {
            {"url", UrlArquivo(Lista(Indice))}, {"proxima", Proxima}, {"seq", Seq}, {"direcao", Direcao},
            {"tempo", TempoDaFoto(Indice)}, {"tocando", Tocando},
            {"transicao", Opcao("transicao")}, {"movimento", Opcao("movimento")},
            {"retrato", Opcao("retrato")}, {"paisagem", Opcao("paisagem")}}
    End Function

    'Manda a foto atual para o telão e a prévia (só com a projeção Ativada) e atualiza o editor
    Private Sub EnviarFotos(MudouFoto As Boolean)
        If FotosOn AndAlso FormPrincipal.rbAtivada.Checked Then MostrarFotosNasTelas(JsonTexto(DadosFotos()))
        AvisarEditores(False)
    End Sub

    '---- para o editor (tela Imagens) ----
    Public Function EstadoEditor(ComLista As Boolean) As Dictionary(Of String, Object)
        Dim R As New Dictionary(Of String, Object) From {
            {"tipo", "fotos"}, {"indice", Indice}, {"total", Lista.Count}, {"tocando", Tocando}, {"ligado", FotosOn},
            {"opcoes", Opcoes()}, {"pasta", My.Settings.FotosPasta},
            {"nomePasta", If(My.Settings.FotosPasta = "", "", Path.GetFileName(My.Settings.FotosPasta.TrimEnd("\"c)))}}
        If ComLista Then R("fotos") = Lista.Select(Function(c) New Dictionary(Of String, Object) From {{"url", UrlArquivo(c)}, {"nome", Path.GetFileName(c)}}).ToList()
        Return R
    End Function

    Private Sub AvisarEditores(ComLista As Boolean)
        ControladorEditor.AvisarFotos(EstadoEditor(ComLista))
    End Sub

End Module
