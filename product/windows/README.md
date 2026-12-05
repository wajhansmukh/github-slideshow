# KinGuard for Windows (agent)

Windows 10/11 agent for KinGuard (working name). **Current scope: personal/family use** (not sold or distributed).
Monitoring is always **visible and disclosed**: a tray icon the child cannot remove, a first-run disclosure window,
and a "What is monitored?" page. There is no keylogging, no screenshots, no window titles, no URLs beyond domain names,
and no hidden processes.

| Project | TFM | What it is |
|---|---|---|
| `src/KinGuard.Core` | net8.0 | Cross-platform: contract models, policy engine, web filter, DNS proxy, offline queue, clock guard, API + WebSocket client, loophole-closing classifier, en/ar strings |
| `tests/KinGuard.Core.Tests` | net8.0 | xUnit tests for Core (240 tests) |
| `src/KinGuard.Service` | net8.0-windows | Windows Service (LocalSystem) + watchdog mode + `pair` / `cleanup` CLI verbs |
| `src/KinGuard.Tray` | net8.0-windows | WinForms tray app, one per signed-in user (English/Arabic, RTL) |
| `installer/` | PowerShell (+ WiX outline) | `build.ps1`, `install.ps1`, `uninstall.ps1` |

See `CONTRACT-NOTES.md` for how the shared contract was interpreted.

## Build and test

```powershell
dotnet test tests/KinGuard.Core.Tests          # any OS
dotnet build KinGuard.sln                      # Windows (or Linux/macOS: add -p:EnableWindowsTargeting=true)
installer\build.ps1                            # Windows: tests + self-contained publish to installer\out
```

## Personal install in 15 minutes

You need: the child's PC (Windows 10 21H2+ or 11), a **parent administrator account with a password** on it, the
child's own **local or Microsoft account**, and a pairing code from the parent app (child → Add device → Windows).

1. **Accounts (3 min).** Sign in as the parent admin. Make sure the child has their own account
   (Settings → Accounts → Other users). `install.ps1` makes the child a *standard user*; you don't need to do it by hand.
2. **Build (5 min, once).** On any Windows PC with the [.NET 8 SDK](https://dotnet.microsoft.com/download/dotnet/8.0):
   `powershell -ExecutionPolicy Bypass -File installer\build.ps1`. Copy `installer\out` to the child's PC (USB stick is fine).
3. **Install (3 min).** On the child's PC, signed in as the parent, open **PowerShell as administrator** in that folder:
   ```powershell
   Set-ExecutionPolicy -Scope Process Bypass
   .\install.ps1 -ChildAccount sara -PairingCode ABCD1234 -ServerUrl https://your-kinguard-server -SelfSign
   ```
   Several children on one PC: `-ChildAccount sara,omar`. Defaults: time zone `Asia/Dubai`, lock = return to the lock screen.
4. **Check (2 min).** Sign in as the child. The disclosure window appears — read it together. The shield icon is in the
   tray (Windows 11: drag it out of the `^` overflow onto the taskbar). Open `http://example.com` — works; try a blocked
   site — blocked. In the parent app the device shows as online.
5. **Harden (2 min).** Set a BIOS/UEFI password and disable boot from USB (see checklist below).

**Uninstall (parent):** remove the device in the parent app — the PC receives `release` and removes KinGuard itself
(DNS restored, policies removed, services deleted, child told "monitoring removed"). Offline PC, or by hand:
`C:\Program Files\KinGuard\uninstall.ps1` from an elevated PowerShell (add `-RemoveCertificate` to drop the self-signed cert).

## How it works

- **Service** (`KinGuard`, LocalSystem): keeps policy/usage state in `%ProgramData%\KinGuard` (ACL: SYSTEM + Administrators
  only), device token DPAPI-protected (LocalMachine scope). Connects to `WS /v1/devices/ws`, acks commands, uploads events
  from an offline queue via `POST /v1/devices/events`, polls `GET /v1/devices/policy` as a safety net. Everything is
  enforced locally, also offline.
- **Apps:** WMI `Win32_ProcessStartTrace` + a 10 s sweep; disallowed exes in child sessions are terminated (path + name
  matching, `appId: "*"` wildcard supported, Windows binaries/KinGuard always allowed). A blocked-app window explains why
  and offers "Ask parent".
- **Screen time:** the tray reports the foreground exe name and idle seconds every 15 s; active time counts against the
  daily budget and per-app limits ("today" is evaluated in `Policy.timeZone`, default Asia/Dubai). Without a tray, active
  session time still counts.
- **Locking:** paused / `lock_now` / `block_all` schedules / budget exhausted → 5 and 1 minute warnings, then
  `WTSDisconnectSession` (back to the lock screen, apps keep running; `-LockAction logoff` to log off). Logging back in
  during a lock is re-locked via session-change notifications. Only configured child accounts are ever locked.
- **Web:** a filtering DNS proxy on `127.0.0.1:53` / `[::1]:53`; all adapters point at it (no hosts-file edits). Blocks
  block-list domains (incl. subdomains), categories, DoH endpoints; rewrites Google/Bing/DuckDuckGo to SafeSearch and
  YouTube to Restricted Mode. Upstream = the adapters' original resolvers (fallback Cloudflare for Families 1.1.1.3).
- **Tray:** always-visible icon (no Exit item), status, time left, next schedule, "Ask for more time…", "What is
  monitored?", English/Arabic toggle (full RTL mirroring of all windows).

## Loophole closing (default ON)

| Loophole | Countermeasure |
|---|---|
| Child account is admin | `install.ps1` demotes it; service re-checks every 15 min (localized-safe SID S-1-5-32-544) → tamper alert |
| Other browsers / portable browsers / Tor Browser | Only Edge, Chrome, Firefox from Program Files (or per-user Chrome) run; others killed unless the parent adds an `allow` rule. Tor Browser (`firefox.exe` in "Tor Browser") is always blocked |
| VPN / proxy clients (Psiphon, v2rayN, WireGuard, NordVPN …) | Killed + `vpn_detected` alert; VPN adapters detected even if the client is a service |
| Browser DoH, Windows DoH | Edge/Chrome/Firefox `DnsOverHttpsMode=off`, Windows `DoHPolicy=1`, DoH hostnames blocked in DNS, Firefox canary NXDOMAIN |
| User-set proxy | `ProxySettingsPerUser=0`, browser `ProxyMode=system` / Firefox proxy locked |
| VPN/proxy browser extensions, guest profiles | Extensions blocked (`ExtensionInstallBlocklist=*`, Firefox `ExtensionSettings`), guest mode / add-person off (`-AllowExtensions` to opt out) |
| SafeSearch off | Forced via DNS rewrite **and** browser policies |
| Stopping the service | Child is a standard user: service DACL lets only SYSTEM/Administrators stop/configure; restart-on-failure; mutual watchdog service; stop outside a maintenance window → `agent_stopped` alert |
| Killing the tray | Service relaunches it in the child session; repeated kills → alert. Time is still counted |
| Changing the clock | Server-anchored trusted time + monotonic clock; jumps → `clock_changed` alert. Time-zone changes don't matter (child zone comes from policy) |
| Safe Mode | Service registered for Safe Mode; child sessions locked there; `safe_mode` alert (now, or at next normal boot); pending `safeboot` BCD flag detected |
| Changing adapter DNS | Requires admin; re-asserted every 30 s; drift → alert |
| Editing browser policies | Requires admin; re-applied every 5 min; drift → alert |

### Bypass-hardening checklist (parent)

- [ ] Child account is a **standard user**; parent admin account has a strong password the child doesn't know.
- [ ] No other admin accounts the child can use; disable the built-in Administrator (`net user Administrator /active:no`).
- [ ] BIOS/UEFI **supervisor password**, USB/network boot disabled, Secure Boot on (stops live-USB and offline edits).
- [ ] **BitLocker** on (Windows Pro) or Device Encryption — stops offline registry/file tampering.
- [ ] Windows RE: Settings → Recovery requires admin; with BitLocker, recovery needs the key.
- [ ] Don't give the child the Microsoft account password of the parent; turn off "Guest" account.
- [ ] Optional: on the router, block outbound DNS (53/853) to anything except the router's own resolver (phase 2 does this on-device with WFP).
- [ ] Remove or allow-list other browsers you want; check the parent app's alerts weekly.
- [ ] On Windows 11 pin the KinGuard icon to the taskbar so the child always sees it.

### Known limits (phase 2)

- DNS filtering doesn't see direct-IP connections, apps with built-in DoH/DoT not covered by policies, or full-tunnel VPNs
  that bring their own resolver (those are blocked as processes/adapters instead). **Phase 2: WFP callout driver** (or WFP
  user-mode filters) to block outbound 53/853/known-DoH IPs not originating from our proxy and to enforce per-process
  network rules; requires EV signing + Microsoft attestation for a kernel driver.
- Apps are terminated just after start (~0.1–1 s). Pre-execution blocking needs a kernel process-notify callback or
  WDAC/AppLocker policy (phase 2).
- DNS filtering is machine-wide, so a parent's session on the same PC is filtered too.
- The `*` wildcard also stops third-party background apps (e.g. OneDrive in AppData, GPU utilities) in the child's session
  until approved.
- Tray icon: Windows 11 decides whether it sits in the overflow; there is no supported API to force-pin it.

## Code signing

- **Personal use (now):** `install.ps1 -SelfSign` creates a 5-year self-signed code-signing certificate in
  `LocalMachine\My`, trusts it in `Root` + `TrustedPublisher` **on that PC only**, and Authenticode-signs the KinGuard
  binaries. Fine for a family PC; SmartScreen/AV may still warn on first run. Remove with `uninstall.ps1 -RemoveCertificate`.
- **If ever distributed:** an **EV code-signing certificate** (hardware token / cloud HSM, ~1–3 days vetting) for the
  service, tray and MSI — needed for SmartScreen reputation and mandatory for any kernel driver (plus Microsoft
  attestation signing via the Partner Center hardware dashboard). Timestamp every signature (`/tr http://timestamp... /td sha256`).

## Microsoft Family Safety coexistence

KinGuard and Family Safety can run together, but avoid double rules:
- Family Safety's **web filtering** works only in Edge and blocks other browsers itself; KinGuard's DNS filter covers all
  browsers. Pick one source of truth for web rules (recommended: KinGuard) and turn off "Filter inappropriate websites" in
  Family Safety, or keep both knowing the stricter one wins.
- **Screen time**: both would lock the account; turn off Family Safety screen-time limits for this device.
- Family Safety requires the child to be a Microsoft family member account; KinGuard works with local accounts too.
- Both rely on the child being a **standard user** — keep it that way.

## Troubleshooting

- *Install says the DNS filter didn't answer*: something else owns port 53 (Internet Connection Sharing, Hyper-V
  "Default Switch" DNS proxy, another filter). `netstat -abno | findstr :53`. Adapters are left untouched in that case.
- *No internet after a crash*: run `C:\Program Files\KinGuard\KinGuard.Service.exe cleanup` as admin (restores DHCP DNS).
- Logs: Event Viewer → Windows Logs → Application, source `KinGuard`.
