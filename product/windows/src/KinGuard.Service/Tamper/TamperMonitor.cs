using System.Diagnostics;
using System.Runtime.Versioning;
using System.Security.Principal;
using KinGuard.Core.Agent;
using KinGuard.Core.Contract;
using KinGuard.Core.Time;
using KinGuard.Core.Web;
using KinGuard.Service.Enforcement;
using KinGuard.Service.Native;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Win32;

namespace KinGuard.Service.Tamper;

/// <summary>
/// Safe Mode detection. The installer registers the service under SafeBoot\Minimal and SafeBoot\Network so it also
/// starts in Safe Mode; there, child sessions are locked outright (see SessionEnforcer) and a safe_mode tamper event is
/// queued (sent immediately in "Safe Mode with Networking", otherwise at the next normal boot).
/// We also watch the BCD for a pending "safeboot" flag (set via msconfig/bcdedit, admin only) to warn before the reboot.
/// </summary>
[SupportedOSPlatform("windows")]
public sealed class SafeModeGuard
{
    public bool InSafeMode { get; } = Win32.GetSystemMetrics(Win32.SM_CLEANBOOT) != 0;
    public string Mode => Win32.GetSystemMetrics(Win32.SM_CLEANBOOT) switch { 1 => "minimal", 2 => "network", _ => "normal" };

    /// <summary>True when the next boot is configured as Safe Mode (bcdedit /set {current} safeboot …).</summary>
    public static bool SafeBootPending()
    {
        try
        {
            using var p = Process.Start(new ProcessStartInfo("bcdedit.exe", "/enum {current}")
            {
                CreateNoWindow = true, UseShellExecute = false, RedirectStandardOutput = true,
            });
            if (p is null) return false;
            var output = p.StandardOutput.ReadToEnd();
            p.WaitForExit(5000);
            // bcdedit output is localized, but element names like "safeboot" are not.
            return output.Split('\n').Any(l => l.TrimStart().StartsWith("safeboot", StringComparison.OrdinalIgnoreCase));
        }
        catch { return false; }
    }
}

/// <summary>
/// Periodic and event-driven tamper checks:
///  - clock changes (SystemEvents.TimeChanged + ClockGuard drift vs. server time) → clock_changed;
///  - Safe Mode now / pending → safe_mode;
///  - a child account in the local Administrators group (SID S-1-5-32-544, so it works on Arabic/localized Windows)
///    → permission_revoked "child account is an administrator" (contract has no dedicated kind; see CONTRACT-NOTES.md);
///  - VPN adapters up → vpn_detected;
///  - tamper events written by the watchdog while this service was down → ingested.
/// </summary>
[SupportedOSPlatform("windows")]
public sealed class TamperMonitor : BackgroundService
{
    private readonly AgentCore _core;
    private readonly ClockGuard _clock;
    private readonly ServiceConfig _config;
    private readonly SafeModeGuard _safeMode;
    private readonly ILogger<TamperMonitor> _log;
    private readonly HashSet<string> _reportedVpn = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, DateTimeOffset> _adminReported = new(StringComparer.OrdinalIgnoreCase);
    private bool _safeBootPendingReported;

    public TamperMonitor(AgentCore core, ClockGuard clock, ServiceConfig config, SafeModeGuard safeMode, ILogger<TamperMonitor> log)
    {
        _core = core;
        _clock = clock;
        _config = config;
        _safeMode = safeMode;
        _log = log;
    }

    public static string SafeModeMarker(ServiceConfig c) => Path.Combine(c.DataDirectory, "booted-safe-mode.marker");
    public static string WatchdogDropFile(ServiceConfig c) => Path.Combine(c.DataDirectory, "watchdog-tamper.log");

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        try { SystemEvents.TimeChanged += OnTimeChanged; }
        catch (Exception e) { _log.LogWarning(e, "SystemEvents unavailable; relying on periodic clock checks"); }

        StartupChecks();
        var lastAdminCheck = DateTimeOffset.MinValue;
        var lastBcdCheck = DateTimeOffset.MinValue;
        while (!ct.IsCancellationRequested)
        {
            var now = DateTimeOffset.UtcNow;
            try
            {
                CheckVpnAdapters();
                if (now - lastAdminCheck > TimeSpan.FromMinutes(15)) { CheckChildAdmins(); lastAdminCheck = now; }
                if (now - lastBcdCheck > TimeSpan.FromMinutes(10)) { CheckSafeBootPending(); lastBcdCheck = now; }
            }
            catch (Exception e) { _log.LogError(e, "tamper checks"); }
            try { await Task.Delay(TimeSpan.FromSeconds(30), ct); } catch (OperationCanceledException) { break; }
        }
        try { SystemEvents.TimeChanged -= OnTimeChanged; } catch { }
    }

    private void StartupChecks()
    {
        var marker = SafeModeMarker(_config);
        if (_safeMode.InSafeMode)
        {
            _core.RecordTamper(TamperKinds.SafeMode, $"booted into Safe Mode ({_safeMode.Mode}); child sessions are locked");
            File.WriteAllText(marker, DateTimeOffset.UtcNow.ToString("o"));
        }
        else if (File.Exists(marker))
        {
            _core.RecordTamper(TamperKinds.SafeMode, "computer was started in Safe Mode since the last normal boot (at " + File.ReadAllText(marker).Trim() + ")");
            File.Delete(marker);
        }

        var drop = WatchdogDropFile(_config);
        if (File.Exists(drop))
        {
            foreach (var line in File.ReadAllLines(drop).Where(l => l.Length > 0).TakeLast(20))
                _core.RecordTamper(TamperKinds.AgentStopped, line);
            File.Delete(drop);
        }
        CheckChildAdmins();
    }

    private void OnTimeChanged(object? sender, EventArgs e)
    {
        if (_clock.Check() is { } a) _core.RecordTamper(TamperKinds.ClockChanged, a.Detail);
    }

    private void CheckVpnAdapters()
    {
        var active = VpnAdapterDetector.ActiveVpnAdapters(VpnAdapterDetector.CurrentAdapters()).Select(a => a.Description).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var d in active.Where(d => _reportedVpn.Add(d)))
            _core.RecordTamper(TamperKinds.VpnDetected, $"VPN network adapter active: {d}");
        _reportedVpn.IntersectWith(active); // report again if it goes away and comes back
    }

    private void CheckChildAdmins()
    {
        string adminGroup;
        try
        {
            adminGroup = new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null).Translate(typeof(NTAccount)).Value;
            var slash = adminGroup.IndexOf('\\');
            if (slash >= 0) adminGroup = adminGroup[(slash + 1)..]; // "BUILTIN\Administrators" / "BUILTIN\المسؤولون"
        }
        catch (Exception e) { _log.LogWarning(e, "cannot resolve Administrators group"); return; }

        foreach (var account in _config.ChildAccounts)
        {
            var user = account.Contains('\\') ? account[(account.IndexOf('\\') + 1)..] : account;
            try
            {
                if (!Win32.LocalGroupsOf(user).Contains(adminGroup, StringComparer.OrdinalIgnoreCase)) continue;
                if (_adminReported.TryGetValue(user, out var last) && DateTimeOffset.UtcNow - last < TimeSpan.FromHours(24)) continue;
                _adminReported[user] = DateTimeOffset.UtcNow;
                _core.RecordTamper(TamperKinds.PermissionRevoked,
                    $"child account '{user}' is a local administrator — it can disable KinGuard. Make it a standard user.");
            }
            catch (Exception e) { _log.LogDebug(e, "group lookup for {User}", user); }
        }
    }

    private void CheckSafeBootPending()
    {
        var pending = SafeModeGuard.SafeBootPending();
        if (pending && !_safeBootPendingReported)
            _core.RecordTamper(TamperKinds.SafeMode, "next restart is configured to boot into Safe Mode (bcdedit/msconfig)");
        _safeBootPendingReported = pending;
    }
}
