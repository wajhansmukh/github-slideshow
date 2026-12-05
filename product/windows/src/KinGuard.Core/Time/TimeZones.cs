namespace KinGuard.Core.Time;

/// <summary>
/// Resolves the zone in which "today" is evaluated (CONTRACT v1.1 Child.timeZone).
/// Order: Child.timeZone from the server (pair response / policy extension) → locally configured default
/// (installer, UAE build = "Asia/Dubai") → UTC (the contract's "missing = UTC").
/// </summary>
public static class TimeZones
{
    /// <summary>Launch-market default (UAE). Overridable per install; see CONTRACT-NOTES.md.</summary>
    public const string LaunchDefault = "Asia/Dubai";

    // Windows ids for common IANA ids, used if ICU/IANA lookup is unavailable (e.g. NLS mode on old Windows builds).
    private static readonly Dictionary<string, string> IanaToWindows = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Asia/Dubai"] = "Arabian Standard Time",
        ["Asia/Muscat"] = "Arabian Standard Time",
        ["Asia/Riyadh"] = "Arab Standard Time",
        ["Asia/Qatar"] = "Arab Standard Time",
        ["Asia/Kuwait"] = "Arab Standard Time",
        ["Asia/Bahrain"] = "Arab Standard Time",
        ["Africa/Cairo"] = "Egypt Standard Time",
        ["Europe/London"] = "GMT Standard Time",
        ["America/New_York"] = "Eastern Standard Time",
        ["UTC"] = "UTC",
        ["Etc/UTC"] = "UTC",
    };

    public static TimeZoneInfo? TryFind(string? id)
    {
        if (string.IsNullOrWhiteSpace(id)) return null;
        id = id.Trim();
        try { return TimeZoneInfo.FindSystemTimeZoneById(id); }
        catch (Exception e) when (e is TimeZoneNotFoundException or InvalidTimeZoneException) { }
        if (IanaToWindows.TryGetValue(id, out var win))
        {
            try { return TimeZoneInfo.FindSystemTimeZoneById(win); }
            catch (Exception e) when (e is TimeZoneNotFoundException or InvalidTimeZoneException) { }
        }
        if (id == LaunchDefault) // last resort: Gulf Standard Time has no DST, a fixed +04:00 zone is exact
            return TimeZoneInfo.CreateCustomTimeZone(LaunchDefault, TimeSpan.FromHours(4), "Gulf Standard Time", "Gulf Standard Time");
        return null;
    }

    public static TimeZoneInfo Resolve(string? childTimeZone, string? configuredDefault) =>
        TryFind(childTimeZone) ?? TryFind(configuredDefault) ?? TimeZoneInfo.Utc;
}
