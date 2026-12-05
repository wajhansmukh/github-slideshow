using System.Diagnostics;
using System.Runtime.InteropServices;
using KinGuard.Core.Ipc;

namespace KinGuard.Tray;

/// <summary>
/// Every 15 s: which app is in the foreground (exe name only — no window titles, no URLs, no keystrokes) and how long
/// since the last input (so idle time doesn't eat the budget). This is the only "monitoring" the tray does.
/// GetLastInputInfo reports the time of the last input event, never its content.
/// </summary>
internal sealed class ForegroundSampler : IDisposable
{
    private readonly PipeClient _pipe;
    private readonly System.Threading.Timer _timer;

    public ForegroundSampler(PipeClient pipe)
    {
        _pipe = pipe;
        _timer = new System.Threading.Timer(_ => Sample(), null, TimeSpan.FromSeconds(2), TimeSpan.FromSeconds(15));
    }

    private void Sample()
    {
        try
        {
            string? exe = null;
            var hwnd = GetForegroundWindow();
            if (hwnd != IntPtr.Zero && GetWindowThreadProcessId(hwnd, out var pid) != 0 && pid != 0)
            {
                try
                {
                    using var p = Process.GetProcessById((int)pid);
                    exe = p.ProcessName + ".exe";
                }
                catch (ArgumentException) { }
            }
            _pipe.Send(IpcTypes.Foreground, new ForegroundMessage(exe, IdleSeconds(), Locked: hwnd == IntPtr.Zero));
        }
        catch { /* sampling must never crash the tray */ }
    }

    private static int IdleSeconds()
    {
        var info = new LASTINPUTINFO { cbSize = (uint)Marshal.SizeOf<LASTINPUTINFO>() };
        if (!GetLastInputInfo(ref info)) return 0;
        var idleMs = unchecked((uint)Environment.TickCount - info.dwTime);
        return (int)(idleMs / 1000);
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }

    [DllImport("user32.dll")] private static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);

    public void Dispose() => _timer.Dispose();
}
