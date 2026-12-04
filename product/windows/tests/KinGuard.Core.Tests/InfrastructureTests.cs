using KinGuard.Core.Api;
using KinGuard.Core.Contract;
using KinGuard.Core.Events;
using KinGuard.Core.Policies;
using KinGuard.Core.Time;

namespace KinGuard.Core.Tests;

public sealed class TempDir : IDisposable
{
    public string Path { get; } = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "kg-tests-" + Guid.NewGuid().ToString("N"));
    public TempDir() => Directory.CreateDirectory(Path);
    public string File(string name) => System.IO.Path.Combine(Path, name);
    public void Dispose() { try { Directory.Delete(Path, true); } catch { } }
}

public class EventQueueTests
{
    private static Event E(string type = EventTypes.Heartbeat) =>
        Event.Create("dev", type, type == EventTypes.Tamper ? new TamperData(TamperKinds.ClockChanged) : new HeartbeatData(50, 1), T.At(4, 12));

    [Fact]
    public void PersistsAcrossInstances_InOrder()
    {
        using var dir = new TempDir();
        var path = dir.File("q.jsonl");
        var q1 = new FileEventQueue(path);
        var a = E(); var b = E(EventTypes.Tamper); var c = E();
        q1.Enqueue(a); q1.Enqueue(b); q1.Enqueue(c);
        q1.Remove(new[] { a.Id });

        var q2 = new FileEventQueue(path);
        Assert.Equal(new[] { b.Id, c.Id }, q2.Peek(10).Select(e => e.Id));
        Assert.Equal(TamperKinds.ClockChanged, q2.Peek(1)[0].DataAs<TamperData>()!.Kind);
    }

    [Fact]
    public void CorruptLines_AreSkipped()
    {
        using var dir = new TempDir();
        var path = dir.File("q.jsonl");
        var good = E();
        System.IO.File.WriteAllText(path, KinGuardJson.Serialize(good) + "\n{not json\n\n");
        var q = new FileEventQueue(path);
        Assert.Equal(good.Id, Assert.Single(q.Peek(10)).Id);
    }

    [Fact]
    public void DuplicateIds_AreIgnored()
    {
        var q = new FileEventQueue(null);
        var e = E();
        q.Enqueue(e); q.Enqueue(e);
        Assert.Equal(1, q.Count);
    }

    [Fact]
    public void OverCapacity_DropsOldestNonTamperFirst()
    {
        var q = new FileEventQueue(null, capacity: 10);
        var tamper = E(EventTypes.Tamper);
        q.Enqueue(tamper);
        for (var i = 0; i < 20; i++) q.Enqueue(E());
        Assert.Equal(10, q.Count);
        Assert.Equal(tamper.Id, q.Peek(1)[0].Id); // oldest survives because it's tamper evidence
    }

    [Fact]
    public async Task Uploader_RemovesOnSuccess_KeepsOnFailure()
    {
        var q = new FileEventQueue(null);
        for (var i = 0; i < 250; i++) q.Enqueue(E());
        var batches = new List<int>();
        var fail = false;
        var up = new EventUploader(q, (events, _) =>
        {
            if (fail) throw new KinGuardApiException("offline");
            batches.Add(events.Count);
            return Task.FromResult(events.Count);
        }, batchSize: 100);

        Assert.Equal(250, await up.FlushAsync(default));
        Assert.Equal(new[] { 100, 100, 50 }, batches);
        Assert.Equal(0, q.Count);

        q.Enqueue(E());
        fail = true;
        await Assert.ThrowsAsync<KinGuardApiException>(() => up.FlushAsync(default));
        Assert.Equal(1, q.Count);
    }
}

public class UsageLedgerTests
{
    private static readonly DateOnly D1 = new(2026, 12, 4), D2 = new(2026, 12, 5);

    [Fact]
    public void AccumulatesTotalAndPerApp()
    {
        var l = new UsageLedger(D1);
        l.Add(D1, "Chrome.exe", TimeSpan.FromSeconds(90));
        l.Add(D1, "chrome", TimeSpan.FromSeconds(60));
        l.Add(D1, null, TimeSpan.FromSeconds(30));
        Assert.Equal(3, l.TotalMinutes);
        Assert.Equal(2, l.AppMinutes("chrome.exe"));
    }

    [Fact]
    public void ClampsHugeAndNegativeSamples()
    {
        var l = new UsageLedger(D1);
        l.Add(D1, "a", TimeSpan.FromHours(5));
        l.Add(D1, "a", TimeSpan.FromSeconds(-100));
        Assert.Equal(2, l.TotalMinutes);
    }

    [Fact]
    public void RollsOverAtNewDay_ReturningPrevious()
    {
        var l = new UsageLedger(D1);
        l.Add(D1, "a", TimeSpan.FromMinutes(1));
        var prev = l.RollTo(D2);
        Assert.NotNull(prev);
        Assert.Equal(1, prev!.TotalMinutes);
        Assert.Equal(0, l.TotalMinutes);
        Assert.Null(l.RollTo(D2));
    }

    [Fact]
    public void TakeUnreported_ReportsCumulativeMinutesOnlyWhenIncreased()
    {
        var l = new UsageLedger(D1);
        l.Add(D1, "game", TimeSpan.FromSeconds(119));
        Assert.Equal(("game.exe", 1), Assert.Single(l.TakeUnreported()));
        Assert.Empty(l.TakeUnreported());
        l.Add(D1, "game", TimeSpan.FromSeconds(2));
        Assert.Equal(("game.exe", 2), Assert.Single(l.TakeUnreported()));
    }
}

public class ClockGuardTests
{
    [Fact]
    public void TrustedTime_FollowsServerAnchor_NotWallClock()
    {
        var clock = new FakeClock(T.At(4, 12));
        var g = new ClockGuard(clock);
        Assert.Null(g.OnServerTime(T.At(4, 12)));
        clock.Advance(TimeSpan.FromMinutes(10));
        clock.SetWall(T.At(4, 6)); // child sets clock back 6h
        Assert.Equal(T.At(4, 12, 10), g.TrustedUtcNow);
    }

    [Fact]
    public void ServerDriftBeyondThreshold_ReportedOncePerExcursion()
    {
        var clock = new FakeClock(T.At(4, 12));
        var g = new ClockGuard(clock);
        Assert.NotNull(g.OnServerTime(T.At(4, 14)));
        Assert.Null(g.OnServerTime(T.At(4, 14)));
        clock.SetWall(T.At(4, 14));
        Assert.Null(g.OnServerTime(T.At(4, 14))); // back in sync resets
        clock.SetWall(T.At(4, 10));
        Assert.NotNull(g.OnServerTime(T.At(4, 14)));
    }

    [Fact]
    public void SmallDrift_NotReported()
    {
        var clock = new FakeClock(T.At(4, 12));
        Assert.Null(new ClockGuard(clock).OnServerTime(T.At(4, 12, 3)));
    }

    [Fact]
    public void WallClockJump_DetectedByPeriodicCheck_EvenOffline()
    {
        var clock = new FakeClock(T.At(4, 12));
        var g = new ClockGuard(clock);
        Assert.Null(g.Check());
        clock.Advance(TimeSpan.FromSeconds(30));
        Assert.Null(g.Check());
        clock.SetWall(T.At(4, 20));
        var a = g.Check();
        Assert.NotNull(a);
        Assert.Contains("jumped", a!.Detail);
        clock.Advance(TimeSpan.FromSeconds(30));
        Assert.Null(g.Check()); // new baseline
    }

    [Fact]
    public void Offline_AfterReboot_ClockEarlierThanLastTrusted_IsFlagged_AndTimeNeverRunsBackwards()
    {
        var clock = new FakeClock(T.At(4, 8));
        var g = new ClockGuard(clock, lastTrustedUtc: T.At(4, 12));
        var a = g.Check();
        Assert.NotNull(a);
        Assert.True(g.TrustedUtcNow >= T.At(4, 12));
    }

    [Fact]
    public void RoundTripCompensation()
    {
        var clock = new FakeClock(T.At(4, 12));
        var g = new ClockGuard(clock);
        g.OnServerTime(T.At(4, 12), TimeSpan.FromSeconds(2));
        Assert.Equal(T.At(4, 12).AddSeconds(1), g.TrustedUtcNow);
    }
}

public class BackoffTests
{
    [Fact]
    public void GrowsExponentially_CapsAtMax_WithoutJitter()
    {
        var b = new ExponentialBackoff(TimeSpan.FromSeconds(1), TimeSpan.FromSeconds(30), jitter: 0);
        var delays = Enumerable.Range(0, 7).Select(_ => b.NextDelay().TotalSeconds).ToArray();
        Assert.Equal(new double[] { 1, 2, 4, 8, 16, 30, 30 }, delays);
        b.Reset();
        Assert.Equal(1, b.NextDelay().TotalSeconds);
    }

    [Fact]
    public void JitterStaysWithinBounds()
    {
        var b = new ExponentialBackoff(TimeSpan.FromSeconds(10), TimeSpan.FromSeconds(10), jitter: 0.2, random: new Random(1));
        for (var i = 0; i < 200; i++)
        {
            var d = b.NextDelay().TotalSeconds;
            Assert.InRange(d, 8, 10);
        }
    }
}
