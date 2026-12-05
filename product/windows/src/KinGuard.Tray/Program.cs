namespace KinGuard.Tray;

internal static class Program
{
    /// <summary>
    /// Per-user tray app. Started at logon for every user (HKLM Run key, set by install.ps1) and relaunched into child
    /// sessions by the service if it is not running. One instance per session.
    /// </summary>
    [STAThread]
    private static void Main()
    {
        using var mutex = new Mutex(initiallyOwned: true, @"Local\KinGuard.Tray", out var created);
        if (!created) return;
        ApplicationConfiguration.Initialize();
        Application.Run(new TrayApp());
    }
}
