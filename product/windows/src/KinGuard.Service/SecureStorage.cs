using System.Runtime.Versioning;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using KinGuard.Core.Agent;

namespace KinGuard.Service;

/// <summary>%ProgramData%\KinGuard locked down to SYSTEM + Administrators (inheritance removed: Users get nothing).</summary>
[SupportedOSPlatform("windows")]
public static class SecureStorage
{
    public static void EnsureDirectory(string path)
    {
        var dir = Directory.CreateDirectory(path);
        var sec = new DirectorySecurity();
        sec.SetAccessRuleProtection(isProtected: true, preserveInheritance: false);
        const InheritanceFlags inherit = InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit;
        foreach (var sid in new[] { WellKnownSidType.LocalSystemSid, WellKnownSidType.BuiltinAdministratorsSid })
            sec.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(sid, null), FileSystemRights.FullControl, inherit, PropagationFlags.None, AccessControlType.Allow));
        dir.SetAccessControl(sec);
    }
}

/// <summary>
/// Device token protected with DPAPI (LocalMachine scope + app entropy) inside the ACL-locked data directory.
/// LocalMachine scope lets both the service and the watchdog (both LocalSystem) read it; the ACL keeps standard users out.
/// </summary>
[SupportedOSPlatform("windows")]
public sealed class DpapiTokenStore : IDeviceTokenStore
{
    private static readonly byte[] Entropy = Encoding.UTF8.GetBytes("KinGuard.DeviceToken.v1");
    private readonly string _path;

    public DpapiTokenStore(string dataDir) => _path = Path.Combine(dataDir, "device-token.bin");

    public string? Read()
    {
        try
        {
            if (!File.Exists(_path)) return null;
            var plain = ProtectedData.Unprotect(File.ReadAllBytes(_path), Entropy, DataProtectionScope.LocalMachine);
            return Encoding.UTF8.GetString(plain);
        }
        catch (CryptographicException) { return null; }
    }

    public void Write(string token)
    {
        var blob = ProtectedData.Protect(Encoding.UTF8.GetBytes(token), Entropy, DataProtectionScope.LocalMachine);
        Core.Storage.JsonFileStore.WriteAllBytesAtomic(_path, blob);
    }

    public void Delete()
    {
        try { File.Delete(_path); } catch (IOException) { }
    }
}
