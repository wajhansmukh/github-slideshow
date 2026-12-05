using System.Text.Json.Serialization;

namespace KinGuard.Core.Contract;

// Models mirror product/CONTRACT.md "Core entities". Enumerated string values are kept as
// strings (with constant classes) rather than C# enums so that an unknown value sent by a
// newer server never breaks deserialization on an older agent (forward compatibility).

public static class Platforms
{
    public const string Android = "android";
    public const string Fire = "fire";
    public const string Ios = "ios";
    public const string Windows = "windows";
}

public static class AgeBands
{
    public const string Under8 = "under8";
    public const string From8To12 = "8to12";
    public const string From13To17 = "13to17";
}

public static class TamperStates
{
    public const string Ok = "ok";
    public const string Warning = "warning";
    public const string Compromised = "compromised";
}

public static class ScheduleModes
{
    public const string BlockAll = "block_all";
    public const string AllowListOnly = "allow_list_only";
}

public static class AppActions
{
    /// <summary>v1.4 wildcard appId.</summary>
    public const string Wildcard = "*";
    public const string Allow = "allow";
    public const string Block = "block";
    public const string Limit = "limit";
}

public static class WebCategories
{
    public const string Adult = "adult";
    public const string Gambling = "gambling";
    public const string Violence = "violence";
    public const string Drugs = "drugs";
    public const string Weapons = "weapons";
    public const string SocialMedia = "social_media";
    public const string Gaming = "gaming";
    public const string Streaming = "streaming";
    public const string Dating = "dating";
    public const string ProxyVpn = "proxy_vpn";
    public const string Malware = "malware";
    public const string Chat = "chat";

    public static readonly IReadOnlyList<string> All = new[]
    {
        Adult, Gambling, Violence, Drugs, Weapons, SocialMedia, Gaming, Streaming, Dating, ProxyVpn, Malware, Chat,
    };
}

public sealed record Family
{
    public string Id { get; init; } = "";
    public string Name { get; init; } = "";
    public DateTimeOffset CreatedAt { get; init; }
}

public sealed record Parent
{
    public string Id { get; init; } = "";
    public string FamilyId { get; init; } = "";
    public string Email { get; init; } = "";
    public string DisplayName { get; init; } = "";
}

public sealed record Child
{
    public string Id { get; init; } = "";
    public string FamilyId { get; init; } = "";
    public string DisplayName { get; init; } = "";
    public int BirthYear { get; init; }
    public string AgeBand { get; init; } = AgeBands.From8To12;
    /// <summary>v1.1: IANA zone in which "today" (budgets, bonus, schedules) is evaluated.</summary>
    public string? TimeZone { get; init; }
}

public sealed record Device
{
    public string Id { get; init; } = "";
    public string ChildId { get; init; } = "";
    public string Platform { get; init; } = Platforms.Windows;
    public string Model { get; init; } = "";
    public string OsVersion { get; init; } = "";
    public string AgentVersion { get; init; } = "";
    public DateTimeOffset? LastSeenAt { get; init; }
    public bool Online { get; init; }
    public long AppliedPolicyVersion { get; init; }
    public string TamperState { get; init; } = TamperStates.Ok;
}

public sealed record Policy
{
    public string ChildId { get; init; } = "";
    public long Version { get; init; }
    public DateTimeOffset UpdatedAt { get; init; }
    public bool Paused { get; init; }
    public DateTimeOffset? PausedUntil { get; init; }
    public int? DailyBudgetMinutes { get; init; }
    public IReadOnlyList<Schedule> Schedules { get; init; } = Array.Empty<Schedule>();
    public IReadOnlyList<AppRule> AppRules { get; init; } = Array.Empty<AppRule>();
    public WebPolicy Web { get; init; } = new();
    public LocationPolicy Location { get; init; } = new();
    public int BonusMinutesToday { get; init; }
    /// <summary>v1.3: copy of Child.timeZone (IANA, default "Asia/Dubai"). "Today" is evaluated in this zone.</summary>
    public string? TimeZone { get; init; }

    /// <summary>Policy used before pairing completes / when nothing is stored: nothing is restricted.</summary>
    public static Policy Empty { get; } = new();
}

public sealed record Schedule
{
    public string Id { get; init; } = "";
    public string Name { get; init; } = "";
    /// <summary>0 = Sunday … 6 = Saturday.</summary>
    public IReadOnlyList<int> Days { get; init; } = Array.Empty<int>();
    /// <summary>"HH:MM" in the device's local time zone.</summary>
    public string Start { get; init; } = "00:00";
    /// <summary>"HH:MM"; an end at or before start means the window runs overnight into the next day.</summary>
    public string End { get; init; } = "00:00";
    public string Mode { get; init; } = ScheduleModes.BlockAll;
}

public sealed record AppRule
{
    /// <summary>Package name, bundle id, or (on Windows) exe name such as "fortnite.exe". v1.4: "*" = every app not covered by another rule.</summary>
    public string AppId { get; init; } = "";
    public string Platform { get; init; } = Platforms.Windows;
    public string Action { get; init; } = AppActions.Allow;
    public int? DailyLimitMinutes { get; init; }
    public bool? RequiresApproval { get; init; }
}

public sealed record WebPolicy
{
    public IReadOnlyList<string> BlockedCategories { get; init; } = Array.Empty<string>();
    public IReadOnlyList<string> AllowDomains { get; init; } = Array.Empty<string>();
    public IReadOnlyList<string> BlockDomains { get; init; } = Array.Empty<string>();
    public bool SafeSearch { get; init; }
    public bool YoutubeRestricted { get; init; }
    public bool BlockVpnAndProxyApps { get; init; }
}

public sealed record LocationPolicy
{
    public bool Enabled { get; init; }
    public IReadOnlyList<Geofence> Geofences { get; init; } = Array.Empty<Geofence>();
}

public sealed record Geofence
{
    public string Id { get; init; } = "";
    public string Name { get; init; } = "";
    public double Lat { get; init; }
    public double Lng { get; init; }
    public double RadiusMeters { get; init; }
    public IReadOnlyList<string> NotifyOn { get; init; } = Array.Empty<string>();
}
