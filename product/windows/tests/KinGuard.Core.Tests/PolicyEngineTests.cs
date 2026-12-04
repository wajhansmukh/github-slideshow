using KinGuard.Core.Contract;
using KinGuard.Core.Policies;

namespace KinGuard.Core.Tests;

public class PolicyEngineTests
{
    private readonly PolicyEngine _engine = new();
    private static readonly DateTimeOffset Noon = T.At(4, 12); // Friday

    [Fact]
    public void EmptyPolicy_NothingRestricted()
    {
        var s = _engine.Evaluate(T.Ctx(Policy.Empty, Noon));
        Assert.False(s.Locked);
        Assert.Null(s.MinutesRemaining);
        Assert.True(_engine.EvaluateApp(T.Ctx(Policy.Empty, Noon), "game.exe").Allowed);
    }

    // ------------------------------------------------------------ paused

    [Fact]
    public void Paused_LocksIndefinitely()
    {
        var s = _engine.Evaluate(T.Ctx(T.Policy(b => b.Paused = true), Noon));
        Assert.Equal(LockReason.Paused, s.LockReason);
        Assert.Null(s.LockedUntil);
    }

    [Fact]
    public void PausedUntil_InFuture_Locks_InPast_DoesNot()
    {
        var until = Noon.AddMinutes(30);
        var p = T.Policy(b => { b.Paused = true; b.PausedUntil = until; });
        var s = _engine.Evaluate(T.Ctx(p, Noon));
        Assert.Equal(LockReason.Paused, s.LockReason);
        Assert.Equal(until, s.LockedUntil);
        Assert.False(_engine.Evaluate(T.Ctx(p, until)).Locked);
    }

    [Fact]
    public void PausedTakesPrecedenceOverEverything()
    {
        var p = T.Policy(b => { b.Paused = true; b.Budget = 0; b.Schedules.Add(T.Sched("00:00", "00:00")); });
        var o = new AgentOverrides { ManualLock = true };
        Assert.Equal(LockReason.Paused, _engine.Evaluate(T.Ctx(p, Noon, o: o)).LockReason);
    }

    // ------------------------------------------------------------ manual lock

    [Fact]
    public void ManualLock_LocksUntilExpiry()
    {
        var o = new AgentOverrides { ManualLock = true, ManualLockUntil = Noon.AddMinutes(10) };
        Assert.Equal(LockReason.ManualLock, _engine.Evaluate(T.Ctx(Policy.Empty, Noon, o: o)).LockReason);
        Assert.False(_engine.Evaluate(T.Ctx(Policy.Empty, Noon.AddMinutes(10), o: o)).Locked);
    }

    [Fact]
    public void ManualLock_BeatsSchedule()
    {
        var p = T.Policy(b => b.Schedules.Add(T.Sched("11:00", "13:00")));
        var o = new AgentOverrides { ManualLock = true };
        Assert.Equal(LockReason.ManualLock, _engine.Evaluate(T.Ctx(p, Noon, o: o)).LockReason);
    }

    // ------------------------------------------------------------ schedules

    [Fact]
    public void BlockAllSchedule_LocksWithEndTime()
    {
        var p = T.Policy(b => b.Schedules.Add(T.Sched("21:00", "07:00")));
        var s = _engine.Evaluate(T.Ctx(p, T.At(4, 22)));
        Assert.Equal(LockReason.Schedule, s.LockReason);
        Assert.Equal(T.At(5, 7), s.LockedUntil);
        Assert.False(_engine.Evaluate(T.Ctx(p, T.At(5, 7))).Locked);
    }

    [Fact]
    public void Schedule_UsesDeviceLocalTime()
    {
        // 21:00–07:00 local in UTC+2. 19:30 UTC = 21:30 local → locked; 18:30 UTC = 20:30 local → not.
        var p = T.Policy(b => b.Schedules.Add(T.Sched("21:00", "07:00")));
        Assert.True(_engine.Evaluate(T.Ctx(p, T.At(4, 19, 30), tz: T.Plus2)).Locked);
        Assert.False(_engine.Evaluate(T.Ctx(p, T.At(4, 18, 30), tz: T.Plus2)).Locked);
        Assert.Equal(T.At(5, 5), _engine.Evaluate(T.Ctx(p, T.At(4, 19, 30), tz: T.Plus2)).LockedUntil);
    }

    [Fact]
    public void OverlappingBlockSchedules_ReportLatestEnd()
    {
        var p = T.Policy(b => { b.Schedules.Add(T.Sched("11:00", "13:00")); b.Schedules.Add(T.Sched("11:30", "14:00")); });
        Assert.Equal(T.At(4, 14), _engine.Evaluate(T.Ctx(p, Noon)).LockedUntil);
    }

    [Fact]
    public void SuppressedSchedule_DoesNotLock()
    {
        var p = T.Policy(b => b.Schedules.Add(T.Sched("11:00", "13:00")));
        var o = new AgentOverrides { ScheduleSuppressedUntil = T.At(4, 13) };
        Assert.False(_engine.Evaluate(T.Ctx(p, Noon, o: o)).Locked);
    }

    [Fact]
    public void AllowListOnlySchedule_DoesNotLock_ButRestrictsApps()
    {
        var p = T.Policy(b =>
        {
            b.Schedules.Add(T.Sched("08:00", "15:00", ScheduleModes.AllowListOnly));
            b.Rule("winword.exe", AppActions.Allow);
            b.Rule("chrome.exe", AppActions.Limit, 60);
        });
        var ctx = T.Ctx(p, Noon);
        var s = _engine.Evaluate(ctx);
        Assert.False(s.Locked);
        Assert.True(s.AllowListOnly);
        Assert.Equal(AppVerdict.Allowed, _engine.EvaluateApp(ctx, "WINWORD.EXE").Verdict);
        Assert.Equal(AppVerdict.NotOnAllowList, _engine.EvaluateApp(ctx, "minecraft.exe").Verdict);
        Assert.Equal(AppVerdict.NotOnAllowList, _engine.EvaluateApp(ctx, "chrome.exe").Verdict); // limit ≠ allow
        Assert.Equal(AppVerdict.AlwaysAllowed, _engine.EvaluateApp(ctx, "explorer.exe").Verdict);
    }

    [Fact]
    public void BlockAll_WinsOverAllowListOnly_WhenBothActive()
    {
        var p = T.Policy(b =>
        {
            b.Schedules.Add(T.Sched("08:00", "15:00", ScheduleModes.AllowListOnly));
            b.Schedules.Add(T.Sched("11:00", "13:00"));
        });
        Assert.Equal(LockReason.Schedule, _engine.Evaluate(T.Ctx(p, Noon)).LockReason);
    }

    [Fact]
    public void ScheduleOnOtherDay_Ignored()
    {
        var p = T.Policy(b => b.Schedules.Add(T.Sched("00:00", "00:00", ScheduleModes.BlockAll, 0, 6))); // weekends
        Assert.False(_engine.Evaluate(T.Ctx(p, Noon)).Locked);
    }

    // ------------------------------------------------------------ budget

    [Fact]
    public void Budget_RemainingCountsDown()
    {
        var p = T.Policy(b => b.Budget = 120);
        var s = _engine.Evaluate(T.Ctx(p, Noon, T.Usage(Noon, 45)));
        Assert.False(s.Locked);
        Assert.Equal(75, s.MinutesRemaining);
        Assert.Equal(45, s.UsedMinutesToday);
        Assert.Equal(120, s.TotalAllowanceMinutes);
    }

    [Fact]
    public void Budget_Exhausted_LocksUntilLocalMidnight()
    {
        var p = T.Policy(b => b.Budget = 60);
        var s = _engine.Evaluate(T.Ctx(p, Noon, T.Usage(Noon, 60)));
        Assert.Equal(LockReason.BudgetExhausted, s.LockReason);
        Assert.Equal(0, s.MinutesRemaining);
        Assert.Equal(T.At(5, 0), s.LockedUntil);
    }

    [Fact]
    public void Budget_Zero_LocksImmediately()
    {
        Assert.Equal(LockReason.BudgetExhausted, _engine.Evaluate(T.Ctx(T.Policy(b => b.Budget = 0), Noon)).LockReason);
    }

    [Fact]
    public void Budget_UsageFromYesterday_IsIgnored()
    {
        var p = T.Policy(b => b.Budget = 60);
        var yesterday = T.Usage(T.At(3, 12), 600);
        Assert.Equal(60, _engine.Evaluate(T.Ctx(p, Noon, yesterday)).MinutesRemaining);
    }

    [Fact]
    public void Bonus_AddsWhenPolicyUpdatedToday()
    {
        var p = T.Policy(b => { b.Budget = 60; b.Bonus = 30; b.UpdatedAt = T.At(4, 9); });
        var s = _engine.Evaluate(T.Ctx(p, Noon, T.Usage(Noon, 70)));
        Assert.False(s.Locked);
        Assert.Equal(20, s.MinutesRemaining);
    }

    [Fact]
    public void Bonus_FromYesterdaysPolicy_DoesNotCarryOver()
    {
        var p = T.Policy(b => { b.Budget = 60; b.Bonus = 30; b.UpdatedAt = T.At(3, 20); });
        Assert.Equal(LockReason.BudgetExhausted, _engine.Evaluate(T.Ctx(p, Noon, T.Usage(Noon, 70))).LockReason);
    }

    [Fact]
    public void LocalGrant_AddsUntilSupersededByNewerPolicy()
    {
        var o = new AgentOverrides();
        o.TimeGrants.Add(new TimeGrant("r1", 15, new DateOnly(2026, 12, 4), T.At(4, 11)));
        var older = T.Policy(b => { b.Budget = 60; b.UpdatedAt = T.At(4, 9); });
        Assert.Equal(15, _engine.Evaluate(T.Ctx(older, Noon, T.Usage(Noon, 60), o)).MinutesRemaining);

        // Server folded the grant into bonusMinutesToday and pushed a newer policy → not double counted.
        var newer = T.Policy(b => { b.Budget = 60; b.Bonus = 15; b.UpdatedAt = T.At(4, 11, 1); });
        Assert.Equal(15, _engine.Evaluate(T.Ctx(newer, Noon, T.Usage(Noon, 60), o)).MinutesRemaining);
    }

    [Fact]
    public void Bonus_WithoutBudget_IsIrrelevant()
    {
        var p = T.Policy(b => b.Bonus = 30);
        Assert.Null(_engine.Evaluate(T.Ctx(p, Noon, T.Usage(Noon, 900))).MinutesRemaining);
    }

    [Fact]
    public void ScheduleBeatsBudget_InLockReason()
    {
        var p = T.Policy(b => { b.Budget = 0; b.Schedules.Add(T.Sched("11:00", "13:00")); });
        Assert.Equal(LockReason.Schedule, _engine.Evaluate(T.Ctx(p, Noon)).LockReason);
    }

    // ------------------------------------------------------------ apps

    [Theory]
    [InlineData("fortnite.exe")]
    [InlineData("FORTNITE.EXE")]
    [InlineData("fortnite")]
    [InlineData(@"C:\Program Files\Epic\Fortnite.exe")]
    public void BlockRule_MatchesExeNameVariants(string candidate)
    {
        var p = T.Policy(b => b.Rule("Fortnite.exe", AppActions.Block));
        Assert.Equal(AppVerdict.Blocked, _engine.EvaluateApp(T.Ctx(p, Noon), candidate).Verdict);
    }

    [Fact]
    public void RulesForOtherPlatforms_AreIgnored()
    {
        var p = T.Policy(b => b.Rule("com.roblox.client", AppActions.Block, platform: Platforms.Android).Rule("roblox.exe", AppActions.Block, platform: Platforms.Ios));
        Assert.True(_engine.EvaluateApp(T.Ctx(p, Noon), "roblox.exe").Allowed);
    }

    [Fact]
    public void RuleWithEmptyPlatform_AppliesToWindows()
    {
        var p = T.Policy(b => b.Rule("roblox.exe", AppActions.Block, platform: ""));
        Assert.False(_engine.EvaluateApp(T.Ctx(p, Noon), "roblox.exe").Allowed);
    }

    [Fact]
    public void MostRestrictiveDuplicateRuleWins()
    {
        var p = T.Policy(b => b.Rule("x.exe", AppActions.Allow).Rule("x.exe", AppActions.Block).Rule("x.exe", AppActions.Limit, 10));
        Assert.Equal(AppVerdict.Blocked, _engine.EvaluateApp(T.Ctx(p, Noon), "x.exe").Verdict);
    }

    [Fact]
    public void LimitRule_AllowsUntilLimitThenBlocks()
    {
        var p = T.Policy(b => b.Rule("minecraft.exe", AppActions.Limit, 60));
        var under = _engine.EvaluateApp(T.Ctx(p, Noon, T.Usage(Noon, 0, ("minecraft.exe", 45))), "minecraft.exe");
        Assert.True(under.Allowed);
        Assert.Equal(15, under.MinutesRemaining);

        var over = _engine.EvaluateApp(T.Ctx(p, Noon, T.Usage(Noon, 0, ("minecraft", 60))), "minecraft.exe");
        Assert.Equal(AppVerdict.LimitReached, over.Verdict);
    }

    [Fact]
    public void LimitRule_WithoutMinutes_IsAllowed()
    {
        var p = T.Policy(b => b.Rule("a.exe", AppActions.Limit));
        Assert.True(_engine.EvaluateApp(T.Ctx(p, Noon), "a.exe").Allowed);
    }

    [Fact]
    public void RequiresApproval_BlocksUntilApproved()
    {
        var p = T.Policy(b => b.Rule("steam.exe", AppActions.Allow, approval: true));
        Assert.Equal(AppVerdict.RequiresApproval, _engine.EvaluateApp(T.Ctx(p, Noon), "steam.exe").Verdict);

        var o = new AgentOverrides();
        o.AppApprovals.Add(new AppApproval("steam", Noon.AddHours(1)));
        Assert.True(_engine.EvaluateApp(T.Ctx(p, Noon, o: o), "steam.exe").Allowed);
        Assert.False(_engine.EvaluateApp(T.Ctx(p, Noon.AddHours(1), o: o), "steam.exe").Allowed); // expired
    }

    [Fact]
    public void ApprovalUnblocksBlockedApp()
    {
        var p = T.Policy(b => b.Rule("game.exe", AppActions.Block));
        var o = new AgentOverrides();
        o.AppApprovals.Add(new AppApproval("game.exe", Noon.AddHours(1)));
        Assert.True(_engine.EvaluateApp(T.Ctx(p, Noon, o: o), "game.exe").Allowed);
    }

    [Fact]
    public void ApprovalAllowsAppDuringAllowListOnly()
    {
        var p = T.Policy(b => b.Schedules.Add(T.Sched("08:00", "15:00", ScheduleModes.AllowListOnly)));
        var o = new AgentOverrides();
        o.AppApprovals.Add(new AppApproval("calc.exe", Noon.AddHours(1)));
        Assert.True(_engine.EvaluateApp(T.Ctx(p, Noon, o: o), "calc.exe").Allowed);
    }

    [Fact]
    public void DeviceLocked_BlocksNonCriticalApps()
    {
        var p = T.Policy(b => b.Paused = true);
        var ctx = T.Ctx(p, Noon);
        Assert.Equal(AppVerdict.DeviceLocked, _engine.EvaluateApp(ctx, "notepad.exe").Verdict);
        Assert.Equal(AppVerdict.AlwaysAllowed, _engine.EvaluateApp(ctx, "winlogon.exe").Verdict);
    }

    [Theory]
    [InlineData("explorer.exe")]
    [InlineData("KinGuard.Tray.exe")]
    [InlineData("csrss.exe")]
    [InlineData("LogonUI.exe")]
    public void SystemCriticalProcesses_CannotBeBlockedByPolicy(string exe)
    {
        var p = T.Policy(b => b.Rule(exe, AppActions.Block));
        Assert.Equal(AppVerdict.AlwaysAllowed, _engine.EvaluateApp(T.Ctx(p, Noon), exe).Verdict);
    }

    [Fact]
    public void EmptyAppId_IsAlwaysAllowed() => Assert.True(_engine.EvaluateApp(T.Ctx(Policy.Empty, Noon), "  ").Allowed);
}
