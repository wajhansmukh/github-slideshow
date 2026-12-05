namespace KinGuard.Core.Policies;

/// <summary>
/// Normalisation of Windows app identifiers. Contract AppRule.appId is an exe name on Windows;
/// we compare case-insensitively on the file name with and without the ".exe" suffix, so
/// "Fortnite", "fortnite.exe" and "C:\Games\FortniteClient-Win64-Shipping.exe" style paths are handled.
/// </summary>
public static class AppIds
{
    public static string Normalize(string? appIdOrPath)
    {
        if (string.IsNullOrWhiteSpace(appIdOrPath)) return "";
        var s = appIdOrPath.Trim().Trim('"');
        var slash = Math.Max(s.LastIndexOf('\\'), s.LastIndexOf('/'));
        if (slash >= 0) s = s[(slash + 1)..];
        s = s.ToLowerInvariant();
        if (s.EndsWith(".exe", StringComparison.Ordinal)) s = s[..^4];
        return s;
    }

    /// <summary>Canonical display/report form: "name.exe".</summary>
    public static string ToExeName(string? appIdOrPath)
    {
        var n = Normalize(appIdOrPath);
        return n.Length == 0 ? "" : n + ".exe";
    }

    public static bool Equal(string? a, string? b) => Normalize(a) == Normalize(b) && Normalize(a).Length > 0;

    /// <summary>
    /// Processes that must never be blocked or terminated, whatever the policy says, because
    /// doing so would break the Windows shell/login or remove the child's visible KinGuard UI.
    /// Stored normalised (no ".exe").
    /// </summary>
    public static readonly IReadOnlySet<string> SystemCritical = new HashSet<string>(StringComparer.Ordinal)
    {
        "system", "idle", "registry", "smss", "csrss", "wininit", "winlogon", "services", "lsass", "svchost",
        "dwm", "explorer", "sihost", "ctfmon", "fontdrvhost", "logonui", "lockapp", "userinit", "taskhostw",
        "runtimebroker", "applicationframehost", "shellexperiencehost", "startmenuexperiencehost", "searchhost",
        "searchapp", "searchui", "textinputhost", "conhost", "dllhost", "audiodg", "securityhealthsystray",
        "securityhealthservice", "smartscreen", "systemsettings", "consent", "werfault", "wudfhost", "spoolsv",
        "kinguard.service", "kinguard.tray", "kinguard.watchdog", "backgroundtaskhost", "msedgewebview2", "widgets", "widgetservice",
        "phoneexperiencehost", "useroobebroker", "credentialuibroker", "pickerhost", "filecoauth",
    };

    public static bool IsSystemCritical(string? appIdOrPath) => SystemCritical.Contains(Normalize(appIdOrPath));
}
