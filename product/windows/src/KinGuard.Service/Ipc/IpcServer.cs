using System.Collections.Concurrent;
using System.IO.Pipes;
using System.Runtime.Versioning;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using KinGuard.Core.Ipc;
using KinGuard.Service.Native;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace KinGuard.Service.Ipc;

public sealed record TrayClient(int SessionId, string UserName, StreamWriter Writer)
{
    public DateTimeOffset LastSeen { get; set; } = DateTimeOffset.UtcNow;
}

/// <summary>
/// Named-pipe server for the per-session tray apps. Security:
///  - pipe DACL: SYSTEM full control, Authenticated Users read/write (no create-instance, so nobody can squat the name);
///  - the client's session id comes from the kernel (GetNamedPipeClientSessionId), never from the message;
///  - the client process image must be our signed KinGuard.Tray.exe in the install folder, otherwise the
///    connection is dropped (stops a child from faking foreground samples like "notepad.exe all day").
/// </summary>
[SupportedOSPlatform("windows")]
public sealed class IpcServer : BackgroundService
{
    private readonly ServiceConfig _config;
    private readonly ILogger<IpcServer> _log;
    private readonly ConcurrentDictionary<int, TrayClient> _clients = new();

    public event Action<TrayClient, IpcEnvelope>? MessageReceived;
    public event Action<TrayClient>? ClientConnected;

    public IpcServer(ServiceConfig config, ILogger<IpcServer> log)
    {
        _config = config;
        _log = log;
    }

    public IReadOnlyCollection<TrayClient> Clients => _clients.Values.ToList();

    public bool HasClient(int sessionId) => _clients.ContainsKey(sessionId);

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            NamedPipeServerStream pipe;
            try { pipe = CreatePipe(); }
            catch (Exception e) { _log.LogError(e, "cannot create pipe"); await Task.Delay(5000, ct); continue; }

            try { await pipe.WaitForConnectionAsync(ct); }
            catch (OperationCanceledException) { await pipe.DisposeAsync(); break; }

            _ = Task.Run(() => ServeAsync(pipe, ct), ct);
        }
    }

    private static NamedPipeServerStream CreatePipe()
    {
        var sec = new PipeSecurity();
        sec.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null), PipeAccessRights.FullControl, AccessControlType.Allow));
        sec.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.AuthenticatedUserSid, null), PipeAccessRights.ReadWrite, AccessControlType.Allow));
        return NamedPipeServerStreamAcl.Create(IpcProtocol.PipeName, PipeDirection.InOut, NamedPipeServerStream.MaxAllowedServerInstances,
            PipeTransmissionMode.Byte, PipeOptions.Asynchronous, 4096, 4096, sec);
    }

    private async Task ServeAsync(NamedPipeServerStream pipe, CancellationToken ct)
    {
        await using var _ = pipe;
        var handle = pipe.SafePipeHandle.DangerousGetHandle();
        if (!Win32.GetNamedPipeClientSessionId(handle, out var sessionId) || !Win32.GetNamedPipeClientProcessId(handle, out var pid)) return;
        var image = Win32.ProcessImagePath(pid);
        if (image is null || !string.Equals(Path.GetFullPath(image), Path.GetFullPath(_config.TrayExePath), StringComparison.OrdinalIgnoreCase))
        {
            _log.LogWarning("rejected pipe client pid {Pid} ({Image}) in session {Session}", pid, image, sessionId);
            return;
        }

        using var reader = new StreamReader(pipe, Encoding.UTF8);
        var writer = new StreamWriter(pipe, new UTF8Encoding(false)) { AutoFlush = true, NewLine = "\n" };
        TrayClient? client = null;
        try
        {
            while (!ct.IsCancellationRequested)
            {
                var line = await reader.ReadLineAsync(ct);
                if (line is null) break;
                if (line.Length > 64 * 1024) break;
                var env = IpcProtocol.Decode(line);
                if (env is null) continue;
                if (env.Type == IpcTypes.Hello)
                {
                    var hello = env.As<HelloMessage>();
                    client = new TrayClient(sessionId, hello?.UserName ?? "?", writer); // session id from the kernel, not the message
                    _clients[sessionId] = client;
                    ClientConnected?.Invoke(client);
                    continue;
                }
                if (client is null) continue;
                client.LastSeen = DateTimeOffset.UtcNow;
                try { MessageReceived?.Invoke(client, env); }
                catch (Exception e) { _log.LogError(e, "ipc handler failed for {Type}", env.Type); }
            }
        }
        catch (IOException) { }
        catch (OperationCanceledException) { }
        finally
        {
            if (client is not null) _clients.TryRemove(new KeyValuePair<int, TrayClient>(sessionId, client));
        }
    }

    public async Task SendAsync<T>(int sessionId, string type, T payload) where T : notnull
    {
        if (!_clients.TryGetValue(sessionId, out var c)) return;
        try
        {
            var line = IpcProtocol.Encode(type, payload);
            lock (c.Writer) c.Writer.WriteLine(line);
            await Task.CompletedTask;
        }
        catch (Exception e) when (e is IOException or ObjectDisposedException) { _clients.TryRemove(sessionId, out _); }
    }

    public async Task BroadcastAsync<T>(string type, T payload) where T : notnull
    {
        foreach (var id in _clients.Keys) await SendAsync(id, type, payload);
    }
}
