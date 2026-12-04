using System.Diagnostics;

namespace KinGuard.Core.Time;

public interface ISystemClock
{
    DateTimeOffset UtcNow { get; }
    /// <summary>Monotonic time since an arbitrary origin; unaffected by wall-clock changes. Resets on reboot.</summary>
    TimeSpan Monotonic { get; }
}

public sealed class SystemClock : ISystemClock
{
    public static readonly SystemClock Instance = new();
    public DateTimeOffset UtcNow => DateTimeOffset.UtcNow;
    public TimeSpan Monotonic => Stopwatch.GetElapsedTime(0);
}

public sealed record ClockAnomaly(string Detail, TimeSpan Drift);

/// <summary>
/// Server-anchored "trusted time" plus clock-tamper detection.
///
/// The child can change the Windows clock (if they are admin, or via some UI paths), which would defeat
/// schedules and daily budgets. We therefore:
///  - anchor to server time (HTTP Date header / WS) and advance it with a monotonic clock;
///  - evaluate policy with <see cref="TrustedUtcNow"/>, not the wall clock;
///  - flag a clock_changed tamper event when wall clock and trusted time disagree by more than the threshold,
///    when the wall clock jumps relative to the monotonic clock between checks, or when (offline after reboot)
///    the wall clock is earlier than the last trusted time we persisted.
/// </summary>
public sealed class ClockGuard
{
    private readonly ISystemClock _clock;
    private readonly TimeSpan _threshold;
    private readonly object _gate = new();
    private (DateTimeOffset ServerUtc, TimeSpan Mono)? _anchor;
    private (DateTimeOffset Wall, TimeSpan Mono)? _lastCheck;
    private bool _driftReported;

    public ClockGuard(ISystemClock? clock = null, TimeSpan? threshold = null, DateTimeOffset? lastTrustedUtc = null)
    {
        _clock = clock ?? SystemClock.Instance;
        _threshold = threshold ?? TimeSpan.FromMinutes(5);
        LastTrustedUtc = lastTrustedUtc;
    }

    /// <summary>Persist this periodically; feed it back on startup to catch "set clock back while offline + reboot".</summary>
    public DateTimeOffset? LastTrustedUtc { get; private set; }

    public bool HasServerAnchor { get { lock (_gate) return _anchor is not null; } }

    public DateTimeOffset TrustedUtcNow
    {
        get
        {
            lock (_gate)
            {
                DateTimeOffset now;
                if (_anchor is { } a) now = a.ServerUtc + (_clock.Monotonic - a.Mono);
                else
                {
                    now = _clock.UtcNow;
                    // Offline and no anchor: never let time run backwards past what we last trusted.
                    if (LastTrustedUtc is { } lt && now < lt) now = lt;
                }
                if (LastTrustedUtc is null || now > LastTrustedUtc) LastTrustedUtc = now;
                return now;
            }
        }
    }

    /// <summary>Records server time (e.g. from an HTTP Date header). Returns an anomaly when the wall clock is off.</summary>
    public ClockAnomaly? OnServerTime(DateTimeOffset serverUtc, TimeSpan? roundTrip = null)
    {
        lock (_gate)
        {
            // Date headers have 1 s resolution and arrive half an RTT late.
            var adjusted = serverUtc + (roundTrip ?? TimeSpan.Zero) / 2;
            _anchor = (adjusted, _clock.Monotonic);
            if (LastTrustedUtc is null || adjusted > LastTrustedUtc) LastTrustedUtc = adjusted;
            var drift = _clock.UtcNow - adjusted;
            if (drift.Duration() > _threshold)
            {
                if (_driftReported) return null; // report once per excursion
                _driftReported = true;
                return new ClockAnomaly($"wall clock differs from server by {FormatDrift(drift)}", drift);
            }
            _driftReported = false;
            return null;
        }
    }

    /// <summary>Call periodically (e.g. every 30 s) and on SystemEvents.TimeChanged.</summary>
    public ClockAnomaly? Check()
    {
        lock (_gate)
        {
            var wall = _clock.UtcNow;
            var mono = _clock.Monotonic;
            ClockAnomaly? result = null;

            if (_lastCheck is { } last)
            {
                var expected = last.Wall + (mono - last.Mono);
                var jump = wall - expected;
                if (jump.Duration() > _threshold)
                    result = new ClockAnomaly($"wall clock jumped by {FormatDrift(jump)}", jump);
            }
            else if (_anchor is null && LastTrustedUtc is { } lt && wall < lt - _threshold)
            {
                result = new ClockAnomaly($"wall clock is {FormatDrift(lt - wall)} before last trusted time", wall - lt);
            }

            if (_anchor is { } a)
            {
                var trusted = a.ServerUtc + (mono - a.Mono);
                var drift = wall - trusted;
                if (drift.Duration() > _threshold)
                {
                    if (!_driftReported && result is null)
                        result = new ClockAnomaly($"wall clock differs from trusted time by {FormatDrift(drift)}", drift);
                    _driftReported = true; // one report per excursion (a jump report counts)
                }
                else _driftReported = false;
            }

            _lastCheck = (wall, mono);
            return result;
        }
    }

    private static string FormatDrift(TimeSpan d) => $"{(d < TimeSpan.Zero ? "-" : "+")}{d.Duration():d\\.hh\\:mm\\:ss}";
}
