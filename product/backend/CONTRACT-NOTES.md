# Backend notes on CONTRACT.md (gaps and decisions)

These are backend decisions where the contract is silent or ambiguous. Other workstreams: please read.

1. **`Request` shape is undefined in the contract.** Implemented as
   `Request { id, childId, deviceId, kind, target?, minutes?, message?, status: "pending"|"approved"|"denied", approvedMinutes?, createdAt, answeredAt? }`.
2. **Approving requests.** `more_time`: minutes = `body.minutes` ?? requested minutes (400 if neither) and is
   added to `bonusMinutesToday`. `unblock_app`: adds/replaces an `allow` AppRule `{appId: target, platform: <requesting device's platform>}`.
   `unblock_site`: adds the domain to `web.allowDomains` and removes it from `blockDomains`. Every approval creates a new
   policy version (pushed as `policy_update`), then `request_answer` is sent to the requesting device. Answering twice -> 409.
3. **`bonusMinutesToday` reset.** "Today" is the **UTC** date: the bonus reads as 0 once the UTC date changes.
   The contract has no child/family time zone. *Recommend adding `timeZone` (IANA) to Child or Family.*
4. **Schedules for offline detection** are evaluated in **UTC** for the same reason (overnight windows supported).
5. **Lock/unlock** send `lock_now`/`unlock` and **also** set `paused`/`pausedUntil` in a new policy version, so a lock
   survives offline/reboot. Devices therefore receive both a `lock_now` and a `policy_update`.
6. **`PUT /policy` semantics:** full replacement. `childId`, `version`, `updatedAt` are ignored if sent; omitted
   collections default to empty (`web` defaults to safeSearch on). `bonusMinutesToday`, if omitted, keeps the current value.
7. **Device `online`** = has a live device WebSocket, or `lastSeenAt` within 2 minutes (for HTTP-only agents).
8. **Event batches:** invalid events are skipped (not the whole batch). Response is `{ accepted, rejected: [{index, error}] }`
   (`rejected` is an addition). Event `id` is the idempotency key; duplicates count as accepted but have no side effects.
   `deviceId` inside an event is ignored; the authenticated device is used. `web_visit.domain` must be a bare domain
   (URLs/paths are rejected) to enforce the privacy principle.
9. **Tamper state:** `uninstall_attempt|permission_revoked|safe_mode|admin_removed|agent_stopped` -> `compromised`;
   `vpn_detected|clock_changed` -> `warning` (never downgraded automatically). All tamper events raise a critical alert.
10. **Alert `type` values:** `tamper`, `device_offline`, `app_installed`, `geofence`, `request`, `web_blocked_adult`.
11. **Additions (non-breaking):** `POST /v1/alerts/:id/read` (contract has no way to mark alerts read);
    `childDisplayName` in the pair response (for the child-facing disclosure screen); `GET /health`.
12. **Unauthorized access to another family's resources returns 404** (not 403) to avoid leaking existence.
13. **Status codes:** register/create child/pairing-code/pair return **201**; contract did not specify.
14. **WS auth** accepts `?token=` (per contract) or an `Authorization: Bearer` header. Tokens in query strings can end up
    in proxy logs; native agents should prefer the header.
15. **Push fallback (FCM/APNs) is not implemented.** Undelivered `request_answer` commands are re-sent on reconnect
    (24 h window); policy/lock state is re-synced on reconnect via the policy version.
16. **Not yet implemented / needs follow-up:** rate limiting on login and pairing (8-char code from a 32-symbol alphabet
    = 2^40 space, 15-min TTL), device revocation endpoint (schema has `revoked_at`), refresh tokens, multi-instance
    WebSocket fan-out (hub is in-memory; needs Redis/PG LISTEN-NOTIFY to scale out), data retention jobs.
