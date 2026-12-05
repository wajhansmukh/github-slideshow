using System.Diagnostics;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.Versioning;
using KinGuard.Core.Storage;
using Microsoft.Extensions.Logging;

namespace KinGuard.Service.Network;

/// <summary>
/// Points every physical/Wi-Fi adapter's DNS at the local proxy (127.0.0.1 / ::1) and remembers the original
/// resolvers as upstreams. Changing adapter DNS requires admin, so a standard child account cannot undo it; if it
/// changes anyway, that is evidence of admin rights or tampering and is reported.
/// No hosts-file edits are made.
/// </summary>
[SupportedOSPlatform("windows")]
public sealed class AdapterDnsManager
{
    private readonly string _statePath;
    private readonly ILogger _log;
    private Dictionary<string, List<string>> _originals;

    public AdapterDnsManager(string dataDir, ILogger log)
    {
        _statePath = Path.Combine(dataDir, "original-dns.json");
        _log = log;
        _originals = JsonFileStore.Load<Dictionary<string, List<string>>>(_statePath) ?? new();
    }

    /// <summary>Upstream resolvers: what adapters had before we took over (never loopback).</summary>
    public IReadOnlyList<IPEndPoint> Upstreams(IEnumerable<string> fallback)
    {
        var list = _originals.Values.SelectMany(v => v)
            .Select(s => IPAddress.TryParse(s, out var a) ? a : null)
            .Where(a => a is not null && !IPAddress.IsLoopback(a))
            .Distinct()
            .Select(a => new IPEndPoint(a!, 53))
            .ToList();
        if (list.Count == 0)
            list = fallback.Select(s => IPAddress.TryParse(s, out var a) ? new IPEndPoint(a, 53) : null).OfType<IPEndPoint>().ToList();
        return list;
    }

    private static IEnumerable<NetworkInterface> Candidates() =>
        NetworkInterface.GetAllNetworkInterfaces().Where(n =>
            n.OperationalStatus == OperationalStatus.Up &&
            n.NetworkInterfaceType is NetworkInterfaceType.Ethernet or NetworkInterfaceType.Wireless80211 or NetworkInterfaceType.GigabitEthernet);

    /// <summary>Applies 127.0.0.1/::1 to each candidate adapter. Returns names of adapters whose DNS had been changed away from us.</summary>
    public IReadOnlyList<string> Enforce()
    {
        var drifted = new List<string>();
        foreach (var nic in Candidates())
        {
            var current = nic.GetIPProperties().DnsAddresses.ToList();
            var pointsAtUs = current.Count > 0 && current.All(IPAddress.IsLoopback);
            if (pointsAtUs) continue;

            if (_originals.ContainsKey(nic.Name)) drifted.Add(nic.Name); // we had set it before → someone changed it
            var nonLoopback = current.Where(a => !IPAddress.IsLoopback(a) && !a.IsIPv6SiteLocal).Select(a => a.ToString()).ToList();
            if (nonLoopback.Count > 0) _originals[nic.Name] = nonLoopback; // DHCP may hand out new resolvers on new networks
            JsonFileStore.Save(_statePath, _originals);

            Netsh($"interface ipv4 set dnsservers name=\"{nic.Name}\" source=static address=127.0.0.1 register=none validate=no");
            if (nic.Supports(NetworkInterfaceComponent.IPv6))
                Netsh($"interface ipv6 set dnsservers name=\"{nic.Name}\" source=static address=::1 register=none validate=no");
            _log.LogInformation("adapter {Name}: DNS → local filter (upstream {Upstream})", nic.Name, string.Join(",", nonLoopback));
        }
        return drifted;
    }

    /// <summary>Uninstall / service disabled: give every adapter back its original (or DHCP) DNS.</summary>
    public void Restore()
    {
        foreach (var nic in NetworkInterface.GetAllNetworkInterfaces())
        {
            Netsh($"interface ipv4 set dnsservers name=\"{nic.Name}\" source=dhcp");
            Netsh($"interface ipv6 set dnsservers name=\"{nic.Name}\" source=dhcp");
        }
        try { File.Delete(_statePath); } catch (IOException) { }
    }

    private void Netsh(string args)
    {
        try
        {
            using var p = Process.Start(new ProcessStartInfo("netsh.exe", args) { CreateNoWindow = true, UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true });
            p?.WaitForExit(10_000);
            if (p is { ExitCode: not 0 }) _log.LogWarning("netsh {Args} exit {Code}: {Out}", args, p.ExitCode, p.StandardOutput.ReadToEnd());
        }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            _log.LogError(e, "netsh failed");
        }
    }

    public static bool IsIPv6(IPAddress a) => a.AddressFamily == AddressFamily.InterNetworkV6;
}
