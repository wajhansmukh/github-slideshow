using System.Runtime.Versioning;
using System.ServiceProcess;
using KinGuard.Core.Contract;
using KinGuard.Service.Enforcement;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Hosting.WindowsServices;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace KinGuard.Service.Hosting;

/// <summary>
/// Service lifetime that (1) receives WTS session-change notifications so a child logging back in during a lock is
/// re-locked within milliseconds, and (2) treats any SCM stop outside a maintenance window as tampering.
/// A system shutdown is not tampering.
/// </summary>
[SupportedOSPlatform("windows")]
public sealed class KinGuardServiceLifetime : WindowsServiceLifetime
{
    private readonly ILogger _log;

    public KinGuardServiceLifetime(IHostEnvironment env, IHostApplicationLifetime app, ILoggerFactory loggerFactory,
        IOptions<HostOptions> hostOptions, IOptions<WindowsServiceLifetimeOptions> serviceOptions)
        : base(env, app, loggerFactory, hostOptions, serviceOptions)
    {
        _log = loggerFactory.CreateLogger("KinGuard.Lifetime");
        CanHandleSessionChangeEvent = true;
        CanShutdown = true;
        CanPauseAndContinue = false; // no "pause" loophole
    }

    public static SessionEnforcer? Enforcer { get; set; }
    private bool _shuttingDown;

    protected override void OnSessionChange(SessionChangeDescription change)
    {
        if (change.Reason is SessionChangeReason.SessionLogon or SessionChangeReason.SessionUnlock
            or SessionChangeReason.ConsoleConnect or SessionChangeReason.RemoteConnect)
            Enforcer?.Wake();
        base.OnSessionChange(change);
    }

    protected override void OnShutdown()
    {
        _shuttingDown = true;
        base.OnShutdown();
    }

    protected override void OnStop()
    {
        if (!_shuttingDown && !ServiceConfig.Load().IsMaintenanceWindow)
        {
            _log.LogWarning("service stop requested outside maintenance window");
            Program.Core?.RecordTamper(TamperKinds.AgentStopped, "KinGuard service was stopped (requires administrator rights)");
        }
        base.OnStop(); // hosted services then stop; AgentWorker makes a last 3 s attempt to upload the event
    }
}
