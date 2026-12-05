using System.Globalization;
using System.Net.NetworkInformation;
using KinGuard.Core.Contract;
using KinGuard.Core.Localization;
using KinGuard.Core.Policies;
using KinGuard.Core.Time;
using KinGuard.Core.Web;

namespace KinGuard.Core.Tests;

public class ExecutableClassifierTests
{
    [Theory]
    [InlineData(@"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", ExeKind.ManagedBrowser)]
    [InlineData(@"C:\Program Files\Google\Chrome\Application\chrome.exe", ExeKind.ManagedBrowser)]
    [InlineData(@"C:\Users\kid\AppData\Local\Google\Chrome\Application\chrome.exe", ExeKind.ManagedBrowser)]
    [InlineData(@"C:\Program Files\Mozilla Firefox\firefox.exe", ExeKind.ManagedBrowser)]
    [InlineData("chrome.exe", ExeKind.ManagedBrowser)]
    [InlineData(@"E:\PortableApps\FirefoxPortable\App\Firefox64\firefox.exe", ExeKind.PortableBrowser)]
    [InlineData(@"C:\Users\kid\Downloads\chrome-win\chrome.exe", ExeKind.PortableBrowser)]
    [InlineData(@"C:\Users\kid\Desktop\Tor Browser\Browser\firefox.exe", ExeKind.VpnOrProxyClient)]
    [InlineData(@"C:\Users\kid\AppData\Local\Programs\Opera\opera.exe", ExeKind.UnmanagedBrowser)]
    [InlineData("brave.exe", ExeKind.UnmanagedBrowser)]
    [InlineData(@"C:\Users\kid\AppData\Local\Yandex\YandexBrowser\Application\browser.exe", ExeKind.UnmanagedBrowser)]
    [InlineData(@"C:\Tools\browser.exe", ExeKind.Other)]
    [InlineData("psiphon3.exe", ExeKind.VpnOrProxyClient)]
    [InlineData("v2rayN.exe", ExeKind.VpnOrProxyClient)]
    [InlineData("tor.exe", ExeKind.VpnOrProxyClient)]
    [InlineData("Cloudflare WARP.exe", ExeKind.VpnOrProxyClient)]
    [InlineData("winword.exe", ExeKind.Other)]
    [InlineData("", ExeKind.Other)]
    public void Classifies(string exe, ExeKind expected) => Assert.Equal(expected, ExecutableClassifier.Classify(exe));
}

public class HardeningPolicyTests
{
    private static readonly DateTimeOffset Noon = T.At(4, 12);

    [Fact]
    public void UnmanagedBrowsers_BlockedByDefault_UnlessExplicitlyAllowed()
    {
        var engine = new PolicyEngine();
        Assert.Equal(AppVerdict.UnmanagedBrowser, engine.EvaluateApp(T.Ctx(Policy.Empty, Noon), "brave.exe").Verdict);
        Assert.Equal(AppVerdict.UnmanagedBrowser, engine.EvaluateApp(T.Ctx(Policy.Empty, Noon), @"D:\chrome-portable\chrome.exe").Verdict);
        Assert.True(engine.EvaluateApp(T.Ctx(Policy.Empty, Noon), @"C:\Program Files\Google\Chrome\Application\chrome.exe").Allowed);

        var allowBrave = T.Policy(b => b.Rule("brave.exe", AppActions.Allow));
        Assert.True(engine.EvaluateApp(T.Ctx(allowBrave, Noon), "brave.exe").Allowed);
    }

    [Fact]
    public void VpnClients_BlockedByDefault_AndByPolicyFlagWhenHardeningOff()
    {
        Assert.Equal(AppVerdict.VpnOrProxyClient, new PolicyEngine().EvaluateApp(T.Ctx(Policy.Empty, Noon), "psiphon3.exe").Verdict);

        var off = new PolicyEngine(HardeningOptions.Off);
        Assert.True(off.EvaluateApp(T.Ctx(Policy.Empty, Noon), "psiphon3.exe").Allowed);
        var flagged = T.Policy(b => b.Web = new WebPolicy { BlockVpnAndProxyApps = true });
        Assert.Equal(AppVerdict.VpnOrProxyClient, off.EvaluateApp(T.Ctx(flagged, Noon), "psiphon3.exe").Verdict);
        Assert.True(off.EvaluateApp(T.Ctx(Policy.Empty, Noon), "brave.exe").Allowed);
    }

    [Fact]
    public void AllowFirefoxRule_DoesNotLetTorBrowserThrough()
    {
        var p = T.Policy(b => b.Rule("firefox.exe", AppActions.Allow));
        var engine = new PolicyEngine();
        Assert.True(engine.EvaluateApp(T.Ctx(p, Noon), @"C:\Program Files\Mozilla Firefox\firefox.exe").Allowed);
        Assert.Equal(AppVerdict.VpnOrProxyClient, engine.EvaluateApp(T.Ctx(p, Noon), @"C:\Users\k\Desktop\Tor Browser\Browser\firefox.exe").Verdict);
    }

    [Fact]
    public void ParentApprovalOverridesBrowserBlock()
    {
        var o = new AgentOverrides();
        o.AppApprovals.Add(new AppApproval("opera", Noon.AddHours(1)));
        Assert.True(new PolicyEngine().EvaluateApp(T.Ctx(Policy.Empty, Noon, o: o), "opera.exe").Allowed);
    }
}

public class VpnAdapterDetectorTests
{
    [Theory]
    [InlineData("Ethernet 2", "TAP-Windows Adapter V9", NetworkInterfaceType.Ethernet, true)]
    [InlineData("NordLynx", "NordLynx Tunnel", NetworkInterfaceType.Unknown, true)]
    [InlineData("wg0", "WireGuard Tunnel", NetworkInterfaceType.Unknown, true)]
    [InlineData("CloudflareWARP", "Cloudflare WARP Interface Tunnel", NetworkInterfaceType.Unknown, true)]
    [InlineData("Ethernet", "Intel(R) Ethernet Connection I219-V", NetworkInterfaceType.Ethernet, false)]
    [InlineData("vEthernet (Default Switch)", "Hyper-V Virtual Ethernet Adapter", NetworkInterfaceType.Ethernet, false)]
    [InlineData("Loopback Pseudo-Interface 1", "Software Loopback Interface 1", NetworkInterfaceType.Loopback, false)]
    [InlineData("Teredo", "Teredo Tunneling Pseudo-Interface", NetworkInterfaceType.Tunnel, false)]
    [InlineData("Mystery", "Some PPP adapter", NetworkInterfaceType.Ppp, true)]
    public void Detects(string name, string description, NetworkInterfaceType type, bool expected) =>
        Assert.Equal(expected, VpnAdapterDetector.IsVpnAdapter(new AdapterInfo(name, description, type, true)));

    [Fact]
    public void ActiveOnly() =>
        Assert.Empty(VpnAdapterDetector.ActiveVpnAdapters(new[] { new AdapterInfo("wg", "WireGuard Tunnel", NetworkInterfaceType.Unknown, false) }));
}

public class BrowserPoliciesTests
{
    private static RegistryPolicyValue Find(IEnumerable<RegistryPolicyValue> v, string key, string name) => v.Single(x => x.KeyPath == key && x.Name == name);

    [Fact]
    public void DohAlwaysDisabled_ForAllBrowsersAndWindows()
    {
        var v = BrowserPolicies.Build(new WebPolicy());
        Assert.Equal("off", Find(v, BrowserPolicies.EdgeKey, "DnsOverHttpsMode").Value);
        Assert.Equal("off", Find(v, BrowserPolicies.ChromeKey, "DnsOverHttpsMode").Value);
        Assert.Equal(0, Find(v, BrowserPolicies.FirefoxKey + @"\DNSOverHTTPS", "Enabled").Value);
        Assert.Equal(1, Find(v, BrowserPolicies.FirefoxKey + @"\DNSOverHTTPS", "Locked").Value);
        Assert.Equal(1, Find(v, BrowserPolicies.WindowsDnsKey, "DoHPolicy").Value);
        Assert.Equal(0, Find(v, BrowserPolicies.WindowsProxyKey, "ProxySettingsPerUser").Value);
    }

    [Fact]
    public void SafeSearchAndYoutube_FollowPolicy()
    {
        var on = BrowserPolicies.Build(new WebPolicy { SafeSearch = true, YoutubeRestricted = true });
        Assert.Equal(1, Find(on, BrowserPolicies.ChromeKey, "ForceGoogleSafeSearch").Value);
        Assert.Equal(2, Find(on, BrowserPolicies.EdgeKey, "ForceBingSafeSearch").Value);
        Assert.Equal(2, Find(on, BrowserPolicies.EdgeKey, "ForceYouTubeRestrict").Value);

        var off = BrowserPolicies.Build(new WebPolicy());
        Assert.Equal(RegValueKind.Delete, Find(off, BrowserPolicies.ChromeKey, "ForceGoogleSafeSearch").Kind);
        Assert.Equal(RegValueKind.Delete, Find(off, BrowserPolicies.EdgeKey, "ForceBingSafeSearch").Kind);
    }

    [Fact]
    public void GuestModeOff_AndExtensionsBlockedByDefault_Optional()
    {
        var v = BrowserPolicies.Build(new WebPolicy());
        Assert.Equal(0, Find(v, BrowserPolicies.ChromeKey, "BrowserGuestModeEnabled").Value);
        Assert.Equal(0, Find(v, BrowserPolicies.EdgeKey, "BrowserAddPersonEnabled").Value);
        Assert.Equal("*", Find(v, BrowserPolicies.ChromeKey + @"\ExtensionInstallBlocklist", "1").Value);
        Assert.Contains("blocked", (string)Find(v, BrowserPolicies.FirefoxKey, "ExtensionSettings").Value!);
        var allowExt = BrowserPolicies.Build(new WebPolicy(), blockExtensions: false);
        Assert.Equal(RegValueKind.Delete, Find(allowExt, BrowserPolicies.EdgeKey + @"\ExtensionInstallBlocklist", "1").Kind);
    }

    [Fact]
    public void UninstallList_CoversEverythingAndOnlyDeletes()
    {
        var all = BrowserPolicies.AllOwnedValues();
        Assert.All(all, v => Assert.Equal(RegValueKind.Delete, v.Kind));
        var written = BrowserPolicies.Build(new WebPolicy { SafeSearch = true, YoutubeRestricted = true }).Select(v => (v.KeyPath, v.Name));
        Assert.Equal(written.ToHashSet(), all.Select(v => (v.KeyPath, v.Name)).ToHashSet());
    }
}

public class LocalizationTests
{
    [Fact]
    public void ArabicAndEnglishHaveIdenticalKeys()
    {
        Assert.Equal(Strings.En.Keys.OrderBy(k => k), Strings.Ar.Keys.OrderBy(k => k));
        Assert.All(Strings.Ar.Values, v => Assert.False(string.IsNullOrWhiteSpace(v)));
    }

    [Fact]
    public void PlaceholdersMatchBetweenLanguages()
    {
        foreach (var key in Strings.En.Keys)
        {
            var en = System.Text.RegularExpressions.Regex.Matches(Strings.En[key], @"\{\d\}").Select(m => m.Value).OrderBy(x => x);
            var ar = System.Text.RegularExpressions.Regex.Matches(Strings.Ar[key], @"\{\d\}").Select(m => m.Value).OrderBy(x => x);
            Assert.True(en.SequenceEqual(ar), $"placeholder mismatch for {key}");
        }
    }

    [Fact]
    public void ArabicCultureIsRtl_AndSelectsArabic()
    {
        var arAe = new CultureInfo("ar-AE");
        Assert.True(Strings.IsRightToLeft(arAe));
        Assert.Equal("ar", Strings.LanguageFor(arAe));
        Assert.Equal("en", Strings.LanguageFor(new CultureInfo("en-GB")));
        Assert.False(Strings.IsRightToLeft(new CultureInfo("en-US")));
    }

    [Fact]
    public void FormatsAndFallsBack()
    {
        Assert.Equal("الوقت المتبقي اليوم: 1 س 5 د", Strings.Get("ar", Strings.TimeLeft, Strings.FormatMinutes("ar", 65)));
        Assert.Equal("Time left today: 45m", Strings.Get("en", Strings.TimeLeft, Strings.FormatMinutes("en", 45)));
        Assert.Equal("no_such_key", Strings.Get("ar", "no_such_key"));
        Assert.Equal(7, Strings.DisclosureLines("ar").Count);
    }
}

public class TimeZoneTests
{
    [Fact]
    public void ResolvesDubai_AsUtcPlus4_NoDst()
    {
        var tz = TimeZones.Resolve(null, TimeZones.LaunchDefault);
        Assert.Equal(TimeSpan.FromHours(4), tz.GetUtcOffset(new DateTime(2026, 7, 1, 0, 0, 0, DateTimeKind.Utc)));
        Assert.Equal(TimeSpan.FromHours(4), tz.GetUtcOffset(new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc)));
    }

    [Fact]
    public void ChildZoneWins_InvalidFallsBack_NothingMeansUtc()
    {
        Assert.Equal(TimeSpan.FromHours(3), TimeZones.Resolve("Asia/Riyadh", TimeZones.LaunchDefault).BaseUtcOffset);
        Assert.Equal(TimeSpan.FromHours(4), TimeZones.Resolve("Not/AZone", TimeZones.LaunchDefault).BaseUtcOffset);
        Assert.Equal(TimeZoneInfo.Utc, TimeZones.Resolve(null, null));
    }

    [Fact]
    public void DubaiToday_DiffersFromUtcToday_AroundMidnight()
    {
        // 21:30 UTC on Dec 4 is 01:30 on Dec 5 in Dubai: budget day has rolled over.
        var engine = new PolicyEngine();
        var dubai = TimeZones.Resolve(null, TimeZones.LaunchDefault);
        var p = T.Policy(b => b.Budget = 60);
        var usageDec4 = T.Usage(T.At(4, 12), 60);
        var s = engine.Evaluate(new EvaluationContext(p, T.At(4, 21, 30), dubai, usageDec4, new AgentOverrides()));
        Assert.False(s.Locked);
        Assert.Equal(60, s.MinutesRemaining);
    }
}
