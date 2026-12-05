# Android / Fire agent: contract notes

Where `product/CONTRACT.md` (v1, v1.1, v1.2) is silent or ambiguous, this is what the Android agent
does. Items marked **NEEDS BACKEND** or **NEEDS DECISION** need someone outside this workstream.

## Policy evaluation (implemented in `core`, unit-tested)

1. **"Today" zone.** Budgets, bonus minutes, per-app limits and schedules use `Child.timeZone`
   (v1.1). The agent resolves it as `policy.timeZone` -> `childTimeZone` from the pair response ->
   **`Asia/Dubai`** (v1.2 default). It deliberately does *not* use the device's own zone, so
   changing the phone's time zone cannot move bedtime or reset the budget.
   - v1.3 sends `Policy.timeZone` and the pair response's `childTimeZone`; the agent reads both.
     The Asia/Dubai fallback only applies to pre-v1.3 servers.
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
12. **`request_answer` mapping (v1.3):** the agent matches on `eventId` (the id of its own
    `request` event), and on `requestId` only if a server reuses the event id. The earlier
    "only pending request" guess has been removed. Unmatched answers are acked and the follow-up
    `policy_update` carries the approval. Pending requests expire after 24 hours.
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

20. **`release` command (v1.3, `DELETE /v1/devices/:id`):** the agent acks first, then
    clears restrictions and always-on VPN, wipes state and the queue, stops the service, shows
    "monitoring removed", and finally calls `clearDeviceOwnerApp` (or `removeActiveAdmin`).
    Re-delivery only re-acks. A 401 or WebSocket close 4001 (token revoked) runs the same teardown.
21. **Push token:** `POST /v1/devices/push-token` is optional in v1.3. The `gms` build calls it
    only if Firebase is configured, and treats a 404 as "WebSocket only". FCM is **optional**. Personal installs use the WebSocket only.
22. The contract (v1.1) plans a one-time WebSocket ticket. The agent still uses `?token=` and
    the change is a single line in `AgentSocket.connect()`.
23. The provisioning QR can carry the pairing code in the admin extras as
    `kinguard.pairing_code`. It is pre-filled on the pairing screen.

## Open decisions

- **NEEDS DECISION: parent-only on-device actions.** There is no parent PIN in the contract.
  Removal works through the parent app (`release`, item 20). There is no offline, on-device
  override.
- **NEEDS DECISION: self-update for release builds under Device Owner.** Unknown sources and adb
  are blocked, so a sideloaded release build can't be updated. A Device Owner can install its own
  updates silently with `PackageInstaller` from a backend URL; this is not implemented yet.
- **Web categories:** built from UT1 lists (CC BY-SA 4.0) into a Bloom-filter asset with
  `tools/build_categories.py` (README 4a). UT1 has no `weapons` list, so that category never
  matches. Bloom false positives (about 0.1% per probe) can be overridden with `allowDomains`.

## v1.4 wildcard app rule

- `appId:"*"` is used only when no specific rule matches the app (specific rules always win, in
  any order). With `requiresApproval:true` the block reason is `NEEDS_APPROVAL`, and the overlay
  offers an `unblock_app` request. `requiresApproval` is now checked before `action:"block"` for
  every rule.
- Exempt from `"*"`: KinGuard, dialer/telecom/emergency, launchers, system UI, keyboards,
  Settings and Contacts. A specific rule on an exempt app still applies.
- Device Owner `setPackagesSuspended` covers specific rules only. Wildcard enforcement uses the
  overlay (suspending every non-approved app would risk suspending components the system needs).
