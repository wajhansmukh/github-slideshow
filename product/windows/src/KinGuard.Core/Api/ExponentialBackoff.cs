namespace KinGuard.Core.Api;

/// <summary>Exponential backoff with full-range jitter: delay = min(max, initial * factor^n) * (1 ± jitter).</summary>
public sealed class ExponentialBackoff
{
    private readonly TimeSpan _initial;
    private readonly TimeSpan _max;
    private readonly double _factor;
    private readonly double _jitter;
    private readonly Random _random;
    private int _attempt;

    public ExponentialBackoff(TimeSpan? initial = null, TimeSpan? max = null, double factor = 2.0, double jitter = 0.2, Random? random = null)
    {
        _initial = initial ?? TimeSpan.FromSeconds(1);
        _max = max ?? TimeSpan.FromSeconds(60);
        _factor = factor < 1 ? 1 : factor;
        _jitter = Math.Clamp(jitter, 0, 1);
        _random = random ?? Random.Shared;
    }

    public int Attempt => _attempt;

    public TimeSpan NextDelay()
    {
        var baseMs = Math.Min(_max.TotalMilliseconds, _initial.TotalMilliseconds * Math.Pow(_factor, _attempt));
        if (_attempt < 64) _attempt++;
        var spread = baseMs * _jitter;
        var ms = baseMs + (_random.NextDouble() * 2 - 1) * spread;
        return TimeSpan.FromMilliseconds(Math.Clamp(ms, 0, _max.TotalMilliseconds));
    }

    public void Reset() => _attempt = 0;
}
