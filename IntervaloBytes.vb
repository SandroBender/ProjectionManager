Imports System.IO

'Partes de arquivo pedidas pelo navegador ao tocar vídeo/áudio (cabeçalho HTTP "Range: bytes=início-fim").
'Separado do navegador para poder ser testado sozinho.
Public Module IntervaloBytes

    Public Const PedacoMaximo As Long = 4L * 1024 * 1024 'entrega no máximo 4 MB por pedido (o navegador pede o resto depois)

    Public Structure Intervalo
        Public Valido As Boolean   'False = pedido fora do arquivo (resposta 416)
        Public Parcial As Boolean  'True = resposta 206 (parte do arquivo)
        Public Inicio As Long
        Public Fim As Long         'inclusivo
        Public ReadOnly Property Tamanho As Long
            Get
                Return Fim - Inicio + 1
            End Get
        End Property
    End Structure

    'Interpreta "bytes=0-", "bytes=100-199" ou "bytes=-500" (últimos 500). Sem cabeçalho: o arquivo todo.
    Public Function CalcularIntervalo(Cabecalho As String, Total As Long) As Intervalo
        Dim R As New Intervalo With {.Valido = True, .Inicio = 0, .Fim = Total - 1}
        If String.IsNullOrWhiteSpace(Cabecalho) Then Return R
        Dim C As String = Cabecalho.Trim()
        If Not C.StartsWith("bytes=", StringComparison.OrdinalIgnoreCase) Then Return R
        Dim Faixa As String = C.Substring(6).Split(","c)(0).Trim() 'só a primeira faixa
        Dim P() As String = Faixa.Split("-"c)
        If P.Length <> 2 Then Return R
        Dim A As Long, B As Long
        Dim TemA As Boolean = Long.TryParse(P(0).Trim(), A), TemB As Boolean = Long.TryParse(P(1).Trim(), B)
        If Not TemA AndAlso Not TemB Then Return R
        R.Parcial = True
        If Not TemA Then 'sufixo: os últimos B bytes
            R.Inicio = Math.Max(0, Total - B)
            R.Fim = Total - 1
        Else
            R.Inicio = A
            R.Fim = If(TemB, Math.Min(B, Total - 1), Total - 1)
        End If
        If Total = 0 OrElse R.Inicio >= Total OrElse R.Fim < R.Inicio Then R.Valido = False : Return R
        If R.Tamanho > PedacoMaximo Then R.Fim = R.Inicio + PedacoMaximo - 1
        Return R
    End Function

    Public Function TipoConteudo(Caminho As String) As String
        Select Case Path.GetExtension(Caminho).ToLowerInvariant()
            Case ".mp4", ".m4v" : Return "video/mp4"
            Case ".mov" : Return "video/quicktime"
            Case ".webm" : Return "video/webm"
            Case ".ogv" : Return "video/ogg"
            Case ".mp3" : Return "audio/mpeg"
            Case ".m4a", ".aac" : Return "audio/mp4"
            Case ".wav" : Return "audio/wav"
            Case ".ogg", ".oga", ".opus" : Return "audio/ogg"
            Case ".flac" : Return "audio/flac"
            Case ".jpg", ".jpeg" : Return "image/jpeg"
            Case ".png" : Return "image/png"
            Case ".gif" : Return "image/gif"
            Case ".bmp" : Return "image/bmp"
            Case ".webp" : Return "image/webp"
            Case Else : Return "application/octet-stream"
        End Select
    End Function

    'Lê só uma parte de outro fluxo (o pedaço pedido do arquivo)
    Public Class FluxoParcial
        Inherits Stream
        Private ReadOnly Base As Stream
        Private ReadOnly Inicio As Long
        Private ReadOnly Comprimento As Long
        Private Pos As Long

        Public Sub New(Base As Stream, Inicio As Long, Comprimento As Long)
            Me.Base = Base
            Me.Inicio = Inicio
            Me.Comprimento = Comprimento
            Base.Seek(Inicio, SeekOrigin.Begin)
        End Sub

        Public Overrides Function Read(Buffer() As Byte, Offset As Integer, Count As Integer) As Integer
            Dim Resta As Long = Comprimento - Pos
            If Resta <= 0 Then Return 0
            Dim N As Integer = Base.Read(Buffer, Offset, CInt(Math.Min(Count, Resta)))
            Pos += N
            Return N
        End Function

        Public Overrides ReadOnly Property CanRead As Boolean = True
        Public Overrides ReadOnly Property CanSeek As Boolean = True
        Public Overrides ReadOnly Property CanWrite As Boolean = False
        Public Overrides ReadOnly Property Length As Long
            Get
                Return Comprimento
            End Get
        End Property
        Public Overrides Property Position As Long
            Get
                Return Pos
            End Get
            Set(Valor As Long)
                Seek(Valor, SeekOrigin.Begin)
            End Set
        End Property
        Public Overrides Function Seek(Deslocamento As Long, Origem As SeekOrigin) As Long
            Dim Novo As Long = If(Origem = SeekOrigin.Begin, Deslocamento, If(Origem = SeekOrigin.Current, Pos + Deslocamento, Comprimento + Deslocamento))
            Pos = Math.Max(0, Math.Min(Comprimento, Novo))
            Base.Seek(Inicio + Pos, SeekOrigin.Begin)
            Return Pos
        End Function
        Public Overrides Sub Flush()
        End Sub
        Public Overrides Sub SetLength(Valor As Long)
            Throw New NotSupportedException()
        End Sub
        Public Overrides Sub Write(Buffer() As Byte, Offset As Integer, Count As Integer)
            Throw New NotSupportedException()
        End Sub
        Protected Overrides Sub Dispose(Liberando As Boolean)
            If Liberando Then Base.Dispose()
            MyBase.Dispose(Liberando)
        End Sub
    End Class

End Module
