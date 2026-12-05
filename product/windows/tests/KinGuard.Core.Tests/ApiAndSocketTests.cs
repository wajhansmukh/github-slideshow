using System.Net;
using System.Text;
using System.Threading.Channels;
using KinGuard.Core.Api;
using KinGuard.Core.Contract;
using KinGuard.Core.Time;

namespace KinGuard.Core.Tests;

public class ApiClientTests
{
    private sealed class StubHandler : HttpMessageHandler
    {
        public List<(HttpRequestMessage Req, string? Body)> Requests { get; } = new();
        public Func<HttpRequestMessage, HttpResponseMessage> Respond { get; set; } = _ => new HttpResponseMessage(HttpStatusCode.OK);

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            var body = request.Content is null ? null : await request.Content.ReadAsStringAsync(ct);
            Requests.Add((request, body));
            return Respond(request);
        }
    }

    private static HttpResponseMessage Json(string json, HttpStatusCode code = HttpStatusCode.OK) =>
        new(code) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    [Fact]
    public async Task Pair_PostsContractBody_WithoutAuth()
    {
        var h = new StubHandler { Respond = _ => Json("""{"deviceId":"d","deviceToken":"tok","childId":"c","policy":{"childId":"c","version":1}}""", HttpStatusCode.Created) };
        var api = new KinGuardApiClient(new HttpClient(h), new Uri("https://api.example.test"), () => null);
        var r = await api.PairAsync(new PairRequest("ABCD1234", "windows", "Surface", "10.0.22631", "0.1.0"));
        Assert.Equal("tok", r.DeviceToken);
        var (req, body) = h.Requests.Single();
        Assert.Equal("https://api.example.test/v1/devices/pair", req.RequestUri!.ToString());
        Assert.Null(req.Headers.Authorization);
        Assert.Contains("\"code\":\"ABCD1234\"", body);
        Assert.Contains("\"platform\":\"windows\"", body);
        Assert.Contains("\"agentVersion\":\"0.1.0\"", body);
    }

    [Fact]
    public async Task PostEvents_UsesBearerToken_AndReturnsAccepted()
    {
        var h = new StubHandler { Respond = _ => Json("""{"accepted":2}""") };
        var api = new KinGuardApiClient(new HttpClient(h), new Uri("https://api.example.test/base/"), () => "devtok");
        var n = await api.PostEventsAsync(new[]
        {
            DeviceEvents.Tamper("d", T.At(4, 12), TamperKinds.AgentStopped),
            DeviceEvents.Heartbeat("d", T.At(4, 12), 80, 3),
        });
        Assert.Equal(2, n);
        var (req, body) = h.Requests.Single();
        Assert.Equal("https://api.example.test/base/v1/devices/events", req.RequestUri!.ToString());
        Assert.Equal("Bearer", req.Headers.Authorization!.Scheme);
        Assert.Equal("devtok", req.Headers.Authorization.Parameter);
        Assert.StartsWith("{\"events\":[", body);
    }

    [Fact]
    public async Task Unauthorized_ThrowsDeviceUnauthorized()
    {
        var h = new StubHandler { Respond = _ => new HttpResponseMessage(HttpStatusCode.Unauthorized) };
        var api = new KinGuardApiClient(new HttpClient(h), new Uri("https://x.test"), () => "t");
        await Assert.ThrowsAsync<DeviceUnauthorizedException>(() => api.GetPolicyAsync());
    }

    [Fact]
    public async Task MissingToken_ThrowsWithoutCallingServer()
    {
        var h = new StubHandler();
        var api = new KinGuardApiClient(new HttpClient(h), new Uri("https://x.test"), () => null);
        await Assert.ThrowsAsync<DeviceUnauthorizedException>(() => api.GetPolicyAsync());
        Assert.Empty(h.Requests);
    }

    [Fact]
    public async Task ServerError_ThrowsApiException_WithStatus()
    {
        var h = new StubHandler { Respond = _ => Json("""{"error":"boom"}""", HttpStatusCode.InternalServerError) };
        var api = new KinGuardApiClient(new HttpClient(h), new Uri("https://x.test"), () => "t");
        var e = await Assert.ThrowsAsync<KinGuardApiException>(() => api.GetPolicyAsync());
        Assert.Equal(HttpStatusCode.InternalServerError, e.Status);
    }

    [Fact]
    public async Task DateHeader_FeedsClockGuard_AndRaisesAnomaly()
    {
        var clock = new FakeClock(T.At(4, 12));
        var guard = new ClockGuard(clock);
        var h = new StubHandler
        {
            Respond = _ =>
            {
                var r = Json("""{"childId":"c","version":2}""");
                r.Headers.Date = T.At(4, 15); // server says 15:00, device says 12:00
                return r;
            },
        };
        var api = new KinGuardApiClient(new HttpClient(h), new Uri("https://x.test"), () => "t", guard);
        ClockAnomaly? seen = null;
        api.ClockAnomaly += a => seen = a;
        var p = await api.GetPolicyAsync();
        Assert.Equal(2, p.Version);
        Assert.NotNull(seen);
        Assert.True(guard.HasServerAnchor);
        Assert.True(guard.TrustedUtcNow >= T.At(4, 15));
    }

    [Theory]
    [InlineData("https://api.example.test", "wss://api.example.test/v1/devices/ws?token=a%2Bb")]
    [InlineData("http://localhost:3000/", "ws://localhost:3000/v1/devices/ws?token=a%2Bb")]
    public void WebSocketUri(string baseUrl, string expected)
    {
        var api = new KinGuardApiClient(new HttpClient(), new Uri(baseUrl), () => null);
        Assert.Equal(expected, api.DeviceWebSocketUri("a+b").ToString());
    }
}

public class DeviceSocketClientTests
{
    /// <summary>Scripted fake: each instance replays a list of frames then closes (or throws on connect).</summary>
    private sealed class FakeConnection : IWebSocketConnection
    {
        private readonly Channel<string?> _incoming = Channel.CreateUnbounded<string?>();
        public bool FailConnect { get; init; }
        public bool IsOpen { get; private set; }
        public List<string> Sent { get; } = new();
        public Uri? ConnectedTo { get; private set; }

        public FakeConnection(params string?[] frames)
        {
            foreach (var f in frames) _incoming.Writer.TryWrite(f);
        }

        public void Push(string? frame) => _incoming.Writer.TryWrite(frame);

        public Task ConnectAsync(Uri uri, CancellationToken ct)
        {
            if (FailConnect) throw new System.Net.WebSockets.WebSocketException("refused");
            ConnectedTo = uri;
            IsOpen = true;
            return Task.CompletedTask;
        }

        public Task SendTextAsync(string text, CancellationToken ct) { Sent.Add(text); return Task.CompletedTask; }

        public async Task<string?> ReceiveTextAsync(CancellationToken ct)
        {
            var f = await _incoming.Reader.ReadAsync(ct);
            if (f is null) IsOpen = false;
            return f;
        }

        public Task CloseAsync(CancellationToken ct) { IsOpen = false; return Task.CompletedTask; }
        public ValueTask DisposeAsync() { IsOpen = false; return ValueTask.CompletedTask; }
    }

    private static string CmdJson(string id, string type) =>
        KinGuardJson.Serialize(Command.Create(type, new { }, T.At(4, 12), id));

    [Fact]
    public async Task DeliversCommandsInOrder_IgnoresGarbage_ReconnectsWithBackoff()
    {
        var connections = new Queue<FakeConnection>(new[]
        {
            new FakeConnection(CmdJson("1", CommandTypes.LockNow), "not json", "{}", CmdJson("2", CommandTypes.Unlock), null),
            new FakeConnection { FailConnect = true },
            new FakeConnection(CmdJson("3", CommandTypes.LocateNow)),
        });
        var received = new List<string>();
        var delays = new List<TimeSpan>();
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        var third = new TaskCompletionSource();

        var client = new DeviceSocketClient(
            () => new Uri("wss://x.test/v1/devices/ws?token=t"),
            () => connections.Count > 0 ? connections.Dequeue() : new FakeConnection { FailConnect = true },
            (cmd, _) => { received.Add(cmd.Id); if (cmd.Id == "3") third.TrySetResult(); return Task.CompletedTask; },
            new ExponentialBackoff(TimeSpan.FromSeconds(1), TimeSpan.FromSeconds(8), jitter: 0),
            delay: (d, _) => { delays.Add(d); return Task.CompletedTask; });

        var run = client.RunAsync(cts.Token);
        await third.Task.WaitAsync(cts.Token);
        cts.Cancel();
        await run;

        Assert.Equal(new[] { "1", "2", "3" }, received);
        // after conn1 closed: 1s; after conn2 failed: 2s; conn3 connected → reset.
        Assert.Equal(TimeSpan.FromSeconds(1), delays[0]);
        Assert.Equal(TimeSpan.FromSeconds(2), delays[1]);
    }

    [Fact]
    public async Task SendsAcksAndEvents_WhenConnected_FalseWhenNot()
    {
        var conn = new FakeConnection();
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        var connected = new TaskCompletionSource();
        var client = new DeviceSocketClient(() => new Uri("wss://x.test/"), () => conn, (_, _) => Task.CompletedTask,
            delay: (_, ct) => Task.Delay(Timeout.Infinite, ct));
        Assert.False(await client.TrySendAckAsync("c0", default));
        client.Connected += () => connected.TrySetResult();
        var run = client.RunAsync(cts.Token);
        await connected.Task.WaitAsync(cts.Token);

        Assert.True(client.IsConnected);
        Assert.True(await client.TrySendAckAsync("c1", default));
        Assert.True(await client.TrySendEventAsync(DeviceEvents.PolicyApplied("d", T.At(4, 12), 5), default));
        Assert.Equal("""{"commandId":"c1"}""", conn.Sent[0]);
        Assert.Contains("\"type\":\"policy_applied\"", conn.Sent[1]);

        conn.Push(null); // server closes
        cts.Cancel();
        await run;
        Assert.False(client.IsConnected);
    }

    [Fact]
    public async Task WaitsWhileUnpaired()
    {
        var factoryCalls = 0;
        var delays = 0;
        using var cts = new CancellationTokenSource();
        var client = new DeviceSocketClient(() => null, () => { factoryCalls++; return new FakeConnection(); }, (_, _) => Task.CompletedTask,
            delay: (_, _) => { if (++delays >= 3) cts.Cancel(); return Task.CompletedTask; });
        await client.RunAsync(cts.Token);
        Assert.Equal(0, factoryCalls);
    }
}
