using System.Runtime.Versioning;
using KinGuard.Core.Agent;
using KinGuard.Core.Contract;
using KinGuard.Core.Web;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Win32;

namespace KinGuard.Service.Network;

/// <summary>
/// Writes <see cref="BrowserPolicies"/> (DoH off, SafeSearch/YouTube restrict, proxy lock, guest mode off, extensions blocked,
/// Windows DoH prohibited) to HKLM and re-asserts them every 5 minutes and after each policy change. A value that was
/// removed or altered between checks is reported as tampering (only an admin can write HKLM\SOFTWARE\Policies).
/// </summary>
[SupportedOSPlatform("windows")]
public sealed class BrowserPolicyEnforcer : BackgroundService
{
    private readonly AgentCore _core;
    private readonly ServiceConfig _config;
    private readonly ILogger<BrowserPolicyEnforcer> _log;
    private readonly SemaphoreSlim _wake = new(0);

    public BrowserPolicyEnforcer(AgentCore core, ServiceConfig config, ILogger<BrowserPolicyEnforcer> log)
    {
        _core = core;
        _config = config;
        _log = log;
        _core.EnforcementChanged += () => { if (_wake.CurrentCount == 0) _wake.Release(); };
    }

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested && !_core.Released)
        {
            try
            {
                var desired = BrowserPolicies.Build(_core.Snapshot().Policy.Web, _config.BlockBrowserExtensions);
                var drift = Apply(desired);
                if (drift.Count > 0)
                    _core.RecordTamper(TamperKinds.PermissionRevoked, "browser/DNS policies were modified: " + string.Join(", ", drift.Take(5)));
            }
            catch (Exception e) { _log.LogError(e, "browser policy enforcement"); }
            try { await _wake.WaitAsync(TimeSpan.FromMinutes(5), ct); } catch (OperationCanceledException) { break; }
        }
    }

    private readonly Dictionary<string, object> _lastWritten = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>Applies values; returns values we wrote last time that someone changed or removed since.</summary>
    private IReadOnlyList<string> Apply(IEnumerable<RegistryPolicyValue> values)
    {
        var drift = new List<string>();
        foreach (var (id, expected) in _lastWritten)
        {
            var cut = id.LastIndexOf('|');
            using var k = Registry.LocalMachine.OpenSubKey(id[..cut]);
            var current = k?.GetValue(id[(cut + 1)..]);
            if (!Equals(current, expected)) drift.Add(id.Replace('|', '\\'));
        }
        _lastWritten.Clear();
        WriteValues(values, _lastWritten);
        return drift;
    }

    private static void WriteValues(IEnumerable<RegistryPolicyValue> values, Dictionary<string, object>? written)
    {
        foreach (var v in values)
        {
            if (v.Kind == RegValueKind.Delete)
            {
                using var k = Registry.LocalMachine.OpenSubKey(v.KeyPath, writable: true);
                k?.DeleteValue(v.Name, throwOnMissingValue: false);
                continue;
            }
            using var key = Registry.LocalMachine.CreateSubKey(v.KeyPath, writable: true);
            key.SetValue(v.Name, v.Value!, v.Kind == RegValueKind.DWord ? RegistryValueKind.DWord : RegistryValueKind.String);
            if (written is not null) written[v.KeyPath + "|" + v.Name] = v.Value!;
        }
    }

    public static void RemoveAll() => WriteValues(BrowserPolicies.AllOwnedValues(), null);
}
