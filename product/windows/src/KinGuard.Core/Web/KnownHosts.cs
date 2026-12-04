namespace KinGuard.Core.Web;

/// <summary>Well-known hosts for SafeSearch enforcement and DNS-filter bypass prevention.</summary>
public static class KnownHosts
{
    // Google: every google.<cctld> and www.google.<cctld> search host. Not maps/mail/etc.
    public const string GoogleSafe = "forcesafesearch.google.com";
    public const string BingSafe = "strict.bing.com";
    public const string DuckDuckGoSafe = "safe.duckduckgo.com";
    public const string YoutubeRestrict = "restrict.youtube.com"; // strict; "restrictmoderate.youtube.com" is the moderate variant
    public const string PixabaySafe = "safesearch.pixabay.com";

    private static readonly string[] GoogleSecondLevel = { "com", "co", "com.au", "co.uk", "co.in", "co.jp", "co.nz", "co.za", "com.br", "com.mx", "com.ar", "com.sg", "com.hk", "com.tr" };

    private static readonly HashSet<string> YoutubeHosts = new(StringComparer.Ordinal)
    {
        "www.youtube.com", "m.youtube.com", "youtube.com", "youtubei.googleapis.com", "youtube.googleapis.com",
        "www.youtube-nocookie.com", "youtube-nocookie.com", "music.youtube.com",
    };

    /// <summary>DNS-over-HTTPS / DoT / private-relay endpoints that would let a browser skip our DNS proxy.</summary>
    private static readonly string[] EncryptedDns =
    {
        "dns.google", "dns.google.com", "8888.google", "cloudflare-dns.com", "one.one.one.one", "1dot1dot1dot1.cloudflare-dns.com",
        "mozilla.cloudflare-dns.com", "chrome.cloudflare-dns.com", "dns.quad9.net", "dns9.quad9.net", "dns10.quad9.net", "dns11.quad9.net",
        "doh.opendns.com", "doh.familyshield.opendns.com", "dns.nextdns.io", "doh.cleanbrowsing.org", "dns.adguard.com", "dns.adguard-dns.com",
        "doh.mullvad.net", "dns.mullvad.net", "doh.dns.sb", "dns.twnic.tw", "doh.xfinity.com", "dns.controld.com",
        "mask.icloud.com", "mask-h2.icloud.com", // iCloud Private Relay
        "use-application-dns.net",               // Firefox canary: NXDOMAIN here tells Firefox to disable automatic DoH
    };

    public static string? SafeSearchTarget(string domain)
    {
        if (IsGoogleSearch(domain)) return GoogleSafe;
        if (domain is "bing.com" or "www.bing.com") return BingSafe;
        if (domain is "duckduckgo.com" or "www.duckduckgo.com" or "start.duckduckgo.com" or "html.duckduckgo.com") return DuckDuckGoSafe;
        if (domain is "pixabay.com" or "www.pixabay.com") return PixabaySafe;
        return null;
    }

    public static string? YoutubeRestrictTarget(string domain) => YoutubeHosts.Contains(domain) ? YoutubeRestrict : null;

    public static bool IsEncryptedDnsEndpoint(string domain) =>
        EncryptedDns.Any(e => WebFilter.IsSameOrSubdomain(domain, e));

    private static bool IsGoogleSearch(string domain)
    {
        var d = domain.StartsWith("www.", StringComparison.Ordinal) ? domain[4..] : domain;
        if (!d.StartsWith("google.", StringComparison.Ordinal)) return false;
        var tld = d["google.".Length..];
        if (tld.Length == 0) return false;
        if (GoogleSecondLevel.Contains(tld)) return true;
        // google.<2-letter ccTLD>
        return tld.Length == 2 && tld.All(char.IsAsciiLetterLower);
    }
}
