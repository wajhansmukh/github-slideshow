using System.Buffers.Binary;
using System.Net;
using System.Net.Sockets;
using KinGuard.Core.Web;

namespace KinGuard.Core.Dns;

/// <summary>Outcome of one query, reported for web_visit events and diagnostics.</summary>
public sealed record DnsQueryLog(string Name, ushort Type, WebDecision Decision, IPEndPoint Client);

/// <summary>
/// Filtering DNS forwarder (UDP + TCP). Cross-platform: the Windows service binds it to 127.0.0.1:53 / [::1]:53
/// and points every adapter's DNS at it; tests bind it to an ephemeral port.
///
/// Every query is passed to <c>decide</c>; blocked names get 0.0.0.0/::, rewrites (SafeSearch) are resolved
/// upstream and answered under the original name, everything else is forwarded verbatim to the upstream servers.
/// </summary>
public sealed class DnsProxyServer : IAsyncDisposable
{
    private readonly IPEndPoint _listen;
    private readonly Func<IReadOnlyList<IPEndPoint>> _upstreams;
    private readonly Func<string, WebDecision> _decide;
    private readonly Action<DnsQueryLog>? _onQuery;
    private readonly TimeSpan _upstreamTimeout;
    private readonly CancellationTokenSource _cts = new();
    private UdpClient? _udp;
    private TcpListener? _tcp;
    private Task? _udpLoop, _tcpLoop;

    public DnsProxyServer(IPEndPoint listen, Func<IReadOnlyList<IPEndPoint>> upstreams, Func<string, WebDecision> decide,
        Action<DnsQueryLog>? onQuery = null, TimeSpan? upstreamTimeout = null)
    {
        _listen = listen;
        _upstreams = upstreams;
        _decide = decide;
        _onQuery = onQuery;
        _upstreamTimeout = upstreamTimeout ?? TimeSpan.FromSeconds(2);
    }

    /// <summary>The bound UDP endpoint (useful when listening on port 0).</summary>
    public IPEndPoint? UdpEndpoint => _udp?.Client.LocalEndPoint as IPEndPoint;
    public IPEndPoint? TcpEndpoint => _tcp?.LocalEndpoint as IPEndPoint;

    public void Start()
    {
        _udp = new UdpClient(_listen.AddressFamily);
        if (OperatingSystem.IsWindows())
        {
            // Ignore ICMP port-unreachable resets on Windows (SIO_UDP_CONNRESET) so one bad client can't kill the loop.
            const int SIO_UDP_CONNRESET = -1744830452;
            try { _udp.Client.IOControl(SIO_UDP_CONNRESET, new byte[] { 0 }, null); } catch { /* best effort */ }
        }
        _udp.Client.ExclusiveAddressUse = true;
        _udp.Client.Bind(_listen);
        var tcpEp = new IPEndPoint(_listen.Address, ((IPEndPoint)_udp.Client.LocalEndPoint!).Port);
        _tcp = new TcpListener(tcpEp);
        _tcp.Start();
        _udpLoop = Task.Run(() => UdpLoopAsync(_cts.Token));
        _tcpLoop = Task.Run(() => TcpLoopAsync(_cts.Token));
    }

    private async Task UdpLoopAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            UdpReceiveResult r;
            try { r = await _udp!.ReceiveAsync(ct).ConfigureAwait(false); }
            catch (OperationCanceledException) { break; }
            catch (ObjectDisposedException) { break; }
            catch (SocketException) { continue; }

            _ = Task.Run(async () =>
            {
                try
                {
                    var reply = await HandleAsync(r.Buffer, r.RemoteEndPoint, tcp: false, ct).ConfigureAwait(false);
                    if (reply is not null) await _udp!.SendAsync(reply, r.RemoteEndPoint, ct).ConfigureAwait(false);
                }
                catch { /* never let one query take the server down */ }
            }, ct);
        }
    }

    private async Task TcpLoopAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            TcpClient client;
            try { client = await _tcp!.AcceptTcpClientAsync(ct).ConfigureAwait(false); }
            catch (OperationCanceledException) { break; }
            catch (ObjectDisposedException) { break; }
            catch (SocketException) { continue; }

            _ = Task.Run(async () =>
            {
                using (client)
                {
                    try
                    {
                        var stream = client.GetStream();
                        var remote = (IPEndPoint)client.Client.RemoteEndPoint!;
                        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
                        timeout.CancelAfter(TimeSpan.FromSeconds(10));
                        while (true)
                        {
                            var query = await ReadTcpFrameAsync(stream, timeout.Token).ConfigureAwait(false);
                            if (query is null) break;
                            var reply = await HandleAsync(query, remote, tcp: true, timeout.Token).ConfigureAwait(false);
                            if (reply is null) break;
                            await WriteTcpFrameAsync(stream, reply, timeout.Token).ConfigureAwait(false);
                        }
                    }
                    catch { /* client went away */ }
                }
            }, ct);
        }
    }

    /// <summary>Core decision path; public for unit tests.</summary>
    public async Task<byte[]?> HandleAsync(byte[] query, IPEndPoint client, bool tcp, CancellationToken ct)
    {
        var q = DnsMessage.TryReadQuestion(query);
        if (q is null) return null; // drop garbage silently

        WebDecision decision;
        try { decision = _decide(q.Name); }
        catch { decision = new WebDecision(WebAction.Allow, WebReason.Invalid, q.Name); }

        try { _onQuery?.Invoke(new DnsQueryLog(q.Name, q.Type, decision, client)); } catch { }

        switch (decision.Action)
        {
            case WebAction.Block:
                // NXDOMAIN for the Firefox canary domain is what disables Firefox's automatic DoH.
                return q.Name.Equals("use-application-dns.net", StringComparison.OrdinalIgnoreCase)
                    ? DnsMessage.BuildNxDomain(query, q)
                    : DnsMessage.BuildBlocked(query, q);

            case WebAction.Rewrite when decision.RewriteTo is { } target:
                if (q.Type is not (DnsType.A or DnsType.Aaaa))
                    return DnsMessage.BuildResponse(query, q, DnsMessage.RcodeNoError, Array.Empty<DnsRecord>());
                var addrs = await ResolveUpstreamAsync(target, q.Type, ct).ConfigureAwait(false);
                return addrs is null ? DnsMessage.BuildServFail(query, q) : DnsMessage.BuildRewritten(query, q, addrs);

            default:
                return await ForwardAsync(query, tcp, ct).ConfigureAwait(false) ?? DnsMessage.BuildServFail(query, q);
        }
    }

    private IEnumerable<IPEndPoint> SafeUpstreams() =>
        _upstreams().Where(u => !(u.Address.Equals(_listen.Address) && u.Port == (UdpEndpoint?.Port ?? _listen.Port)));

    private async Task<byte[]?> ForwardAsync(byte[] query, bool tcp, CancellationToken ct)
    {
        foreach (var upstream in SafeUpstreams())
        {
            try
            {
                var reply = tcp ? await ForwardTcpAsync(upstream, query, ct).ConfigureAwait(false)
                                : await ForwardUdpAsync(upstream, query, ct).ConfigureAwait(false);
                if (reply is not null && reply.Length >= DnsMessage.HeaderLength && DnsMessage.ReadId(reply) == DnsMessage.ReadId(query))
                    return reply;
            }
            catch (Exception e) when (e is SocketException or OperationCanceledException or IOException) { }
        }
        return null;
    }

    private async Task<byte[]?> ForwardUdpAsync(IPEndPoint upstream, byte[] query, CancellationToken ct)
    {
        using var u = new UdpClient(upstream.AddressFamily);
        u.Connect(upstream);
        using var t = CancellationTokenSource.CreateLinkedTokenSource(ct);
        t.CancelAfter(_upstreamTimeout);
        await u.SendAsync(query, t.Token).ConfigureAwait(false);
        var r = await u.ReceiveAsync(t.Token).ConfigureAwait(false);
        return r.Buffer;
    }

    private async Task<byte[]?> ForwardTcpAsync(IPEndPoint upstream, byte[] query, CancellationToken ct)
    {
        using var c = new TcpClient(upstream.AddressFamily);
        using var t = CancellationTokenSource.CreateLinkedTokenSource(ct);
        t.CancelAfter(_upstreamTimeout);
        await c.ConnectAsync(upstream, t.Token).ConfigureAwait(false);
        var s = c.GetStream();
        await WriteTcpFrameAsync(s, query, t.Token).ConfigureAwait(false);
        return await ReadTcpFrameAsync(s, t.Token).ConfigureAwait(false);
    }

    private async Task<IReadOnlyList<IPAddress>?> ResolveUpstreamAsync(string name, ushort type, CancellationToken ct)
    {
        var id = (ushort)Random.Shared.Next(1, ushort.MaxValue);
        var reply = await ForwardAsync(DnsMessage.BuildQuery(id, name, type), tcp: false, ct).ConfigureAwait(false);
        if (reply is null || DnsMessage.Rcode(reply) != DnsMessage.RcodeNoError) return null;
        try
        {
            return DnsMessage.ReadAnswers(reply)
                .Where(r => r.Type == type && (r.Data.Length == 4 || r.Data.Length == 16))
                .Select(r => new IPAddress(r.Data))
                .ToList();
        }
        catch (FormatException) { return null; }
    }

    private static async Task<byte[]?> ReadTcpFrameAsync(Stream s, CancellationToken ct)
    {
        var lenBuf = new byte[2];
        if (!await ReadExactAsync(s, lenBuf, ct).ConfigureAwait(false)) return null;
        var len = BinaryPrimitives.ReadUInt16BigEndian(lenBuf);
        if (len == 0) return null;
        var buf = new byte[len];
        return await ReadExactAsync(s, buf, ct).ConfigureAwait(false) ? buf : null;
    }

    private static async Task WriteTcpFrameAsync(Stream s, byte[] msg, CancellationToken ct)
    {
        var frame = new byte[msg.Length + 2];
        BinaryPrimitives.WriteUInt16BigEndian(frame, (ushort)msg.Length);
        msg.CopyTo(frame, 2);
        await s.WriteAsync(frame, ct).ConfigureAwait(false);
    }

    private static async Task<bool> ReadExactAsync(Stream s, byte[] buf, CancellationToken ct)
    {
        var read = 0;
        while (read < buf.Length)
        {
            var n = await s.ReadAsync(buf.AsMemory(read), ct).ConfigureAwait(false);
            if (n == 0) return false;
            read += n;
        }
        return true;
    }

    public async ValueTask DisposeAsync()
    {
        _cts.Cancel();
        _udp?.Dispose();
        _tcp?.Stop();
        foreach (var t in new[] { _udpLoop, _tcpLoop })
        {
            if (t is null) continue;
            try { await t.ConfigureAwait(false); } catch { }
        }
        _cts.Dispose();
    }
}
