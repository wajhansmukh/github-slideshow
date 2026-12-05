using System.Net;
using System.Runtime.Versioning;
using KinGuard.Core.Agent;
using KinGuard.Core.Contract;
using KinGuard.Core.Dns;
using KinGuard.Core.Ipc;
using KinGuard.Core.Localization;
using KinGuard.Core.Web;
using KinGuard.Service.Enforcement;
using KinGuard.Service.Ipc;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace KinGuard.Service.Network;

/// <summary>
/// Phase 1 web filtering: a local filtering DNS proxy on 127.0.0.1:53 and [::1]:53 (KinGuard.Core.Dns.DnsProxyServer)
/// with all adapters pointed at it, plus browser/OS policies that disable DNS-over-HTTPS and user proxies.
///
/// Limits (documented in README): direct-IP connections, VPNs that bring their own resolver, and apps with hard-coded DoH
/// are not seen by DNS. Phase 2 = a WFP callout driver (or WFP user-mode filters) to block outbound 53/853/DoH-IP traffic
/// that doesn't go through us, and per-process network policy.
///
/// The filter applies machine-wide (DNS has no notion of the Windows user); parents' sessions on the same PC are filtered
/// too. Install on the child's own PC; see README.
/// </summary>
[SupportedOSPlatform("windows")]
public sealed class DnsFilterWorker : BackgroundService
{
    private readonly AgentCore _core;
    private readonly ServiceConfig _config;
    private readonly IpcServer _ipc;
    private readonly SessionManager _sessions;
    private readonly ILogger<DnsFilterWorker> _log;
    private readonly AdapterDnsManager _adapters;
    private readonly Dictionary<string, DateTimeOffset> _blockNotified = new(StringComparer.OrdinalIgnoreCase);

    public DnsFilterWorker(AgentCore core, ServiceConfig config, IpcServer ipc, SessionManager sessions, ILogger<DnsFilterWorker> log)
    {
        _core = core;
        _config = config;
        _ipc = ipc;
        _sessions = sessions;
        _log = log;
        _adapters = new AdapterDnsManager(config.DataDirectory, log);
    }

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        if (!_config.EnableDnsFilter) return;

        var servers = new List<DnsProxyServer>();
        foreach (var ep in new[] { new IPEndPoint(IPAddress.Loopback, 53), new IPEndPoint(IPAddress.IPv6Loopback, 53) })
        {
            try
            {
                var s = new DnsProxyServer(ep, () => _adapters.Upstreams(_config.FallbackDns), _core.DecideWeb, OnQuery);
                s.Start();
                servers.Add(s);
                _log.LogInformation("DNS filter listening on {Endpoint}", ep);
            }
            catch (System.Net.Sockets.SocketException e)
            {
                // Port 53 in use (ICS / Hyper-V DNS proxy / another filter). Leave adapters untouched rather than break DNS.
                _log.LogError("cannot bind DNS filter on {Endpoint}: {Message}", ep, e.Message);
            }
        }
        if (servers.Count == 0) return;

        while (!ct.IsCancellationRequested)
        {
            if (_core.Released) break; // ReleaseHandler restores DNS
            try
            {
                var drifted = _adapters.Enforce();
                foreach (var name in drifted)
                    _core.RecordTamper(TamperKinds.PermissionRevoked, $"DNS settings of adapter '{name}' were changed (needs admin rights)");
            }
            catch (Exception e) { _log.LogError(e, "adapter DNS enforcement"); }
            try { await Task.Delay(TimeSpan.FromSeconds(30), ct); } catch (OperationCanceledException) { break; }
        }
        foreach (var s in servers) await s.DisposeAsync();
        // Note: we deliberately do NOT restore adapter DNS on a normal stop — a stop is either a reboot (we come back)
        // or tampering. uninstall.ps1 runs "KinGuard.Service.exe cleanup", which restores DHCP DNS.
    }

    private void OnQuery(DnsQueryLog q)
    {
        if (q.Type is not (DnsType.A or DnsType.Aaaa)) return;
        _core.RecordWebVisit(q.Decision);
        if (!q.Decision.Blocked || q.Decision.Reason == WebReason.EncryptedDnsBypass) return;

        lock (_blockNotified)
        {
            var now = DateTimeOffset.UtcNow;
            if (_blockNotified.TryGetValue(q.Decision.Domain, out var last) && now - last < TimeSpan.FromMinutes(2)) return;
            _blockNotified[q.Decision.Domain] = now;
        }
        // DNS can't tell which session asked; show the notice in active child sessions only.
        foreach (var s in _sessions.ActiveChildSessions())
            _ = _ipc.SendAsync(s.SessionId, IpcTypes.Blocked, new BlockedMessage("site", q.Decision.Domain, Strings.BlockedSiteBody, q.Decision.Domain, true));
    }

    public void RestoreAdapters() => _adapters.Restore();
}
