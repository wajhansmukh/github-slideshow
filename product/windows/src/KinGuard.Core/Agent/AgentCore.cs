using KinGuard.Core.Contract;
using KinGuard.Core.Events;
using KinGuard.Core.Policies;
using KinGuard.Core.Time;
using KinGuard.Core.Web;
using PolicyModel = KinGuard.Core.Contract.Policy;

namespace KinGuard.Core.Agent;

/// <summary>Device-local configuration (installer / registry), not synced from the server.</summary>
public sealed record AgentOptions
{
    /// <summary>Zone used when the server hasn't told us Child.timeZone. UAE launch default; contract says UTC — see CONTRACT-NOTES.md.</summary>
    public string? DefaultTimeZone { get; init; } = TimeZones.LaunchDefault;
    /// <summary>Tests only: force a zone regardless of child/default.</summary>
    public TimeZoneInfo? FixedTimeZone { get; init; }
    public HardeningOptions Hardening { get; init; } = HardeningOptions.Default;
}

/// <summary>Result of handling a command: an ack to send over the socket (if any).</summary>
public sealed record CommandResult(string? AckCommandId, bool StateChanged);

/// <summary>
/// Platform-independent heart of the agent. Owns policy, overrides, usage and the outgoing event queue;
/// the Windows service supplies inputs (foreground samples, DNS lookups, process starts, tamper signals)
/// and acts on outputs (<see cref="Evaluate"/>, <see cref="EvaluateApp"/>, <see cref="DecideWeb"/>).
/// Thread-safe: all mutation happens under one lock; I/O (persistence) is cheap and synchronous.
/// </summary>
public sealed class AgentCore
{
    private readonly object _gate = new();
    private readonly IAgentStateStore _store;
    private readonly IEventQueue _queue;
    private readonly ClockGuard _clock;
    private readonly PolicyEngine _engine;
    private readonly AgentOptions _options;
    private (string? Id, TimeZoneInfo Zone)? _zoneCache;
    private readonly WebFilter _web;
    private readonly Dictionary<string, (DateTimeOffset At, bool Blocked)> _webVisitDedup = new(StringComparer.Ordinal);
    private AgentState _state;

    public static readonly TimeSpan WebVisitDedupWindow = TimeSpan.FromMinutes(10);

    /// <summary>Raised after anything that can change enforcement (policy, lock, grants). Handlers must not block.</summary>
    public event Action? EnforcementChanged;
    /// <summary>v1.3 release command received (already acked by the caller). The platform layer must undo all restrictions and uninstall.</summary>
    public event Action? ReleaseRequested;
    /// <summary>Raised when an event should be uploaded promptly (tamper, request, policy_applied).</summary>
    public event Action? UrgentEventQueued;

    public AgentCore(IAgentStateStore store, IEventQueue queue, ClockGuard clock, ICategoryLookup? categories = null, AgentOptions? options = null)
    {
        _store = store;
        _queue = queue;
        _clock = clock;
        _web = new WebFilter(categories);
        _options = options ?? new AgentOptions();
        _engine = new PolicyEngine(_options.Hardening);
        _state = store.Load();
    }

    public DateTimeOffset Now => _clock.TrustedUtcNow;

    /// <summary>Zone in which "today" is evaluated: Child.timeZone → configured default (Asia/Dubai) → UTC.</summary>
    public TimeZoneInfo Zone
    {
        get
        {
            lock (_gate) return _tz;
        }
    }

    private TimeZoneInfo _tz
    {
        get
        {
            if (_options.FixedTimeZone is { } fixedZone) return fixedZone;
            var id = _state.ChildTimeZone ?? _state.Policy.TimeZone;
            if (_zoneCache is { } c && c.Id == id) return c.Zone;
            var zone = TimeZones.Resolve(id, _options.DefaultTimeZone);
            _zoneCache = (id, zone);
            return zone;
        }
    }
    public IEventQueue Queue => _queue;

    public AgentState Snapshot()
    {
        lock (_gate) return new AgentState
        {
            DeviceId = _state.DeviceId,
            ChildId = _state.ChildId,
            ChildDisplayName = _state.ChildDisplayName,
            ChildTimeZone = _state.ChildTimeZone,
            Policy = _state.Policy,
            Overrides = _state.Overrides,
            Usage = _state.Usage.Clone(),
            LastTrustedUtc = _state.LastTrustedUtc,
        };
    }

    public bool IsPaired { get { lock (_gate) return _state.IsPaired; } }

    /// <summary>True after a release command: nothing is enforced any more.</summary>
    public bool Released { get; private set; }
    public string? DeviceId { get { lock (_gate) return _state.DeviceId; } }

    // ---------------------------------------------------------------- pairing

    public void CompletePairing(PairResponse pair)
    {
        lock (_gate)
        {
            _state.DeviceId = pair.DeviceId;
            _state.ChildId = pair.ChildId;
            _state.ChildDisplayName = pair.ChildDisplayName;
            _state.ChildTimeZone = pair.ChildTimeZone ?? pair.TimeZone ?? pair.Policy.TimeZone;
            _state.Policy = pair.Policy;
            _state.Overrides = new AgentOverrides();
            Enqueue(DeviceEvents.PolicyApplied(pair.DeviceId, Now, pair.Policy.Version), urgent: false);
            Persist();
        }
        Changed();
        UrgentEventQueued?.Invoke();
    }

    public void Unpair()
    {
        lock (_gate)
        {
            _state = new AgentState { Usage = _state.Usage };
            Persist();
        }
        Changed();
    }

    // ---------------------------------------------------------------- evaluation

    private EvaluationContext Context() => new(_state.Policy, Now, _tz, _state.Usage, _state.Overrides);

    public DeviceStatus Evaluate()
    {
        lock (_gate)
        {
            var ctx = Context();
            _state.Overrides.Prune(ctx.NowUtc, ctx.Today);
            _state.Usage.RollTo(ctx.Today);
            return _engine.Evaluate(ctx);
        }
    }

    public AppDecision EvaluateApp(string exeOrPath)
    {
        lock (_gate) return _engine.EvaluateApp(Context(), exeOrPath);
    }

    public WebDecision DecideWeb(string host)
    {
        PolicyModel p;
        lock (_gate) p = _state.Policy;
        return _web.Decide(p.Web, host);
    }

    // ---------------------------------------------------------------- commands

    public CommandResult HandleCommand(Command cmd)
    {
        var changed = false;
        string? ack = cmd.Id;
        lock (_gate)
        {
            var now = Now;
            switch (cmd.Type)
            {
                case CommandTypes.PolicyUpdate:
                    var policy = cmd.DataAs<PolicyUpdateData>()?.Policy;
                    if (policy is null) break;
                    ack = null; // replied to with policy_applied, per contract
                    changed = ApplyPolicyLocked(policy);
                    break;

                case CommandTypes.LockNow:
                    var lockData = cmd.DataAs<LockNowData>();
                    _state.Overrides.ManualLock = true;
                    _state.Overrides.ManualLockUntil = lockData?.Until;
                    changed = true;
                    break;

                case CommandTypes.Unlock:
                    _state.Overrides.ManualLock = false;
                    _state.Overrides.ManualLockUntil = null;
                    // Also lift any block_all schedule window that is running right now (until it ends).
                    var local = TimeZoneInfo.ConvertTime(now, _tz).DateTime;
                    var activeEnds = ScheduleMath.ActiveAt(_state.Policy.Schedules, local)
                        .Where(w => w.Schedule.Mode == ScheduleModes.BlockAll)
                        .Select(w => new DateTimeOffset(TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(w.LocalEnd, DateTimeKind.Unspecified), _tz)))
                        .ToList();
                    if (activeEnds.Count > 0) _state.Overrides.ScheduleSuppressedUntil = activeEnds.Max();
                    changed = true;
                    break;

                case CommandTypes.RequestAnswer:
                    var ans = cmd.DataAs<RequestAnswerData>();
                    if (ans is not null) changed = ApplyRequestAnswerLocked(ans, now);
                    break;

                case CommandTypes.Release:
                    _state.Policy = PolicyModel.Empty with { Version = _state.Policy.Version };
                    _state.Overrides = new AgentOverrides();
                    Released = true;
                    changed = true;
                    break;

                case CommandTypes.LocateNow:
                    // Windows desktops have no reliable location source; we ack and send nothing (see CONTRACT-NOTES.md).
                    break;
            }
            if (changed) Persist();
        }
        if (changed) EnforcementChanged?.Invoke();
        RaiseUrgentIfPending();
        if (cmd.Type == CommandTypes.Release) ReleaseRequested?.Invoke();
        return new CommandResult(ack, changed);
    }

    /// <summary>Applies a policy from WS, REST poll or pairing. Older/equal versions are ignored but still acked.</summary>
    public bool ApplyPolicy(PolicyModel policy)
    {
        bool changed;
        lock (_gate)
        {
            changed = ApplyPolicyLocked(policy);
            if (changed) Persist();
        }
        if (changed) EnforcementChanged?.Invoke();
        RaiseUrgentIfPending();
        return changed;
    }

    private bool ApplyPolicyLocked(PolicyModel policy)
    {
        var changed = policy.Version > _state.Policy.Version;
        if (changed)
        {
            _state.Policy = policy;
            if (!string.IsNullOrWhiteSpace(policy.TimeZone)) _state.ChildTimeZone = policy.TimeZone;
        }
        if (_state.DeviceId is { } id)
            Enqueue(DeviceEvents.PolicyApplied(id, Now, _state.Policy.Version), urgent: true);
        return changed;
    }

    private bool ApplyRequestAnswerLocked(RequestAnswerData ans, DateTimeOffset now)
    {
        var pending = ResolvePendingLocked(ans);
        if (!ans.Approved) return pending is not null;

        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, _tz).DateTime);
        var kind = pending?.Kind ?? RequestKinds.MoreTime; // unknown id + minutes ⇒ treat as more time
        switch (kind)
        {
            case RequestKinds.MoreTime:
                var minutes = ans.Minutes ?? pending?.Minutes ?? 15;
                if (minutes <= 0) return false;
                if (_state.Overrides.TimeGrants.Any(g => g.RequestId == ans.RequestId)) return false;
                // Backend pushes policy_update (bonus folded in) BEFORE request_answer, so supersede by any policy updated
                // after the request was made, not after the answer arrived.
                _state.Overrides.TimeGrants.Add(new TimeGrant(ans.RequestId, minutes, today, pending?.CreatedAt ?? now));
                return true;

            case RequestKinds.UnblockApp when !string.IsNullOrEmpty(pending?.Target):
                var endOfDay = new DateTimeOffset(TimeZoneInfo.ConvertTimeToUtc(today.AddDays(1).ToDateTime(TimeOnly.MinValue), _tz));
                var expires = ans.Minutes is > 0 ? now.AddMinutes(ans.Minutes.Value) : endOfDay;
                _state.Overrides.AppApprovals.Add(new AppApproval(AppIds.Normalize(pending!.Target), expires));
                return true;

            default:
                // unblock_site: the parent adds the domain to allowDomains server-side and pushes a policy_update.
                return pending is not null;
        }
    }

    /// <summary>
    /// The backend's requestId is its own UUID, not our event id, so: try eventId (v1.3), then requestId, then fall back to the oldest pending request whose kind fits the answer (minutes ⇒ more_time first).
    /// </summary>
    private PendingRequest? ResolvePendingLocked(RequestAnswerData ans)
    {
        var pr = _state.Overrides.PendingRequests;
        foreach (var key in new[] { ans.EventId, ans.RequestId })
            if (key is not null && pr.Remove(key, out var direct)) return direct;
        if (pr.Count == 0) return null;
        var ordered = pr.OrderBy(kv => kv.Value.CreatedAt).ToList();
        var pick = ans.Minutes is > 0
            ? ordered.FirstOrDefault(kv => kv.Value.Kind == RequestKinds.MoreTime)
            : ordered.FirstOrDefault(kv => kv.Value.Kind != RequestKinds.MoreTime);
        if (pick.Key is null) pick = ordered[0];
        pr.Remove(pick.Key);
        return pick.Value;
    }

    // ---------------------------------------------------------------- inputs from the platform layer

    /// <summary>Foreground sample from the child's interactive session. appId null = active but unknown app.</summary>
    public void RecordForeground(string? appId, TimeSpan delta)
    {
        lock (_gate)
        {
            var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(Now, _tz).DateTime);
            var previous = _state.Usage.RollTo(today);
            if (previous is not null) EmitUsageLocked(previous);
            _state.Usage.Add(today, appId, delta);
        }
    }

    /// <summary>Queues app_usage events for minutes not yet reported (cumulative per app per day).</summary>
    public void FlushUsage()
    {
        lock (_gate)
        {
            EmitUsageLocked(_state.Usage);
            Persist();
        }
    }

    private void EmitUsageLocked(UsageLedger ledger)
    {
        if (_state.DeviceId is not { } id) return;
        foreach (var (app, mins) in ledger.TakeUnreported())
            Enqueue(DeviceEvents.AppUsage(id, Now, app, mins, ledger.Date), urgent: false);
    }

    public void RecordWebVisit(WebDecision decision)
    {
        if (decision.Reason == WebReason.Invalid) return;
        lock (_gate)
        {
            if (_state.DeviceId is not { } id) return;
            var now = Now;
            // Report the registrable-ish domain the user asked for; dedupe bursts (one page = dozens of lookups).
            if (_webVisitDedup.TryGetValue(decision.Domain, out var last) && last.Blocked == decision.Blocked && now - last.At < WebVisitDedupWindow)
                return;
            _webVisitDedup[decision.Domain] = (now, decision.Blocked);
            if (_webVisitDedup.Count > 5000)
                foreach (var k in _webVisitDedup.Where(kv => now - kv.Value.At > WebVisitDedupWindow).Select(kv => kv.Key).ToList())
                    _webVisitDedup.Remove(k);
            Enqueue(DeviceEvents.WebVisit(id, now, decision.Domain, decision.Category, decision.Blocked), urgent: false);
        }
    }

    public void RecordTamper(string kind, string? detail = null)
    {
        lock (_gate)
        {
            if (_state.DeviceId is not { } id) return;
            Enqueue(DeviceEvents.Tamper(id, Now, kind, detail), urgent: true);
        }
        RaiseUrgentIfPending();
    }

    public void RecordAppInstalled(string appId, string appName)
    {
        lock (_gate)
        {
            if (_state.DeviceId is not { } id) return;
            Enqueue(DeviceEvents.AppInstalled(id, Now, AppIds.ToExeName(appId), appName), urgent: false);
        }
    }

    public void Heartbeat(int? batteryPct)
    {
        lock (_gate)
        {
            if (_state.DeviceId is not { } id) return;
            Enqueue(DeviceEvents.Heartbeat(id, Now, batteryPct, _state.Policy.Version), urgent: false);
            _state.LastTrustedUtc = _clock.LastTrustedUtc;
            Persist();
        }
    }

    /// <summary>Creates a request event (e.g. "ask for more time" from the tray). Returns the event/request id.</summary>
    public string? CreateRequest(string kind, string? target, int? minutes, string? message)
    {
        string eventId;
        lock (_gate)
        {
            if (_state.DeviceId is not { } id) return null;
            if (message is { Length: > 500 }) message = message[..500];
            var e = DeviceEvents.Request(id, Now, kind, target, minutes, message);
            eventId = e.Id;
            _state.Overrides.PendingRequests[e.Id] = new PendingRequest(kind, target, minutes, Now);
            Enqueue(e, urgent: true);
            Persist();
        }
        RaiseUrgentIfPending();
        return eventId;
    }

    // ---------------------------------------------------------------- helpers

    private bool _urgentPending;

    private void Enqueue(Event e, bool urgent)
    {
        _queue.Enqueue(e);
        if (urgent) _urgentPending = true;
    }

    private void Persist()
    {
        _state.LastTrustedUtc = _clock.LastTrustedUtc;
        _store.Save(_state);
    }

    private void Changed()
    {
        EnforcementChanged?.Invoke();
        RaiseUrgentIfPending();
    }

    /// <summary>Call after any public mutation that may have queued urgent events.</summary>
    public void RaiseUrgentIfPending()
    {
        bool raise;
        lock (_gate) { raise = _urgentPending; _urgentPending = false; }
        if (raise) UrgentEventQueued?.Invoke();
    }
}
