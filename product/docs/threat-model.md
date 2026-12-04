# KinGuard Threat Model (STRIDE)

_Draft v0.1, 2026-12-04. Scope: CONTRACT.md architecture. Review with security lead before Phase 1 ends and before beta; feed IDs into DPIA._

## 1. System and trust boundaries

```
[Parent app / web] --TLS, JWT--> [API + WS gateway] --> [Postgres, Redis, object store, queue]
                                        |                     ^
                                  push (APNs/FCM/ADM)         | admin console (staff)
                                        v
[Child agent: Android/Fire | iOS app+extensions | Windows SYSTEM service + tray]
   --TLS, device token--> [API /v1/devices/*, WS /v1/devices/ws]
```
Boundaries: B1 internet ↔ API; B2 API ↔ data stores; B3 child device OS ↔ agent (child is a semi-adversary with physical access); B4 staff ↔ production; B5 third-party processors.

## 2. Actors
- **A1 Child/teen** trying to bypass (motivated, physical access, low-to-medium skill, uses online guides).
- **A2 Abuser** using KinGuard against an adult partner/relative (stalkerware) — highest-harm misuse.
- **A3 External attacker** (credential stuffing, API abuse, breach for location data).
- **A4 Malicious/compromised co-parent** (e.g. separated parents dispute).
- **A5 Insider** (staff with prod access).
- **A6 Rogue app on child device** stealing tokens.

## 3. STRIDE table

| ID | STRIDE | Threat | Mitigations | Residual |
|---|---|---|---|---|
| **T-S1** | Spoofing | **Stolen parent account** (phishing, credential stuffing) → attacker sees child location, locks devices | Passkeys or TOTP MFA (required for location features); breached-password check; rate limits + bot detection on `/auth/*`; new-login alerts to all family parents; step-up re-auth for: viewing location, adding device/child, exporting data, changing email, disabling MFA; session list with remote sign-out; short-lived JWT (15 min) + rotating refresh tokens | Med |
| T-S2 | Spoofing | **Device token theft** (A6 malware, backup extraction, Windows file copy) → impersonate device, inject fake events, read policy | Tokens bound to a device key pair in Android Keystore/StrongBox, iOS Secure Enclave/Keychain (ThisDeviceOnly), Windows TPM/DPAPI machine scope; requests signed (or mTLS) with that key; token not in backups; rotation every 30 days; server revokes on unpair or anomaly (two IPs/geos simultaneously); per-device rate limits | Low |
| T-S3 | Spoofing | **Pairing code brute force / interception** → attacker pairs their device into a family, or child pairs a decoy device | 8 chars from 32-char alphabet (~40 bits), single use, 10-min expiry, per-IP + per-family attempt limits; parent must confirm new device ("Ava's Pixel 8 wants to join — Approve?"); alert on every pairing | Low |
| T-S4 | Spoofing | Child spoofs location (mock location apps) | Detect mock providers (`isMock`), developer options; flag accuracy anomalies; tamper warning | Med (accept) |
| **T-T1** | Tampering | Child modifies local policy store / clock / agent | Policy signed by server (Ed25519), verified on device; stored in app-private encrypted storage; trusted time (server time + monotonic); Windows service ACLs deny standard users; Android Device Admin/Owner; tamper events per CONTRACT | Med |
| T-T2 | Tampering | Bypass via VPN, DoH, alternate browser, Safe Mode, factory reset, new Windows user | See teardown suite B1–B22; Device Owner option disables Safe Mode/reset; Windows: SYSTEM service applies to all child sessions; alert on new local account; DNS filter + VPN-app block | Med |
| T-T3 | Tampering | API parameter tampering / IDOR (parent of family X reads family Y) | Every query scoped by `familyId` from JWT; authz middleware + tests for every route; UUIDs not guessable but never relied on; automated authz test suite; pen test | Low |
| T-T4 | Tampering | Malicious update / supply chain | Signed builds (EV code signing on Windows, Play App Signing, Apple signing); SBOM, dependency pinning, CI provenance; reproducible release pipeline; 2-person release approval | Low |
| **T-R1** | Repudiation | Parent denies having changed a rule / co-parent disputes | Immutable audit log (who, what, when, from which session) retained 1 year; change log visible to child (30 days) and co-parents | Low |
| T-R2 | Repudiation | Child claims "I didn't uninstall" | Tamper events signed by device key with timestamps | Low |
| **T-I1** | Info disclosure | **Data breach** of location/activity data | Minimise (domains only, location off by default, 24 h/7 d retention); encryption at rest + field-level envelope encryption for location with per-family data keys in KMS; TLS 1.2+ with HSTS; no child data in logs/analytics; network segmentation; secrets in vault; DB access only via bastion with MFA, logged; quarterly access review; breach runbook (72 h GDPR, state laws) | Med |
| T-I2 | Info disclosure | Insider (A5) browsing family data | Least privilege; production data access requires ticket + just-in-time approval; all access logged and reviewed; support tools show minimal data, never location | Low |
| T-I3 | Info disclosure | Push notification content leaks on lock screen of parent phone | Push payload carries no sensitive data ("New alert for Ava"); details fetched in-app after auth | Low |
| T-I4 | Info disclosure | WebSocket token in URL query (`?token=`) captured in logs/proxies | Short-lived one-time WS ticket obtained via authenticated POST, exchanged on connect; strip query strings from access logs. **Contract note: raise change request to use a ticket instead of long-lived token in URL.** | Low after fix |
| T-I5 | Info disclosure | Child data from teen exposed to parent beyond expectations (domain names revealing health/sexuality) | Domains only; sensitive-category domains (health, LGBTQ+ support, helplines) aggregated as "Health & support site" in reports for 13–17 by default **[product decision]**; helplines never blocked | Med |
| **T-D1** | DoS | API/WS flood; device reconnect storms after outage | Rate limits, autoscaling, jittered exponential reconnect, CDN/WAF | Low |
| T-D2 | DoS | Server outage → protections lost? | On-device enforcement continues offline with last signed policy (CONTRACT principle) | Low |
| T-D3 | DoS | Malicious parent locks child out of emergency calls | Emergency calls always allowed; iOS: Phone always allowed **[confirm ManagedSettings behaviour]** | Low |
| **T-E1** | EoP | Child gains admin on Windows / root on Android to disable agent | Installer requires child account be standard; detect admin group membership change → `admin_removed`/critical; Android: root/Play Integrity checks (gms flavor), warning not hard-fail | Med |
| T-E2 | EoP | Co-parent (A4) removes other parent or hides activity | Removing a parent requires their confirmation or 7-day notice; both parents see audit log; custody disputes → support policy | Med |
| T-E3 | EoP | Staff admin console compromise | SSO + hardware keys, IP allow-list, separate admin plane | Low |

## 4. Abuse against adults / partners (anti-stalkerware) — A2

Goal: KinGuard must be useless as covert spyware and hard to use against any adult. Aligns with Google Play monitoring-app policy (no tracking of adults even with consent), Coalition Against Stalkerware detection criteria, and UK Code std 11.

| ID | Safeguard | Implementation |
|---|---|---|
| T-A1 | **Always-visible on device** | Persistent notification (Android/Fire, required by Play), tray icon (Windows, cannot be disabled by policy), visible app icon (no icon hiding API used), periodic reminder every 7 days on the child device: "KinGuard is still active. See what's shared." |
| T-A2 | **Age checks on child profiles** | Birth year required; age ≥ 18 → profile rejected. Device-side: if Apple Declared Age Range / Play Age Signals report 18+ for the device user, pairing refused and parent told why. Windows: if the monitored Windows account is a Microsoft account flagged adult in Microsoft Family **[VERIFY feasibility]**, warn. |
| T-A3 | **Automatic end at 18** | Monitoring stops at 18 (computed from birth year; parent can enter exact birthday to delay to the true date); child notified; data deleted ≤ 30 days |
| T-A4 | **On-device consent ceremony** | Pairing requires the person holding the device to read the disclosure and tap "I understand" on the device itself; for 13–17, a second screen summarising data types; cannot be skipped remotely |
| T-A5 | **No covert features ever** | No hide-icon, no notification suppression, no message/keystroke/screen capture, no call recording, no "stealth" install path, no MDM silent install. Code review checklist item. |
| T-A6 | **Detectability** | Declare `isMonitoringTool=child_monitoring` so Play Protect flags us; publish our package names/signing certs to anti-stalkerware researchers (e.g. Coalition Against Stalkerware) so AV tools can identify KinGuard; public "Am I being monitored by KinGuard? How to check and remove" help page |
| T-A7 | **Easy exit for adults** | If someone believes they are an adult being monitored: in-app "I'm 18 or older" button on the child device → immediately notifies parent account, suspends data upload, and opens a support case; Settings → uninstall instructions always reachable (Device Admin deactivation prompts for parent PIN but the help page explains factory reset as a last resort). **[Design trade-off vs teen bypass — review with counsel; mitigation: the button triggers human review rather than silent removal, but data upload pauses immediately]** |
| T-A8 | **Marketing & ToS** | No "spy on spouse/partner" positioning or SEO keywords; ToS bans monitoring adults; account termination + law-enforcement cooperation on abuse |
| T-A9 | **Abuse signals** | Flag families where: child birth year changed upward to under 18 after rejection, many devices paired with different names, child profile named like an adult partner, pairing of devices with adult-age signals; manual review queue |
| T-A10 | **Location restraint** | Location off by default; on-demand locate shows a notification on the child device each time ("Your parent checked this device's location") |

## 5. Security requirements derived (for backend/agent teams)

1. MFA (passkey/TOTP) and step-up auth for sensitive actions (T-S1).
2. Device key pair + signed requests; tokens never in backups (T-S2).
3. Parent confirmation for new device pairing (T-S3).
4. Server-signed policies verified on device; trusted time (T-T1).
5. Family-scoped authz on every route, with tests (T-T3).
6. Field-level encryption for location; retention jobs (T-I1).
7. WS one-time tickets instead of long-lived token in URL (T-I4) — contract change request.
8. Immutable audit log, child-visible change log (T-R1).
9. Anti-stalkerware controls T-A1…T-A10 are **release blockers**.
10. External pen test before beta; bug bounty (incl. teen bypass bounty with parental consent) at beta.
