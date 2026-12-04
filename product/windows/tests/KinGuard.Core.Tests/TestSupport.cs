using KinGuard.Core.Contract;
using KinGuard.Core.Policies;
using KinGuard.Core.Time;

namespace KinGuard.Core.Tests;

internal sealed class FakeClock : ISystemClock
{
    public FakeClock(DateTimeOffset utc) => UtcNow = utc;
    public DateTimeOffset UtcNow { get; set; }
    public TimeSpan Monotonic { get; set; } = TimeSpan.FromHours(1);

    /// <summary>Real time passing: both clocks advance.</summary>
    public void Advance(TimeSpan d) { UtcNow += d; Monotonic += d; }

    /// <summary>User changes the wall clock: only the wall clock moves.</summary>
    public void SetWall(DateTimeOffset utc) => UtcNow = utc;
}

internal static class T
{
    /// <summary>Fixed UTC+0 zone without DST so wall-clock == UTC in most tests.</summary>
    public static readonly TimeZoneInfo Utc = TimeZoneInfo.Utc;

    public static readonly TimeZoneInfo Plus2 = TimeZoneInfo.CreateCustomTimeZone("Test+2", TimeSpan.FromHours(2), "Test+2", "Test+2");

    /// <summary>2026-12-04 is a Friday.</summary>
    public static DateTimeOffset At(int day, int hour, int minute = 0) => new(2026, 12, day, hour, minute, 0, TimeSpan.Zero);

    public static Schedule Sched(string start, string end, string mode = ScheduleModes.BlockAll, params int[] days) => new()
    {
        Id = Guid.NewGuid().ToString(),
        Name = $"{start}-{end}",
        Start = start,
        End = end,
        Mode = mode,
        Days = days.Length == 0 ? new[] { 0, 1, 2, 3, 4, 5, 6 } : days,
    };

    public static Policy Policy(Action<PolicyBuilder>? configure = null)
    {
        var b = new PolicyBuilder();
        configure?.Invoke(b);
        return b.Build();
    }

    public static EvaluationContext Ctx(Policy p, DateTimeOffset now, UsageLedger? usage = null, AgentOverrides? o = null, TimeZoneInfo? tz = null)
    {
        var zone = tz ?? Utc;
        return new EvaluationContext(p, now, zone, usage ?? new UsageLedger(DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, zone).DateTime)), o ?? new AgentOverrides());
    }

    public static UsageLedger Usage(DateTimeOffset day, int totalMinutes, params (string App, int Minutes)[] apps)
    {
        var l = new UsageLedger(DateOnly.FromDateTime(day.UtcDateTime));
        var appTotal = 0;
        foreach (var (app, m) in apps)
        {
            l.AppSeconds[AppIds.Normalize(app)] = m * 60;
            appTotal += m;
        }
        l.TotalSeconds = Math.Max(totalMinutes, appTotal) * 60;
        return l;
    }
}

internal sealed class PolicyBuilder
{
    public long Version = 1;
    public DateTimeOffset UpdatedAt = T.At(4, 0);
    public bool Paused;
    public DateTimeOffset? PausedUntil;
    public int? Budget;
    public int Bonus;
    public List<Schedule> Schedules = new();
    public List<AppRule> Apps = new();
    public WebPolicy Web = new();

    public PolicyBuilder Rule(string appId, string action, int? limit = null, bool? approval = null, string platform = Platforms.Windows)
    {
        Apps.Add(new AppRule { AppId = appId, Action = action, DailyLimitMinutes = limit, RequiresApproval = approval, Platform = platform });
        return this;
    }

    public Policy Build() => new()
    {
        ChildId = "child-1",
        Version = Version,
        UpdatedAt = UpdatedAt,
        Paused = Paused,
        PausedUntil = PausedUntil,
        DailyBudgetMinutes = Budget,
        BonusMinutesToday = Bonus,
        Schedules = Schedules,
        AppRules = Apps,
        Web = Web,
    };
}
