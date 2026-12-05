using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace KinGuard.Core.Contract;

public sealed record PairRequest(string Code, string Platform, string Model, string OsVersion, string AgentVersion);

/// <param name="ChildDisplayName">v1.1.</param>
/// <param name="ChildTimeZone">v1.3: Child.timeZone (IANA).</param>
/// <param name="TimeZone">Legacy alias accepted for robustness; prefer <paramref name="ChildTimeZone"/>.</param>
public sealed record PairResponse(string DeviceId, string DeviceToken, string ChildId, Policy Policy, string? ChildDisplayName = null,
    string? ChildTimeZone = null, string? TimeZone = null);

public sealed record EventsBatch(IReadOnlyList<Event> Events);

public sealed record EventsAccepted(int Accepted);

public static class KinGuardJson
{
    /// <summary>Shared options: camelCase, case-insensitive read, nulls omitted, ISO-8601 dates.</summary>
    public static readonly JsonSerializerOptions Options = Create(indented: false);

    public static readonly JsonSerializerOptions Indented = Create(indented: true);

    private static JsonSerializerOptions Create(bool indented) => new(JsonSerializerDefaults.Web)
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DictionaryKeyPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        NumberHandling = JsonNumberHandling.AllowReadingFromString,
        WriteIndented = indented,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    public static string Serialize<T>(T value) => JsonSerializer.Serialize(value, Options);

    public static T? Deserialize<T>(string json) => JsonSerializer.Deserialize<T>(json, Options);
}
