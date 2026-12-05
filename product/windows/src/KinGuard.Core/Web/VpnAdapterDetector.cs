using System.Net.NetworkInformation;

namespace KinGuard.Core.Web;

public sealed record AdapterInfo(string Name, string Description, NetworkInterfaceType Type, bool IsUp);

/// <summary>
/// Heuristic VPN detection from network adapters (TAP/Wintun/WireGuard and vendor adapters). Used by the service
/// to raise tamper "vpn_detected". It cannot see VPNs implemented purely in user space as a SOCKS/HTTP proxy —
/// those are covered by the process classifier and the proxy-lockdown registry policies.
/// </summary>
public static class VpnAdapterDetector
{
    private static readonly string[] VpnMarkers =
    {
        "tap-windows", "tap-win32", "tap adapter", "wintun", "wireguard", "openvpn", "nordlynx", "nordvpn", "expressvpn", "lightway",
        "protonvpn", "proton vpn", "windscribe", "cloudflare warp", "cloudflare wa", "mullvad", "hotspot shield", "surfshark", "tunnelbear",
        "private internet access", "pia ", "cyberghost", "psiphon", "softether", "zerotier", "tailscale", "fortinet ssl vpn", "fortissl",
        "cisco anyconnect", "globalprotect", "pangp", "juniper", "pulse secure", "sstp", "l2tp", "pptp", "ikev2", "wan miniport (ikev2)",
        "sing-tun", "clash", "v2ray", "hiddify", "outline-tap", "outline tap", "astrill", "x-vpn",
    };

    // Present on nearly every Windows box; never VPNs for our purposes.
    private static readonly string[] Benign =
    {
        "hyper-v", "virtualbox", "vmware", "loopback", "teredo", "isatap", "6to4", "ip-https", "bluetooth", "wi-fi direct",
        "kernel debug", "microsoft wi-fi", "npcap", "wan miniport (ip)", "wan miniport (ipv6)", "wan miniport (network monitor)",
    };

    public static bool IsVpnAdapter(AdapterInfo a)
    {
        var text = (a.Name + " " + a.Description).ToLowerInvariant();
        if (Benign.Any(text.Contains)) return false;
        if (VpnMarkers.Any(text.Contains)) return true;
        // Generic tunnel / PPP interfaces that are actually up are suspicious enough to report.
        return a.IsUp && a.Type is NetworkInterfaceType.Ppp or NetworkInterfaceType.Tunnel && !text.Contains("microsoft");
    }

    public static IReadOnlyList<AdapterInfo> ActiveVpnAdapters(IEnumerable<AdapterInfo> adapters) =>
        adapters.Where(a => a.IsUp && IsVpnAdapter(a)).ToList();

    /// <summary>Snapshot of this machine's adapters (cross-platform API).</summary>
    public static IEnumerable<AdapterInfo> CurrentAdapters()
    {
        NetworkInterface[] nics;
        try { nics = NetworkInterface.GetAllNetworkInterfaces(); }
        catch (NetworkInformationException) { yield break; }
        foreach (var n in nics)
            yield return new AdapterInfo(n.Name, n.Description, n.NetworkInterfaceType, n.OperationalStatus == OperationalStatus.Up);
    }
}
