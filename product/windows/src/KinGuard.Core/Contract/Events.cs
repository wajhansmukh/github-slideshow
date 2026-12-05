using System.Text.Json;

namespace KinGuard.Core.Contract;

public static class EventTypes
{
    public const string Heartbeat = "heartbeat";
    public const string AppUsage = "app_usage";
    public const string AppInstalled = "app_installed";
    public const string WebVisit = "web_visit";
    public const string Location = "location";
    public const string Geofence = "geofence";
    public const string Tamper = "tamper";
    public const string PolicyApplied = "policy_applied";
    public const string Request = "request";
}

public static class TamperKinds
{
    public const string UninstallAttempt = "uninstall_attempt";
    public const string PermissionRevoked = "permission_revoked";
    public const string VpnDetected = "vpn_detected";
    public const string ClockChanged = "clock_changed";
    public const string SafeMode = "safe_mode";
    public const string AdminRemoved = "admin_removed";
    public const string AgentStopped = "agent_stopped";
}

public static class RequestKinds
{
    public const string MoreTime = "more_time";
    public const string UnblockApp = "unblock_app";
    public const string UnblockSite = "unblock_site";
}

/// <summary>Event { id, deviceId, type, occurredAt, data } — device → server.</summary>
public sealed record Event
{
    public string Id { get; init; } = "";
    public string DeviceId { get; init; } = "";
    public string Type { get; init; } = "";
    public DateTimeOffset OccurredAt { get; init; }
    public JsonElement Data { get; init; }

    public static Event Create(string deviceId, string type, object data, DateTimeOffset occurredAt, string? id = null) => new()
    {
        Id = id ?? Guid.NewGuid().ToString(),
        DeviceId = deviceId,
        Type = type,
        OccurredAt = occurredAt.ToUniversalTime(),
        Data = JsonSerializer.SerializeToElement(data, data.GetType(), KinGuardJson.Options),
    };

    public T? DataAs<T>() => Data.ValueKind is JsonValueKind.Undefined or JsonValueKind.Null
        ? default
        : Data.Deserialize<T>(KinGuardJson.Options);
}

/// <summary>Backend schema requires batteryPct 0–100; desktops without a battery report 100.</summary>
public sealed record HeartbeatData(int BatteryPct, long AppliedPolicyVersion);

/// <summary>Date is the device-local calendar day "YYYY-MM-DD".</summary>
public sealed record AppUsageData(string AppId, int Minutes, string Date);

public sealed record AppInstalledData(string AppId, string AppName);

/// <summary>Domain only — never a full URL or query string.</summary>
public sealed record WebVisitData(string Domain, string? Category, bool Blocked);

public sealed record LocationData(double Lat, double Lng, double AccuracyMeters);

public sealed record GeofenceData(string GeofenceId, string Transition);

public sealed record TamperData(string Kind, string? Detail = null);

public sealed record PolicyAppliedData(long Version);

public sealed record RequestData(string Kind, string? Target = null, int? Minutes = null, string? Message = null);

/// <summary>Convenience constructors so call sites can't misspell a type/payload pairing.</summary>
public static class DeviceEvents
{
    public static Event Heartbeat(string deviceId, DateTimeOffset at, int? batteryPct, long appliedVersion) =>
        Event.Create(deviceId, EventTypes.Heartbeat, new HeartbeatData(Math.Clamp(batteryPct ?? 100, 0, 100), appliedVersion), at);

    public static Event AppUsage(string deviceId, DateTimeOffset at, string appId, int minutes, DateOnly date) =>
        Event.Create(deviceId, EventTypes.AppUsage, new AppUsageData(appId, minutes, date.ToString("yyyy-MM-dd")), at);

    public static Event AppInstalled(string deviceId, DateTimeOffset at, string appId, string appName) =>
        Event.Create(deviceId, EventTypes.AppInstalled, new AppInstalledData(appId, appName), at);

    public static Event WebVisit(string deviceId, DateTimeOffset at, string domain, string? category, bool blocked) =>
        Event.Create(deviceId, EventTypes.WebVisit, new WebVisitData(domain, category, blocked), at);

    public static Event Tamper(string deviceId, DateTimeOffset at, string kind, string? detail = null) =>
        Event.Create(deviceId, EventTypes.Tamper, new TamperData(kind, detail), at);

    public static Event PolicyApplied(string deviceId, DateTimeOffset at, long version) =>
        Event.Create(deviceId, EventTypes.PolicyApplied, new PolicyAppliedData(version), at);

    public static Event Request(string deviceId, DateTimeOffset at, string kind, string? target = null, int? minutes = null, string? message = null) =>
        Event.Create(deviceId, EventTypes.Request, new RequestData(kind, target, minutes, message), at);
}
