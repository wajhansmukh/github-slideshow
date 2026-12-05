using KinGuard.Core.Agent;
using KinGuard.Core.Contract;
using KinGuard.Core.Events;
using KinGuard.Core.Policies;
using KinGuard.Core.Time;
using KinGuard.Core.Web;

namespace KinGuard.Core.Tests;

public class AgentCoreTests
{
    private readonly FakeClock _clock = new(T.At(4, 12));
    private readonly FileEventQueue _queue = new(null);
    private readonly InMemoryAgentStateStore _store = new();

    private AgentCore Create(TimeZoneInfo? tz = null)
    {
        var guard = new ClockGuard(_clock);
        guard.OnServerTime(_clock.UtcNow);
        return new AgentCore(_store, _queue, guard, StaticCategoryLookup.Seed(), new AgentOptions { FixedTimeZone = tz ?? T.Utc });
    }

    private static PairResponse Pair(Policy p) => new("dev-1", "secret", "child-1", p, "Sara");

    private List<Event> Drain(string? type = null)
    {
        var all = _queue.Peek(1000).ToList();
        _queue.Remove(all.Select(e => e.Id));
        return type is null ? all : all.Where(e => e.Type == type).ToList();
    }

    private static Command Cmd(string type, object data) => Command.Create(type, data, T.At(4, 12));

    [Fact]
    public void Unpaired_EmitsNothing()
    {
        var a = Create();
        a.RecordTamper(TamperKinds.ClockChanged);
        a.Heartbeat(50);
        Assert.Equal(0, _queue.Count);
        Assert.Null(a.CreateRequest(RequestKinds.MoreTime, null, 10, null));
    }

    [Fact]
    public void Pairing_StoresPolicy_AndAcksVersion()
    {
        var a = Create();
        a.CompletePairing(Pair(T.Policy(b => b.Version = 4)));
        Assert.True(a.IsPaired);
        Assert.Equal("Sara", a.Snapshot().ChildDisplayName);
        var applied = Assert.Single(Drain(EventTypes.PolicyApplied));
        Assert.Equal(4, applied.DataAs<PolicyAppliedData>()!.Version);
        Assert.Equal("dev-1", applied.DeviceId);
    }

    [Fact]
    public void PolicyUpdate_NewerApplies_OlderIgnoredButAcked_NoCommandAck()
    {
        var a = Create();
        a.CompletePairing(Pair(T.Policy(b => b.Version = 4)));
        Drain();
        var changes = 0;
        a.EnforcementChanged += () => changes++;

        var r = a.HandleCommand(Cmd(CommandTypes.PolicyUpdate, new PolicyUpdateData(T.Policy(b => { b.Version = 5; b.Paused = true; }))));
        Assert.Null(r.AckCommandId);
        Assert.True(r.StateChanged);
        Assert.True(a.Evaluate().Locked);
        Assert.Equal(5, Assert.Single(Drain(EventTypes.PolicyApplied)).DataAs<PolicyAppliedData>()!.Version);

        r = a.HandleCommand(Cmd(CommandTypes.PolicyUpdate, new PolicyUpdateData(T.Policy(b => b.Version = 3))));
        Assert.False(r.StateChanged);
        Assert.True(a.Evaluate().Locked);
        Assert.Equal(5, Assert.Single(Drain(EventTypes.PolicyApplied)).DataAs<PolicyAppliedData>()!.Version);
        Assert.Equal(1, changes);
    }

    [Fact]
    public void UrgentEvents_RaiseUploadSignal()
    {
        var a = Create();
        a.CompletePairing(Pair(T.Policy()));
        var urgent = 0;
        a.UrgentEventQueued += () => urgent++;
        a.RecordTamper(TamperKinds.SafeMode, "boot");
        a.CreateRequest(RequestKinds.MoreTime, null, 15, "pls");
        a.HandleCommand(Cmd(CommandTypes.PolicyUpdate, new PolicyUpdateData(T.Policy(b => b.Version = 9))));
        Assert.Equal(3, urgent);
        a.RecordWebVisit(new WebDecision(WebAction.Allow, WebReason.Default, "example.com"));
        Assert.Equal(3, urgent);
    }

    [Fact]
    public void LockNow_UntilAndUnlock_AreAcked()
    {
        var a = Create();
        a.CompletePairing(Pair(T.Policy()));
        var r = a.HandleCommand(Cmd(CommandTypes.LockNow, new LockNowData(T.At(4, 13))));
        Assert.Equal(r.AckCommandId, r.AckCommandId);
        Assert.NotNull(r.AckCommandId);
        Assert.Equal(LockReason.ManualLock, a.Evaluate().LockReason);
        _clock.Advance(TimeSpan.FromHours(1));
        Assert.False(a.Evaluate().Locked); // expired on its own

        a.HandleCommand(Cmd(CommandTypes.LockNow, new { }));
        Assert.True(a.Evaluate().Locked);
        a.HandleCommand(Cmd(CommandTypes.Unlock, new { }));
        Assert.False(a.Evaluate().Locked);
    }

    [Fact]
    public void Unlock_DuringBedtime_SuppressesOnlyCurrentWindow()
    {
        _clock.SetWall(T.At(4, 22));
        var guard = new ClockGuard(_clock);
        guard.OnServerTime(T.At(4, 22));
        var a = new AgentCore(_store, _queue, guard, options: new AgentOptions { FixedTimeZone = T.Utc });
        a.CompletePairing(Pair(T.Policy(b => b.Schedules.Add(T.Sched("21:00", "07:00")))));
        Assert.Equal(LockReason.Schedule, a.Evaluate().LockReason);

        a.HandleCommand(Cmd(CommandTypes.Unlock, new { }));
        Assert.False(a.Evaluate().Locked);
        _clock.Advance(TimeSpan.FromHours(9)); // 07:00 Sat — window over
        Assert.False(a.Evaluate().Locked);
        _clock.Advance(TimeSpan.FromHours(14)); // 21:00 Sat — new window enforced again
        Assert.Equal(LockReason.Schedule, a.Evaluate().LockReason);
    }

    [Fact]
    public void MoreTimeRequest_ApprovedByServerRequestId_GrantsOnce_NotDoubleCountedWithPolicyBonus()
    {
        var a = Create();
        a.CompletePairing(Pair(T.Policy(b => { b.Budget = 60; b.UpdatedAt = T.At(4, 8); })));
        for (var i = 0; i < 60; i++) a.RecordForeground("game.exe", TimeSpan.FromMinutes(1));
        Assert.Equal(LockReason.BudgetExhausted, a.Evaluate().LockReason);

        var eventId = a.CreateRequest(RequestKinds.MoreTime, null, 20, "homework");
        Assert.NotNull(eventId);
        var req = Assert.Single(Drain(EventTypes.Request)).DataAs<RequestData>()!;
        Assert.Equal(20, req.Minutes);

        _clock.Advance(TimeSpan.FromMinutes(2));
        // Backend order: policy_update (bonus folded in, updatedAt = now) THEN request_answer with ITS OWN request id.
        a.HandleCommand(Cmd(CommandTypes.PolicyUpdate, new PolicyUpdateData(T.Policy(b => { b.Version = 2; b.Budget = 60; b.Bonus = 20; b.UpdatedAt = T.At(4, 12, 2); }))));
        var r = a.HandleCommand(Cmd(CommandTypes.RequestAnswer, new RequestAnswerData("server-req-uuid", true, 20)));
        Assert.NotNull(r.AckCommandId);
        Assert.Equal(20, a.Evaluate().MinutesRemaining); // not 40
    }

    [Fact]
    public void MoreTimeGrant_AppliesImmediately_WhenNoPolicyFollows()
    {
        var a = Create();
        a.CompletePairing(Pair(T.Policy(b => { b.Budget = 30; b.UpdatedAt = T.At(4, 8); })));
        for (var i = 0; i < 30; i++) a.RecordForeground(null, TimeSpan.FromMinutes(1));
        a.CreateRequest(RequestKinds.MoreTime, null, 10, null);
        _clock.Advance(TimeSpan.FromMinutes(1));
        a.HandleCommand(Cmd(CommandTypes.RequestAnswer, new RequestAnswerData("x", true, 10)));
        Assert.Equal(10, a.Evaluate().MinutesRemaining);
        // Duplicate delivery of the same answer is ignored.
        a.HandleCommand(Cmd(CommandTypes.RequestAnswer, new RequestAnswerData("x", true, 10)));
        Assert.Equal(10, a.Evaluate().MinutesRemaining);
    }

    [Fact]
    public void DeniedRequest_GrantsNothing()
    {
        var a = Create();
        a.CompletePairing(Pair(T.Policy(b => b.Budget = 0)));
        a.CreateRequest(RequestKinds.MoreTime, null, 10, null);
        a.HandleCommand(Cmd(CommandTypes.RequestAnswer, new RequestAnswerData("x", false, null)));
        Assert.True(a.Evaluate().Locked);
        Assert.Empty(a.Snapshot().Overrides.PendingRequests);
    }

    [Fact]
    public void UnblockAppRequest_Approved_AllowsAppToday()
    {
        var a = Create();
        a.CompletePairing(Pair(T.Policy(b => b.Rule("roblox.exe", AppActions.Block))));
        Assert.False(a.EvaluateApp("roblox.exe").Allowed);
        a.CreateRequest(RequestKinds.UnblockApp, "roblox.exe", null, null);
        a.HandleCommand(Cmd(CommandTypes.RequestAnswer, new RequestAnswerData("srv", true, null)));
        Assert.True(a.EvaluateApp("Roblox.exe").Allowed);
        _clock.Advance(TimeSpan.FromHours(12)); // next day
        a.Evaluate();
        Assert.False(a.EvaluateApp("roblox.exe").Allowed);
    }

    [Fact]
    public void RequestAnswer_MatchesByEventIdExtension()
    {
        var a = Create();
        a.CompletePairing(Pair(T.Policy(b => b.Rule("a.exe", AppActions.Block).Rule("b.exe", AppActions.Block))));
        a.CreateRequest(RequestKinds.UnblockApp, "a.exe", null, null);
        _clock.Advance(TimeSpan.FromSeconds(1));
        var second = a.CreateRequest(RequestKinds.UnblockApp, "b.exe", null, null);
        a.HandleCommand(Cmd(CommandTypes.RequestAnswer, new RequestAnswerData("srv", true, null, second)));
        Assert.True(a.EvaluateApp("b.exe").Allowed);
        Assert.False(a.EvaluateApp("a.exe").Allowed);
    }

    [Fact]
    public void Usage_RollsOverAndEmitsCumulativeAppUsage_Coalesced()
    {
        var a = Create();
        a.CompletePairing(Pair(T.Policy()));
        Drain();
        a.RecordForeground("chrome.exe", TimeSpan.FromMinutes(1));
        a.FlushUsage();
        a.RecordForeground("chrome.exe", TimeSpan.FromMinutes(1));
        a.FlushUsage();
        var usage = Assert.Single(Drain(EventTypes.AppUsage)); // coalesced in the queue
        Assert.Equal(2, usage.DataAs<AppUsageData>()!.Minutes);
        Assert.Equal("chrome.exe", usage.DataAs<AppUsageData>()!.AppId);

        a.RecordForeground("chrome.exe", TimeSpan.FromMinutes(1));
        _clock.Advance(TimeSpan.FromHours(12)); // past midnight
        a.RecordForeground("chrome.exe", TimeSpan.FromSeconds(10)); // triggers rollover
        var rolled = Assert.Single(Drain(EventTypes.AppUsage)).DataAs<AppUsageData>()!;
        Assert.Equal("2026-12-04", rolled.Date);
        Assert.Equal(3, rolled.Minutes);
        Assert.Equal(0, a.Evaluate().UsedMinutesToday);
    }

    [Fact]
    public void Today_IsEvaluatedInChildTimeZone()
    {
        // Dubai: 21:30 UTC is already the next day, so yesterday's usage no longer counts.
        _clock.SetWall(T.At(4, 21, 30));
        var guard = new ClockGuard(_clock);
        guard.OnServerTime(T.At(4, 21, 30));
        var a = new AgentCore(_store, _queue, guard, options: new AgentOptions { DefaultTimeZone = "Asia/Dubai" });
        a.CompletePairing(Pair(T.Policy(b => b.Budget = 60)));
        Assert.Equal(TimeSpan.FromHours(4), a.Zone.BaseUtcOffset);
        Assert.Equal(new DateOnly(2026, 12, 5), DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(a.Now, a.Zone).DateTime));

        // A policy carrying Child.timeZone (extension) wins over the default.
        a.ApplyPolicy(T.Policy(b => { b.Version = 2; b.Budget = 60; }) with { TimeZone = "UTC" });
        Assert.Equal(TimeSpan.Zero, a.Zone.BaseUtcOffset);
    }

    [Fact]
    public void WebVisits_DedupedWithinWindow_ButBlockStateChangeReported()
    {
        var a = Create();
        a.CompletePairing(Pair(T.Policy()));
        Drain();
        var allow = new WebDecision(WebAction.Allow, WebReason.Default, "example.com");
        a.RecordWebVisit(allow);
        a.RecordWebVisit(allow);
        a.RecordWebVisit(allow with { Action = WebAction.Block, Reason = WebReason.BlockList });
        _clock.Advance(AgentCore.WebVisitDedupWindow + TimeSpan.FromSeconds(1));
        a.RecordWebVisit(allow);
        a.RecordWebVisit(new WebDecision(WebAction.Allow, WebReason.Invalid, ""));
        var visits = Drain(EventTypes.WebVisit).Select(e => e.DataAs<WebVisitData>()!).ToList();
        Assert.Equal(3, visits.Count);
        Assert.Equal(new[] { false, true, false }, visits.Select(v => v.Blocked));
    }

    [Fact]
    public void DecideWeb_UsesCurrentPolicy()
    {
        var a = Create();
        a.CompletePairing(Pair(T.Policy(b => b.Web = new WebPolicy { BlockedCategories = new[] { WebCategories.Gambling } })));
        Assert.True(a.DecideWeb("www.bet365.com").Blocked);
        Assert.False(a.DecideWeb("example.com").Blocked);
    }

    [Fact]
    public void State_PersistsToDisk_AndReloads()
    {
        using var dir = new TempDir();
        var store = new FileAgentStateStore(dir.File("state.json"));
        var guard = new ClockGuard(_clock);
        var a = new AgentCore(store, _queue, guard, options: new AgentOptions { FixedTimeZone = T.Utc });
        a.CompletePairing(Pair(T.Policy(b => { b.Version = 3; b.Budget = 90; })));
        a.HandleCommand(Cmd(CommandTypes.LockNow, new { }));
        a.RecordForeground("x.exe", TimeSpan.FromMinutes(1));
        a.FlushUsage();

        var b2 = new AgentCore(store, new FileEventQueue(null), new ClockGuard(_clock), options: new AgentOptions { FixedTimeZone = T.Utc });
        var s = b2.Snapshot();
        Assert.Equal("dev-1", s.DeviceId);
        Assert.Equal(3, s.Policy.Version);
        Assert.True(s.Overrides.ManualLock);
        Assert.Equal(1, s.Usage.TotalMinutes);
        Assert.Equal(LockReason.ManualLock, b2.Evaluate().LockReason);
    }

    [Fact]
    public void Unpair_ClearsIdentityAndPolicy()
    {
        var a = Create();
        a.CompletePairing(Pair(T.Policy(b => b.Paused = true)));
        a.Unpair();
        Assert.False(a.IsPaired);
        Assert.False(a.Evaluate().Locked);
    }

    [Fact]
    public void LocateNow_IsAckedWithoutEvents()
    {
        var a = Create();
        a.CompletePairing(Pair(T.Policy()));
        Drain();
        var r = a.HandleCommand(Cmd(CommandTypes.LocateNow, new { }));
        Assert.NotNull(r.AckCommandId);
        Assert.Equal(0, _queue.Count);
    }
}
