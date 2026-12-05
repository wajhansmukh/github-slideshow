using System.Text.Json;

namespace KinGuard.Core.Contract;

public static class CommandTypes
{
    public const string PolicyUpdate = "policy_update";
    public const string LockNow = "lock_now";
    public const string Unlock = "unlock";
    public const string LocateNow = "locate_now";
    public const string RequestAnswer = "request_answer";
    /// <summary>v1.3: parent removed the device — undo all restrictions, ack, uninstall.</summary>
    public const string Release = "release";
}

/// <summary>Command { id, type, issuedAt, data } — server → device over the device WebSocket.</summary>
public sealed record Command
{
    public string Id { get; init; } = "";
    public string Type { get; init; } = "";
    public DateTimeOffset IssuedAt { get; init; }
    public JsonElement Data { get; init; }

    public T? DataAs<T>() => Data.ValueKind is JsonValueKind.Undefined or JsonValueKind.Null
        ? default
        : Data.Deserialize<T>(KinGuardJson.Options);

    public static Command Create(string type, object data, DateTimeOffset issuedAt, string? id = null) => new()
    {
        Id = id ?? Guid.NewGuid().ToString(),
        Type = type,
        IssuedAt = issuedAt,
        Data = JsonSerializer.SerializeToElement(data, data.GetType(), KinGuardJson.Options),
    };
}

public sealed record PolicyUpdateData(Policy Policy);

public sealed record LockNowData(DateTimeOffset? Until);

/// <param name="RequestId">Server Request id (NOT our event id — backend generates a new UUID).</param>
/// <param name="EventId">v1.3: id of the device "request" event that created the Request — the primary match key.</param>
public sealed record RequestAnswerData(string RequestId, bool Approved, int? Minutes, string? EventId = null);

/// <summary>
/// Acknowledgement for commands that do not produce a policy_applied event.
/// CONTRACT says "ack {commandId}"; we send exactly <c>{"commandId":"..."}</c> as a WS text frame.
/// See CONTRACT-NOTES.md.
/// </summary>
public sealed record CommandAck(string CommandId);
