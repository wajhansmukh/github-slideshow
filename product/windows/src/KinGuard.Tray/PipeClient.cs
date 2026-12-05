using System.IO.Pipes;
using System.Text;
using KinGuard.Core.Ipc;

namespace KinGuard.Tray;

/// <summary>Connects to the service's named pipe, reconnecting forever. Messages are raised on a background thread.</summary>
internal sealed class PipeClient : IDisposable
{
    private readonly CancellationTokenSource _cts = new();
    private StreamWriter? _writer;
    private readonly object _writeLock = new();

    public event Action<IpcEnvelope>? Message;
    public event Action<bool>? ConnectionChanged;

    public void Start() => Task.Run(() => RunAsync(_cts.Token));

    private async Task RunAsync(CancellationToken ct)
    {
        var delay = TimeSpan.FromSeconds(1);
        while (!ct.IsCancellationRequested)
        {
            try
            {
                using var pipe = new NamedPipeClientStream(".", IpcProtocol.PipeName, PipeDirection.InOut, PipeOptions.Asynchronous);
                await pipe.ConnectAsync(5000, ct);
                using var reader = new StreamReader(pipe, Encoding.UTF8);
                lock (_writeLock) _writer = new StreamWriter(pipe, new UTF8Encoding(false)) { AutoFlush = true, NewLine = "\n" };
                Send(IpcTypes.Hello, new HelloMessage(System.Diagnostics.Process.GetCurrentProcess().SessionId, Environment.UserName, Application.ProductVersion));
                ConnectionChanged?.Invoke(true);
                delay = TimeSpan.FromSeconds(1);
                while (!ct.IsCancellationRequested)
                {
                    var line = await reader.ReadLineAsync(ct);
                    if (line is null) break;
                    if (IpcProtocol.Decode(line) is { } env) Message?.Invoke(env);
                }
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { break; }
            catch (Exception) { /* service not running yet / restarting */ }
            lock (_writeLock) _writer = null;
            ConnectionChanged?.Invoke(false);
            try { await Task.Delay(delay, ct); } catch (OperationCanceledException) { break; }
            delay = TimeSpan.FromSeconds(Math.Min(30, delay.TotalSeconds * 2));
        }
    }

    public bool Send<T>(string type, T payload) where T : notnull
    {
        lock (_writeLock)
        {
            if (_writer is null) return false;
            try { _writer.WriteLine(IpcProtocol.Encode(type, payload)); return true; }
            catch (IOException) { _writer = null; return false; }
        }
    }

    public void Dispose() => _cts.Cancel();
}
