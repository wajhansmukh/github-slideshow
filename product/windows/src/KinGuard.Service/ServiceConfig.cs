using System.Runtime.Versioning;
using KinGuard.Core.Time;
using Microsoft.Win32;

namespace KinGuard.Service;

/// <summary>
/// Device-local configuration, written by install.ps1 to HKLM\SOFTWARE\KinGuard (admin-only writable).
/// Nothing here is a secret; the device token lives in a DPAPI blob (see <see cref="DpapiTokenStore"/>).
/// </summary>
[SupportedOSPlatform("windows")]
public sealed record ServiceConfig
{
    public const string RegistryKey = @"SOFTWARE\KinGuard";
    public const string ServiceName = "KinGuard";
    public const string WatchdogServiceName = "KinGuardWatchdog";

    /// <summary>Backend base URL, e.g. https://kinguard.example.org/</summary>
    public Uri ServerUrl { get; init; } = new("http://localhost:3000/");

    /// <summary>Windows user names (DOMAIN\user, .\user or user) of the child accounts. Only their sessions are restricted.</summary>
    public IReadOnlyList<string> ChildAccounts { get; init; } = Array.Empty<string>();

    public string DefaultTimeZone { get; init; } = TimeZones.LaunchDefault;

    /// <summary>"disconnect" (default — lock screen, apps keep running) or "logoff" (closes apps; unsaved work is lost).</summary>
    public string LockAction { get; init; } = "disconnect";

    /// <summary>Seconds between "your time is up" notice and the session lock (schedule/budget only; lock_now is immediate).</summary>
    public int LockGraceSeconds { get; init; } = 60;

    /// <summary>Fallback upstream resolvers if the adapters had none we could record. Defaults: Cloudflare for Families (malware + adult).</summary>
    public IReadOnlyList<string> FallbackDns { get; init; } = new[] { "1.1.1.3", "1.0.0.3" };

    public bool EnableDnsFilter { get; init; } = true;
    public bool BlockUnmanagedBrowsers { get; init; } = true;
    public bool BlockVpnClients { get; init; } = true;
    public bool BlockBrowserExtensions { get; init; } = true;

    /// <summary>Set by uninstall.ps1 (admin) right before stopping the service, so the stop is not reported as tampering.</summary>
    public DateTimeOffset? MaintenanceUntil { get; init; }

    public string DataDirectory { get; init; } =
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "KinGuard");

    public string TrayExePath { get; init; } = Path.Combine(AppContext.BaseDirectory, "KinGuard.Tray.exe");

    public bool IsMaintenanceWindow => MaintenanceUntil is { } m && m > DateTimeOffset.UtcNow;

    public static ServiceConfig Load()
    {
        using var key = Registry.LocalMachine.OpenSubKey(RegistryKey);
        if (key is null) return new ServiceConfig();
        string? S(string n) => key.GetValue(n) as string;
        bool B(string n, bool d) => key.GetValue(n) is int i ? i != 0 : d;
        var cfg = new ServiceConfig();
        return cfg with
        {
            ServerUrl = Uri.TryCreate(S("ServerUrl"), UriKind.Absolute, out var u) ? u : cfg.ServerUrl,
            ChildAccounts = key.GetValue("ChildAccounts") as string[] ?? cfg.ChildAccounts,
            DefaultTimeZone = S("DefaultTimeZone") ?? cfg.DefaultTimeZone,
            LockAction = S("LockAction") ?? cfg.LockAction,
            LockGraceSeconds = key.GetValue("LockGraceSeconds") is int g ? Math.Clamp(g, 0, 600) : cfg.LockGraceSeconds,
            FallbackDns = key.GetValue("FallbackDns") as string[] ?? cfg.FallbackDns,
            EnableDnsFilter = B("EnableDnsFilter", cfg.EnableDnsFilter),
            BlockUnmanagedBrowsers = B("BlockUnmanagedBrowsers", cfg.BlockUnmanagedBrowsers),
            BlockVpnClients = B("BlockVpnClients", cfg.BlockVpnClients),
            BlockBrowserExtensions = B("BlockBrowserExtensions", cfg.BlockBrowserExtensions),
            MaintenanceUntil = DateTimeOffset.TryParse(S("MaintenanceUntil"), out var m) ? m : null,
        };
    }

    /// <summary>Child account match, case-insensitive, with or without domain/computer prefix.</summary>
    public bool IsChildAccount(string? domain, string? user)
    {
        if (string.IsNullOrEmpty(user)) return false;
        foreach (var entry in ChildAccounts)
        {
            var e = entry.Trim();
            var slash = e.IndexOf('\\');
            var eDomain = slash >= 0 ? e[..slash] : null;
            var eUser = slash >= 0 ? e[(slash + 1)..] : e;
            if (!eUser.Equals(user, StringComparison.OrdinalIgnoreCase)) continue;
            if (eDomain is null or "." || eDomain.Equals(domain, StringComparison.OrdinalIgnoreCase)) return true;
        }
        return false;
    }
}
