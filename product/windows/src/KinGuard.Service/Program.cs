using System.Runtime.Versioning;
using KinGuard.Core.Agent;
using KinGuard.Core.Api;
using KinGuard.Core.Contract;
using KinGuard.Core.Events;
using KinGuard.Core.Policies;
using KinGuard.Core.Time;
using KinGuard.Core.Web;
using KinGuard.Service;
using KinGuard.Service.Enforcement;
using KinGuard.Service.Hosting;
using KinGuard.Service.Ipc;
using KinGuard.Service.Network;
using KinGuard.Service.Tamper;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.EventLog;

namespace KinGuard.Service;

/// <summary>
/// Entry point. Verbs:
///   (none)                                 run as the KinGuard Windows service (LocalSystem)
///   --watchdog                             run as the KinGuardWatchdog service
///   pair --code ABCD1234 [--server URL]    pair this PC with a child (admin; used by install.ps1)
///   cleanup                                restore adapter DNS + remove browser policies (admin; used by uninstall.ps1)
/// </summary>
[SupportedOSPlatform("windows")]
public static class Program
{
    public static AgentCore? Core { get; private set; }

    public static async Task<int> Main(string[] args)
    {
        var config = ServiceConfig.Load();
        SecureStorage.EnsureDirectory(config.DataDirectory);

        if (args.Length > 0 && args[0] == "pair") return await PairAsync(config, args);
        if (args.Length > 0 && args[0] == "cleanup") return Cleanup(config);

        var isWatchdog = args.Contains("--watchdog");
        var builder = Host.CreateApplicationBuilder(args);
        builder.Services.AddWindowsService(o => o.ServiceName = isWatchdog ? ServiceConfig.WatchdogServiceName : ServiceConfig.ServiceName);
        builder.Logging.AddEventLog(new EventLogSettings { SourceName = "KinGuard" });
        builder.Services.AddSingleton(config);

        if (isWatchdog)
        {
            builder.Services.AddHostedService(sp => new Watchdog(config, sp.GetRequiredService<ILogger<Watchdog>>(), isWatchdogProcess: true));
            await builder.Build().RunAsync();
            return 0;
        }

        builder.Services.AddSingleton<IHostLifetime, KinGuardServiceLifetime>();
        builder.Services.AddSingleton<IDeviceTokenStore>(new DpapiTokenStore(config.DataDirectory));
        builder.Services.AddSingleton(sp =>
        {
            var state = new FileAgentStateStore(Path.Combine(config.DataDirectory, "state.json"));
            return new ClockGuard(lastTrustedUtc: state.Load().LastTrustedUtc);
        });
        builder.Services.AddSingleton(sp => new AgentCore(
            new FileAgentStateStore(Path.Combine(config.DataDirectory, "state.json")),
            new FileEventQueue(Path.Combine(config.DataDirectory, "events.jsonl")),
            sp.GetRequiredService<ClockGuard>(),
            StaticCategoryLookup.Seed(), // TODO phase 2: signed category list downloaded from the backend
            new AgentOptions
            {
                DefaultTimeZone = config.DefaultTimeZone,
                Hardening = new HardeningOptions
                {
                    BlockUnmanagedBrowsers = config.BlockUnmanagedBrowsers,
                    BlockVpnAndProxyClients = config.BlockVpnClients,
                    BlockBrowserExtensions = config.BlockBrowserExtensions,
                },
            }));
        builder.Services.AddHttpClient();
        builder.Services.AddSingleton(sp => new KinGuardApiClient(
            sp.GetRequiredService<IHttpClientFactory>().CreateClient("kinguard"), config.ServerUrl,
            () => sp.GetRequiredService<IDeviceTokenStore>().Read(), sp.GetRequiredService<ClockGuard>()));
        builder.Services.AddSingleton<SessionManager>();
        builder.Services.AddSingleton<SafeModeGuard>();
        builder.Services.AddSingleton<IpcServer>();
        builder.Services.AddSingleton<SessionEnforcer>();
        builder.Services.AddSingleton<ReleaseHandler>();
        builder.Services.AddHostedService(sp => sp.GetRequiredService<IpcServer>());
        builder.Services.AddHostedService(sp => sp.GetRequiredService<SessionEnforcer>());
        builder.Services.AddHostedService<ProcessEnforcer>();
        builder.Services.AddHostedService<DnsFilterWorker>();
        builder.Services.AddHostedService<BrowserPolicyEnforcer>();
        builder.Services.AddHostedService<TamperMonitor>();
        builder.Services.AddHostedService<AgentWorker>();
        builder.Services.AddHostedService(sp => new Watchdog(config, sp.GetRequiredService<ILogger<Watchdog>>(), isWatchdogProcess: false));

        var host = builder.Build();
        Core = host.Services.GetRequiredService<AgentCore>();
        KinGuardServiceLifetime.Enforcer = host.Services.GetRequiredService<SessionEnforcer>();
        host.Services.GetRequiredService<ReleaseHandler>(); // subscribes to AgentCore.ReleaseRequested
        await host.RunAsync();
        return 0;
    }

    private static async Task<int> PairAsync(ServiceConfig config, string[] args)
    {
        string? Arg(string name) { var i = Array.IndexOf(args, name); return i >= 0 && i + 1 < args.Length ? args[i + 1] : null; }
        var code = Arg("--code");
        if (code is null || code.Length != 8) { Console.Error.WriteLine("usage: KinGuard.Service.exe pair --code ABCD1234 [--server https://…]"); return 2; }
        var server = Uri.TryCreate(Arg("--server"), UriKind.Absolute, out var s) ? s : config.ServerUrl;

        var tokens = new DpapiTokenStore(config.DataDirectory);
        var clock = new ClockGuard();
        using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(30) };
        var api = new KinGuardApiClient(http, server, tokens.Read, clock);
        var os = Environment.OSVersion.Version.ToString();
        var model = Environment.MachineName; // no hardware serials
        var version = typeof(Program).Assembly.GetName().Version?.ToString(3) ?? "0.1.0";
        try
        {
            var resp = await api.PairAsync(new PairRequest(code.ToUpperInvariant(), Platforms.Windows, model, os, version));
            tokens.Write(resp.DeviceToken);
            var core = new AgentCore(new FileAgentStateStore(Path.Combine(config.DataDirectory, "state.json")),
                new FileEventQueue(Path.Combine(config.DataDirectory, "events.jsonl")), clock,
                options: new AgentOptions { DefaultTimeZone = config.DefaultTimeZone });
            core.CompletePairing(resp);
            Console.WriteLine($"Paired as device {resp.DeviceId} for {resp.ChildDisplayName ?? resp.ChildId}. Policy v{resp.Policy.Version}.");
            return 0;
        }
        catch (KinGuardApiException e)
        {
            Console.Error.WriteLine($"Pairing failed: {e.Message}");
            return 1;
        }
    }

    private static int Cleanup(ServiceConfig config)
    {
        using var lf = LoggerFactory.Create(b => b.AddConsole());
        new AdapterDnsManager(config.DataDirectory, lf.CreateLogger("cleanup")).Restore();
        BrowserPolicyEnforcer.RemoveAll();
        Console.WriteLine("Adapter DNS restored to DHCP and KinGuard browser/DNS policies removed.");
        return 0;
    }
}
