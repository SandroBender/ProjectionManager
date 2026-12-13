Imports System.Runtime.InteropServices

'Posiciona a janela de projeção em pixels reais do monitor.
'O programa não declara suporte a escala (DPI), então o Windows "finge" os tamanhos dos monitores conforme a
'escala do monitor principal (125%, 150%...). Se o projetor usa outra escala, a janela ficava menor (ou maior)
'que o telão. Aqui só a janela de projeção é criada "ciente da escala de cada monitor" (Windows 10 1607 ou mais
'novo); as demais telas continuam como sempre. Em Windows mais antigos fica o comportamento anterior.
Public Module TelaProjecao

    Private ReadOnly ContextoPorMonitorV2 As New IntPtr(-4) 'DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2
    Private ReadOnly ContextoPorMonitor As New IntPtr(-3)   'DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE

    <DllImport("user32.dll")>
    Private Function SetThreadDpiAwarenessContext(Contexto As IntPtr) As IntPtr
    End Function

    <StructLayout(LayoutKind.Sequential)>
    Private Structure RECT
        Public Left, Top, Right, Bottom As Integer
    End Structure

    <StructLayout(LayoutKind.Sequential, CharSet:=CharSet.Unicode)>
    Private Structure MONITORINFOEX
        Public cbSize As Integer
        Public rcMonitor As RECT
        Public rcWork As RECT
        Public dwFlags As Integer
        <MarshalAs(UnmanagedType.ByValTStr, SizeConst:=32)> Public szDevice As String
    End Structure

    Private Delegate Function MonitorEnumProc(hMonitor As IntPtr, hdc As IntPtr, ByRef lprcMonitor As RECT, dwData As IntPtr) As Boolean

    <DllImport("user32.dll")>
    Private Function EnumDisplayMonitors(hdc As IntPtr, lprcClip As IntPtr, lpfnEnum As MonitorEnumProc, dwData As IntPtr) As Boolean
    End Function

    <DllImport("user32.dll", CharSet:=CharSet.Unicode)>
    Private Function GetMonitorInfo(hMonitor As IntPtr, ByRef lpmi As MONITORINFOEX) As Boolean
    End Function

    <DllImport("shcore.dll")>
    Private Function GetDpiForMonitor(hMonitor As IntPtr, dpiType As Integer, ByRef dpiX As UInteger, ByRef dpiY As UInteger) As Integer
    End Function

    'Executa a ação com o "modo por monitor" ligado só nesta linha de execução (depois volta ao normal).
    'Devolve False se o Windows não tiver esse recurso (aí a ação não é executada).
    Private Function NoModoPorMonitor(Acao As Action) As Boolean
        Dim Anterior As IntPtr
        Try
            Anterior = SetThreadDpiAwarenessContext(ContextoPorMonitorV2)
            If Anterior = IntPtr.Zero Then Anterior = SetThreadDpiAwarenessContext(ContextoPorMonitor)
        Catch ex As EntryPointNotFoundException
            Return False
        End Try
        If Anterior = IntPtr.Zero Then Return False
        Try
            Acao()
        Finally
            SetThreadDpiAwarenessContext(Anterior)
        End Try
        Return True
    End Function

    Private Function IndiceMonitor() As Integer
        Dim IM As Integer
        Try
            IM = CInt(Mid(FormPrincipal.ComboMonitor.Text, 1, 1))
        Catch
            IM = 0
        End Try
        If IM < 0 OrElse IM >= Screen.AllScreens.Length Then IM = 0
        Return IM
    End Function

    'Retângulo do monitor em pixels reais e a escala dele (1 = 100%, 1,5 = 150%). Nothing se não conseguir.
    Private Function MonitorReal(NomeDispositivo As String, ByRef Escala As Double) As Rectangle?
        Dim Achado As Rectangle? = Nothing, EscalaAchada As Double = 1
        Dim Buscar As MonitorEnumProc =
            Function(hMon As IntPtr, hdc As IntPtr, ByRef r As RECT, d As IntPtr) As Boolean
                Dim Info As New MONITORINFOEX With {.cbSize = Marshal.SizeOf(GetType(MONITORINFOEX))}
                If GetMonitorInfo(hMon, Info) AndAlso String.Equals(Info.szDevice, NomeDispositivo, StringComparison.OrdinalIgnoreCase) Then
                    Achado = Rectangle.FromLTRB(Info.rcMonitor.Left, Info.rcMonitor.Top, Info.rcMonitor.Right, Info.rcMonitor.Bottom)
                    Try
                        Dim Dx, Dy As UInteger
                        If GetDpiForMonitor(hMon, 0, Dx, Dy) = 0 AndAlso Dx > 0 Then EscalaAchada = Dx / 96.0
                    Catch
                    End Try
                    Return False 'achou: para a busca
                End If
                Return True
            End Function
        If Not NoModoPorMonitor(Sub() EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, Buscar, IntPtr.Zero)) Then Return Nothing
        GC.KeepAlive(Buscar)
        Escala = EscalaAchada
        Return Achado
    End Function

    'Abre a janela de projeção ocupando o monitor escolhido inteiro
    Public Sub AbrirProjecao()
        Dim Tela As Screen = Screen.AllScreens(IndiceMonitor())
        Dim Escala As Double
        Dim Real As Rectangle? = MonitorReal(Tela.DeviceName, Escala)
        FormApresentar.StartPosition = FormStartPosition.Manual
        If Real.HasValue AndAlso NoModoPorMonitor(Sub()
                                                      FormApresentar.Bounds = Real.Value
                                                      FormApresentar.Show()
                                                  End Sub) Then Exit Sub
        FormApresentar.Bounds = Tela.Bounds 'Windows antigo: como era antes
        FormApresentar.Show()
    End Sub

    '---- Navegador dentro da janela de projeção ----
    'O WebView2 cria suas janelas internas só quando termina de iniciar (de forma assíncrona). O Windows não deixa
    'criar essas janelas no modo antigo dentro de uma janela "por monitor" (erro 0x8007139F). Por isso, enquanto um
    'navegador do telão inicia, esta linha de execução fica no modo por monitor (contador para inícios simultâneos).
    Private Iniciando As Integer
    Private ContextoAntes As IntPtr

    Public Sub EntrarModoProjecao()
        Iniciando += 1
        If Iniciando > 1 Then Exit Sub
        Try
            ContextoAntes = SetThreadDpiAwarenessContext(ContextoPorMonitorV2)
            If ContextoAntes = IntPtr.Zero Then ContextoAntes = SetThreadDpiAwarenessContext(ContextoPorMonitor)
        Catch ex As EntryPointNotFoundException
            ContextoAntes = IntPtr.Zero
        End Try
    End Sub

    Public Sub SairModoProjecao()
        If Iniciando = 0 Then Exit Sub
        Iniciando -= 1
        If Iniciando > 0 OrElse ContextoAntes = IntPtr.Zero Then Exit Sub
        SetThreadDpiAwarenessContext(ContextoAntes)
        ContextoAntes = IntPtr.Zero
    End Sub

    'Cria controles da janela de projeção (ex.: navegador da Internet) no mesmo modo da janela
    Public Sub CriarNaProjecao(Acao As Action)
        If Not NoModoPorMonitor(Acao) Then Acao()
    End Sub

    'Tamanho da página no telão (pixels reais divididos pela escala do projetor): a prévia desenha nesse tamanho
    Public Function TamanhoPaginaProjecao() As Size
        Try
            Dim Tela As Screen = Screen.AllScreens(IndiceMonitor())
            Dim Escala As Double
            Dim Real As Rectangle? = MonitorReal(Tela.DeviceName, Escala)
            If Real.HasValue AndAlso Escala > 0 Then Return New Size(CInt(Real.Value.Width / Escala), CInt(Real.Value.Height / Escala))
            Return Tela.Bounds.Size
        Catch
            Return New Size(1920, 1080)
        End Try
    End Function

End Module
