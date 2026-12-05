using System.Collections.Concurrent;
using System.Runtime.Versioning;
using KinGuard.Core.Agent;
using KinGuard.Core.Contract;
using KinGuard.Core.Ipc;
using KinGuard.Core.Localization;
using KinGuard.Core.Policies;
using KinGuard.Service.Ipc;
using KinGuard.Service.Tamper;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace KinGuard.Service.Enforcement;

/// <summary>
/// Session-level enforcement for child accounts:
///  - screen-time accounting from tray foreground samples (fallback: active-session time if the tray is missing);
///  - lock (WTSDisconnectSession / logoff) for paused, lock_now, block_all schedules and budget exhaustion, with
///    5- and 1-minute warnings and a grace period for scheduled locks (lock_now is immediate, contract &lt; 3 s);
///  - re-lock on logon/unlock while a lock is in force (driven by session-change notifications + a 2 s loop);
///  - keeping the tray visible: relaunch it in any child session where it is not connected, and report agent_stopped
///    if it keeps disappearing.
/// </summary>
[SupportedOSPlatform("windows")]
public sealed class SessionEnforcer : BackgroundService
{
    private static readonly TimeSpan SampleInterval = TimeSpan.FromSeconds(15);
    private static readonly TimeSpan IdleCutoff = TimeSpan.FromMinutes(5);

    private readonly AgentCore _core;
    private readonly SessionManager _sessions;
    private readonly IpcServer _ipc;
    private readonly ServiceConfig _config;
    private readonly SafeModeGuard _safeMode;
    private readonly ILogger<SessionEnforcer> _log;
    private readonly ConcurrentDictionary<int, DateTimeOffset> _lastSample = new();
    private readonly ConcurrentDictionary<int, int> _trayRelaunches = new();
    private readonly HashSet<int> _warned5 = new(), _warned1 = new();
    private DateTimeOffset? _lockPendingSince;
    private LockReason _lastReason = LockReason.None;
    private readonly SemaphoreSlim _wake = new(0);

    public SessionEnforcer(AgentCore core, SessionManager sessions, IpcServer ipc, ServiceConfig config, SafeModeGuard safeMode, ILogger<SessionEnforcer> log)
    {
        _core = core;
        _sessions = sessions;
        _ipc = ipc;
        _config = config;
        _safeMode = safeMode;
        _log = log;
        _core.EnforcementChanged += Wake;
        _ipc.MessageReceived += OnTrayMessage;
        _ipc.ClientConnected += c => _ = PushStatusAsync(c.SessionId);
    }

    /// <summary>Called from the service host on WTS session changes (logon, unlock, remote connect).</summary>
    public void Wake() { if (_wake.CurrentCount == 0) _wake.Release(); }

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        var lastStatusPush = DateTimeOffset.MinValue;
        var lastTrayCheck = DateTimeOffset.MinValue;
        while (!ct.IsCancellationRequested)
        {
            try
            {
                Enforce();
                var now = DateTimeOffset.UtcNow;
                if (now - lastStatusPush > TimeSpan.FromSeconds(15)) { await PushStatusAsync(null); lastStatusPush = now; }
                if (now - lastTrayCheck > TimeSpan.FromSeconds(30)) { EnsureTrays(); FallbackAccounting(); lastTrayCheck = now; }
            }
            catch (Exception e) { _log.LogError(e, "enforcement loop"); }
            try { await _wake.WaitAsync(TimeSpan.FromSeconds(2), ct); } catch (OperationCanceledException) { break; }
        }
    }

    private void Enforce()
    {
        if (_core.Released) return;
        var status = _core.Evaluate();
        var lockedReason = _safeMode.InSafeMode ? LockReason.ManualLock : status.LockReason; // Safe Mode: children get no session at all
        var children = _sessions.ActiveChildSessions().ToList();

        if (lockedReason == LockReason.None)
        {
            _lockPendingSince = null;
            _lastReason = LockReason.None;
            Warn(status, children);
            return;
        }

        // Immediate for parent actions and safe mode; grace period for schedules/budget so the child can save work.
        var immediate = lockedReason is LockReason.Paused or LockReason.ManualLock;
        if (lockedReason != _lastReason)
        {
            _lastReason = lockedReason;
            _lockPendingSince = DateTimeOffset.UtcNow;
            foreach (var s in children) NotifyLock(s.SessionId, status, lockedReason);
        }
        var graceOver = immediate || _lockPendingSince is { } since && DateTimeOffset.UtcNow - since >= TimeSpan.FromSeconds(_config.LockGraceSeconds);
        if (!graceOver) return;
        foreach (var s in children)
        {
            NotifyLock(s.SessionId, status, lockedReason);
            _sessions.Lock(s);
        }
        _warned5.Clear(); _warned1.Clear();
    }

    private void Warn(DeviceStatus status, IReadOnlyList<UserSession> children)
    {
        int? minutesLeft = status.MinutesRemaining;
        var reasonKey = Strings.ReasonBudget;
        if (status.NextSchedule is { } next && next.Schedule.Mode == ScheduleModes.BlockAll)
        {
            var untilSchedule = (int)Math.Ceiling((TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(next.LocalStart, DateTimeKind.Unspecified), _core.Zone) - _core.Now.UtcDateTime).TotalMinutes);
            if (minutesLeft is null || untilSchedule < minutesLeft) { minutesLeft = untilSchedule; reasonKey = Strings.ReasonSchedule; }
        }
        if (minutesLeft is not { } m) return;
        foreach (var s in children)
        {
            if (m <= 1 && _warned1.Add(s.SessionId)) _ = _ipc.SendAsync(s.SessionId, IpcTypes.Warning, new WarningMessage(1, reasonKey));
            else if (m <= 5 && m > 1 && _warned5.Add(s.SessionId)) _ = _ipc.SendAsync(s.SessionId, IpcTypes.Warning, new WarningMessage(m, reasonKey));
        }
        if (m > 5) { _warned5.Clear(); _warned1.Clear(); }
    }

    private void NotifyLock(int sessionId, DeviceStatus status, LockReason reason)
    {
        var (key, arg) = reason switch
        {
            LockReason.Paused => (Strings.ReasonPaused, (string?)null),
            LockReason.ManualLock => (Strings.ReasonManualLock, null),
            LockReason.Schedule => (Strings.ReasonSchedule, status.ActiveSchedule?.Name),
            _ => (Strings.ReasonBudget, null),
        };
        _ = _ipc.SendAsync(sessionId, IpcTypes.Blocked, new BlockedMessage("lock", status.LockedUntil?.ToString("o"), key, arg, reason == LockReason.BudgetExhausted));
    }

    private void OnTrayMessage(TrayClient client, IpcEnvelope env)
    {
        switch (env.Type)
        {
            case IpcTypes.Foreground:
                var fg = env.As<ForegroundMessage>();
                if (fg is null || !_sessions.IsChildSession(client.SessionId)) return;
                var now = DateTimeOffset.UtcNow;
                var last = _lastSample.GetOrAdd(client.SessionId, now);
                _lastSample[client.SessionId] = now;
                var delta = now - last;
                if (delta <= TimeSpan.Zero || fg.Locked || fg.IdleSeconds > IdleCutoff.TotalSeconds) return;
                _core.RecordForeground(fg.Exe, delta);
                break;

            case IpcTypes.Request:
                var r = env.As<RequestMessage>();
                if (r is null || !_sessions.IsChildSession(client.SessionId)) return;
                var minutes = r.Minutes is { } mm ? Math.Clamp(mm, 5, 240) : (int?)null;
                _core.CreateRequest(r.Kind, r.Target, minutes, r.Message);
                break;

            case IpcTypes.DisclosureAck:
                _log.LogInformation("disclosure acknowledged in session {Session} by {User}", client.SessionId, client.UserName);
                break;
        }
    }

    /// <summary>Counts active child-session time when no tray is reporting (tray killed / not started yet).</summary>
    private void FallbackAccounting()
    {
        foreach (var s in _sessions.ActiveChildSessions())
        {
            if (_ipc.HasClient(s.SessionId)) continue;
            var now = DateTimeOffset.UtcNow;
            var last = _lastSample.GetOrAdd(s.SessionId, now);
            _lastSample[s.SessionId] = now;
            _core.RecordForeground(null, now - last);
        }
    }

    private void EnsureTrays()
    {
        if (_core.Released) return;
        foreach (var s in _sessions.Sessions().Where(x => x.IsActive))
        {
            if (_ipc.HasClient(s.SessionId)) { _trayRelaunches.TryRemove(s.SessionId, out _); continue; }
            var n = _trayRelaunches.AddOrUpdate(s.SessionId, 1, (_, v) => v + 1);
            if (n > 1 && s.IsChild && n % 4 == 2) // was relaunched and vanished again → somebody is killing it
                _core.RecordTamper(TamperKinds.AgentStopped, $"tray app not running in {s.User}'s session (relaunch #{n - 1})");
            _sessions.LaunchInSession(s.SessionId, _config.TrayExePath);
        }
    }

    public async Task PushStatusAsync(int? sessionId)
    {
        var st = _core.Evaluate();
        var snap = _core.Snapshot();
        var msg = new StatusMessage
        {
            Paired = snap.IsPaired,
            Online = AgentWorker.IsOnline,
            Locked = st.Locked || _safeMode.InSafeMode,
            LockReason = _safeMode.InSafeMode ? "SafeMode" : st.LockReason.ToString(),
            LockedUntil = st.LockedUntil,
            AllowListOnly = st.AllowListOnly,
            ActiveScheduleName = st.ActiveSchedule?.Name,
            MinutesRemaining = st.MinutesRemaining,
            UsedMinutesToday = st.UsedMinutesToday,
            TotalAllowanceMinutes = st.TotalAllowanceMinutes,
            NextScheduleName = st.NextSchedule?.Schedule.Name,
            NextScheduleStart = st.NextSchedule is { } n
                ? new DateTimeOffset(TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(n.LocalStart, DateTimeKind.Unspecified), _core.Zone))
                : null,
            PolicyVersion = snap.Policy.Version,
            ChildDisplayName = snap.ChildDisplayName,
            WebFilteringActive = _config.EnableDnsFilter,
            TimeZone = _core.Zone.Id,
        };
        if (sessionId is { } id) await _ipc.SendAsync(id, IpcTypes.Status, msg);
        else await _ipc.BroadcastAsync(IpcTypes.Status, msg);
    }
}
