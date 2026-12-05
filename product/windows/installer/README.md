# installer/

| File | Purpose |
|---|---|
| `build.ps1` | Runs Core tests, publishes Service + Tray self-contained (win-x64) into `out/`, copies the scripts |
| `install.ps1` | Personal/family install (run as admin from the parent account). See the main README, "Personal install in 15 minutes" |
| `uninstall.ps1` | Parent removal: maintenance window → stop services → restore DNS + remove policies → delete services, files, config |
| `KinGuard.Common.ps1` | Shared helpers; the baseline browser/OS policy list (mirrors `KinGuard.Core.Web.BrowserPolicies`) |
| `wix/Package.wxs` | **Outline** of a WiX v4 MSI for a future distributed release (not built) |

## What install.ps1 changes on the PC

- Child account(s): removed from Administrators (refuses if no other admin exists); UAC credential prompt for standard users.
- `C:\Program Files\KinGuard` (Users: read/execute only) and `%ProgramData%\KinGuard` (SYSTEM/Admins only).
- `HKLM\SOFTWARE\KinGuard`: `ServerUrl`, `ChildAccounts`, `DefaultTimeZone`, `LockAction`, `BlockBrowserExtensions`.
- Services `KinGuard` and `KinGuardWatchdog` (LocalSystem, Automatic): failure actions restart/5s ×3, `failureflag 1`,
  DACL `D:(A;;CCLCSWRPWPDTLOCRRC;;;SY)(A;;CCDCLCSWRPWPDTLOCRSDRCWDWO;;;BA)(A;;CCLCSWLOCRRC;;;IU)(A;;CCLCSWLOCRRC;;;SU)(A;;CCLCSWLOCRRC;;;AU)`
  (non-admins can only query), registered under `SafeBoot\Minimal` and `SafeBoot\Network`.
- Browser/OS policies under `HKLM\SOFTWARE\Policies\{Microsoft\Edge, Google\Chrome, Mozilla\Firefox, Microsoft\Windows NT\DNSClient, ...}`.
- Adapter DNS → 127.0.0.1 / ::1 (done by the service once its filter answers; originals kept for upstream + restore).
- `HKLM\...\Run\KinGuardTray` (tray for every user at logon).
- Optional (`-SelfSign`): self-signed code-signing cert in `LocalMachine\My`, `Root`, `TrustedPublisher`.

## MSI gaps (for later)

WiX has no built-in for service DACLs (`sc sdset`), demoting accounts, pairing or browser policies; those need custom
actions (or leave them to the service at first start, which already applies policies and DNS). An MSI also needs EV
signing to avoid SmartScreen blocks. MSIX is not suitable: it cannot install a LocalSystem service with these rights.
