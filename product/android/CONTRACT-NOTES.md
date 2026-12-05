# Android / Fire agent: contract notes

Where `product/CONTRACT.md` (v1, v1.1, v1.2) is silent or ambiguous, this is what the Android agent
does. Items marked **NEEDS BACKEND** or **NEEDS DECISION** need someone outside this workstream.

## Policy evaluation (implemented in `core`, unit-tested)

1. **"Today" zone.** Budgets, bonus minutes, per-app limits and schedules use `Child.timeZone`
   (v1.1). The agent resolves it as `policy.timeZone` -> `childTimeZone` from the pair response ->
   **`Asia/Dubai`** (v1.2 default). It deliberately does *not* use the device's own zone, so
   changing the phone's time zone cannot move bedtime or reset the budget.
   - **NEEDS BACKEND:** the backend does not send `Child.timeZone` to devices yet. Proposed
     additive fields: `Policy.timeZone` and `childTimeZone` in `POST /v1/devices/pair`.
   - v1.1 says "missing = UTC" but v1.2 sets the default to Asia/Dubai. The agent follows v1.2.
   - The backend currently stores the bonus date in UTC (`bonus_date = now() at time zone 'utc'`).
     Between 00:00 and 04:00 Dubai time the server and the agent can disagree on which day a bonus
     belongs to. The server should compute it in `Child.timeZone`.
2. **Schedules:** `HH:MM` is local time in the child zone. A window belongs to the day it
   *starts* on, so `21:00-07:00` with `days:[5]` covers Friday 21:00 to Saturday 07:00. `end` is
   exclusive. `start == end` means 24 hours. `"24:00"` is accepted as an end time. Malformed
   times skip that schedule. DST is handled with wall-clock times.
3. **Precedence** (first match wins): always-allowed apps (KinGuard, dialer/emergency) -> local
   `lock_now` -> `paused` -> `block_all` schedule -> rule `block` -> `requiresApproval` ->
   `allow_list_only` schedule -> per-app limit -> rule `allow` (exempt from budget) -> daily budget.
4. `pausedUntil` on its own (with `paused:false`) has no effect. A `pausedUntil` that can't be
   parsed fails closed (the device stays paused).
5. `AppRule.platform`: rules for both `android` and `fire` apply on Android-family devices,
   because the package names are the same.
6. `action:"allow"` exempts the app from the daily budget and from `allow_list_only`, but **not**
   from `paused`, `lock_now` or `block_all`. `requiresApproval:true` blocks the app until an
   `unblock_app` approval arrives, whatever the `action`.
7. `bonusMinutesToday` counts only if `policy.updatedAt` falls on today's date in the child zone.
   Local `more_time` grants count only if they were issued after `policy.updatedAt`, so they are
   not counted twice once the server folds them into the policy.
8. No policy yet (fresh install) fails open, but a `lock_now` still applies.

## Commands and events

9. **Ack frame** on the device WebSocket: `{"commandId":"..."}` (matches the backend). Every
   command gets exactly one reply: `policy_applied` for `policy_update`, an ack for everything
   else, including unknown or malformed commands. Command ids are deduplicated.
10. `policy_update` with a version `<=` the applied one is not applied. The device answers with
    `policy_applied(currentVersion)`. A policy for a different `childId` is rejected and acked.
11. `unlock` while `policy.paused` is true overrides the pause **for that policy version only**.
    The server should also clear `paused` in the next policy.
12. **`request_answer` mapping.** The backend's `requestId` is its own UUID, not the id of the
    `request` Event the device sent. The agent matches by `requestId`, then by an optional
    `eventId`, then by "the only pending request". If none of these matches, it acks and relies on
    the follow-up `policy_update`, which the backend uses to fold approvals in anyway.
    **NEEDS BACKEND (small):** add `eventId` to the `request_answer` data. Pending requests expire
    after 24 hours.
13. An approved `more_time` with no minutes uses the requested minutes, or 15 if none were requested.
    `unblock_*` with no minutes lasts until the end of the day in the child zone.
14. **Events are uploaded through `POST /v1/devices/events`** (batched, from the offline queue).
    The WebSocket carries commands in and acks out. Any 2xx counts as delivered. A 4xx other than
    401/408/429 drops the batch, because the backend rejects a whole batch on a schema error.
15. `app_usage.minutes` is the **cumulative** total for `(appId, date)`. The queue keeps only the
    latest value, and the server should upsert. Dates are in the child zone.
16. `web_visit`: blocked lookups are reported at most once per domain per minute. Allowed lookups
    are reduced to the site (`i.ytimg.com` -> `ytimg.com`) and reported at most once per site per
    30 minutes. Only domains are sent, never URLs.
17. Tamper mapping: Safe Mode can't be observed directly, so it is reported *after the next
    normal boot* as `safe_mode` when the boot counter skipped (the device booted without the
    agent). VPN revoked or taken over -> `permission_revoked` (`vpn_filter_stopped`) or
    `vpn_detected`. Disabling the accessibility service or usage access -> `permission_revoked`
    with a `detail`. Deactivating device admin -> `uninstall_attempt`, then `admin_removed`.
    Clock jumps of more than 2 minutes, or a time behind the server -> `clock_changed`.
18. **Trusted time:** enforcement uses server-anchored monotonic time (the HTTP `Date` header and
    the WebSocket upgrade response), not the wall clock.
19. The device reports `platform:"fire"` on Amazon hardware, even for the gms build.

## Pairing, unpairing, push

20. **401, or WebSocket close 4001 (device revoked):** the agent stops enforcing, clears its
    state, **releases Device Owner**, and tells the child. The server is the source of truth.
    **NEEDS BACKEND:** there is no parent endpoint to remove a device yet (for example
    `DELETE /v1/children/:id/devices/:deviceId` setting `revoked_at`). Until it exists, a release
    build of the app can only be removed by revoking the device in the database (see README).
21. **Push token:** the contract has no endpoint for it. The `gms` build calls the proposed
    `POST /v1/devices/push-token {provider:"fcm", token}` only if Firebase is configured, and
    treats a 404 as "WebSocket only". FCM is **optional**. Personal installs use the WebSocket only.
22. The contract (v1.1) plans a one-time WebSocket ticket. The agent still uses `?token=` and
    the change is a single line in `AgentSocket.connect()`.
23. The provisioning QR can carry the pairing code in the admin extras as
    `kinguard.pairing_code`. It is pre-filled on the pairing screen.

## Open decisions

- **NEEDS DECISION: parent-only on-device actions.** There is no parent PIN in the contract.
  Unpairing and removing Device Owner on the device therefore depend on the server revoking the
  device (item 20) or on adb with a debug build.
- **NEEDS DECISION: self-update for release builds under Device Owner.** Unknown sources and adb
  are blocked, so a sideloaded release build can't be updated. A Device Owner can install its own
  updates silently with `PackageInstaller` from a backend URL; this is not implemented yet.
- Web categories: the lookup can be plugged in, but ships **empty**. Category blocking needs a
  domain-category feed (licensed list or backend download).
