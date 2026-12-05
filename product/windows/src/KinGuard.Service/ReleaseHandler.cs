using System.Diagnostics;
using System.Runtime.Versioning;
using KinGuard.Core.Agent;
using KinGuard.Core.Ipc;
using KinGuard.Service.Ipc;
using KinGuard.Service.Network;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Win32;

namespace KinGuard.Service;

/// <summary>
/// CONTRACT v1.3 <c>release</c>: the parent removed this device in the parent app (DELETE /v1/devices/:id). This is the
/// parent-authorised removal path — it arrives only over the authenticated device WebSocket, so a child cannot trigger it.
/// Steps (after the ack has been sent by AgentWorker):
///   1. open a maintenance window so neither service nor watchdog reports agent_stopped / restarts anything;
///   2. tell every tray "monitoring removed" (localized), trays then exit;
///   3. restore adapter DNS (DHCP) and remove all KinGuard browser/OS policies;
///   4. remove tray autostart and SafeBoot registration;
///   5. stop + delete the watchdog, mark our own service for deletion, stop the host;
///   6. a detached helper deletes the program folder and data a few seconds after we exit.
/// The child account is intentionally left a standard user (changing account types is the parent's decision).
/// </summary>
[SupportedOSPlatform("windows")]
public sealed class ReleaseHandler
{
    private readonly ServiceConfig _config;
    private readonly IpcServer _ipc;
    private readonly IHostApplicationLifetime _lifetime;
    private readonly ILogger<ReleaseHandler> _log;
    private int _started;

    public ReleaseHandler(AgentCore core, ServiceConfig config, IpcServer ipc, IHostApplicationLifetime lifetime, ILogger<ReleaseHandler> log)
    {
        _config = config;
        _ipc = ipc;
        _lifetime = lifetime;
        _log = log;
        core.ReleaseRequested += () => { if (Interlocked.Exchange(ref _started, 1) == 0) _ = Task.Run(RunAsync); };
    }

    private async Task RunAsync()
    {
        await Task.Delay(TimeSpan.FromSeconds(2)); // let the WS ack go out first
        _log.LogWarning("release command received: removing KinGuard from this PC");
        Step("maintenance window", () =>
        {
            using var k = Registry.LocalMachine.CreateSubKey(ServiceConfig.RegistryKey);
            k.SetValue("MaintenanceUntil", DateTimeOffset.UtcNow.AddHours(1).ToString("o"));
        });
        await _ipc.BroadcastAsync(IpcTypes.Released, new { });
        Step("restore DNS", () => new AdapterDnsManager(_config.DataDirectory, _log).Restore());
        Step("remove browser policies", BrowserPolicyEnforcer.RemoveAll);
        Step("remove tray autostart", () =>
        {
            using var run = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Run", writable: true);
            run?.DeleteValue("KinGuardTray", throwOnMissingValue: false);
        });
        Step("remove SafeBoot registration", () =>
        {
            foreach (var mode in new[] { "Minimal", "Network" })
                foreach (var svc in new[] { ServiceConfig.ServiceName, ServiceConfig.WatchdogServiceName })
                    Registry.LocalMachine.DeleteSubKeyTree($@"SYSTEM\CurrentControlSet\Control\SafeBoot\{mode}\{svc}", throwOnMissingSubKey: false);
        });
        Step("remove watchdog", () => { Sc($"stop {ServiceConfig.WatchdogServiceName}"); Sc($"delete {ServiceConfig.WatchdogServiceName}"); });
        Step("schedule file cleanup", () =>
        {
            // Runs after we exit (our exe is locked while running). Removes program files, data and config.
            var installDir = AppContext.BaseDirectory.TrimEnd('\\');
            var cmd = $"/c ping 127.0.0.1 -n 8 >nul & rmdir /s /q \"{installDir}\" & rmdir /s /q \"{_config.DataDirectory}\" & reg delete HKLM\\{ServiceConfig.RegistryKey} /f";
            Process.Start(new ProcessStartInfo("cmd.exe", cmd) { CreateNoWindow = true, UseShellExecute = false, WorkingDirectory = Path.GetTempPath() });
        });
        Step("delete own service", () => Sc($"delete {ServiceConfig.ServiceName}")); // takes effect when we stop
        _lifetime.StopApplication();
    }

    private void Step(string name, Action action)
    {
        try { action(); _log.LogInformation("release: {Step} done", name); }
        catch (Exception e) { _log.LogError(e, "release: {Step} failed", name); }
    }

    private static void Sc(string args)
    {
        using var p = Process.Start(new ProcessStartInfo("sc.exe", args) { CreateNoWindow = true, UseShellExecute = false });
        p?.WaitForExit(15_000);
    }
}
