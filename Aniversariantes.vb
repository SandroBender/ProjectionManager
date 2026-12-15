Imports System.Data.OleDb
Imports System.Globalization
Imports System.IO

'Aniversariantes: lidos de uma planilha do Excel (colunas Nome e Data de nascimento, em qualquer ordem)
'e mostrados na tela Imagens como um texto especial, da semana (segunda a domingo) ou do mês.
Public Module Aniversariantes

    Public Class Pessoa
        Public Nome As String
        Public Nascimento As Date
    End Class

    Private ReadOnly Br As New CultureInfo("pt-BR")

    'Lê a primeira planilha do arquivo. A 1ª linha é o cabeçalho (assim o Excel entrega a coluna como datas de verdade);
    'se ela já for uma pessoa (planilha sem cabeçalho), também entra. Linhas sem nome ou sem data válida são ignoradas.
    Public Function LerPlanilha(Arquivo As String) As List(Of Pessoa)
        Dim Ext As String = Path.GetExtension(Arquivo).ToLowerInvariant()
        Dim Formato As String = If(Ext = ".xls", "Excel 8.0", If(Ext = ".xlsm", "Excel 12.0 Macro", "Excel 12.0 Xml"))
        Dim Conexao As String = "Provider=Microsoft.ACE.OLEDB.12.0;Data Source=" & Arquivo &
                                ";Extended Properties=""" & Formato & ";HDR=YES;IMEX=1"""
        Dim Tabela As New DataTable()
        Using Cn As New OleDbConnection(Conexao)
            Cn.Open()
            Dim Folhas As DataTable = Cn.GetOleDbSchemaTable(OleDbSchemaGuid.Tables, Nothing)
            Dim Folha As String = Folhas.Rows.Cast(Of DataRow)().
                Select(Function(r) r("TABLE_NAME").ToString()).
                FirstOrDefault(Function(n) n.EndsWith("$") OrElse n.EndsWith("$'"))
            If Folha Is Nothing Then Return New List(Of Pessoa)
            Using Da As New OleDbDataAdapter("SELECT * FROM [" & Folha.Trim("'"c) & "]", Cn)
                Da.Fill(Tabela)
            End Using
        End Using
        If Tabela.Columns.Count < 2 Then Return New List(Of Pessoa)

        'descobre qual coluna tem as datas (a que mais tem datas válidas); o nome é a outra das duas primeiras
        Dim ColData As Integer = 1
        Dim Conta = Function(c As Integer) Tabela.Rows.Cast(Of DataRow)().Count(Function(r) ParaData(r(c)).HasValue)
        If Conta(0) > Conta(1) Then ColData = 0
        Dim ColNome As Integer = 1 - ColData

        Dim Lista As New List(Of Pessoa)
        Dim Cab As Date? = ParaData(Tabela.Columns(ColData).ColumnName)
        If Cab.HasValue AndAlso Tabela.Columns(ColNome).ColumnName.Trim() <> "" Then
            Lista.Add(New Pessoa With {.Nome = Tabela.Columns(ColNome).ColumnName.Trim(), .Nascimento = Cab.Value})
        End If
        For Each R As DataRow In Tabela.Rows
            Dim Nome As String = If(IsDBNull(R(ColNome)), "", R(ColNome).ToString().Trim())
            Dim D As Date? = ParaData(R(ColData))
            If Nome <> "" AndAlso D.HasValue Then Lista.Add(New Pessoa With {.Nome = Nome, .Nascimento = D.Value})
        Next
        Return Lista
    End Function

    'A célula pode vir como data, número (data do Excel) ou texto ("15/03/1980", "15/03")
    Private Function ParaData(V As Object) As Date?
        If V Is Nothing OrElse IsDBNull(V) Then Return Nothing
        If TypeOf V Is Date Then Return CDate(V)
        Dim S As String = V.ToString().Trim()
        If S = "" Then Return Nothing
        Dim Num As Double
        If Double.TryParse(S, NumberStyles.Float, CultureInfo.InvariantCulture, Num) AndAlso Num > 1 AndAlso Num < 2958466 Then
            Return Date.FromOADate(Num)
        End If
        Dim D As Date
        Dim Formatos() As String = {"d/M/yyyy", "d/M/yy", "d/M", "d-M-yyyy", "d.M.yyyy", "yyyy-M-d", "d/M/yyyy H:mm:ss", "yyyy-M-d H:mm:ss"}
        If Date.TryParseExact(S, Formatos, Br, DateTimeStyles.AllowWhiteSpaces, D) Then Return D
        If Date.TryParse(S, Br, DateTimeStyles.AllowWhiteSpaces, D) Then Return D
        Return Nothing
    End Function

    'Período: "semana" (segunda a domingo), "parcial" (da segunda da semana atual até hoje) ou "mes";
    'Deslocamento: 0 = atual, 1 = próximo, -1 = anterior (não vale para "parcial")
    Public Sub CalcularPeriodo(Tipo As String, Deslocamento As Integer, Hoje As Date, ByRef Inicio As Date, ByRef Fim As Date, ByRef Titulo As String)
        If Tipo = "mes" Then
            Inicio = New Date(Hoje.Year, Hoje.Month, 1).AddMonths(Deslocamento)
            Fim = Inicio.AddMonths(1).AddDays(-1)
            Titulo = "Aniversariantes de " & Br.TextInfo.ToTitleCase(Inicio.ToString("MMMM", Br))
        Else
            Dim DesdeSegunda As Integer = (CInt(Hoje.DayOfWeek) + 6) Mod 7 'segunda = 0 ... domingo = 6
            If Tipo = "parcial" Then
                Inicio = Hoje.Date.AddDays(-DesdeSegunda)
                Fim = Hoje.Date
            Else
                Inicio = Hoje.Date.AddDays(-DesdeSegunda + 7 * Deslocamento)
                Fim = Inicio.AddDays(6)
            End If
            Titulo = "Aniversariantes da semana" & vbLf & Inicio.ToString("dd/MM") & " a " & Fim.ToString("dd/MM")
        End If
    End Sub

    Private ReadOnly DiasSemana() As String = {"Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"}

    'Quem faz aniversário entre Inicio e Fim, na ordem dos dias (29/02 cai em 28/02 nos anos que não são bissextos)
    Public Function DoPeriodo(Pessoas As List(Of Pessoa), Inicio As Date, Fim As Date) As List(Of Dictionary(Of String, Object))
        Dim R As New List(Of Dictionary(Of String, Object))
        Dim Dia As Date = Inicio
        While Dia <= Fim
            Dim D As Date = Dia
            Dim DoDia = Pessoas.Where(Function(p) (p.Nascimento.Month = D.Month AndAlso p.Nascimento.Day = D.Day) OrElse
                                                  (p.Nascimento.Month = 2 AndAlso p.Nascimento.Day = 29 AndAlso D.Month = 2 AndAlso D.Day = 28 AndAlso Not Date.IsLeapYear(D.Year))).
                               OrderBy(Function(p) p.Nome, StringComparer.Create(Br, True))
            For Each P As Pessoa In DoDia
                R.Add(New Dictionary(Of String, Object) From {{"nome", P.Nome}, {"data", DiasSemana(CInt(D.DayOfWeek)) & "-" & D.ToString("dd/MM")}})
            Next
            Dia = Dia.AddDays(1)
        End While
        Return R
    End Function

    'Resposta para o editor: título, lista e nome do arquivo
    Public Function Montar(Arquivo As String, Tipo As String, Deslocamento As Integer) As Dictionary(Of String, Object)
        Dim Inicio, Fim As Date, Titulo As String = ""
        CalcularPeriodo(Tipo, Deslocamento, Date.Today, Inicio, Fim, Titulo)
        Return New Dictionary(Of String, Object) From {
            {"titulo", Titulo},
            {"itens", DoPeriodo(LerPlanilha(Arquivo), Inicio, Fim)},
            {"arquivo", Path.GetFileName(Arquivo)}}
    End Function

End Module
