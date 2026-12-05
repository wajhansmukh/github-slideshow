using KinGuard.Core.Contract;
using PolicyModel = KinGuard.Core.Contract.Policy;

namespace KinGuard.Core.Policies;

public enum LockReason
{
    None,
    Paused,
    ManualLock,
    Schedule,
    BudgetExhausted,
}

public enum AppVerdict
{
    Allowed,
    AlwaysAllowed,
    Blocked,
    LimitReached,
    RequiresApproval,
    NotOnAllowList,
    DeviceLocked,
    /// <summary>Browser we cannot manage (or a managed browser running from a portable location). Loophole closing.</summary>
    UnmanagedBrowser,
    /// <summary>VPN / proxy / circumvention client. Loophole closing.</summary>
    VpnOrProxyClient,
}

public sealed record EvaluationContext(
    PolicyModel Policy,
    DateTimeOffset NowUtc,
    TimeZoneInfo TimeZone,
    UsageLedger Usage,
    AgentOverrides Overrides)
{
    public DateTime LocalNow => TimeZoneInfo.ConvertTime(NowUtc, TimeZone).DateTime;
    public DateOnly Today => DateOnly.FromDateTime(LocalNow);
}

public sealed record DeviceStatus
{
    public bool Locked => LockReason != LockReason.None;
    public LockReason LockReason { get; init; }
    /// <summary>When the current lock is expected to lift on its own (null = indefinitely / until parent acts / tomorrow).</summary>
    public DateTimeOffset? LockedUntil { get; init; }
    /// <summary>Schedule causing a lock or allow-list restriction.</summary>
    public Schedule? ActiveSchedule { get; init; }
    public bool AllowListOnly { get; init; }
    /// <summary>Minutes of daily budget left (null = no daily budget).</summary>
    public int? MinutesRemaining { get; init; }
    public int UsedMinutesToday { get; init; }
    public int? TotalAllowanceMinutes { get; init; }
    public ScheduleWindow? NextSchedule { get; init; }
}

public sealed record AppDecision(AppVerdict Verdict, string AppId, int? MinutesRemaining = null, string? Detail = null)
{
    public bool Allowed => Verdict is AppVerdict.Allowed or AppVerdict.AlwaysAllowed;
}

/// <summary>
/// Pure, deterministic policy evaluation. No I/O, no clock reads: everything comes in through
/// <see cref="EvaluationContext"/>, which is what makes it exhaustively unit-testable.
///
/// Precedence for device lock: paused → lock_now → block_all schedule → daily budget exhausted.
/// </summary>
public sealed class PolicyEngine
{
    private readonly HardeningOptions _hardening;

    public PolicyEngine(HardeningOptions? hardening = null) => _hardening = hardening ?? HardeningOptions.Default;

    public DeviceStatus Evaluate(EvaluationContext ctx)
    {
        var p = ctx.Policy;
        var now = ctx.NowUtc;
        var local = ctx.LocalNow;
        var o = ctx.Overrides;
        var used = ctx.Usage.Date == ctx.Today ? ctx.Usage.TotalMinutes : 0;

        int? allowance = null, remaining = null;
        if (p.DailyBudgetMinutes is { } budget)
        {
            allowance = Math.Max(0, budget) + EffectiveBonusMinutes(ctx);
            remaining = Math.Max(0, allowance.Value - used);
        }

        var active = ScheduleMath.ActiveAt(p.Schedules, local).ToList();
        var suppressed = o.ScheduleSuppressedUntil is { } su && su > now;
        var blockAll = suppressed ? null : active.Where(w => w.Schedule.Mode == ScheduleModes.BlockAll)
            .OrderByDescending(w => w.LocalEnd).FirstOrDefault();
        var allowOnly = suppressed ? null : active.FirstOrDefault(w => w.Schedule.Mode == ScheduleModes.AllowListOnly);
        var next = ScheduleMath.NextStart(p.Schedules, local);

        var status = new DeviceStatus
        {
            MinutesRemaining = remaining,
            UsedMinutesToday = used,
            TotalAllowanceMinutes = allowance,
            NextSchedule = next,
            AllowListOnly = allowOnly is not null,
            ActiveSchedule = allowOnly?.Schedule,
        };

        if (p.Paused && (p.PausedUntil is null || p.PausedUntil > now))
            return status with { LockReason = LockReason.Paused, LockedUntil = p.PausedUntil };

        if (o.ManualLock && (o.ManualLockUntil is null || o.ManualLockUntil > now))
            return status with { LockReason = LockReason.ManualLock, LockedUntil = o.ManualLockUntil };

        if (blockAll is not null)
            return status with
            {
                LockReason = LockReason.Schedule,
                ActiveSchedule = blockAll.Schedule,
                LockedUntil = ToUtc(blockAll.LocalEnd, ctx.TimeZone),
            };

        if (remaining is 0)
        {
            var tomorrow = ctx.Today.AddDays(1).ToDateTime(TimeOnly.MinValue);
            return status with { LockReason = LockReason.BudgetExhausted, LockedUntil = ToUtc(tomorrow, ctx.TimeZone) };
        }

        return status;
    }

    /// <summary>Decides whether <paramref name="appIdOrPath"/> (exe name or full path) may run right now.</summary>
    public AppDecision EvaluateApp(EvaluationContext ctx, string appIdOrPath, DeviceStatus? status = null)
    {
        var id = AppIds.Normalize(appIdOrPath);
        var exe = AppIds.ToExeName(id);
        if (id.Length == 0 || AppIds.IsSystemCritical(id)) return new AppDecision(AppVerdict.AlwaysAllowed, exe);

        status ??= Evaluate(ctx);
        if (status.Locked) return new AppDecision(AppVerdict.DeviceLocked, exe, Detail: status.LockReason.ToString());

        var rule = FindRule(ctx.Policy, appIdOrPath);
        var approved = ctx.Overrides.AppApprovals.Any(a => AppIds.Equal(a.AppId, id) && a.ExpiresAt > ctx.NowUtc);
        var explicitlyAllowed = rule is not null && string.Equals(rule.Action, AppActions.Allow, StringComparison.OrdinalIgnoreCase);

        // Loophole closing runs before ordinary rules; a parent's explicit "allow" rule (or an approval) overrides it.
        var kind = ExecutableClassifier.Classify(appIdOrPath);
        // An "allow firefox.exe" rule must not let Tor Browser (also firefox.exe) through.
        var torDisguisedAsBrowser = kind == ExeKind.VpnOrProxyClient && id is "firefox" or "chrome" or "msedge";
        if ((!explicitlyAllowed && !approved) || torDisguisedAsBrowser)
        {
            switch (kind)
            {
                case ExeKind.UnmanagedBrowser when _hardening.BlockUnmanagedBrowsers:
                    return new AppDecision(AppVerdict.UnmanagedBrowser, exe, Detail: "unmanaged");
                case ExeKind.PortableBrowser when _hardening.BlockUnmanagedBrowsers:
                    return new AppDecision(AppVerdict.UnmanagedBrowser, exe, Detail: "portable");
                case ExeKind.VpnOrProxyClient when _hardening.BlockVpnAndProxyClients || ctx.Policy.Web.BlockVpnAndProxyApps:
                    return new AppDecision(AppVerdict.VpnOrProxyClient, exe);
            }
        }

        if (status.AllowListOnly)
        {
            if (rule is null || !string.Equals(rule.Action, AppActions.Allow, StringComparison.OrdinalIgnoreCase))
                return approved
                    ? new AppDecision(AppVerdict.Allowed, exe, Detail: "approved")
                    : new AppDecision(AppVerdict.NotOnAllowList, exe, Detail: status.ActiveSchedule?.Name);
        }

        if (rule is null) return new AppDecision(AppVerdict.Allowed, exe);

        var wildcard = rule.AppId.Trim() == AppActions.Wildcard;
        if (rule.RequiresApproval == true && !approved)
            return new AppDecision(AppVerdict.RequiresApproval, exe, Detail: wildcard ? "wildcard" : null);

        switch (rule.Action.ToLowerInvariant())
        {
            case AppActions.Block:
                return approved
                    ? new AppDecision(AppVerdict.Allowed, exe, Detail: "approved")
                    : new AppDecision(AppVerdict.Blocked, exe, Detail: wildcard ? "wildcard" : null);
            case AppActions.Limit when rule.DailyLimitMinutes is { } limit:
                var used = ctx.Usage.Date == ctx.Today ? ctx.Usage.AppMinutes(id) : 0;
                var left = Math.Max(0, limit - used);
                if (left == 0 && !approved) return new AppDecision(AppVerdict.LimitReached, exe, 0);
                return new AppDecision(AppVerdict.Allowed, exe, left);
            default:
                return new AppDecision(AppVerdict.Allowed, exe);
        }
    }

    /// <summary>
    /// Windows rules only (empty platform treated as "any"); the most restrictive specific match wins. If no specific rule
    /// matches, the v1.4 wildcard rule (appId "*") applies — except to Windows' own binaries (anything under \Windows\)
    /// and KinGuard/system-critical processes, which a wildcard must never break.
    /// </summary>
    public static AppRule? FindRule(PolicyModel policy, string appIdOrPath)
    {
        var id = AppIds.Normalize(appIdOrPath);
        var windowsRules = policy.AppRules
            .Where(r => string.IsNullOrEmpty(r.Platform) || string.Equals(r.Platform, Platforms.Windows, StringComparison.OrdinalIgnoreCase))
            .ToList();
        var specific = windowsRules
            .Where(r => r.AppId.Trim() != AppActions.Wildcard && AppIds.Normalize(r.AppId) == id)
            .OrderBy(r => Restrictiveness(r))
            .FirstOrDefault();
        if (specific is not null) return specific;
        if (ExecutableClassifier.IsWindowsComponent(appIdOrPath)) return null;
        return windowsRules.Where(r => r.AppId.Trim() == AppActions.Wildcard).OrderBy(r => Restrictiveness(r)).FirstOrDefault();
    }

    private static int Restrictiveness(AppRule r) => r.Action.ToLowerInvariant() switch
    {
        AppActions.Block => 0,
        AppActions.Limit => 1,
        _ => 2,
    };

    /// <summary>
    /// bonusMinutesToday only counts if the policy was last updated on the device-local "today"
    /// (otherwise yesterday's bonus would leak into today). Local grants from approved more_time
    /// requests count until a newer policy supersedes them.
    /// </summary>
    public static int EffectiveBonusMinutes(EvaluationContext ctx)
    {
        var p = ctx.Policy;
        var policyDay = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(p.UpdatedAt, ctx.TimeZone).DateTime);
        var bonus = policyDay == ctx.Today ? Math.Max(0, p.BonusMinutesToday) : 0;
        bonus += ctx.Overrides.TimeGrants
            .Where(g => g.Date == ctx.Today && g.GrantedAt > p.UpdatedAt)
            .Sum(g => Math.Max(0, g.Minutes));
        return bonus;
    }

    private static DateTimeOffset ToUtc(DateTime local, TimeZoneInfo tz)
    {
        var unspecified = DateTime.SpecifyKind(local, DateTimeKind.Unspecified);
        // Wall-clock times that fall in a DST gap are shifted forward by an hour.
        if (tz.IsInvalidTime(unspecified)) unspecified = unspecified.AddHours(1);
        return new DateTimeOffset(TimeZoneInfo.ConvertTimeToUtc(unspecified, tz), TimeSpan.Zero);
    }
}
