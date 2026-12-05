# Backend notes on CONTRACT.md (gaps and decisions)

These are backend decisions where the contract is silent or ambiguous. Other workstreams: please read.

1. **`Request` shape is undefined in the contract.** Implemented as
   `Request { id, childId, deviceId, kind, target?, minutes?, message?, status: "pending"|"approved"|"denied", approvedMinutes?, createdAt, answeredAt? }`.
2. **Approving requests.** `more_time`: minutes = `body.minutes` ?? requested minutes (400 if neither) and is
   added to `bonusMinutesToday`. `unblock_app`: adds/replaces an `allow` AppRule `{appId: target, platform: <requesting device's platform>}`.
   `unblock_site`: adds the domain to `web.allowDomains` and removes it from `blockDomains`. Every approval creates a new
   policy version (pushed as `policy_update`), then `request_answer` is sent to the requesting device. Answering twice -> 409.
3. **`bonusMinutesToday` reset** uses the child-local date (`Child.timeZone`, v1.1). Resolved.
4. **Schedules for offline detection** are evaluated in the child's time zone (overnight windows supported). Resolved.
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
11. **Additions (non-breaking, now in contract v1.1):** `POST /v1/alerts/:id/read` (contract has no way to mark alerts read);
    `childDisplayName` in the pair response (for the child-facing disclosure screen); `GET /health`.
12. **Unauthorized access to another family's resources returns 404** (not 403) to avoid leaking existence.
13. **Status codes:** register/create child/pairing-code/pair return **201**; contract did not specify.
14. **WS auth** accepts `?token=` (per contract) or an `Authorization: Bearer` header. Tokens in query strings can end up
    in proxy logs; native agents should prefer the header.
15. **Push fallback (FCM/APNs) is not implemented** (v1.3 push tokens are stored only). Undelivered `request_answer` commands are re-sent on reconnect
    (24 h window); policy/lock state is re-synced on reconnect via the policy version.
16. **Not yet implemented / needs follow-up:** refresh tokens, multi-instance
    WebSocket fan-out (hub is in-memory; needs Redis/PG LISTEN-NOTIFY to scale out), data retention jobs.

## v1.1 – v1.4 decisions

17. **Time zones.** Existing children (pre-migration 002) get `Asia/Dubai` (v1.2 default), not UTC as v1.1's "missing = UTC"
    suggests. Validated against the runtime's IANA list (`Intl.supportedValuesOf`) plus `UTC`. Changing `timeZone` via
    `PATCH /v1/children/:id` creates a new policy version (since `Policy.timeZone` changes) and pushes it.
    `PATCH` accepts `displayName`, `birthYear`, `timeZone` (endpoint not named in the contract; added per coordinator).
18. **`answeredMinutes` vs `approvedMinutes`.** Both returned; `approvedMinutes` is deprecated and will be removed next release.
19. **Device removal (`DELETE /v1/devices/:id`).** Response is `200 { deviceId, released, releasePending }` (contract gave no
    body). If an online device does not ack within 10 s it is revoked anyway and the release is left pending.
    The "one-time release ticket" is server-side: a `device_releases` row bound to the device's old token hash, valid
    30 days. A revoked token is accepted only in release-only mode: WS sends `release` and ignores everything except the
    ack (ticket consumed on ack; socket closed 4001). HTTP-only agents get `410 { error: "device_removed", command }` from
    `GET /v1/devices/policy` (ticket consumed on delivery). All other device endpoints return 401 for a revoked token.
    Parents get a `device_status` push with `removed: true`.
20. **Push token** providers: `fcm` and `apns` (contract mentions only `fcm`).
21. **Rate limiting** is per IP, in memory (single instance): login 10/min, pair 20/min. Multi-instance needs a Redis store.
22. **Parental consent.** `POST /v1/auth/register` has no child, so its `parentalConsent` is stored on the parent and copied
    to each child created without its own consent. Consent is optional (v1 clients keep working); `given` must be `true`.
    *Needs product/compliance decision:* whether the backend should **require** consent for under-13 children (v1.2 / PDPL).
    Exposed as `Child.parentalConsent` (or `null`).
23. **`AppRule.appId "*"`** is only valid with `action: "block"`, at most one per platform; partial wildcards (`com.*`) are
    rejected. Precedence ("specific wins") is enforced on device; the backend just stores rules.
24. **CORS** is off unless `CORS_ORIGINS` is set; exact origin match (`*` allowed but not recommended), credentials not enabled
    (auth is a Bearer header).
