namespace KinGuard.Core.Policies;

/// <summary>
/// Device-side state that modifies the server policy: lock_now / unlock commands, approved requests.
/// Persisted alongside the policy so it survives restarts.
/// </summary>
public sealed class AgentOverrides
{
    /// <summary>Set by lock_now. <see cref="ManualLockUntil"/> null = until unlock.</summary>
    public bool ManualLock { get; set; }
    public DateTimeOffset? ManualLockUntil { get; set; }

    /// <summary>
    /// Set by unlock while a block_all schedule is running: suppresses schedule enforcement until this
    /// instant (the end of the windows active when unlock arrived). See CONTRACT-NOTES.md.
    /// </summary>
    public DateTimeOffset? ScheduleSuppressedUntil { get; set; }

    /// <summary>Extra minutes granted by an approved more_time request.</summary>
    public List<TimeGrant> TimeGrants { get; set; } = new();

    /// <summary>Apps approved by an answered unblock_app request.</summary>
    public List<AppApproval> AppApprovals { get; set; } = new();

    /// <summary>Requests we sent and are waiting on, so a request_answer (which only carries requestId) can be resolved.</summary>
    public Dictionary<string, PendingRequest> PendingRequests { get; set; } = new(StringComparer.Ordinal);

    public void Prune(DateTimeOffset nowUtc, DateOnly today)
    {
        if (ManualLock && ManualLockUntil is { } u && u <= nowUtc) { ManualLock = false; ManualLockUntil = null; }
        if (ScheduleSuppressedUntil is { } s && s <= nowUtc) ScheduleSuppressedUntil = null;
        TimeGrants.RemoveAll(g => g.Date != today);
        AppApprovals.RemoveAll(a => a.ExpiresAt <= nowUtc);
        foreach (var key in PendingRequests.Where(kv => kv.Value.CreatedAt < nowUtc.AddDays(-7)).Select(kv => kv.Key).ToList())
            PendingRequests.Remove(key);
    }
}

/// <param name="GrantedAt">Supersession basis: the time the originating request was created (or, if unknown, when the
/// answer arrived). Any policy with updatedAt later than this is assumed to already include the grant in
/// bonusMinutesToday (the backend folds approved more_time into the bonus and pushes policy_update first).</param>
public sealed record TimeGrant(string RequestId, int Minutes, DateOnly Date, DateTimeOffset GrantedAt);

public sealed record AppApproval(string AppId, DateTimeOffset ExpiresAt);

public sealed record PendingRequest(string Kind, string? Target, int? Minutes, DateTimeOffset CreatedAt);
