using System.Runtime.Versioning;
using KinGuard.Core.Agent;
using KinGuard.Core.Api;
using KinGuard.Core.Contract;
using KinGuard.Core.Events;
using KinGuard.Core.Ipc;
using KinGuard.Core.Time;
using KinGuard.Service.Ipc;
using KinGuard.Service.Native;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace KinGuard.Service;

/// <summary>
/// Server connectivity: device WebSocket (commands in, acks out), REST event upload (offline queue), periodic
/// policy poll as a safety net, heartbeat, usage flush and clock checks. Enforcement never depends on this being online.
/// </summary>
[SupportedOSPlatform("windows")]
public sealed class AgentWorker : BackgroundService
{
    public static volatile bool IsOnline;

    private readonly AgentCore _core;
    private readonly KinGuardApiClient _api;
    private readonly IDeviceTokenStore _tokens;
    private readonly ClockGuard _clock;
    private readonly IpcServer _ipc;
    private readonly ILogger<AgentWorker> _log;
    private readonly EventUploader _uploader;
    private readonly DeviceSocketClient _socket;
    private readonly SemaphoreSlim _flushNow = new(0);

    public AgentWorker(AgentCore core, KinGuardApiClient api, IDeviceTokenStore tokens, ClockGuard clock, IpcServer ipc, ILogger<AgentWorker> log)
    {
        _core = core;
        _api = api;
        _tokens = tokens;
        _clock = clock;
        _ipc = ipc;
        _log = log;
        _uploader = new EventUploader(core.Queue, (events, ct) => _api.PostEventsAsync(events, ct));
        _socket = new DeviceSocketClient(
            () => _core.IsPaired && _tokens.Read() is { } t ? _api.DeviceWebSocketUri(t) : null,
            () => new ClientWebSocketConnection(),
            OnCommandAsync,
            new ExponentialBackoff(TimeSpan.FromSeconds(1), TimeSpan.FromMinutes(2)),
            log);
        _socket.Connected += () => { IsOnline = true; Signal(); _ = SyncPolicyAsync(CancellationToken.None); };
        _socket.Disconnected += () => IsOnline = false;
        _core.UrgentEventQueued += Signal;
        _api.ClockAnomaly += a => _core.RecordTamper(TamperKinds.ClockChanged, a.Detail);
    }

    private void Signal() { if (_flushNow.CurrentCount == 0) _flushNow.Release(); }

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        var socketTask = _socket.RunAsync(ct);
        var lastHeartbeat = DateTimeOffset.MinValue;
        var lastPoll = DateTimeOffset.MinValue;
        var lastUsage = DateTimeOffset.UtcNow;
        var lastClockCheck = DateTimeOffset.MinValue;

        while (!ct.IsCancellationRequested)
        {
            var now = DateTimeOffset.UtcNow;
            try
            {
                if (now - lastClockCheck > TimeSpan.FromSeconds(30))
                {
                    if (_clock.Check() is { } anomaly) _core.RecordTamper(TamperKinds.ClockChanged, anomaly.Detail);
                    lastClockCheck = now;
                }
                if (_core.IsPaired)
                {
                    if (now - lastUsage > TimeSpan.FromMinutes(5)) { _core.FlushUsage(); lastUsage = now; }
                    if (now - lastHeartbeat > TimeSpan.FromMinutes(5)) { _core.Heartbeat(Win32.BatteryPercent()); lastHeartbeat = now; }
                    if (now - lastPoll > TimeSpan.FromMinutes(_socket.IsConnected ? 15 : 5)) { await SyncPolicyAsync(ct); lastPoll = now; }
                    await _uploader.FlushAsync(ct);
                }
            }
            catch (DeviceUnauthorizedException)
            {
                // Parent removed this device in the dashboard. Enforcement keeps the last policy until re-paired by an admin;
                // we stop talking to the server so we don't hammer it.
                _log.LogWarning("device token rejected by server; staying on last policy until re-paired");
                IsOnline = false;
                await Task.Delay(TimeSpan.FromMinutes(30), ct).ContinueWith(_ => { });
            }
            catch (KinGuardApiException e) { _log.LogInformation("server unreachable: {Message}", e.Message); }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { break; }
            catch (Exception e) { _log.LogError(e, "agent loop"); }

            try { await _flushNow.WaitAsync(TimeSpan.FromSeconds(60), ct); } catch (OperationCanceledException) { break; }
        }

        // Shutting down: last chance to deliver queued events (e.g. agent_stopped).
        try
        {
            using var t = new CancellationTokenSource(TimeSpan.FromSeconds(3));
            await _uploader.FlushAsync(t.Token);
        }
        catch { }
        await socketTask.ContinueWith(_ => { });
    }

    private async Task SyncPolicyAsync(CancellationToken ct)
    {
        try
        {
            var p = await _api.GetPolicyAsync(ct);
            _core.ApplyPolicy(p);
        }
        catch (KinGuardApiException e) { _log.LogDebug("policy poll failed: {Message}", e.Message); }
    }

    private async Task OnCommandAsync(Command cmd, CancellationToken ct)
    {
        var result = _core.HandleCommand(cmd);
        if (result.AckCommandId is { } id) await _socket.TrySendAckAsync(id, ct);
        if (cmd.Type == CommandTypes.RequestAnswer && cmd.DataAs<RequestAnswerData>() is { } ans)
            await _ipc.BroadcastAsync(IpcTypes.RequestAnswered, new RequestAnsweredMessage(RequestKinds.MoreTime, ans.Approved, ans.Minutes, null));
        Signal(); // policy_applied goes out via REST right away
    }
}
