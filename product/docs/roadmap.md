# KinGuard Roadmap (9 months, Dec 2026 – Aug 2027)

_Draft v0.1, 2026-12-04. Weeks counted from W1 = week of 7 Dec 2026. Holiday weeks (late Dec) assumed at half capacity._

## Critical path (start first)

```
Company formation (W1–W2) → D-U-N-S number (≈1–2 wks, sometimes up to 30 days [VERIFY]) → Apple Developer Program org enrolment (days–2 wks)
   → Family Controls (Distribution) request (submit same day; days to >1 month, unpredictable) → iOS TestFlight → App Store
Company → Google Play org account (D-U-N-S, identity verification) → closed testing → Accessibility/VPN/background-location/monitoring declarations (review can take weeks)
Company → EV code-signing cert (company validation, hardware token/HSM; 1–3 wks [VERIFY]) → Windows signed builds; Partner Center (needs EV) if a WFP kernel driver is ever needed
Company → Amazon developer account → Fire tablet submission
Lawyer engagement (W1) → COPPA VPC design + privacy policy + DPIA sign-off (before beta)
```
Development of the iOS app proceeds with the development entitlement while distribution approval is pending; the risk is that TestFlight/beta is blocked until approval.

## Milestones

| # | Milestone | Weeks | Exit criteria | Dependencies |
|---|---|---|---|---|
| M0 | **Discovery & setup** | W1–W5 | Company + accounts in progress; Apple request **submitted**; competitor teardown done (`competitive-teardown-plan.md`); 12 parent + 8 teen interviews; PRD v1 frozen; counsel engaged; DPIA v0 | Human-only tasks below |
| M1 | **Foundations** | W3–W12 | Backend auth/policy/events/WS per CONTRACT; parent app skeleton (iOS/Android/web); Android agent prototype enforcing lock + app block + schedules offline; latency harness showing p95 < 3 s in lab | M0 contract freeze |
| M2 | **Android + Fire MVP** | W10–W22 | F1–F12 on Android (gms) and Fire; DNS VPN filter; Device Admin + optional Device Owner; tamper events; bypass suite ≥ 90% blocked/detected; battery < 3%/day; Play declarations filed (W18); Amazon submission (W21) | Play org account; VpnService/Accessibility review |
| M3 | **iOS MVP** | W8–W24 (parallel) | FamilyControls auth, shields, schedules, limits, pause via push, report extension, location, requests; TestFlight internal | **Entitlement approval** (blocker for external TestFlight) |
| M4 | **Windows MVP** | W10–W26 (parallel) | SYSTEM service + tray; per-session enforcement; DNS/WFP user-mode filter; standard-account enforcement; Safe Mode/new account/clock tamper; EV-signed MSI | EV cert; SmartScreen reputation build-up **[VERIFY whether EV still grants instant reputation — Microsoft changed this in 2024; consider Microsoft Artifact/Trusted Signing]** |
| M5 | **Compliance gate** | W20–W26 | Counsel-reviewed privacy policy, child notices, VPC live, retention jobs, DPIA signed, threat-model mitigations T-S1…T-A10 done, external pen test fixed (high/critical) | Lawyer; pen-test vendor |
| M6 | **Closed beta** | W27–W32 | 100–300 families across 4 platforms; teen bypass bounty (with parental consent); metrics: latency, bypass, battery, crash-free, setup success | M2–M5 |
| M7 | **Public launch** | W33–W38 (Aug 2027) | Store approvals on all 4 platforms; ratings plan (in-app prompt after positive moments only); support playbooks; status page | Store reviews |
| Later | Phase 2 | after launch | On-device AI alerts (new DPIA + "significant change" consent in TX etc.), macOS/Chromebook, router, school mode | |

Regulatory dates inside the window to design for: Vermont AADC and California AB 1043 age signals (1 Jan 2027), Alabama app-store law (1 Jan 2027), CCPA ADMT (1 Jan 2027), Utah app-store obligations (6 May 2027), Louisiana (1 Jul 2027) — see `compliance/us-state-laws.md` **[VERIFY]**.

## Team (indicative, from research doc)

| Role | FTE | Starts |
|---|---|---|
| Product manager (also owns compliance tracker) | 1 | W1 |
| Product designer (parent + child UX, notices) | 1 | W1 |
| Backend engineers | 2 | W3 |
| Android/Fire engineers (Kotlin) | 2 | W3 |
| iOS engineer (Swift, Screen Time API) | 1–2 | W5 |
| Windows engineers (C#/.NET, networking) | 1–2 | W6 |
| QA / automation (owns bypass + battery suites) | 1 | W8 |
| Security lead (part-time) + external pen test | 0.3 | W1 |
| Privacy counsel (US + UK/EU, external) | part-time | W1 |
| Support lead | 1 | W26 |

## Key risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Apple entitlement delayed/rejected | iOS beta blocked | Submit day 1 of org account; precise use description; DTS code-level request after 2 weeks; launch Android/Fire/Windows first if needed |
| Google rejects Accessibility/VPN use or flags as stalkerware | Android core features | Accessibility optional (UsageStats + VPN cover core); declarations + videos ready; strictly visible design; Device Owner path |
| Bypass rate too high | Ratings, churn | Bypass suite every build; Device Owner; teen bounty |
| Legal change (state laws, COPPA interpretation) | Rework | Counsel check monthly; age-signal integration built generically |
| Abuse/stalkerware incident | Reputational, store removal | Anti-stalkerware release blockers; abuse review queue |
| Fire OS platform shift (to standard Android) | Rework/second listing | Keep `fire` flavor thin; monitor Amazon announcements |

## HUMAN-ONLY tasks (cannot be done by agents)

**Start this week (W1)**
1. **Form the company** (choose jurisdiction; founders' agreement; registered address; bank account).
2. **Request D-U-N-S number** (needed by Apple and Google org accounts).
3. **Engage privacy counsel** (US COPPA/state + UK/EU) and agree scope: VPC method, privacy policy, DPIA, ToS, store declarations.
4. **Register domain + business email** (support@, privacy@, developer account emails), password manager, hardware security keys for founders.
5. **Order test devices** (list in `competitive-teardown-plan.md` §2).
6. **Book user interviews** (12 parents, 8 teens with parental consent; incentives; consent forms).

**As soon as the company exists (W2–W4)**
7. **Apple Developer Program (organisation)** enrolment → **submit Family Controls (Distribution) request the same day** (text in `compliance/apple-family-controls.md`).
8. **Google Play Console organisation account** + identity verification; payments profile.
9. **Amazon Developer account** (Fire tablets).
10. **EV code-signing certificate** (CA validation of company, hardware token/HSM) and/or Microsoft Artifact/Trusted Signing account **[VERIFY availability]**; Microsoft Partner Center account if a driver is planned.
11. **Buy competitor subscriptions** (10 apps; corporate card; track renewals and cancel).
12. Trademark search/filing for the final name (KinGuard is a placeholder); app-store name reservation.
13. Cyber/professional liability insurance quote.

**Before beta**
14. Lawyer sign-off on privacy policy, child notices, VPC flow, DPIA, ToS, store declarations.
15. Appoint DPO (if required) and EU/UK Art. 27 representatives.
16. Sign DPAs with processors (cloud, push, email, payments, crash reporting, ID verification).
17. Contract external pen-test vendor; set up bug-bounty terms (teen participants need parental consent).
18. Recruit beta families; payment/merchant setup; tax registration (VAT/sales tax).
