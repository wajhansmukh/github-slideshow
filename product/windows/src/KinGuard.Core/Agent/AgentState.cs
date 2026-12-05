using KinGuard.Core.Policies;
using KinGuard.Core.Storage;
using PolicyModel = KinGuard.Core.Contract.Policy;

namespace KinGuard.Core.Agent;

/// <summary>Everything the agent must remember across restarts (except the device token, which is stored DPAPI-protected).</summary>
public sealed class AgentState
{
    public string? DeviceId { get; set; }
    public string? ChildId { get; set; }
    public string? ChildDisplayName { get; set; }
    /// <summary>v1.1 Child.timeZone if the server told us (pair response / policy extension).</summary>
    public string? ChildTimeZone { get; set; }
    public PolicyModel Policy { get; set; } = PolicyModel.Empty;
    public AgentOverrides Overrides { get; set; } = new();
    public UsageLedger Usage { get; set; } = new();
    public DateTimeOffset? LastTrustedUtc { get; set; }
    public bool IsPaired => !string.IsNullOrEmpty(DeviceId);
}

public interface IAgentStateStore
{
    AgentState Load();
    void Save(AgentState state);
}

public sealed class InMemoryAgentStateStore : IAgentStateStore
{
    private AgentState _state = new();
    public AgentState Load() => _state;
    public void Save(AgentState state) => _state = state;
}

public sealed class FileAgentStateStore : IAgentStateStore
{
    private readonly string _path;
    public FileAgentStateStore(string path) => _path = path;
    public AgentState Load() => JsonFileStore.Load<AgentState>(_path) ?? new AgentState();
    public void Save(AgentState state) => JsonFileStore.Save(_path, state);
}

/// <summary>Secret device token storage. Windows implementation uses DPAPI (LocalMachine scope).</summary>
public interface IDeviceTokenStore
{
    string? Read();
    void Write(string token);
    void Delete();
}

public sealed class InMemoryDeviceTokenStore : IDeviceTokenStore
{
    private string? _token;
    public string? Read() => _token;
    public void Write(string token) => _token = token;
    public void Delete() => _token = null;
}
