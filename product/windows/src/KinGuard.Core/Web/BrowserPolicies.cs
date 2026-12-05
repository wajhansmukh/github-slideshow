using KinGuard.Core.Contract;

namespace KinGuard.Core.Web;

public enum RegValueKind { DWord, String, Delete }

/// <summary>A machine-wide (HKLM) policy value the service must enforce. Key paths are relative to HKEY_LOCAL_MACHINE.</summary>
public sealed record RegistryPolicyValue(string KeyPath, string Name, RegValueKind Kind, object? Value);

/// <summary>
/// Registry policies that close DNS/SafeSearch loopholes in the browsers we allow (Edge, Chrome, Firefox) and in Windows itself.
/// HKLM\SOFTWARE\Policies is writable only by administrators, so a standard child account cannot undo these.
/// The service re-applies them on start, on policy change and every few minutes (and reports drift as tamper).
///
/// References: Chrome/Edge enterprise policy lists (DnsOverHttpsMode, ForceGoogleSafeSearch, ForceBingSafeSearch,
/// ForceYouTubeRestrict, ProxyMode, BuiltInDnsClientEnabled), Firefox policies.json/ADMX (DNSOverHTTPS, Proxy),
/// Windows "Configure DNS over HTTPS (DoH) name resolution" (DoHPolicy) and ProxySettingsPerUser.
/// Exact value semantics must be re-verified against current vendor docs before each release (see README).
/// </summary>
public static class BrowserPolicies
{
    public const string EdgeKey = @"SOFTWARE\Policies\Microsoft\Edge";
    public const string ChromeKey = @"SOFTWARE\Policies\Google\Chrome";
    public const string FirefoxKey = @"SOFTWARE\Policies\Mozilla\Firefox";
    public const string WindowsDnsKey = @"SOFTWARE\Policies\Microsoft\Windows NT\DNSClient";
    public const string WindowsProxyKey = @"SOFTWARE\Policies\Microsoft\Windows\CurrentVersion\Internet Settings";

    /// <param name="blockExtensions">Block all browser extensions (VPN/proxy extensions are the #1 browser loophole).
    /// The parent can later allow-list specific extension ids by editing ExtensionInstallAllowlist.</param>
    public static IReadOnlyList<RegistryPolicyValue> Build(WebPolicy web, bool blockExtensions = true)
    {
        var list = new List<RegistryPolicyValue>();
        void Dw(string k, string n, int v) => list.Add(new(k, n, RegValueKind.DWord, v));
        void Str(string k, string n, string v) => list.Add(new(k, n, RegValueKind.String, v));
        void Del(string k, string n) => list.Add(new(k, n, RegValueKind.Delete, null));

        foreach (var key in new[] { EdgeKey, ChromeKey })
        {
            // Always: browser-level DoH off (otherwise the browser resolves names itself and skips our DNS proxy),
            // OS resolver only, and only the machine-wide proxy (admins set it) — a user-chosen proxy resolves DNS remotely.
            Str(key, "DnsOverHttpsMode", "off");
            Dw(key, "BuiltInDnsClientEnabled", 0);
            Str(key, "ProxyMode", "system");

            // Guest windows / new profiles: still covered by HKLM policies, but they are used to hide activity and
            // to install extensions in a fresh profile, so turn them off.
            Dw(key, "BrowserGuestModeEnabled", 0);
            Dw(key, "BrowserAddPersonEnabled", 0);
            if (blockExtensions) Str(key + @"\ExtensionInstallBlocklist", "1", "*"); else Del(key + @"\ExtensionInstallBlocklist", "1");

            if (web.SafeSearch) Dw(key, "ForceGoogleSafeSearch", 1); else Del(key, "ForceGoogleSafeSearch");
            // 0 = off, 1 = moderate, 2 = strict
            if (web.YoutubeRestricted) Dw(key, "ForceYouTubeRestrict", 2); else Del(key, "ForceYouTubeRestrict");
        }
        // Edge only: Bing SafeSearch (0 = no restriction, 1 = moderate, 2 = strict)
        if (web.SafeSearch) Dw(EdgeKey, "ForceBingSafeSearch", 2); else Del(EdgeKey, "ForceBingSafeSearch");

        // Firefox: SafeSearch is enforced by our DNS rewrite; here we lock DoH off and the proxy to "system".
        Dw(FirefoxKey + @"\DNSOverHTTPS", "Enabled", 0);
        Dw(FirefoxKey + @"\DNSOverHTTPS", "Locked", 1);
        Str(FirefoxKey + @"\Proxy", "Mode", "system");
        Dw(FirefoxKey + @"\Proxy", "Locked", 1);
        if (blockExtensions) Str(FirefoxKey, "ExtensionSettings", "{\"*\":{\"installation_mode\":\"blocked\"}}");
        else Del(FirefoxKey, "ExtensionSettings");

        // Windows 11 system DoH: 1 = prohibit DoH.
        Dw(WindowsDnsKey, "DoHPolicy", 1);
        // Proxy settings machine-wide (admin only) instead of per user.
        Dw(WindowsProxyKey, "ProxySettingsPerUser", 0);
        return list;
    }

    /// <summary>Everything we may ever write — used by uninstall to remove our values (and only ours).</summary>
    public static IReadOnlyList<RegistryPolicyValue> AllOwnedValues() =>
        Build(new WebPolicy { SafeSearch = true, YoutubeRestricted = true })
            .Select(v => v with { Kind = RegValueKind.Delete, Value = null })
            .ToList();
}
