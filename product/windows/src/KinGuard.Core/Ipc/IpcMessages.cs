using System.Text.Json;
using KinGuard.Core.Contract;

namespace KinGuard.Core.Ipc;

/// <summary>
/// Local IPC between KinGuard.Service (LocalSystem, session 0) and KinGuard.Tray (one per interactive user session),
/// over the named pipe <see cref="PipeName"/>. Framing: one UTF-8 JSON object per line.
/// The tray never talks to the backend directly — the service owns the device token and the event queue.
/// </summary>
public static class IpcProtocol
{
    public const string PipeName = "KinGuard.Agent.v1";

    public static string Encode<T>(string type, T payload) where T : notnull =>
        JsonSerializer.Serialize(new IpcEnvelope(type, JsonSerializer.SerializeToElement(payload, KinGuardJson.Options)), KinGuardJson.Options);

    public static IpcEnvelope? Decode(string line)
    {
        try { return JsonSerializer.Deserialize<IpcEnvelope>(line, KinGuardJson.Options); }
        catch (JsonException) { return null; }
    }
}

public sealed record IpcEnvelope(string Type, JsonElement Payload)
{
    public T? As<T>() => Payload.ValueKind == JsonValueKind.Undefined ? default : Payload.Deserialize<T>(KinGuardJson.Options);
}

public static class IpcTypes
{
    // tray → service
    public const string Hello = "hello";
    public const string Foreground = "foreground";
    public const string Request = "request";
    public const string DisclosureAck = "disclosure_ack";
    // service → tray
    public const string Status = "status";
    public const string Blocked = "blocked";
    public const string Warning = "warning";
    public const string RequestAnswered = "request_answered";
    /// <summary>v1.3 release: show "monitoring removed", remove nothing yourself, then exit.</summary>
    public const string Released = "released";
}

public sealed record HelloMessage(int SessionId, string UserName, string TrayVersion);

/// <summary>Foreground sample. Exe name only — never window titles, URLs or keystrokes.</summary>
public sealed record ForegroundMessage(string? Exe, int IdleSeconds, bool Locked);

public sealed record RequestMessage(string Kind, string? Target, int? Minutes, string? Message);

public sealed record DisclosureAckMessage(string UserName, DateTimeOffset AcknowledgedAt);

public sealed record StatusMessage
{
    public bool Paired { get; init; }
    public bool Online { get; init; }
    public bool Locked { get; init; }
    public string LockReason { get; init; } = "None";
    public DateTimeOffset? LockedUntil { get; init; }
    public bool AllowListOnly { get; init; }
    public string? ActiveScheduleName { get; init; }
    public int? MinutesRemaining { get; init; }
    public int UsedMinutesToday { get; init; }
    public int? TotalAllowanceMinutes { get; init; }
    public string? NextScheduleName { get; init; }
    public DateTimeOffset? NextScheduleStart { get; init; }
    public long PolicyVersion { get; init; }
    public string? ChildDisplayName { get; init; }
    /// <summary>IANA/Windows id of the zone "today" is evaluated in (Child.timeZone, default Asia/Dubai).</summary>
    public string TimeZone { get; init; } = "UTC";
    public bool WebFilteringActive { get; init; }
}

/// <summary>
/// Kind: "app" | "site" | "lock". ReasonKey is a <see cref="Localization.Strings"/> key (e.g. "reason_schedule") and
/// ReasonArg its optional {0} argument, so the tray renders it in the child's language (English/Arabic, RTL).
/// </summary>
public sealed record BlockedMessage(string Kind, string? Target, string ReasonKey, string? ReasonArg, bool CanRequest);

public sealed record WarningMessage(int MinutesLeft, string ReasonKey);

public sealed record RequestAnsweredMessage(string Kind, bool Approved, int? Minutes, string? Target);

public static class Disclosure
{
    /// <summary>English disclosure lines (see <see cref="Localization.Strings.DisclosureLines"/> for Arabic).</summary>
    public static IReadOnlyList<string> Lines => Localization.Strings.DisclosureLines("en");
}
