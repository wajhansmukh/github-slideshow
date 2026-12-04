# KinGuard — Product Requirements Document (MVP)

_Status: draft v0.1, 2026-12-04. Owner: Spec & Compliance. Binding technical contract: `product/CONTRACT.md` (this PRD never overrides it; where they differ, raise a change request)._

## 1. Product promise

Reliable, hard-to-bypass, **real-time** parental controls on Android, Amazon Fire tablets, iOS and Windows — honest about what each platform allows, and **always visible to the child**.

Non-negotiables (from CONTRACT principles): no stealth mode, no hidden icon, no keylogging, no message content on iOS, enforcement on device (works offline), versioned policies acknowledged by devices.

## 2. Personas

| Persona | Context | Goals | Frustrations today |
|---|---|---|---|
| **Maya, parent of Leo (7)** | Leo has a Fire HD tablet and uses the family Windows PC. Maya is not technical. | Allow-list of apps, bedtime lock, block adult content, simple 5-minute setup. | Fire Kids profiles vs third-party apps confusion; YouTube rabbit holes; setup needs "certificates" and multiple apps. |
| **Dan, parent of Ava (15)** | Ava has an iPhone and a school Windows laptop; Dan has Android. | Sleep schedule, limit social apps on school nights, know she arrived at school, get alerted on real risk, not see everything. | iOS features "vanish"; rules apply minutes late; teen bypasses with VPN or clock change; arguments when he over-monitors. |
| **Ava (15), the teen** | Wants autonomy, privacy with friends, fairness. | Know exactly what is monitored; be able to ask for more time or unblock a homework site; no surprise snooping. | Feels spied on; over-blocking breaks homework; no way to argue a rule. |

Secondary: co-parent (second parent account in the same family), school-age child 8–12 (between the two).

## 3. Problems to solve (ranked by research §4)

1. Bypasses (VPN, alternate browser, Safe Mode, factory reset, clock change, uninstall, second Windows account).
2. Late or unreliable rule application; sync bugs.
3. iOS feature gap presented dishonestly.
4. Battery/data drain (constant GPS, full-tunnel VPN).
5. Over-blocking without a fast appeal path.
6. Complex setup.
7. Billing and cancellation dark patterns.
8. Relationship damage from opaque monitoring.

## 4. Scope

### MVP (launch)
| # | Feature | Platforms |
|---|---|---|
| F1 | Account, family, children (birth year → age band), pairing by 8-char code | All |
| F2 | Instant pause / lock now / unlock | All |
| F3 | Daily screen-time budget + bonus minutes | All |
| F4 | Schedules (bedtime/school) `block_all` / `allow_list_only` | All |
| F5 | App rules: allow / block / limit / requires approval; new-install alert | All (iOS via FamilyControls tokens — see note) |
| F6 | Web filter: 12 fixed categories, allow/block domains, SafeSearch, YouTube Restricted, block VPN/proxy apps | Android, Fire, Windows full; iOS via ManagedSettings web domains/categories |
| F7 | Child requests: more time / unblock app / unblock site; parent answers in 1 tap | All |
| F8 | Location: on-demand locate, geofences enter/exit | Android, Fire (Wi-Fi tablets: coarse), iOS. Not Windows. |
| F9 | Tamper detection + alerts (uninstall attempt, permission revoked, VPN, clock change, Safe Mode, admin removed, agent stopped, offline > 30 min) | All, per platform capability |
| F10 | Activity: app usage, web domains (domain only), daily/weekly report, **per-platform "what we can and cannot see" panel** | All; iOS usage shown only in on-device report extension |
| F11 | Child transparency screen: "What your parent can see", current rules, change log | All |
| F12 | Billing: one plan, unlimited devices, one-click cancel, trial without auto-charge surprise | Parent app / web |

### Later (Phase 2+)
On-device AI risk alerts (Android/Windows, alerts only, no transcripts); router/DNS integration; macOS, Chromebook; school mode; age-based "graduation" presets; SOS button; driving reports; family chat; screenshots (Windows, opt-in, visible) — each needs a fresh DPIA.

### Explicitly out of scope (never)
Reading SMS/IM/social content on any platform in MVP; call recording; screen recording; keylogging; covert install; monitoring anyone 18+.

> Note on iOS app identity: FamilyControls returns opaque `ApplicationToken`s, not bundle IDs, to the parent selection UI. App rules for iOS are created on the child/parent device via `FamilyActivityPicker`; the server stores opaque tokens. Contract `AppRule.appId` for iOS must therefore hold an opaque token string. **Change request to raise with coordinator.**

## 5. User stories and acceptance criteria

Format: _As a … I want … so that …_ then **AC** (testable).

**F1 Pairing**
- As Maya I want to add Leo and pair his tablet in under 5 minutes.
  - AC1: From account creation to first policy applied ≤ 5 min median in usability tests (n ≥ 8).
  - AC2: Pairing code is 8 chars, single-use, expires in ≤ 10 min; 5 wrong attempts per IP/device → 15-min lockout.
  - AC3: Child profile requires birth year; if computed age ≥ 18, profile creation is refused with an explanation (see threat-model §anti-stalkerware).
  - AC4: Pairing shows a full-screen, child-readable disclosure on the child device that must be acknowledged before monitoring starts.

**F2 Instant lock**
- As Dan I want to pause all of Ava's devices at dinner.
  - AC1: Online device enforces lock ≤ 3 s p95 from parent tap (measured server-receive → device `policy_applied`/ack + on-device timestamp).
  - AC2: Offline device enforces `pausedUntil` locally when it occurs; on reconnect applies latest version.
  - AC3: Emergency calls (and on iOS, Phone/Messages per parent choice) remain available while locked.

**F3/F4 Budget and schedules**
- As Maya I want a 1 h daily limit and a 19:30–07:00 bedtime.
  - AC1: Budget counts foreground use across all of a child's devices, reconciled within 60 s when online; offline devices count locally and reconcile later (documented over-use tolerance ≤ 5 min).
  - AC2: Schedule boundaries use trusted time (server time sync + monotonic clock); manual clock change raises `tamper:clock_changed` and does not unlock.
  - AC3: Child sees remaining time and next schedule; warnings at 10 and 1 min.

**F5 Apps**
- As Maya I want new apps to require my approval.
  - AC1: Newly installed app is blocked until approved when `requiresApproval`; parent receives `app_installed` alert ≤ 10 s.
  - AC2: Per-app limit enforced to ±1 min.

**F6 Web**
- As Dan I want adult and gambling sites blocked on every browser, including in-app browsers.
  - AC1: Category block works in Chrome, Firefox, Edge, Samsung Internet, Silk (Fire) and one in-app browser in the teardown test set; pass rate ≥ 95% on the 200-domain test list.
  - AC2: DNS-over-HTTPS / Private DNS bypass is blocked or detected and alerted on Android/Windows.
  - AC3: Installing a VPN/proxy app is blocked when `blockVpnAndProxyApps`; active third-party VPN raises `tamper:vpn_detected`.
  - AC4: Only domains are stored server-side, never full URLs or query strings.

**F7 Requests**
- As Ava I want to ask to unblock a homework site.
  - AC1: Block page / shield has "Ask parent" with optional message; parent push ≤ 5 s; approval applies ≤ 3 s.
  - AC2: Child sees request status; denied requests show parent's optional reason.

**F8 Location**
- As Dan I want to know Ava arrived at school without tracking her all day.
  - AC1: Default = geofence events + on-demand locate only; continuous history is off by default and, when enabled, retained ≤ 7 days (see retention schedule).
  - AC2: Geofence alert latency ≤ 3 min p90 using OS geofencing APIs.
  - AC3: Child device shows a visible indicator when location is shared.

**F9 Tamper**
- AC1: Each tamper kind in the contract is detected in the teardown bypass suite on the platforms where it applies (matrix in `competitive-teardown-plan.md`); critical alert to parent ≤ 10 s when online, queued otherwise.
- AC2: Uninstall on Android requires parent PIN (Device Admin) or is impossible (Device Owner mode).

**F10/F11 Transparency**
- As Ava I want to see what my dad can see.
  - AC1: Child app has a "What's shared" screen listing data types actually collected on that device, last policy change, and who changed it.
  - AC2: Persistent notification/tray icon present whenever monitoring is active (Android/Fire required by Play policy; Windows tray; iOS app visible + Screen Time system indicator).

**F12 Billing**
- AC1: Cancel in ≤ 3 taps on web and app, no retention maze; confirmation email.
- AC2: Trial reminder 3 days before first charge.

## 6. Success metrics

| Metric | Target (beta → launch) | How measured |
|---|---|---|
| Rule-apply latency (online) | p95 < 3 s, p99 < 6 s | Server timestamp of PUT → device `policy_applied` (clock-offset corrected) |
| Bypass rate | ≤ 5% of scripted bypass tests succeed without a tamper alert; 0 silent bypasses for Safe Mode/uninstall/clock | Teardown suite each release + teen bypass bounty in beta |
| Battery impact | < 3% of battery per day attributable to KinGuard (location on, geofences on) | Method in teardown plan §5 |
| Data usage | < 20 MB/month/device excluding filter DNS | Device stats |
| Crash-free sessions | ≥ 99.5% (agents and parent app) | Crash reporting |
| Setup success | ≥ 90% of new families pair ≥ 1 device in first session | Funnel |
| Store rating | ≥ 4.5 iOS and ≥ 4.3 Google Play by month 3 post-launch (top competitors ~4.2 / ~3.5–4.0) | Store consoles |
| Teen fairness | ≥ 60% of teens in beta survey rate rules "fair" | In-app survey |
| Refund/chargeback rate | < 1% | Billing |

## 7. Competitor flaw → our fix

Sources: research doc §2/§4 (public reviews and published tests). Re-verify in the hands-on teardown.

| Competitor flaw (public reports) | Example | KinGuard fix |
|---|---|---|
| VPN/alt-browser bypass | Category-wide complaint | Local DNS filter + VPN/proxy app block + DoH/Private DNS detection; tamper alert |
| Safe Mode / factory reset escapes | Android apps generally | Device Owner provisioning option (QR) disables Safe Mode and factory reset; Device Admin fallback with alert |
| Clock change unlocks schedules | Category-wide | Trusted time (server sync + monotonic elapsed) |
| Second Windows account / admin child | Windows apps | Agent runs as SYSTEM service; installer forces child to standard account; new local account creation alerted and blocked via policy |
| Rules apply late / sync bugs | Qustodio, Norton reviews | On-device engine, versioned policy with ack shown to parent ("Applied on Ava's iPhone 2 s ago") |
| Random app blocks | Norton reviews | Deterministic rule engine, per-rule "why was this blocked" on child device; regression suite |
| Battery drain 10–15% | Qustodio reviews | OS geofencing/significant-change APIs; no full-tunnel VPN; budget < 3%/day |
| iOS features silently missing | Many | Per-platform capability panel at setup and in reports; no feature shown that cannot work |
| Over-blocking breaks homework | Canopy, VPN filters | Category filter + one-tap unblock request with ≤ 3 s approval |
| Billing/cancellation complaints | Bark Trustpilot | One price, unlimited devices, 3-tap cancel, trial reminder |
| Complex setup (certs, profiles, multiple apps) | Category-wide | One child app per platform, guided pairing, no root certificates installed |
| Teens feel spied on | Category-wide | Child transparency screen, change log, requests, no content reading |
| Kaspersky unavailable in US | Market | Non-issue for us but note: data residency (EU/US) offered |
