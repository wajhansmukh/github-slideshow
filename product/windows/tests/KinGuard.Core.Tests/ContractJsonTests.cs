using System.Text.Json;
using KinGuard.Core.Contract;

namespace KinGuard.Core.Tests;

public class ContractJsonTests
{
    private const string PolicyJson = """
    {
      "childId": "6f1c1c2e-0000-4000-8000-000000000001",
      "version": 7,
      "updatedAt": "2026-12-04T08:00:00.000Z",
      "paused": false,
      "dailyBudgetMinutes": 120,
      "schedules": [ { "id": "s1", "name": "Bedtime", "days": [0,1,2,3,4,5,6], "start": "21:00", "end": "07:00", "mode": "block_all" } ],
      "appRules": [ { "appId": "fortnite.exe", "platform": "windows", "action": "limit", "dailyLimitMinutes": 30 } ],
      "web": { "blockedCategories": ["adult"], "allowDomains": [], "blockDomains": ["x.com"], "safeSearch": true, "youtubeRestricted": false, "blockVpnAndProxyApps": true },
      "location": { "enabled": false, "geofences": [] },
      "bonusMinutesToday": 15,
      "someFutureField": { "ignored": true }
    }
    """;

    [Fact]
    public void DeserializesContractPolicy_IgnoringUnknownFields()
    {
        var p = KinGuardJson.Deserialize<Policy>(PolicyJson)!;
        Assert.Equal(7, p.Version);
        Assert.Equal(120, p.DailyBudgetMinutes);
        Assert.Equal("block_all", p.Schedules[0].Mode);
        Assert.Equal(30, p.AppRules[0].DailyLimitMinutes);
        Assert.True(p.Web.SafeSearch);
        Assert.Equal(15, p.BonusMinutesToday);
        Assert.Null(p.PausedUntil);
        Assert.Null(p.TimeZone);
        Assert.Equal(new DateTimeOffset(2026, 12, 4, 8, 0, 0, TimeSpan.Zero), p.UpdatedAt);
    }

    [Fact]
    public void SerializesCamelCase_OmitsNulls()
    {
        var json = KinGuardJson.Serialize(KinGuardJson.Deserialize<Policy>(PolicyJson)!);
        Assert.Contains("\"dailyBudgetMinutes\":120", json);
        Assert.Contains("\"bonusMinutesToday\":15", json);
        Assert.DoesNotContain("pausedUntil", json);
        Assert.DoesNotContain("DailyBudgetMinutes", json);
        Assert.DoesNotContain("timeZone", json);
    }

    [Fact]
    public void EventEnvelopeShape()
    {
        var e = DeviceEvents.WebVisit("dev-1", T.At(4, 12), "example.com", null, false);
        using var doc = JsonDocument.Parse(KinGuardJson.Serialize(e));
        var root = doc.RootElement;
        Assert.Equal("dev-1", root.GetProperty("deviceId").GetString());
        Assert.Equal("web_visit", root.GetProperty("type").GetString());
        Assert.True(Guid.TryParse(root.GetProperty("id").GetString(), out _));
        Assert.StartsWith("2026-12-04T12:00:00", root.GetProperty("occurredAt").GetString());
        var data = root.GetProperty("data");
        Assert.Equal("example.com", data.GetProperty("domain").GetString());
        Assert.False(data.GetProperty("blocked").GetBoolean());
        Assert.False(data.TryGetProperty("category", out _));
    }

    [Fact]
    public void Heartbeat_AlwaysHasBatteryPct_ForBackendSchema()
    {
        var e = DeviceEvents.Heartbeat("d", T.At(4, 12), null, 3);
        var d = e.DataAs<HeartbeatData>()!;
        Assert.Equal(100, d.BatteryPct);
        Assert.Equal(3, d.AppliedPolicyVersion);
        Assert.Equal(0, DeviceEvents.Heartbeat("d", T.At(4, 12), -5, 3).DataAs<HeartbeatData>()!.BatteryPct);
    }

    [Fact]
    public void AppUsageDateFormat()
    {
        var e = DeviceEvents.AppUsage("d", T.At(4, 12), "game.exe", 12, new DateOnly(2026, 1, 9));
        Assert.Equal("2026-01-09", e.DataAs<AppUsageData>()!.Date);
    }

    [Fact]
    public void ParsesCommands()
    {
        var cmd = KinGuardJson.Deserialize<Command>($$$"""{"id":"c1","type":"policy_update","issuedAt":"2026-12-04T10:00:00Z","data":{"policy":{{{PolicyJson}}}}}""")!;
        Assert.Equal(CommandTypes.PolicyUpdate, cmd.Type);
        Assert.Equal(7, cmd.DataAs<PolicyUpdateData>()!.Policy.Version);

        var lockCmd = KinGuardJson.Deserialize<Command>("""{"id":"c2","type":"lock_now","issuedAt":"2026-12-04T10:00:00Z","data":{}}""")!;
        Assert.Null(lockCmd.DataAs<LockNowData>()!.Until);

        var ans = KinGuardJson.Deserialize<Command>("""{"id":"c3","type":"request_answer","issuedAt":"2026-12-04T10:00:00Z","data":{"requestId":"r","approved":true,"minutes":20}}""")!;
        Assert.Equal(20, ans.DataAs<RequestAnswerData>()!.Minutes);
    }

    [Fact]
    public void AckIsExactlyCommandId() =>
        Assert.Equal("""{"commandId":"c9"}""", KinGuardJson.Serialize(new CommandAck("c9")));

    [Fact]
    public void PairResponse_AcceptsV11ChildDisplayName()
    {
        var r = KinGuardJson.Deserialize<PairResponse>($$"""{"deviceId":"d","deviceToken":"t","childId":"c","childDisplayName":"Sara","policy":{{PolicyJson}}}""")!;
        Assert.Equal("Sara", r.ChildDisplayName);
        Assert.Null(r.TimeZone);
    }
}
