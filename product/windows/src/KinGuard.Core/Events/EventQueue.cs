using System.Text;
using System.Text.Json;
using KinGuard.Core.Contract;
using KinGuard.Core.Storage;

namespace KinGuard.Core.Events;

public interface IEventQueue
{
    int Count { get; }
    void Enqueue(Event e);
    /// <summary>Oldest-first batch, without removing.</summary>
    IReadOnlyList<Event> Peek(int max);
    /// <summary>Remove events the server accepted.</summary>
    void Remove(IEnumerable<string> eventIds);
}

/// <summary>
/// Offline event queue persisted as JSON Lines. Events survive reboots and network outages and are
/// delivered at-least-once (event ids are UUIDs so the server can de-duplicate).
/// When over capacity, the oldest non-tamper events are dropped first — tamper evidence is the last thing
/// we want to lose while a child keeps the device offline.
/// </summary>
public sealed class FileEventQueue : IEventQueue
{
    private readonly string? _path;
    private readonly int _capacity;
    private readonly object _gate = new();
    private readonly List<Event> _events = new();

    /// <param name="path">File path, or null for an in-memory queue (tests).</param>
    public FileEventQueue(string? path, int capacity = 5000)
    {
        _path = path;
        _capacity = Math.Max(10, capacity);
        if (_path is not null && File.Exists(_path)) LoadFromDisk();
    }

    public int Count { get { lock (_gate) return _events.Count; } }

    public void Enqueue(Event e)
    {
        lock (_gate)
        {
            if (_events.Any(x => x.Id == e.Id)) return;
            if (e.Type == EventTypes.AppUsage && UsageKey(e) is { } key)
            {
                // app_usage carries cumulative minutes per (appId, date): a newer one supersedes a queued older one.
                _events.RemoveAll(x => x.Type == EventTypes.AppUsage && UsageKey(x) == key);
            }
            _events.Add(e);
            while (_events.Count > _capacity)
            {
                var idx = _events.FindIndex(x => x.Type != EventTypes.Tamper);
                _events.RemoveAt(idx >= 0 ? idx : 0);
            }
            Persist();
        }
    }

    public IReadOnlyList<Event> Peek(int max)
    {
        lock (_gate) return _events.Take(Math.Max(0, max)).ToList();
    }

    public void Remove(IEnumerable<string> eventIds)
    {
        var ids = eventIds.ToHashSet(StringComparer.Ordinal);
        lock (_gate)
        {
            if (_events.RemoveAll(e => ids.Contains(e.Id)) > 0) Persist();
        }
    }

    private static string? UsageKey(Event e)
    {
        try
        {
            var d = e.DataAs<AppUsageData>();
            return d is null ? null : d.AppId.ToLowerInvariant() + "|" + d.Date;
        }
        catch (JsonException) { return null; }
    }

    private void LoadFromDisk()
    {
        foreach (var line in File.ReadLines(_path!))
        {
            if (string.IsNullOrWhiteSpace(line)) continue;
            try
            {
                var e = JsonSerializer.Deserialize<Event>(line, KinGuardJson.Options);
                if (e is not null && !string.IsNullOrEmpty(e.Id)) _events.Add(e);
            }
            catch (JsonException) { /* skip a torn/corrupt line rather than lose the whole queue */ }
        }
    }

    private void Persist()
    {
        if (_path is null) return;
        var sb = new StringBuilder();
        foreach (var e in _events) sb.Append(JsonSerializer.Serialize(e, KinGuardJson.Options)).Append('\n');
        JsonFileStore.WriteAllBytesAtomic(_path, Encoding.UTF8.GetBytes(sb.ToString()));
    }
}
