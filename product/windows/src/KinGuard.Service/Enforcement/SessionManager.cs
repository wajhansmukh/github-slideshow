using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using System.Text;
using KinGuard.Service.Native;
using Microsoft.Extensions.Logging;

namespace KinGuard.Service.Enforcement;

public sealed record UserSession(int SessionId, string Domain, string User, Win32.WTS_CONNECTSTATE_CLASS State, bool IsChild)
{
    public bool IsActive => State == Win32.WTS_CONNECTSTATE_CLASS.Active;
}

/// <summary>
/// Interactive session discovery and control via the WTS APIs. Only sessions of configured child accounts are
/// ever locked, logged off or have processes terminated — a parent's own session on the same PC is untouched.
/// </summary>
[SupportedOSPlatform("windows")]
public sealed class SessionManager
{
    private readonly ServiceConfig _config;
    private readonly ILogger<SessionManager> _log;

    public SessionManager(ServiceConfig config, ILogger<SessionManager> log)
    {
        _config = config;
        _log = log;
    }

    public IReadOnlyList<UserSession> Sessions()
    {
        var list = new List<UserSession>();
        if (!Win32.WTSEnumerateSessions(Win32.WTS_CURRENT_SERVER_HANDLE, 0, 1, out var buf, out var count)) return list;
        try
        {
            var size = Marshal.SizeOf<Win32.WTS_SESSION_INFO>();
            for (var i = 0; i < count; i++)
            {
                var info = Marshal.PtrToStructure<Win32.WTS_SESSION_INFO>(buf + i * size);
                if (info.SessionId == 0) continue; // services session
                var user = QueryString(info.SessionId, Win32.WTS_INFO_CLASS.WTSUserName);
                if (string.IsNullOrEmpty(user)) continue;
                var domain = QueryString(info.SessionId, Win32.WTS_INFO_CLASS.WTSDomainName) ?? "";
                list.Add(new UserSession(info.SessionId, domain, user, info.State, _config.IsChildAccount(domain, user)));
            }
        }
        finally { Win32.WTSFreeMemory(buf); }
        return list;
    }

    public UserSession? Find(int sessionId) => Sessions().FirstOrDefault(s => s.SessionId == sessionId);

    public IEnumerable<UserSession> ActiveChildSessions() => Sessions().Where(s => s.IsChild && s.IsActive);

    public bool IsChildSession(int sessionId) => Find(sessionId)?.IsChild == true;

    /// <summary>Lock = disconnect (returns to the lock screen, keeps apps open) or log off, per config.</summary>
    public void Lock(UserSession s)
    {
        if (!s.IsChild) return; // defence in depth
        var ok = _config.LockAction.Equals("logoff", StringComparison.OrdinalIgnoreCase)
            ? Win32.WTSLogoffSession(Win32.WTS_CURRENT_SERVER_HANDLE, s.SessionId, false)
            : Win32.WTSDisconnectSession(Win32.WTS_CURRENT_SERVER_HANDLE, s.SessionId, false);
        if (!ok) _log.LogWarning("lock of session {Id} failed: {Err}", s.SessionId, Marshal.GetLastWin32Error());
        else _log.LogInformation("locked session {Id} ({User})", s.SessionId, s.User);
    }

    /// <summary>Starts the tray app in a user's session (if the child killed it, or at logon).</summary>
    public bool LaunchInSession(int sessionId, string exePath)
    {
        if (!Win32.WTSQueryUserToken(sessionId, out var token))
        {
            _log.LogWarning("WTSQueryUserToken({Id}) failed: {Err}", sessionId, Marshal.GetLastWin32Error());
            return false;
        }
        var env = IntPtr.Zero;
        try
        {
            Win32.CreateEnvironmentBlock(out env, token, false);
            var si = new Win32.STARTUPINFO { cb = Marshal.SizeOf<Win32.STARTUPINFO>(), lpDesktop = @"winsta0\default" };
            var cmd = new StringBuilder($"\"{exePath}\" --launched-by-service");
            if (!Win32.CreateProcessAsUser(token, exePath, cmd, IntPtr.Zero, IntPtr.Zero, false, Win32.CREATE_UNICODE_ENVIRONMENT,
                    env, Path.GetDirectoryName(exePath), ref si, out var pi))
            {
                _log.LogWarning("CreateProcessAsUser failed: {Err}", Marshal.GetLastWin32Error());
                return false;
            }
            Win32.CloseHandle(pi.hThread);
            Win32.CloseHandle(pi.hProcess);
            return true;
        }
        finally
        {
            if (env != IntPtr.Zero) Win32.DestroyEnvironmentBlock(env);
            Win32.CloseHandle(token);
        }
    }

    private static string? QueryString(int session, Win32.WTS_INFO_CLASS cls)
    {
        if (!Win32.WTSQuerySessionInformation(Win32.WTS_CURRENT_SERVER_HANDLE, session, cls, out var buf, out _)) return null;
        try { return Marshal.PtrToStringUni(buf); }
        finally { Win32.WTSFreeMemory(buf); }
    }
}
