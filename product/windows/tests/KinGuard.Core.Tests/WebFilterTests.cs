using KinGuard.Core.Contract;
using KinGuard.Core.Web;

namespace KinGuard.Core.Tests;

public class WebFilterTests
{
    private readonly WebFilter _filter = new(StaticCategoryLookup.Seed());

    [Theory]
    [InlineData("example.com", "example.com", true)]
    [InlineData("www.example.com", "example.com", true)]
    [InlineData("a.b.example.com", "example.com", true)]
    [InlineData("notexample.com", "example.com", false)]
    [InlineData("example.com.evil.net", "example.com", false)]
    [InlineData("example.com", "www.example.com", false)]
    [InlineData("sub.example.com", "*.example.com", true)]
    [InlineData("sub.example.com", ".example.com", true)]
    [InlineData("SUB.Example.COM.", "Example.com", true)]
    public void SubdomainMatching(string host, string entry, bool expected)
    {
        var d = WebFilter.NormalizeHost(host)!;
        Assert.Equal(expected, WebFilter.MatchesAny(d, new[] { entry }));
    }

    [Theory]
    [InlineData("Example.COM.", "example.com")]
    [InlineData("example.com:443", "example.com")]
    [InlineData("bücher.de", "xn--bcher-kva.de")]
    [InlineData("  www.Test.org ", "www.test.org")]
    public void NormalizeHost(string input, string expected) => Assert.Equal(expected, WebFilter.NormalizeHost(input));

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("[::1]")]
    public void NormalizeHost_Invalid(string? input) => Assert.Null(WebFilter.NormalizeHost(input));

    [Fact]
    public void BlockList_BlocksDomainAndSubdomains()
    {
        var p = new WebPolicy { BlockDomains = new[] { "badsite.com" } };
        Assert.True(_filter.Decide(p, "badsite.com").Blocked);
        Assert.True(_filter.Decide(p, "cdn.badsite.com").Blocked);
        Assert.False(_filter.Decide(p, "goodsite.com").Blocked);
        Assert.Equal(WebReason.BlockList, _filter.Decide(p, "x.badsite.com").Reason);
    }

    [Fact]
    public void AllowList_BeatsBlockListAndCategory()
    {
        var p = new WebPolicy
        {
            BlockDomains = new[] { "youtube.com" },
            AllowDomains = new[] { "edu.youtube.com", "discord.com" },
            BlockedCategories = new[] { WebCategories.Chat },
        };
        Assert.True(_filter.Decide(p, "www.youtube.com").Blocked);
        Assert.Equal(WebAction.Allow, _filter.Decide(p, "edu.youtube.com").Action);
        Assert.Equal(WebReason.AllowList, _filter.Decide(p, "discord.com").Reason);
        Assert.True(_filter.Decide(p, "discord.gg").Blocked); // chat category, not allow-listed
    }

    [Fact]
    public void BlockedCategory_BlocksAndReportsCategory()
    {
        var p = new WebPolicy { BlockedCategories = new[] { WebCategories.Adult, WebCategories.Gambling } };
        var d = _filter.Decide(p, "www.pornhub.com");
        Assert.True(d.Blocked);
        Assert.Equal(WebCategories.Adult, d.Category);
        Assert.Equal(WebReason.Category, d.Reason);
        Assert.True(_filter.Decide(p, "sports.bet365.com").Blocked);
        var tiktok = _filter.Decide(p, "tiktok.com");
        Assert.False(tiktok.Blocked);
        Assert.Equal(WebCategories.SocialMedia, tiktok.Category); // category still reported for web_visit
    }

    [Fact]
    public void BlockVpnAndProxyApps_BlocksProxyVpnCategory()
    {
        var off = new WebPolicy();
        var on = new WebPolicy { BlockVpnAndProxyApps = true };
        Assert.False(_filter.Decide(off, "nordvpn.com").Blocked);
        Assert.True(_filter.Decide(on, "nordvpn.com").Blocked);
    }

    [Theory]
    [InlineData("www.google.com", KnownHosts.GoogleSafe)]
    [InlineData("google.com", KnownHosts.GoogleSafe)]
    [InlineData("www.google.co.uk", KnownHosts.GoogleSafe)]
    [InlineData("www.google.de", KnownHosts.GoogleSafe)]
    [InlineData("www.google.com.au", KnownHosts.GoogleSafe)]
    [InlineData("www.bing.com", KnownHosts.BingSafe)]
    [InlineData("duckduckgo.com", KnownHosts.DuckDuckGoSafe)]
    public void SafeSearch_RewritesSearchEngines(string host, string target)
    {
        var d = _filter.Decide(new WebPolicy { SafeSearch = true }, host);
        Assert.Equal(WebAction.Rewrite, d.Action);
        Assert.Equal(target, d.RewriteTo);
        Assert.Equal(WebReason.SafeSearch, d.Reason);
    }

    [Theory]
    [InlineData("mail.google.com")]
    [InlineData("maps.google.com")]
    [InlineData("google.example")]
    [InlineData("googleusercontent.com")]
    public void SafeSearch_LeavesOtherGoogleHostsAlone(string host) =>
        Assert.Equal(WebAction.Allow, _filter.Decide(new WebPolicy { SafeSearch = true }, host).Action);

    [Fact]
    public void SafeSearchOff_NoRewrite() =>
        Assert.Equal(WebAction.Allow, _filter.Decide(new WebPolicy(), "www.google.com").Action);

    [Fact]
    public void YoutubeRestricted_RewritesYoutubeHosts()
    {
        var p = new WebPolicy { YoutubeRestricted = true };
        foreach (var h in new[] { "www.youtube.com", "m.youtube.com", "youtubei.googleapis.com", "www.youtube-nocookie.com" })
        {
            var d = _filter.Decide(p, h);
            Assert.Equal(WebAction.Rewrite, d.Action);
            Assert.Equal(KnownHosts.YoutubeRestrict, d.RewriteTo);
        }
        Assert.Equal(WebAction.Allow, _filter.Decide(p, "i.ytimg.com").Action);
    }

    [Fact]
    public void BlockListBeatsSafeSearchRewrite()
    {
        var p = new WebPolicy { SafeSearch = true, BlockDomains = new[] { "google.com" } };
        Assert.True(_filter.Decide(p, "www.google.com").Blocked);
    }

    [Theory]
    [InlineData("dns.google")]
    [InlineData("cloudflare-dns.com")]
    [InlineData("mozilla.cloudflare-dns.com")]
    [InlineData("use-application-dns.net")]
    [InlineData("mask.icloud.com")]
    public void EncryptedDnsEndpoints_BlockedWhileFilteringActive(string host)
    {
        Assert.True(_filter.Decide(new WebPolicy { SafeSearch = true }, host).Blocked);
        Assert.Equal(WebReason.EncryptedDnsBypass, _filter.Decide(new WebPolicy { BlockedCategories = new[] { "adult" } }, host).Reason);
        Assert.False(_filter.Decide(new WebPolicy(), host).Blocked); // no filtering → no interference
    }

    [Fact]
    public void ParentCanAllowListADohProvider()
    {
        var p = new WebPolicy { SafeSearch = true, AllowDomains = new[] { "dns.google" } };
        Assert.False(_filter.Decide(p, "dns.google").Blocked);
    }

    [Fact]
    public void ThrowingCategoryLookup_FailsOpenWithoutException()
    {
        var f = new WebFilter(new ThrowingLookup());
        var d = f.Decide(new WebPolicy { BlockedCategories = new[] { "adult" } }, "example.com");
        Assert.Equal(WebAction.Allow, d.Action);
    }

    [Fact]
    public void CompositeLookup_FirstHitWins_AndSkipsFailures()
    {
        var c = new CompositeCategoryLookup(new ThrowingLookup(),
            new StaticCategoryLookup(new Dictionary<string, string> { ["example.com"] = WebCategories.Gaming }),
            StaticCategoryLookup.Seed());
        Assert.Equal(WebCategories.Gaming, c.Categorize("play.example.com"));
        Assert.Equal(WebCategories.Chat, c.Categorize("discord.com"));
        Assert.Null(c.Categorize("unknown.test"));
    }

    [Fact]
    public void InvalidHost_IsAllowedAndMarkedInvalid()
    {
        var d = _filter.Decide(new WebPolicy { BlockDomains = new[] { "x.com" } }, "");
        Assert.Equal(WebReason.Invalid, d.Reason);
        Assert.False(d.Blocked);
    }

    private sealed class ThrowingLookup : ICategoryLookup
    {
        public string? Categorize(string domain) => throw new InvalidOperationException("boom");
    }
}
