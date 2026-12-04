namespace KinGuard.Core.Policies;

/// <summary>
/// Foreground screen-time accounting for one device-local calendar day. Not thread-safe; the owner
/// (AgentCore) serialises access. Serialisable with System.Text.Json so it survives service restarts
/// (otherwise a reboot would reset the daily budget — a trivial bypass).
/// </summary>
public sealed class UsageLedger
{
    public DateOnly Date { get; set; }
    public double TotalSeconds { get; set; }
    /// <summary>Normalised app id (see <see cref="AppIds.Normalize"/>) → seconds in the foreground today.</summary>
    public Dictionary<string, double> AppSeconds { get; set; } = new(StringComparer.Ordinal);
    /// <summary>Minutes per app already reported in app_usage events today (so we only send deltas).</summary>
    public Dictionary<string, int> ReportedMinutes { get; set; } = new(StringComparer.Ordinal);

    public UsageLedger() { }

    public UsageLedger(DateOnly date) => Date = date;

    /// <summary>Starts a new day if <paramref name="today"/> differs. Returns the previous day's ledger when rolled.</summary>
    public UsageLedger? RollTo(DateOnly today)
    {
        if (today == Date) return null;
        var previous = Clone();
        Date = today;
        TotalSeconds = 0;
        AppSeconds.Clear();
        ReportedMinutes.Clear();
        return previous;
    }

    /// <summary>
    /// Adds foreground time. <paramref name="appId"/> may be null when the user is active but the foreground
    /// app is unknown (it still counts toward the daily budget). Negative/huge deltas are clamped: a single
    /// sample can never exceed <paramref name="maxSample"/> (defends against clock jumps inflating usage).
    /// </summary>
    public void Add(DateOnly today, string? appId, TimeSpan delta, TimeSpan? maxSample = null)
    {
        RollTo(today);
        var max = maxSample ?? TimeSpan.FromMinutes(2);
        if (delta <= TimeSpan.Zero) return;
        if (delta > max) delta = max;
        TotalSeconds += delta.TotalSeconds;
        var key = AppIds.Normalize(appId);
        if (key.Length > 0)
        {
            AppSeconds.TryGetValue(key, out var s);
            AppSeconds[key] = s + delta.TotalSeconds;
        }
    }

    public int TotalMinutes => (int)Math.Floor(TotalSeconds / 60.0);

    public int AppMinutes(string appId) =>
        AppSeconds.TryGetValue(AppIds.Normalize(appId), out var s) ? (int)Math.Floor(s / 60.0) : 0;

    /// <summary>Per-app minute deltas not yet reported; marks them reported. Returns (exeName, totalMinutesToday).</summary>
    public IReadOnlyList<(string AppId, int MinutesToday)> TakeUnreported()
    {
        var list = new List<(string, int)>();
        foreach (var (app, secs) in AppSeconds)
        {
            var mins = (int)Math.Floor(secs / 60.0);
            ReportedMinutes.TryGetValue(app, out var reported);
            if (mins > reported)
            {
                ReportedMinutes[app] = mins;
                list.Add((AppIds.ToExeName(app), mins));
            }
        }
        return list;
    }

    public UsageLedger Clone() => new()
    {
        Date = Date,
        TotalSeconds = TotalSeconds,
        AppSeconds = new Dictionary<string, double>(AppSeconds, StringComparer.Ordinal),
        ReportedMinutes = new Dictionary<string, int>(ReportedMinutes, StringComparer.Ordinal),
    };
}
