using KinGuard.Core.Contract;

namespace KinGuard.Core.Events;

/// <summary>
/// Drains the offline queue to POST /v1/devices/events in batches. Sent events are removed once the request
/// succeeds (the response only carries a count, so individually rejected events are not retried — retrying a
/// permanently invalid event would wedge the queue). On failure everything stays queued for the next attempt.
/// </summary>
public sealed class EventUploader
{
    private readonly IEventQueue _queue;
    private readonly Func<IReadOnlyList<Event>, CancellationToken, Task<int>> _post;
    private readonly int _batchSize;
    private readonly SemaphoreSlim _single = new(1, 1);

    public EventUploader(IEventQueue queue, Func<IReadOnlyList<Event>, CancellationToken, Task<int>> post, int batchSize = 100)
    {
        _queue = queue;
        _post = post;
        _batchSize = Math.Clamp(batchSize, 1, 1000);
    }

    /// <summary>Uploads until the queue is empty or a request fails. Returns the number of events removed.</summary>
    public async Task<int> FlushAsync(CancellationToken ct)
    {
        if (!await _single.WaitAsync(0, ct).ConfigureAwait(false)) return 0; // a flush is already running
        try
        {
            var total = 0;
            while (!ct.IsCancellationRequested)
            {
                var batch = _queue.Peek(_batchSize);
                if (batch.Count == 0) break;
                await _post(batch, ct).ConfigureAwait(false); // throws → stop, keep queued
                _queue.Remove(batch.Select(e => e.Id));
                total += batch.Count;
            }
            return total;
        }
        finally { _single.Release(); }
    }
}
