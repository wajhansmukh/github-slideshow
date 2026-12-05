namespace KinGuard.Core.Policies;

public enum ExeKind
{
    Other,
    /// <summary>Edge / Chrome / Firefox from a normal install location: we enforce DoH-off, SafeSearch and proxy policies on these.</summary>
    ManagedBrowser,
    /// <summary>Any other browser (Opera, Brave, Vivaldi, …): our registry policies don't reach it.</summary>
    UnmanagedBrowser,
    /// <summary>A managed browser's exe name running from an unexpected folder (Downloads, USB, Desktop) — e.g. Tor Browser ships as firefox.exe.</summary>
    PortableBrowser,
    /// <summary>VPN / proxy / censorship-circumvention client (Tor, Psiphon, v2rayN, WireGuard, NordVPN …).</summary>
    VpnOrProxyClient,
}

/// <summary>Local loophole-closing switches. Defaults are the UAE launch posture: everything on.</summary>
public sealed record HardeningOptions
{
    /// <summary>Block browsers other than Edge/Chrome/Firefox unless the parent adds an explicit "allow" AppRule.</summary>
    public bool BlockUnmanagedBrowsers { get; init; } = true;
    /// <summary>Block VPN/proxy clients even when WebPolicy.blockVpnAndProxyApps is false, unless explicitly allowed.</summary>
    public bool BlockVpnAndProxyClients { get; init; } = true;
    /// <summary>Block browser extensions in Edge/Chrome/Firefox via policy (VPN/proxy extensions).</summary>
    public bool BlockBrowserExtensions { get; init; } = true;

    public static HardeningOptions Default { get; } = new();
    public static HardeningOptions Off { get; } = new() { BlockUnmanagedBrowsers = false, BlockVpnAndProxyClients = false, BlockBrowserExtensions = false };
}

/// <summary>Classifies an executable by name and (when known) full path. Pure; unit-tested.</summary>
public static class ExecutableClassifier
{
    // Normalised exe names (no ".exe").
    private static readonly HashSet<string> Managed = new(StringComparer.Ordinal) { "msedge", "chrome", "firefox" };

    private static readonly HashSet<string> OtherBrowsers = new(StringComparer.Ordinal)
    {
        "opera", "opera_gx", "brave", "vivaldi", "waterfox", "librewolf", "chromium", "palemoon", "seamonkey", "maxthon",
        "ucbrowser", "epic", "torch", "slimjet", "dragon", "iridium", "thorium", "floorp", "mullvadbrowser", "arc",
        "duckduckgo", "yandex", "browser" /* Yandex's exe name; only counted with a Yandex path, see below */, "coccoc",
        "avastbrowser", "avgbrowser", "ccleanerbrowser", "srware iron", "iron", "qqbrowser", "360chrome", "360se", "sogouexplorer",
        "liebao", "k-meleon", "midori", "falkon", "otter-browser", "basilisk", "ghostbrowser", "sidekick", "wavebox",
    };

    private static readonly HashSet<string> VpnProxy = new(StringComparer.Ordinal)
    {
        "tor", "psiphon3", "psiphon", "ultrasurf", "u1901p", "freegate", "lantern", "openvpn", "openvpn-gui", "openvpnconnect",
        "wireguard", "nordvpn", "nordvpn-service", "expressvpn", "expressvpnd", "protonvpn", "protonvpn.client", "protonvpnservice",
        "windscribe", "windscribeservice", "surfshark", "surfshark.service", "hotspotshield", "hsscp", "tunnelbear", "pia-client",
        "pia-service", "mullvad vpn", "mullvad-daemon", "hide.me", "hidemevpn", "v2rayn", "v2ray", "xray", "clash", "clash-verge",
        "clash for windows", "shadowsocks", "sslocal", "sing-box", "hiddify", "nekoray", "outline-client", "cloudflare warp",
        "warp-svc", "zenmate", "betternet", "goodbyedpi", "privoxy", "proxifier", "hola", "hola_svc", "urbanvpn", "planetvpn",
        "vpnbook", "turbovpn", "thundervpn", "x-vpn", "xvpn", "astrill", "astrillvpn", "veepn", "browsec", "softether", "vpngate",
        "vpncmgr", "spotflux", "privatevpn", "ivpn-ui", "ivpn-service", "cyberghostvpn", "cyberghost",
    };

    public static ExeKind Classify(string? exeOrPath)
    {
        var name = AppIds.Normalize(exeOrPath);
        if (name.Length == 0) return ExeKind.Other;
        var path = (exeOrPath ?? "").Replace('/', '\\');
        var hasPath = path.Contains('\\');

        if (VpnProxy.Contains(name)) return ExeKind.VpnOrProxyClient;

        if (Managed.Contains(name))
        {
            if (!hasPath) return ExeKind.ManagedBrowser;
            // Tor Browser is firefox.exe inside a "Tor Browser" folder.
            if (path.Contains("\\Tor Browser\\", StringComparison.OrdinalIgnoreCase)) return ExeKind.VpnOrProxyClient;
            return IsTrustedLocation(name, path) ? ExeKind.ManagedBrowser : ExeKind.PortableBrowser;
        }

        if (name == "browser")
            return hasPath && path.Contains("\\Yandex\\", StringComparison.OrdinalIgnoreCase) ? ExeKind.UnmanagedBrowser : ExeKind.Other;

        return OtherBrowsers.Contains(name) ? ExeKind.UnmanagedBrowser : ExeKind.Other;
    }

    /// <summary>
    /// Binaries shipped with Windows (System32, SysWOW64, SystemApps, explorer.exe, …): only an administrator can write
    /// under %WINDIR%, so a path there is trustworthy. Exempt from the v1.4 "*" wildcard so the shell keeps working.
    /// Name-only ids fall back to <see cref="AppIds.IsSystemCritical"/>.
    /// </summary>
    public static bool IsWindowsComponent(string? exeOrPath)
    {
        var p = (exeOrPath ?? "").Replace('/', '\\').Trim('"');
        if (p.Contains(":\\Windows\\", StringComparison.OrdinalIgnoreCase)) return true;
        if (p.Contains("\\WindowsApps\\Microsoft.Windows", StringComparison.OrdinalIgnoreCase)) return true; // inbox Store apps (Photos, Calculator…)
        return AppIds.IsSystemCritical(p);
    }

    /// <summary>
    /// Machine-wide install folders (writable only by admins) plus Chrome's per-user folder (HKLM Chrome policies
    /// still apply to per-user Chrome). Anything else — Downloads, Desktop, USB drives, %TEMP% — is treated as portable.
    /// </summary>
    internal static bool IsTrustedLocation(string name, string path)
    {
        var p = path.Trim('"');
        // Drive-agnostic match on the folder part so tests don't depend on C:.
        bool Under(string segment) => p.Contains(segment, StringComparison.OrdinalIgnoreCase);
        if (Under(":\\Program Files\\") || Under(":\\Program Files (x86)\\")) return true;
        if (name == "msedge" && Under(":\\Windows\\SystemApps\\")) return true;
        if (name == "chrome" && Under("\\AppData\\Local\\Google\\Chrome\\Application\\")) return true;
        return false;
    }
}
