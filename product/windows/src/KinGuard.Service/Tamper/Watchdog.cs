using System.Runtime.Versioning;
using System.ServiceProcess;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace KinGuard.Service.Tamper;

/// <summary>
/// Mutual watchdog. The same exe runs as two services:
///   KinGuard          (main agent)   — watches KinGuardWatchdog
///   KinGuardWatchdog  (--watchdog)   — watches KinGuard
/// If the other one is stopped outside a maintenance window it is restarted and the event is recorded. The watchdog
/// can't use the event queue (only the main service owns it), so it appends to a drop file in the ACL-protected data
/// directory that the main service turns into agent_stopped tamper events on start.
///
/// Both services are additionally protected by: SCM DACL allowing stop/config only to SYSTEM and Administrators,
/// failure actions "restart after 5 s" (x3, reset 1 day), start type Automatic, and SafeBoot registration (install.ps1).
/// </summary>
[SupportedOSPlatform("windows")]
public sealed class Watchdog : BackgroundService
{
    private readonly string _watched;
    private readonly ServiceConfig _config;
    private readonly ILogger<Watchdog> _log;
    private readonly bool _isWatchdogProcess;
    private bool _missingReported;

    public Watchdog(ServiceConfig config, ILogger<Watchdog> log, bool isWatchdogProcess)
    {
        _config = config;
        _log = log;
        _isWatchdogProcess = isWatchdogProcess;
        _watched = isWatchdogProcess ? ServiceConfig.ServiceName : ServiceConfig.WatchdogServiceName;
    }

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        await Task.Delay(TimeSpan.FromSeconds(20), ct).ContinueWith(_ => { }); // let both start at boot
        while (!ct.IsCancellationRequested)
        {
            try { Check(); } catch (Exception e) { _log.LogDebug(e, "watchdog check"); }
            try { await Task.Delay(TimeSpan.FromSeconds(10), ct); } catch (OperationCanceledException) { break; }
        }
    }

    private void Check()
    {
        if (ServiceConfig.Load().IsMaintenanceWindow) return; // re-read: uninstall/release set MaintenanceUntil before stopping
        using var sc = new ServiceController(_watched);
        ServiceControllerStatus status;
        try { status = sc.Status; }
        catch (InvalidOperationException)
        {
            // Service deleted. Only an admin can do that; record it (the main service will report it).
            if (!_missingReported) Record($"service '{_watched}' is missing (deleted?)");
            _missingReported = true;
            return;
        }
        if (status is ServiceControllerStatus.Running or ServiceControllerStatus.StartPending) return;

        Record($"service '{_watched}' was found {status} at {DateTimeOffset.UtcNow:o}; restarting");
        try { sc.Start(); } catch (Exception e) { _log.LogWarning(e, "could not restart {Service}", _watched); }
    }

    private void Record(string line)
    {
        _log.LogWarning("{Line}", line);
        if (_isWatchdogProcess)
            File.AppendAllText(TamperMonitor.WatchdogDropFile(_config), line + Environment.NewLine);
        else
            Program.Core?.RecordTamper(Core.Contract.TamperKinds.AgentStopped, line);
    }
}
