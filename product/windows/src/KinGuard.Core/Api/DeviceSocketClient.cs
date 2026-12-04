using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using KinGuard.Core.Contract;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace KinGuard.Core.Api;

/// <summary>Test seam over ClientWebSocket.</summary>
public interface IWebSocketConnection : IAsyncDisposable
{
    bool IsOpen { get; }
    Task ConnectAsync(Uri uri, CancellationToken ct);
    Task SendTextAsync(string text, CancellationToken ct);
    /// <summary>Next complete text message, or null when the socket closed.</summary>
    Task<string?> ReceiveTextAsync(CancellationToken ct);
    Task CloseAsync(CancellationToken ct);
}

public sealed class ClientWebSocketConnection : IWebSocketConnection
{
    private readonly ClientWebSocket _ws = new();
    private readonly SemaphoreSlim _sendLock = new(1, 1);

    public ClientWebSocketConnection(TimeSpan? keepAlive = null)
    {
        _ws.Options.KeepAliveInterval = keepAlive ?? TimeSpan.FromSeconds(20);
    }

    public bool IsOpen => _ws.State == WebSocketState.Open;

    public Task ConnectAsync(Uri uri, CancellationToken ct) => _ws.ConnectAsync(uri, ct);

    public async Task SendTextAsync(string text, CancellationToken ct)
    {
        await _sendLock.WaitAsync(ct).ConfigureAwait(false);
        try { await _ws.SendAsync(Encoding.UTF8.GetBytes(text), WebSocketMessageType.Text, true, ct).ConfigureAwait(false); }
        finally { _sendLock.Release(); }
    }

    public async Task<string?> ReceiveTextAsync(CancellationToken ct)
    {
        var buffer = new byte[16 * 1024];
        using var ms = new MemoryStream();
        while (true)
        {
            var r = await _ws.ReceiveAsync(buffer, ct).ConfigureAwait(false);
            if (r.MessageType == WebSocketMessageType.Close) return null;
            ms.Write(buffer, 0, r.Count);
            if (ms.Length > 4 * 1024 * 1024) throw new InvalidDataException("message too large");
            if (r.EndOfMessage)
            {
                if (r.MessageType != WebSocketMessageType.Text) { ms.SetLength(0); continue; }
                return Encoding.UTF8.GetString(ms.GetBuffer(), 0, (int)ms.Length);
            }
        }
    }

    public async Task CloseAsync(CancellationToken ct)
    {
        if (_ws.State is WebSocketState.Open or WebSocketState.CloseReceived)
            await _ws.CloseAsync(WebSocketCloseStatus.NormalClosure, "bye", ct).ConfigureAwait(false);
    }

    public ValueTask DisposeAsync()
    {
        _ws.Dispose();
        _sendLock.Dispose();
        return ValueTask.CompletedTask;
    }
}

/// <summary>
/// Maintains the device WebSocket (WS /v1/devices/ws?token=…): receives Commands, sends Events and acks,
/// reconnects forever with exponential backoff + jitter. Commands are handed to <c>onCommand</c> serially in
/// arrival order (policy versions must apply in order).
/// </summary>
public sealed class DeviceSocketClient
{
    private readonly Func<Uri?> _uri;
    private readonly Func<IWebSocketConnection> _factory;
    private readonly ExponentialBackoff _backoff;
    private readonly Func<Command, CancellationToken, Task> _onCommand;
    private readonly ILogger _log;
    private readonly Func<TimeSpan, CancellationToken, Task> _delay;
    private volatile IWebSocketConnection? _current;

    public event Action? Connected;
    public event Action? Disconnected;

    /// <param name="uri">Returns the ws URI including token, or null while unpaired (client waits).</param>
    public DeviceSocketClient(Func<Uri?> uri, Func<IWebSocketConnection> factory, Func<Command, CancellationToken, Task> onCommand,
        ExponentialBackoff? backoff = null, ILogger? log = null, Func<TimeSpan, CancellationToken, Task>? delay = null)
    {
        _uri = uri;
        _factory = factory;
        _onCommand = onCommand;
        _backoff = backoff ?? new ExponentialBackoff(TimeSpan.FromSeconds(1), TimeSpan.FromSeconds(60));
        _log = log ?? NullLogger.Instance;
        _delay = delay ?? ((t, ct) => Task.Delay(t, ct));
    }

    public bool IsConnected => _current?.IsOpen == true;

    public async Task RunAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            var uri = _uri();
            if (uri is null)
            {
                await SafeDelay(TimeSpan.FromSeconds(5), ct).ConfigureAwait(false);
                continue;
            }

            var conn = _factory();
            try
            {
                await conn.ConnectAsync(uri, ct).ConfigureAwait(false);
                _current = conn;
                _backoff.Reset();
                _log.LogInformation("device websocket connected");
                Connected?.Invoke();

                while (!ct.IsCancellationRequested)
                {
                    var text = await conn.ReceiveTextAsync(ct).ConfigureAwait(false);
                    if (text is null) break;
                    Command? cmd = null;
                    try { cmd = JsonSerializer.Deserialize<Command>(text, KinGuardJson.Options); }
                    catch (JsonException e) { _log.LogWarning(e, "ignoring malformed command frame"); }
                    if (cmd is null || string.IsNullOrEmpty(cmd.Type)) continue;
                    try { await _onCommand(cmd, ct).ConfigureAwait(false); }
                    catch (Exception e) when (e is not OperationCanceledException) { _log.LogError(e, "command {Type} handler failed", cmd.Type); }
                }
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { break; }
            catch (Exception e)
            {
                _log.LogWarning("device websocket error: {Message}", e.Message);
            }
            finally
            {
                var wasCurrent = ReferenceEquals(_current, conn);
                _current = null;
                try { await conn.DisposeAsync().ConfigureAwait(false); } catch { }
                if (wasCurrent) Disconnected?.Invoke();
            }

            var wait = _backoff.NextDelay();
            _log.LogInformation("reconnecting in {Delay}", wait);
            await SafeDelay(wait, ct).ConfigureAwait(false);
        }
    }

    /// <summary>Sends an Event over the socket. Returns false when not connected (caller keeps it queued for REST).</summary>
    public Task<bool> TrySendEventAsync(Event e, CancellationToken ct) => TrySendAsync(KinGuardJson.Serialize(e), ct);

    public Task<bool> TrySendAckAsync(string commandId, CancellationToken ct) => TrySendAsync(KinGuardJson.Serialize(new CommandAck(commandId)), ct);

    private async Task<bool> TrySendAsync(string json, CancellationToken ct)
    {
        var c = _current;
        if (c is null || !c.IsOpen) return false;
        try { await c.SendTextAsync(json, ct).ConfigureAwait(false); return true; }
        catch (Exception e) when (e is WebSocketException or ObjectDisposedException or InvalidOperationException) { return false; }
    }

    private async Task SafeDelay(TimeSpan t, CancellationToken ct)
    {
        try { await _delay(t, ct).ConfigureAwait(false); } catch (OperationCanceledException) { }
    }
}
