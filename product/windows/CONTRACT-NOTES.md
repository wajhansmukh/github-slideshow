# Windows agent — contract interpretation notes

Decisions taken where `product/CONTRACT.md` (v1 … v1.4) is silent or ambiguous. Checked against `product/backend/src` where possible.

## Implemented as specified
- v1.3 `Policy.timeZone` and pair `childTimeZone` are read; "today" (budget, bonus, schedules) is evaluated in that zone.
  Missing → configured default **Asia/Dubai** (v1.2) → UTC.
- v1.3 `request_answer.data.eventId` is the primary match key; `requestId` second.
- v1.3 `release`: acked, then DNS restored, browser/OS policies removed, tray autostart + SafeBoot keys removed,
  watchdog deleted, own service deleted, files removed by a detached helper; trays show "monitoring removed" and exit.
  The child account is left a standard user (parent's decision).
- v1.4 `AppRule { appId: "*" }`: applies to exes with no specific rule. Exempt: anything under `%WINDIR%`, inbox Store
  apps (`WindowsApps\Microsoft.Windows*`), the system-critical list (explorer, csrss, …) and KinGuard itself. Specific
  rules (including the allow rule the backend adds on approval) always win. First sighting of an unapproved exe sends
  `app_installed` (appId = exe name, appName = file description).
- Command acks are sent as exactly `{"commandId":"…"}` (matches backend `app.ts`, which treats a message with `commandId` and no `type` as an ack).

## Gaps / decisions
1. **Schedules overnight & edge cases.** `end <= start` = overnight window that belongs to the start day (Fri 22:00–07:00 blocks Fri night → Sat morning). `start == end` = full 24 h. `"24:00"` accepted as end. Malformed schedules are ignored.
2. **`bonusMinutesToday` "today".** Counts only if `policy.updatedAt` falls on the child-zone "today". (Backend resets `bonus_date` at UTC midnight — 04:00 in Dubai; backend should use Child.timeZone.)
3. **Approved more-time before the policy push.** The backend pushes `policy_update` (bonus folded in) *before* `request_answer`. The device grants the minutes immediately but treats a grant as superseded by any policy updated after the request was created, so time isn't double counted.
4. **`unlock` during a `block_all` schedule** lifts the windows active at that moment until they end; it does not override budget exhaustion (parent grants time instead).
5. **`app_usage.minutes` is cumulative per (appId, date)** in the child zone; queued duplicates are coalesced (same as Android). Backend/parent app should take the max per (device, appId, date), not sum.
6. **`heartbeat.batteryPct`** is required 0–100 by the backend schema; desktops without a battery report 100.
7. **`locate_now`** is acked with no `location` event (no reliable location on Windows desktops).
8. **Child account is admin** has no tamper kind; reported as `permission_revoked` with detail "child account '…' is a local administrator…". Browser-policy or adapter-DNS drift is also `permission_revoked` (with detail). Suggest adding `"admin_rights"` / `"policy_tampered"` kinds.
9. **Events sent over REST, not WS.** All events go through the persisted queue and `POST /v1/devices/events` (flushed immediately for tamper/request/policy_applied); the WebSocket carries commands and acks. Avoids double delivery bookkeeping.
10. **`POST /v1/devices/events` returns only a count**: sent events are dropped from the queue on HTTP success (a permanently invalid event must not wedge the queue).
11. **`web_visit`** = one event per domain per 10 min (per blocked/allowed state), A/AAAA queries only; DoH-endpoint blocks are not shown to the child.
12. **Device revoked (401)**: the agent keeps enforcing the last policy until an admin re-pairs or runs uninstall (a revoked token must not lift restrictions — the parent-authorised path is `release`).
13. **Loophole closing defaults** (unmanaged/portable browsers, VPN clients, browser extensions) are device-side config (`HKLM\SOFTWARE\KinGuard`), ON by default per v1.2; a parent `allow` AppRule overrides per app. `blockVpnAndProxyApps` additionally blocks the `proxy_vpn` web category.
14. **Lock action**: `lock_now`/paused lock immediately (contract < 3 s); schedules/budget give a configurable 60 s grace after the warning.
15. **Request ids**: our `request` events use fresh UUIDs; `target` for `unblock_app` is the exe name (e.g. `roblox.exe`), which is what the backend copies into the allow rule.
