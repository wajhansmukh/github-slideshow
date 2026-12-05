# Shared Contract (all workstreams must follow this)

Working name: **KinGuard** (placeholder, rename later). Monorepo folder: `product/`.

| Folder | Owner workstream | Stack |
|---|---|---|
| `product/docs/` | Spec & Compliance | Markdown |
| `product/backend/` | Backend | TypeScript, Node 22, Fastify, PostgreSQL, WebSocket (`ws`), Vitest |
| `product/parent-app/` | Parent app | React Native + Expo (TypeScript), also runs on web as the dashboard |
| `product/android/` | Android + Amazon Fire agent | Kotlin, Gradle; `core` pure-JVM module + `app` Android module; `gms` and `fire` product flavors |
| `product/ios/` | iOS child app | Swift, SwiftUI, FamilyControls / ManagedSettings / DeviceActivity extensions |
| `product/windows/` | Windows agent | C# .NET 8 Windows Service + tray app; `KinGuard.Core` cross-platform library |

Reference market research: `research/parental-monitoring-market-and-build-plan.md`.

## Principles
- Monitoring is **always visible and disclosed** to the child. No covert/stealth modes, no hiding the app icon, no keylogging, no reading message content on iOS.
- Policies are enforced **on device**, including offline. The server is the source of truth and syncs; it does not enforce.
- Every policy has a monotonically increasing `version`; devices ack the version they applied.

## Core entities (JSON, camelCase; ids are UUID v4 strings; times ISO-8601 UTC)
```
Family     { id, name, createdAt }
Parent     { id, familyId, email, displayName }
Child      { id, familyId, displayName, birthYear, ageBand: "under8"|"8to12"|"13to17" }
Device     { id, childId, platform: "android"|"fire"|"ios"|"windows", model, osVersion,
             agentVersion, lastSeenAt, online: boolean, appliedPolicyVersion, tamperState: "ok"|"warning"|"compromised" }
Policy     { childId, version, updatedAt,
             paused: boolean,                       // instant lock of all child devices
             pausedUntil?: string,
             dailyBudgetMinutes?: number,           // total screen time per day
             schedules: Schedule[],                 // blocked windows, e.g. bedtime/school
             appRules: AppRule[],
             web: WebPolicy,
             location: { enabled: boolean, geofences: Geofence[] },
             bonusMinutesToday: number }
Schedule   { id, name, days: (0-6)[] /*0=Sun*/, start: "HH:MM", end: "HH:MM", mode: "block_all"|"allow_list_only" }
AppRule    { appId /*package name, bundle id, or exe name*/, platform, action: "allow"|"block"|"limit", dailyLimitMinutes? , requiresApproval?: boolean }
WebPolicy  { blockedCategories: string[], allowDomains: string[], blockDomains: string[],
             safeSearch: boolean, youtubeRestricted: boolean, blockVpnAndProxyApps: boolean }
Geofence   { id, name, lat, lng, radiusMeters, notifyOn: ("enter"|"exit")[] }
```
Web categories (fixed list): `adult, gambling, violence, drugs, weapons, social_media, gaming, streaming, dating, proxy_vpn, malware, chat`.

## Events: device → server
```
Event { id, deviceId, type, occurredAt, data }
type:
  "heartbeat"            data { batteryPct, appliedPolicyVersion }
  "app_usage"            data { appId, minutes, date "YYYY-MM-DD" }
  "app_installed"        data { appId, appName }
  "web_visit"            data { domain, category?, blocked: boolean }   // domain only, never full URL/query
  "location"             data { lat, lng, accuracyMeters }
  "geofence"             data { geofenceId, transition: "enter"|"exit" }
  "tamper"               data { kind: "uninstall_attempt"|"permission_revoked"|"vpn_detected"|"clock_changed"|"safe_mode"|"admin_removed"|"agent_stopped", detail? }
  "policy_applied"       data { version }
  "request"              data { kind: "more_time"|"unblock_app"|"unblock_site", target?, minutes?, message? }
```

## Commands: server → device (over device WebSocket, fallback push)
```
Command { id, type, issuedAt, data }
type:
  "policy_update"   data { policy: Policy }
  "lock_now"        data { until?: string }
  "unlock"          data {}
  "locate_now"      data {}
  "request_answer"  data { requestId, approved: boolean, minutes? }
Devices reply with an Event "policy_applied" (for policy_update) or ack {commandId}.
```
Target latency parent action → device enforcement: **< 3 s** when online.

## REST API (backend, prefix `/v1`, JSON, auth `Authorization: Bearer <JWT>`)
```
POST /v1/auth/register            { email, password, displayName, familyName } -> { token, parent, family }
POST /v1/auth/login               { email, password } -> { token, parent }
GET  /v1/children                                  -> Child[]
POST /v1/children                 { displayName, birthYear } -> Child
GET  /v1/children/:id/policy                       -> Policy
PUT  /v1/children/:id/policy      Policy (without version) -> Policy (version+1, pushed to devices)
POST /v1/children/:id/lock        { until? }       -> 204
POST /v1/children/:id/unlock                       -> 204
POST /v1/children/:id/pairing-code                 -> { code /*8 chars*/, expiresAt }
GET  /v1/children/:id/devices                      -> Device[]
GET  /v1/children/:id/activity?from&to             -> { appUsage[], webVisits[], locations[] }
GET  /v1/alerts?unread=true                        -> Alert[]   Alert { id, childId, deviceId, type, severity: "info"|"warning"|"critical", message, createdAt, read }
GET  /v1/requests?status=pending                   -> Request[]
POST /v1/requests/:id/answer      { approved, minutes? } -> Request

Device endpoints (device token, not parent JWT):
POST /v1/devices/pair             { code, platform, model, osVersion, agentVersion } -> { deviceId, deviceToken, childId, policy }
POST /v1/devices/events           { events: Event[] } -> { accepted: number }
GET  /v1/devices/policy                            -> Policy
WS   /v1/devices/ws?token=...     server sends Command, device sends Event
WS   /v1/parents/ws?token=...     server pushes { kind: "alert"|"device_status"|"request", payload }
```
Alerts the backend must create automatically: any `tamper` event (critical), device offline > 30 min while not in a schedule (warning), new `app_installed` (info), `geofence` transition (info), `request` (info), blocked `adult` web visit (warning).

## v1.1 additions (adopted after first workstream reports; additive, v1 clients keep working)
- `Child.timeZone` (IANA, e.g. "America/New_York"). "Today" for budgets, bonus minutes and schedules is evaluated in this zone. Missing = UTC (current backend behaviour).
- `Request { id, childId, deviceId, kind, target?, minutes?, message?, status: "pending"|"approved"|"denied", answeredMinutes?, createdAt, answeredAt? }` (as implemented in backend).
- `POST /v1/alerts/:id/read` -> 204. Pair response also includes `childDisplayName`. `GET /health`.
- Cross-family access returns 404 (not 403).
- iOS: `AppRule.appId` may hold an opaque Apple token reference (`"ios-token:<localId>"`); actual ApplicationTokens live only on the child device.
- Planned (not yet implemented): device WebSocket auth via one-time ticket `POST /v1/devices/ws-ticket -> { ticket, expiresAt }` used as `?ticket=` instead of the long-lived token.

## v1.2: UAE launch market
- Default `Child.timeZone` = "Asia/Dubai". Locales: `en` and `ar` (full RTL) on every child-facing and parent-facing surface.
- Schedule presets: UAE school days Mon–Fri (weekend Sat–Sun), bedtime.
- Children's data hosted in a UAE cloud region; comply with Federal Decree-Law 26/2025 (Child Digital Safety) and PDPL. Verifiable parental consent for under-13s.
- Anti-bypass is the top product priority (Android Device Owner restrictions, Windows standard account + browser/DoH/VPN blocking).

## v1.3: integration fixes (Android/Windows personal-use build)
- `Policy.timeZone` (copied from Child.timeZone, default "Asia/Dubai") is included in every policy sent to devices; pair response adds `childTimeZone`.
- `Request` adds `eventId` (the id of the device `request` event that created it); `request_answer` command data adds `eventId`.
- Device removal: `DELETE /v1/devices/:id` (parent JWT, own family only). If the device is online the server first sends Command `release` (data {}) and the device must undo all restrictions (Android: clear user restrictions, stop always-on VPN, clearDeviceOwnerApp; Windows: restore DNS/browser policies, stop and uninstall service) and ack, then its token is revoked. If offline, the token is revoked and `release` is delivered on next connect via a one-time release ticket.
- Optional: `POST /v1/devices/push-token { provider: "fcm", token }` -> 204.

## v1.4: parent-app integration
- `AppRule { appId: "*", action: "block", requiresApproval: true }` means: any app not covered by another rule is blocked until the parent approves it (device sends `app_installed`/`request` with kind "unblock_app"; approval adds an explicit allow rule). Specific rules always win over "*".
- `Request.answeredMinutes` is the canonical name (backend currently returns `approvedMinutes`; backend will return `answeredMinutes`).
- `POST /v1/children` and `POST /v1/auth/register` accept `parentalConsent { given: true, method, version, at }`; backend stores it per child.
- Backend enables CORS for configured origins (env `CORS_ORIGINS`, comma-separated) so the web dashboard can be served separately.
