using KinGuard.Core.Agent;
using KinGuard.Core.Contract;
using KinGuard.Core.Events;
using KinGuard.Core.Policies;
using KinGuard.Core.Time;

namespace KinGuard.Core.Tests;

/// <summary>CONTRACT v1.3 (Policy.timeZone, childTimeZone, eventId, release) and v1.4 (AppRule appId "*").</summary>
public class ContractV13V14Tests
{
    private static readonly DateTimeOffset Noon = T.At(4, 12);
    private readonly PolicyEngine _engine = new();

    // ------------------------------------------------------------------ v1.3 time zone

    [Fact]
    public void PolicyTimeZone_And_PairChildTimeZone_Deserialize()
    {
        var p = KinGuardJson.Deserialize<Policy>("""{"childId":"c","version":3,"timeZone":"Asia/Dubai"}""")!;
        Assert.Equal("Asia/Dubai", p.TimeZone);
        var pair = KinGuardJson.Deserialize<PairResponse>("""{"deviceId":"d","deviceToken":"t","childId":"c","childTimeZone":"Asia/Riyadh","policy":{"childId":"c","version":1}}""")!;
        Assert.Equal("Asia/Riyadh", pair.ChildTimeZone);
    }

    private static AgentCore Agent(FakeClock clock, string? defaultTz = TimeZones.LaunchDefault)
    {
        var guard = new ClockGuard(clock);
        guard.OnServerTime(clock.UtcNow);
        return new AgentCore(new InMemoryAgentStateStore(), new FileEventQueue(null), guard, options: new AgentOptions { DefaultTimeZone = defaultTz });
    }

    [Fact]
    public void PairChildTimeZone_IsUsed_ThenPolicyTimeZoneUpdatesIt()
    {
        var a = Agent(new FakeClock(Noon), defaultTz: null);
        a.CompletePairing(new PairResponse("d", "t", "c", T.Policy(), ChildTimeZone: "Asia/Riyadh"));
        Assert.Equal(TimeSpan.FromHours(3), a.Zone.BaseUtcOffset);
        a.ApplyPolicy(T.Policy(b => b.Version = 2) with { TimeZone = "Asia/Dubai" });
        Assert.Equal(TimeSpan.FromHours(4), a.Zone.BaseUtcOffset);
    }

    [Fact]
    public void MissingTimeZone_DefaultsToDubai()
    {
        var a = Agent(new FakeClock(Noon));
        a.CompletePairing(new PairResponse("d", "t", "c", T.Policy()));
        Assert.Equal(TimeSpan.FromHours(4), a.Zone.BaseUtcOffset);
    }

    [Fact]
    public void BedtimeSchedule_EnforcedInPolicyTimeZone()
    {
        // Bedtime 21:00–07:00 Dubai. 17:30 UTC = 21:30 Dubai → locked even though it's 17:30 in UTC.
        var clock = new FakeClock(T.At(4, 17, 30));
        var a = Agent(clock, defaultTz: null);
        a.CompletePairing(new PairResponse("d", "t", "c", T.Policy(b => b.Schedules.Add(T.Sched("21:00", "07:00"))) with { TimeZone = "Asia/Dubai" }));
        Assert.Equal(LockReason.Schedule, a.Evaluate().LockReason);
        Assert.Equal(T.At(5, 3), a.Evaluate().LockedUntil); // 07:00 Dubai = 03:00 UTC
    }

    // ------------------------------------------------------------------ v1.3 eventId + release

    [Fact]
    public void RequestAnswer_MatchesOnEventId_EvenIfAnotherRequestIsOlder()
    {
        var clock = new FakeClock(Noon);
        var a = Agent(clock);
        a.CompletePairing(new PairResponse("d", "t", "c", T.Policy(b => b.Rule("a.exe", AppActions.Block).Rule("b.exe", AppActions.Block))));
        a.CreateRequest(RequestKinds.UnblockApp, "a.exe", null, null);
        clock.Advance(TimeSpan.FromSeconds(5));
        var bEvent = a.CreateRequest(RequestKinds.UnblockApp, "b.exe", null, null)!;
        a.HandleCommand(Command.Create(CommandTypes.RequestAnswer, new RequestAnswerData("server-uuid", true, null, bEvent), Noon));
        Assert.True(a.EvaluateApp("b.exe").Allowed);
        Assert.False(a.EvaluateApp("a.exe").Allowed);
    }

    [Fact]
    public void Release_IsAcked_ClearsRestrictions_AndRaisesEvent()
    {
        var a = Agent(new FakeClock(Noon));
        a.CompletePairing(new PairResponse("d", "t", "c", T.Policy(b => { b.Paused = true; b.Rule("x.exe", AppActions.Block); })));
        a.HandleCommand(Command.Create(CommandTypes.LockNow, new { }, Noon));
        var released = false;
        a.ReleaseRequested += () => released = true;
        var r = a.HandleCommand(Command.Create(CommandTypes.Release, new { }, Noon, "rel-1"));
        Assert.Equal("rel-1", r.AckCommandId);
        Assert.True(released);
        Assert.True(a.Released);
        Assert.False(a.Evaluate().Locked);
        Assert.True(a.EvaluateApp("x.exe").Allowed);
    }

    // ------------------------------------------------------------------ v1.4 wildcard

    private static Policy WildcardPolicy(Action<PolicyBuilder>? more = null) => T.Policy(b =>
    {
        b.Rule(AppActions.Wildcard, AppActions.Block, approval: true);
        more?.Invoke(b);
    });

    [Theory]
    [InlineData(@"C:\Users\kid\Downloads\game.exe")]
    [InlineData("notepadplusplus.exe")]
    [InlineData(@"C:\Program Files\Steam\steam.exe")]
    public void Wildcard_BlocksUncoveredApps_UntilApproved(string exe)
    {
        var d = _engine.EvaluateApp(T.Ctx(WildcardPolicy(), Noon), exe);
        Assert.Equal(AppVerdict.RequiresApproval, d.Verdict);
        Assert.Equal("wildcard", d.Detail);

        var o = new AgentOverrides();
        o.AppApprovals.Add(new AppApproval(exe, Noon.AddHours(1)));
        Assert.True(_engine.EvaluateApp(T.Ctx(WildcardPolicy(), Noon, o: o), exe).Allowed);
    }

    [Fact]
    public void Wildcard_SpecificRulesWin()
    {
        var p = WildcardPolicy(b => b.Rule("winword.exe", AppActions.Allow).Rule("minecraft.exe", AppActions.Limit, 30));
        var ctx = T.Ctx(p, Noon);
        Assert.True(_engine.EvaluateApp(ctx, "WINWORD.EXE").Allowed);
        var mc = _engine.EvaluateApp(ctx, "minecraft.exe");
        Assert.True(mc.Allowed);
        Assert.Equal(30, mc.MinutesRemaining);
        Assert.False(_engine.EvaluateApp(ctx, "fortnite.exe").Allowed);
    }

    [Theory]
    [InlineData(@"C:\Windows\explorer.exe")]
    [InlineData(@"C:\Windows\System32\notepad.exe")]
    [InlineData(@"C:\Windows\SystemApps\MicrosoftWindows.Client.CBS_cw5n1h2txyewy\SearchHost.exe")]
    [InlineData(@"C:\Program Files\WindowsApps\Microsoft.WindowsCalculator_11.2_x64__8wekyb3d8bbwe\CalculatorApp.exe")]
    [InlineData(@"C:\Program Files\KinGuard\KinGuard.Tray.exe")]
    [InlineData("explorer.exe")]
    [InlineData("backgroundTaskHost.exe")]
    public void Wildcard_NeverBlocksWindowsOrKinGuard(string exe)
    {
        Assert.True(_engine.EvaluateApp(T.Ctx(WildcardPolicy(), Noon), exe).Allowed);
    }

    [Fact]
    public void ExplicitRule_StillAppliesToWindowsBinaries()
    {
        var p = WildcardPolicy(b => b.Rule("notepad.exe", AppActions.Block));
        Assert.Equal(AppVerdict.Blocked, _engine.EvaluateApp(T.Ctx(p, Noon), @"C:\Windows\System32\notepad.exe").Verdict);
    }

    [Fact]
    public void Wildcard_ForOtherPlatform_IsIgnored()
    {
        var p = T.Policy(b => b.Rule(AppActions.Wildcard, AppActions.Block, approval: true, platform: Platforms.Android));
        Assert.True(_engine.EvaluateApp(T.Ctx(p, Noon), "game.exe").Allowed);
    }

    [Fact]
    public void ServerAddedAllowRule_AfterApproval_Wins()
    {
        // Backend answers an approved unblock_app by adding { appId, platform: "windows", action: "allow" }.
        var p = WildcardPolicy(b => b.Rule("game.exe", AppActions.Allow));
        Assert.True(_engine.EvaluateApp(T.Ctx(p, Noon), @"D:\Games\game.exe").Allowed);
    }
}
