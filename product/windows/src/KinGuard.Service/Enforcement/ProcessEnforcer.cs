using System.Collections.Concurrent;
using System.Diagnostics;
using System.Management;
using System.Runtime.Versioning;
using KinGuard.Core.Agent;
using KinGuard.Core.Contract;
using KinGuard.Core.Ipc;
using KinGuard.Core.Localization;
using KinGuard.Core.Policies;
using KinGuard.Service.Ipc;
using KinGuard.Service.Native;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace KinGuard.Service.Enforcement;

/// <summary>
/// Enforces app rules in child sessions.
///  - Real time: WMI <c>Win32_ProcessStartTrace</c> (kernel process-start events, requires SYSTEM) → evaluate → terminate.
///  - Sweep every 10 s: catches processes that started before the service, events WMI dropped, and apps that hit their
///    daily limit or entered an allow-list-only window while already running.
/// Terminating after start has a ~0.1–1 s window. True pre-execution blocking needs a kernel driver
/// (PsSetCreateProcessNotifyRoutineEx) or WDAC/AppLocker policy — both phase 2 (see README).
/// </summary>
[SupportedOSPlatform("windows")]
public sealed class ProcessEnforcer : BackgroundService
{
    private readonly AgentCore _core;
    private readonly SessionManager _sessions;
    private readonly IpcServer _ipc;
    private readonly ILogger<ProcessEnforcer> _log;
    private readonly ConcurrentDictionary<string, DateTimeOffset> _vpnReported = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<string, DateTimeOffset> _notified = new(StringComparer.OrdinalIgnoreCase);
    private ManagementEventWatcher? _watcher;
    private readonly ConcurrentDictionary<string, byte> _seenNewApps = new(StringComparer.OrdinalIgnoreCase);

    private static string? FileDescription(string path)
    {
        try { return File.Exists(path) ? FileVersionInfo.GetVersionInfo(path).FileDescription : null; }
        catch { return null; }
    }

    public ProcessEnforcer(AgentCore core, SessionManager sessions, IpcServer ipc, ILogger<ProcessEnforcer> log)
    {
        _core = core;
        _sessions = sessions;
        _ipc = ipc;
        _log = log;
        _core.EnforcementChanged += () => Task.Run(Sweep);
    }

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        StartWatcher();
        while (!ct.IsCancellationRequested)
        {
            try { Sweep(); } catch (Exception e) { _log.LogError(e, "sweep failed"); }
            try { await Task.Delay(TimeSpan.FromSeconds(10), ct); } catch (OperationCanceledException) { break; }
        }
        _watcher?.Stop();
        _watcher?.Dispose();
    }

    private void StartWatcher()
    {
        try
        {
            _watcher = new ManagementEventWatcher(new WqlEventQuery("SELECT ProcessID, ProcessName, SessionID FROM Win32_ProcessStartTrace"));
            _watcher.EventArrived += (_, e) =>
            {
                try
                {
                    var pid = Convert.ToInt32(e.NewEvent["ProcessID"]);
                    var session = Convert.ToInt32(e.NewEvent["SessionID"]);
                    var name = e.NewEvent["ProcessName"] as string ?? "";
                    Inspect(pid, session, name);
                }
                catch (Exception ex) { _log.LogDebug(ex, "process start event"); }
            };
            _watcher.Start();
        }
        catch (ManagementException e)
        {
            // Falls back to sweeping only (slower, still enforced).
            _log.LogError(e, "WMI process trace unavailable; relying on periodic sweep");
        }
    }

    private void Sweep()
    {
        var childSessions = _sessions.Sessions().Where(s => s.IsChild).Select(s => s.SessionId).ToHashSet();
        if (childSessions.Count == 0) return;
        foreach (var p in Process.GetProcesses())
        {
            using (p)
            {
                try
                {
                    if (childSessions.Contains(p.SessionId)) Inspect(p.Id, p.SessionId, p.ProcessName + ".exe");
                }
                catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { }
            }
        }
    }

    private void Inspect(int pid, int sessionId, string name)
    {
        if (_core.Released || sessionId == 0 || !_sessions.IsChildSession(sessionId)) return;
        var path = Win32.ProcessImagePath(pid) ?? name;
        var decision = _core.EvaluateApp(path);
        // DeviceLocked processes are left to the session lock (disconnect keeps apps alive so no work is lost).
        if (decision.Allowed || decision.Verdict == AppVerdict.DeviceLocked) return;

        Kill(pid, path);

        // v1.4 wildcard: first sighting of an unapproved app → app_installed so the parent can approve it in the app.
        if (decision.Detail == "wildcard" && _seenNewApps.TryAdd(decision.AppId, 0))
            _core.RecordAppInstalled(decision.AppId, FileDescription(path) ?? decision.AppId);

        if (decision.Verdict == AppVerdict.VpnOrProxyClient)
        {
            var now = DateTimeOffset.UtcNow;
            if (!_vpnReported.TryGetValue(decision.AppId, out var last) || now - last > TimeSpan.FromHours(1))
            {
                _vpnReported[decision.AppId] = now;
                _core.RecordTamper(TamperKinds.VpnDetected, $"blocked VPN/proxy client {decision.AppId}");
            }
        }
        Notify(sessionId, decision);
    }

    private void Kill(int pid, string path)
    {
        try
        {
            using var p = Process.GetProcessById(pid);
            p.Kill(entireProcessTree: true);
            _log.LogInformation("terminated {Path} (pid {Pid})", path, pid);
        }
        catch (Exception e) when (e is ArgumentException or InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            _log.LogDebug("could not terminate {Pid}: {Message}", pid, e.Message);
        }
    }

    private void Notify(int sessionId, AppDecision d)
    {
        // Don't flood the child with a dialog per relaunch attempt.
        var key = $"{sessionId}|{d.AppId}";
        var now = DateTimeOffset.UtcNow;
        if (_notified.TryGetValue(key, out var last) && now - last < TimeSpan.FromSeconds(30)) return;
        _notified[key] = now;

        var (reasonKey, arg, canRequest) = d.Verdict switch
        {
            AppVerdict.Blocked => (Strings.ReasonAppBlocked, null, true),
            AppVerdict.LimitReached => (Strings.ReasonAppLimit, null, true),
            AppVerdict.RequiresApproval when d.Detail == "wildcard" => (Strings.ReasonNewApp, null, true),
            AppVerdict.RequiresApproval => (Strings.ReasonApproval, null, true),
            AppVerdict.NotOnAllowList => (Strings.ReasonNotAllowList, d.Detail, true),
            AppVerdict.UnmanagedBrowser => (Strings.ReasonBrowser, null, true),
            AppVerdict.VpnOrProxyClient => (Strings.ReasonVpn, null, false),
            _ => (Strings.ReasonAppBlocked, (string?)null, true),
        };
        _ = _ipc.SendAsync(sessionId, IpcTypes.Blocked, new BlockedMessage("app", d.AppId, reasonKey, arg, canRequest));
    }
}
