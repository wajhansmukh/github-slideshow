using System.Globalization;
using KinGuard.Core.Contract;

namespace KinGuard.Core.Policies;

/// <summary>A concrete occurrence of a schedule in device-local wall-clock time.</summary>
public sealed record ScheduleWindow(Schedule Schedule, DateTime LocalStart, DateTime LocalEnd);

public static class ScheduleMath
{
    /// <summary>Parses "HH:MM" (00:00–24:00). Returns null when malformed.</summary>
    public static TimeSpan? ParseHhMm(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var parts = value.Trim().Split(':');
        if (parts.Length != 2) return null;
        if (!int.TryParse(parts[0], NumberStyles.None, CultureInfo.InvariantCulture, out var h)) return null;
        if (!int.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out var m)) return null;
        if (h < 0 || h > 24 || m < 0 || m > 59 || (h == 24 && m != 0)) return null;
        return new TimeSpan(h, m, 0);
    }

    /// <summary>
    /// The occurrence of <paramref name="schedule"/> that starts on <paramref name="day"/>, or null when the
    /// schedule does not run that day or is malformed. Rules:
    ///  - end &gt; start  : same-day window.
    ///  - end &lt; start  : overnight window ending on the next day (e.g. 21:00–07:00). The window "belongs"
    ///                     to the day it starts on, i.e. days=[Fri] 22:00–07:00 blocks Fri 22:00 → Sat 07:00.
    ///  - end == start : a full 24 h window starting at start.
    /// </summary>
    public static ScheduleWindow? OccurrenceStartingOn(Schedule schedule, DateOnly day)
    {
        var start = ParseHhMm(schedule.Start);
        var end = ParseHhMm(schedule.End);
        if (start is null || end is null) return null;
        if (!schedule.Days.Contains((int)day.DayOfWeek)) return null;

        var dayStart = day.ToDateTime(TimeOnly.MinValue, DateTimeKind.Unspecified);
        var s = dayStart + start.Value;
        var e = dayStart + end.Value;
        if (e <= s) e = e.AddDays(1);
        return new ScheduleWindow(schedule, s, e);
    }

    /// <summary>All windows active at the given local wall-clock time.</summary>
    public static IEnumerable<ScheduleWindow> ActiveAt(IEnumerable<Schedule> schedules, DateTime local)
    {
        var today = DateOnly.FromDateTime(local);
        foreach (var sch in schedules)
        {
            // A window may have started today or (overnight / 24h) yesterday.
            for (var offset = -1; offset <= 0; offset++)
            {
                var w = OccurrenceStartingOn(sch, today.AddDays(offset));
                if (w is not null && w.LocalStart <= local && local < w.LocalEnd)
                {
                    yield return w;
                    break;
                }
            }
        }
    }

    /// <summary>Next window start strictly after <paramref name="local"/> within the next 8 days.</summary>
    public static ScheduleWindow? NextStart(IEnumerable<Schedule> schedules, DateTime local)
    {
        ScheduleWindow? best = null;
        var today = DateOnly.FromDateTime(local);
        foreach (var sch in schedules)
        {
            for (var d = 0; d <= 7; d++)
            {
                var w = OccurrenceStartingOn(sch, today.AddDays(d));
                if (w is null || w.LocalStart <= local) continue;
                if (best is null || w.LocalStart < best.LocalStart) best = w;
                break;
            }
        }
        return best;
    }
}
