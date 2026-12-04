using KinGuard.Core.Contract;
using KinGuard.Core.Policies;

namespace KinGuard.Core.Tests;

public class ScheduleMathTests
{
    [Theory]
    [InlineData("00:00", 0, 0)]
    [InlineData("07:30", 7, 30)]
    [InlineData("23:59", 23, 59)]
    [InlineData("24:00", 24, 0)]
    [InlineData(" 9:05 ", 9, 5)]
    public void ParsesValidTimes(string s, int h, int m) =>
        Assert.Equal(TimeSpan.FromHours(h) + TimeSpan.FromMinutes(m), ScheduleMath.ParseHhMm(s));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("7")]
    [InlineData("25:00")]
    [InlineData("24:01")]
    [InlineData("12:60")]
    [InlineData("-1:00")]
    [InlineData("ab:cd")]
    [InlineData("12:00:00")]
    public void RejectsInvalidTimes(string? s) => Assert.Null(ScheduleMath.ParseHhMm(s));

    private static DateTime L(int day, int h, int m = 0) => new(2026, 12, day, h, m, 0);

    [Fact]
    public void SameDayWindow_ActiveOnlyInside()
    {
        var s = new[] { T.Sched("08:00", "15:00") };
        Assert.Empty(ScheduleMath.ActiveAt(s, L(4, 7, 59)));
        Assert.Single(ScheduleMath.ActiveAt(s, L(4, 8, 0)));   // start inclusive
        Assert.Single(ScheduleMath.ActiveAt(s, L(4, 14, 59)));
        Assert.Empty(ScheduleMath.ActiveAt(s, L(4, 15, 0)));   // end exclusive
    }

    [Fact]
    public void OvernightWindow_SpansMidnight_AndBelongsToStartDay()
    {
        // Friday (5) only, 22:00 → 07:00. 2026-12-04 is a Friday.
        var s = new[] { T.Sched("22:00", "07:00", ScheduleModes.BlockAll, 5) };
        Assert.Empty(ScheduleMath.ActiveAt(s, L(4, 21, 59)));
        Assert.Single(ScheduleMath.ActiveAt(s, L(4, 23, 0)));   // Fri night
        Assert.Single(ScheduleMath.ActiveAt(s, L(5, 3, 0)));    // Sat early morning, still Friday's window
        Assert.Empty(ScheduleMath.ActiveAt(s, L(5, 7, 0)));
        Assert.Empty(ScheduleMath.ActiveAt(s, L(5, 23, 0)));    // Saturday night not scheduled
        Assert.Empty(ScheduleMath.ActiveAt(s, L(4, 3, 0)));     // Fri early morning belongs to Thursday — not scheduled
    }

    [Fact]
    public void OvernightWindow_ReportsCorrectBounds()
    {
        var s = new[] { T.Sched("21:00", "07:00") };
        var w = Assert.Single(ScheduleMath.ActiveAt(s, L(5, 2, 0)));
        Assert.Equal(L(4, 21), w.LocalStart);
        Assert.Equal(L(5, 7), w.LocalEnd);
    }

    [Fact]
    public void StartEqualsEnd_IsFullDay()
    {
        var s = new[] { T.Sched("06:00", "06:00", ScheduleModes.BlockAll, 5) };
        Assert.Single(ScheduleMath.ActiveAt(s, L(4, 6, 0)));
        Assert.Single(ScheduleMath.ActiveAt(s, L(5, 5, 59)));
        Assert.Empty(ScheduleMath.ActiveAt(s, L(5, 6, 0)));
    }

    [Fact]
    public void EndAt2400_RunsToMidnight()
    {
        var s = new[] { T.Sched("20:00", "24:00") };
        Assert.Single(ScheduleMath.ActiveAt(s, L(4, 23, 59)));
        Assert.Empty(ScheduleMath.ActiveAt(s, L(5, 0, 0)));
    }

    [Fact]
    public void MalformedOrDaylessSchedules_AreIgnored()
    {
        var s = new[]
        {
            T.Sched("bad", "07:00"),
            new Schedule { Start = "00:00", End = "23:59", Days = Array.Empty<int>() },
        };
        Assert.Empty(ScheduleMath.ActiveAt(s, L(4, 12)));
    }

    [Fact]
    public void NextStart_FindsSoonestUpcomingWindow()
    {
        var bedtime = T.Sched("21:00", "07:00");
        var school = T.Sched("08:00", "15:00", ScheduleModes.AllowListOnly, 1, 2, 3, 4, 5);
        var next = ScheduleMath.NextStart(new[] { bedtime, school }, L(4, 16));
        Assert.NotNull(next);
        Assert.Same(bedtime, next!.Schedule);
        Assert.Equal(L(4, 21), next.LocalStart);

        // Friday 22:00 → next is Saturday 21:00 bedtime (school not on weekend)
        next = ScheduleMath.NextStart(new[] { bedtime, school }, L(4, 22));
        Assert.Equal(L(5, 21), next!.LocalStart);
    }

    [Fact]
    public void NextStart_NullWhenNoSchedules() => Assert.Null(ScheduleMath.NextStart(Array.Empty<Schedule>(), L(4, 1)));
}
