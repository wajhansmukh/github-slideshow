using System.Globalization;
using KinGuard.Core.Contract;

namespace KinGuard.Core.Web;

public enum WebAction
{
    Allow,
    Block,
    /// <summary>Answer the query with a CNAME to <see cref="WebDecision.RewriteTo"/> (SafeSearch / YouTube restricted).</summary>
    Rewrite,
}

public enum WebReason
{
    Default,
    AllowList,
    BlockList,
    Category,
    SafeSearch,
    YoutubeRestricted,
    EncryptedDnsBypass,
    Invalid,
}

public sealed record WebDecision(WebAction Action, WebReason Reason, string Domain, string? Category = null, string? RewriteTo = null)
{
    public bool Blocked => Action == WebAction.Block;
}

/// <summary>Pluggable domain → category lookup (local list, cloud API, or composite).</summary>
public interface ICategoryLookup
{
    /// <summary>Returns a category from <see cref="WebCategories.All"/> or null when unknown. Must be fast and non-throwing.</summary>
    string? Categorize(string domain);
}

/// <summary>
/// Web decision for a host name. Precedence (first match wins):
///  1. allowDomains (incl. subdomains)   → Allow  (parent's explicit allow beats everything)
///  2. blockDomains (incl. subdomains)   → Block
///  3. encrypted-DNS bypass endpoints     → Block  (only while any web filtering is active)
///  4. blocked category (and proxy_vpn when blockVpnAndProxyApps)  → Block
///  5. youtubeRestricted on YouTube hosts → Rewrite restrict.youtube.com
///  6. safeSearch on search engines       → Rewrite to the engine's forced-safe host
///  7. otherwise Allow
/// </summary>
public sealed class WebFilter
{
    private readonly ICategoryLookup _categories;

    public WebFilter(ICategoryLookup? categories = null) => _categories = categories ?? new NullCategoryLookup();

    public WebDecision Decide(WebPolicy policy, string host)
    {
        var domain = NormalizeHost(host);
        if (domain is null) return new WebDecision(WebAction.Allow, WebReason.Invalid, host ?? "");

        if (MatchesAny(domain, policy.AllowDomains)) return new WebDecision(WebAction.Allow, WebReason.AllowList, domain);
        if (MatchesAny(domain, policy.BlockDomains)) return new WebDecision(WebAction.Block, WebReason.BlockList, domain);

        var filteringActive = policy.SafeSearch || policy.YoutubeRestricted || policy.BlockVpnAndProxyApps
                              || policy.BlockedCategories.Count > 0 || policy.BlockDomains.Count > 0;
        if (filteringActive && KnownHosts.IsEncryptedDnsEndpoint(domain))
            return new WebDecision(WebAction.Block, WebReason.EncryptedDnsBypass, domain, WebCategories.ProxyVpn);

        var category = SafeCategorize(domain);
        if (category is not null)
        {
            var blocked = policy.BlockedCategories.Contains(category, StringComparer.OrdinalIgnoreCase)
                          || (policy.BlockVpnAndProxyApps && category == WebCategories.ProxyVpn);
            if (blocked) return new WebDecision(WebAction.Block, WebReason.Category, domain, category);
        }

        if (policy.YoutubeRestricted && KnownHosts.YoutubeRestrictTarget(domain) is { } yt)
            return new WebDecision(WebAction.Rewrite, WebReason.YoutubeRestricted, domain, category, yt);

        if (policy.SafeSearch && KnownHosts.SafeSearchTarget(domain) is { } safe)
            return new WebDecision(WebAction.Rewrite, WebReason.SafeSearch, domain, category, safe);

        return new WebDecision(WebAction.Allow, WebReason.Default, domain, category);
    }

    private string? SafeCategorize(string domain)
    {
        try { return _categories.Categorize(domain); }
        catch { return null; }
    }

    /// <summary>Lower-case, strip trailing dot / port / brackets, IDN → punycode. Null if not a plausible host.</summary>
    public static string? NormalizeHost(string? host)
    {
        if (string.IsNullOrWhiteSpace(host)) return null;
        var h = host.Trim().TrimEnd('.');
        if (h.StartsWith('[')) return null; // IPv6 literal — not a domain
        var colon = h.IndexOf(':');
        if (colon >= 0) h = h[..colon];
        if (h.Length == 0 || h.Length > 253) return null;
        try { h = new IdnMapping().GetAscii(h); }
        catch (ArgumentException) { return null; }
        return h.ToLowerInvariant();
    }

    /// <summary>True when <paramref name="domain"/> equals an entry or is a subdomain of it. "*.x.com" and ".x.com" entries are accepted.</summary>
    public static bool MatchesAny(string domain, IEnumerable<string> entries)
    {
        foreach (var raw in entries)
        {
            var e = raw?.Trim().ToLowerInvariant().TrimEnd('.') ?? "";
            if (e.StartsWith("*.", StringComparison.Ordinal)) e = e[2..];
            e = e.TrimStart('.');
            if (e.Length == 0) continue;
            if (IsSameOrSubdomain(domain, e)) return true;
        }
        return false;
    }

    public static bool IsSameOrSubdomain(string domain, string parent) =>
        domain == parent || (domain.Length > parent.Length && domain.EndsWith(parent, StringComparison.Ordinal)
                             && domain[domain.Length - parent.Length - 1] == '.');
}

public sealed class NullCategoryLookup : ICategoryLookup
{
    public string? Categorize(string domain) => null;
}

/// <summary>Static suffix → category table. Ships with a tiny seed list; production loads a signed list from the backend/vendor.</summary>
public sealed class StaticCategoryLookup : ICategoryLookup
{
    private readonly Dictionary<string, string> _map = new(StringComparer.OrdinalIgnoreCase);

    public StaticCategoryLookup(IEnumerable<KeyValuePair<string, string>> entries)
    {
        foreach (var (domain, cat) in entries) _map[domain.Trim().TrimEnd('.').ToLowerInvariant()] = cat;
    }

    public string? Categorize(string domain)
    {
        // Walk up the labels: a.b.example.com → b.example.com → example.com → com
        var d = domain;
        while (true)
        {
            if (_map.TryGetValue(d, out var c)) return c;
            var dot = d.IndexOf('.');
            if (dot < 0) return null;
            d = d[(dot + 1)..];
        }
    }

    public static StaticCategoryLookup Seed() => new(new Dictionary<string, string>
    {
        ["pornhub.com"] = WebCategories.Adult, ["xvideos.com"] = WebCategories.Adult, ["onlyfans.com"] = WebCategories.Adult,
        ["bet365.com"] = WebCategories.Gambling, ["pokerstars.com"] = WebCategories.Gambling, ["draftkings.com"] = WebCategories.Gambling,
        ["tiktok.com"] = WebCategories.SocialMedia, ["instagram.com"] = WebCategories.SocialMedia, ["facebook.com"] = WebCategories.SocialMedia,
        ["snapchat.com"] = WebCategories.SocialMedia, ["x.com"] = WebCategories.SocialMedia, ["twitter.com"] = WebCategories.SocialMedia,
        ["reddit.com"] = WebCategories.SocialMedia,
        ["roblox.com"] = WebCategories.Gaming, ["epicgames.com"] = WebCategories.Gaming, ["steampowered.com"] = WebCategories.Gaming,
        ["twitch.tv"] = WebCategories.Streaming, ["netflix.com"] = WebCategories.Streaming,
        ["tinder.com"] = WebCategories.Dating, ["bumble.com"] = WebCategories.Dating,
        ["nordvpn.com"] = WebCategories.ProxyVpn, ["expressvpn.com"] = WebCategories.ProxyVpn, ["hide.me"] = WebCategories.ProxyVpn,
        ["croxyproxy.com"] = WebCategories.ProxyVpn, ["torproject.org"] = WebCategories.ProxyVpn,
        ["discord.com"] = WebCategories.Chat, ["discord.gg"] = WebCategories.Chat, ["omegle.com"] = WebCategories.Chat,
    });
}

/// <summary>First lookup that returns a category wins (e.g. local override list, then cached cloud lookup).</summary>
public sealed class CompositeCategoryLookup : ICategoryLookup
{
    private readonly IReadOnlyList<ICategoryLookup> _lookups;
    public CompositeCategoryLookup(params ICategoryLookup[] lookups) => _lookups = lookups;

    public string? Categorize(string domain)
    {
        foreach (var l in _lookups)
        {
            try { if (l.Categorize(domain) is { } c) return c; }
            catch { /* a failing provider must not break DNS */ }
        }
        return null;
    }
}
