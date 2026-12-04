using System.Net;
using System.Net.Sockets;
using KinGuard.Core.Dns;
using KinGuard.Core.Web;

namespace KinGuard.Core.Tests;

public class DnsMessageTests
{
    [Fact]
    public void QueryRoundTrip()
    {
        var q = DnsMessage.BuildQuery(0xBEEF, "www.Example.com", DnsType.A);
        var parsed = DnsMessage.TryReadQuestion(q);
        Assert.NotNull(parsed);
        Assert.Equal("www.Example.com", parsed!.Name);
        Assert.Equal(DnsType.A, parsed.Type);
        Assert.Equal(0xBEEF, DnsMessage.ReadId(q));
        Assert.False(DnsMessage.IsResponse(q));
    }

    [Theory]
    [InlineData(new byte[0])]
    [InlineData(new byte[] { 1, 2, 3 })]
    [InlineData(new byte[] { 0, 1, 0x81, 0x80, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1 })] // a response, not a query
    [InlineData(new byte[] { 0, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 5, (byte)'a' })]          // truncated label
    [InlineData(new byte[] { 0, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0xC0, 12, 0, 1, 0, 1 })] // pointer loop
    public void MalformedPackets_ReturnNull(byte[] packet) => Assert.Null(DnsMessage.TryReadQuestion(packet));

    [Fact]
    public void BlockedA_IsUnspecifiedAddress()
    {
        var q = DnsMessage.BuildQuery(7, "bad.com", DnsType.A);
        var r = DnsMessage.BuildBlocked(q, DnsMessage.TryReadQuestion(q)!);
        Assert.True(DnsMessage.IsResponse(r));
        Assert.Equal(7, DnsMessage.ReadId(r));
        Assert.Equal(DnsMessage.RcodeNoError, DnsMessage.Rcode(r));
        var a = Assert.Single(DnsMessage.ReadAnswers(r));
        Assert.Equal(new byte[] { 0, 0, 0, 0 }, a.Data);
        Assert.Equal("bad.com", a.Name);
    }

    [Fact]
    public void BlockedAaaa_IsUnspecifiedV6_AndOtherTypesAreEmpty()
    {
        var q6 = DnsMessage.BuildQuery(8, "bad.com", DnsType.Aaaa);
        var a6 = Assert.Single(DnsMessage.ReadAnswers(DnsMessage.BuildBlocked(q6, DnsMessage.TryReadQuestion(q6)!)));
        Assert.Equal(16, a6.Data.Length);
        Assert.All(a6.Data, b => Assert.Equal(0, b));

        var qh = DnsMessage.BuildQuery(9, "bad.com", DnsType.Https);
        Assert.Empty(DnsMessage.ReadAnswers(DnsMessage.BuildBlocked(qh, DnsMessage.TryReadQuestion(qh)!)));
    }

    [Fact]
    public void ReadAnswers_HandlesCompressionPointers()
    {
        // Hand-built response: question www.example.com A, answer name = pointer to offset 12.
        var q = DnsMessage.BuildQuery(1, "www.example.com", DnsType.A);
        var r = new List<byte>(q);
        r[2] = 0x81; r[3] = 0x80; // QR, RD, RA
        r[7] = 1;                 // ANCOUNT = 1
        r.AddRange(new byte[] { 0xC0, 12, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, 93, 184, 216, 34 });
        var a = Assert.Single(DnsMessage.ReadAnswers(r.ToArray()));
        Assert.Equal("www.example.com", a.Name);
        Assert.Equal(new IPAddress(new byte[] { 93, 184, 216, 34 }), new IPAddress(a.Data));
        Assert.Equal(60u, a.Ttl);
    }

    [Fact]
    public void Rewritten_AnswersUnderOriginalName_FilteringFamily()
    {
        var q = DnsMessage.BuildQuery(3, "www.google.com", DnsType.A);
        var r = DnsMessage.BuildRewritten(q, DnsMessage.TryReadQuestion(q)!,
            new[] { IPAddress.Parse("216.239.38.120"), IPAddress.Parse("2001:4860:4802:32::78") });
        var a = Assert.Single(DnsMessage.ReadAnswers(r));
        Assert.Equal("www.google.com", a.Name);
        Assert.Equal(IPAddress.Parse("216.239.38.120"), new IPAddress(a.Data));
    }
}

public class DnsProxyServerTests
{
    /// <summary>Tiny upstream that answers every A query with 10.0.0.&lt;n&gt; where n = name length.</summary>
    private sealed class FakeUpstream : IAsyncDisposable
    {
        private readonly UdpClient _udp = new(new IPEndPoint(IPAddress.Loopback, 0));
        private readonly CancellationTokenSource _cts = new();
        private readonly Task _loop;
        public List<string> Seen { get; } = new();
        public IPEndPoint Endpoint => (IPEndPoint)_udp.Client.LocalEndPoint!;

        public FakeUpstream()
        {
            _loop = Task.Run(async () =>
            {
                while (!_cts.IsCancellationRequested)
                {
                    UdpReceiveResult r;
                    try { r = await _udp.ReceiveAsync(_cts.Token); } catch { break; }
                    var q = DnsMessage.TryReadQuestion(r.Buffer)!;
                    lock (Seen) Seen.Add(q.Name);
                    var ans = new DnsRecord(q.Name, DnsType.A, 1, 60, new byte[] { 10, 0, 0, (byte)q.Name.Length });
                    var resp = DnsMessage.BuildResponse(r.Buffer, q, 0, q.Type == DnsType.A ? new[] { ans } : Array.Empty<DnsRecord>());
                    await _udp.SendAsync(resp, r.RemoteEndPoint);
                }
            });
        }

        public async ValueTask DisposeAsync()
        {
            _cts.Cancel();
            _udp.Dispose();
            try { await _loop; } catch { }
        }
    }

    private static readonly WebFilter Filter = new(StaticCategoryLookup.Seed());
    private static readonly Contract.WebPolicy Policy = new()
    {
        BlockDomains = new[] { "blocked.test" },
        SafeSearch = true,
    };

    private static DnsProxyServer Create(FakeUpstream up, List<DnsQueryLog>? log = null) =>
        new(new IPEndPoint(IPAddress.Loopback, 0), () => new[] { up.Endpoint }, h => Filter.Decide(Policy, h),
            l => { if (log is not null) lock (log) log.Add(l); }, TimeSpan.FromSeconds(2));

    private static readonly IPEndPoint Client = new(IPAddress.Loopback, 5555);

    [Fact]
    public async Task ForwardsAllowedQueries()
    {
        await using var up = new FakeUpstream();
        await using var proxy = Create(up);
        var q = DnsMessage.BuildQuery(42, "allowed.test", DnsType.A);
        var r = await proxy.HandleAsync(q, Client, tcp: false, CancellationToken.None);
        Assert.NotNull(r);
        Assert.Equal(42, DnsMessage.ReadId(r!));
        Assert.Equal(new byte[] { 10, 0, 0, 12 }, Assert.Single(DnsMessage.ReadAnswers(r!)).Data);
        Assert.Contains("allowed.test", up.Seen);
    }

    [Fact]
    public async Task BlocksWithoutContactingUpstream_AndLogsDecision()
    {
        await using var up = new FakeUpstream();
        var log = new List<DnsQueryLog>();
        await using var proxy = Create(up, log);
        var r = await proxy.HandleAsync(DnsMessage.BuildQuery(1, "ads.blocked.test", DnsType.A), Client, false, CancellationToken.None);
        Assert.Equal(new byte[] { 0, 0, 0, 0 }, Assert.Single(DnsMessage.ReadAnswers(r!)).Data);
        Assert.Empty(up.Seen);
        Assert.True(Assert.Single(log).Decision.Blocked);
    }

    [Fact]
    public async Task FirefoxCanaryDomain_GetsNxDomain()
    {
        await using var up = new FakeUpstream();
        await using var proxy = Create(up);
        var r = await proxy.HandleAsync(DnsMessage.BuildQuery(1, "use-application-dns.net", DnsType.A), Client, false, CancellationToken.None);
        Assert.Equal(DnsMessage.RcodeNxDomain, DnsMessage.Rcode(r!));
    }

    [Fact]
    public async Task SafeSearch_ResolvesTargetUpstream_AnswersOriginalName()
    {
        await using var up = new FakeUpstream();
        await using var proxy = Create(up);
        var r = await proxy.HandleAsync(DnsMessage.BuildQuery(5, "www.google.com", DnsType.A), Client, false, CancellationToken.None);
        var a = Assert.Single(DnsMessage.ReadAnswers(r!));
        Assert.Equal("www.google.com", a.Name);
        Assert.Equal((byte)"forcesafesearch.google.com".Length, a.Data[3]);
        Assert.Contains("forcesafesearch.google.com", up.Seen);
        Assert.DoesNotContain("www.google.com", up.Seen);
    }

    [Fact]
    public async Task UpstreamDown_ReturnsServFail()
    {
        var dead = new UdpClient(new IPEndPoint(IPAddress.Loopback, 0));
        var deadEp = (IPEndPoint)dead.Client.LocalEndPoint!;
        dead.Dispose();
        await using var proxy = new DnsProxyServer(new IPEndPoint(IPAddress.Loopback, 0), () => new[] { deadEp },
            h => Filter.Decide(Policy, h), upstreamTimeout: TimeSpan.FromMilliseconds(300));
        var r = await proxy.HandleAsync(DnsMessage.BuildQuery(9, "allowed.test", DnsType.A), Client, false, CancellationToken.None);
        Assert.Equal(DnsMessage.RcodeServFail, DnsMessage.Rcode(r!));
    }

    [Fact]
    public async Task GarbageIsDropped()
    {
        await using var up = new FakeUpstream();
        await using var proxy = Create(up);
        Assert.Null(await proxy.HandleAsync(new byte[] { 1, 2, 3 }, Client, false, CancellationToken.None));
    }

    [Fact]
    public async Task EndToEnd_OverRealUdpAndTcpSockets()
    {
        await using var up = new FakeUpstream();
        await using var proxy = Create(up);
        proxy.Start();

        using var udp = new UdpClient(AddressFamily.InterNetwork);
        udp.Connect(proxy.UdpEndpoint!);
        await udp.SendAsync(DnsMessage.BuildQuery(77, "blocked.test", DnsType.A));
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        var reply = await udp.ReceiveAsync(cts.Token);
        Assert.Equal(77, DnsMessage.ReadId(reply.Buffer));
        Assert.Equal(new byte[] { 0, 0, 0, 0 }, Assert.Single(DnsMessage.ReadAnswers(reply.Buffer)).Data);

        using var tcp = new TcpClient();
        await tcp.ConnectAsync(proxy.TcpEndpoint!, cts.Token);
        var s = tcp.GetStream();
        var q = DnsMessage.BuildQuery(78, "allowed.test", DnsType.A);
        await s.WriteAsync(new byte[] { (byte)(q.Length >> 8), (byte)q.Length }, cts.Token);
        await s.WriteAsync(q, cts.Token);
        var len = new byte[2];
        await s.ReadExactlyAsync(len, cts.Token);
        var body = new byte[(len[0] << 8) | len[1]];
        await s.ReadExactlyAsync(body, cts.Token);
        Assert.Equal(78, DnsMessage.ReadId(body));
    }

    [Fact]
    public async Task NeverForwardsToItself()
    {
        DnsProxyServer? proxy = null;
        proxy = new DnsProxyServer(new IPEndPoint(IPAddress.Loopback, 0), () => new[] { proxy!.UdpEndpoint! },
            h => Filter.Decide(Policy, h), upstreamTimeout: TimeSpan.FromMilliseconds(300));
        await using var _ = proxy;
        proxy.Start();
        var r = await proxy.HandleAsync(DnsMessage.BuildQuery(1, "allowed.test", DnsType.A), Client, false, CancellationToken.None);
        Assert.Equal(DnsMessage.RcodeServFail, DnsMessage.Rcode(r!));
    }
}
