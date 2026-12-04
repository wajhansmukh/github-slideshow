# Amazon Appstore / Fire tablets — notes

_Draft. Verify against Amazon Developer docs at submission. Not legal advice._

## Platform status (Dec 2026)
- **Amazon Appstore for Android phones/non-Amazon devices is discontinued** (no new submissions/updates for Android mobile); **Fire Tablet and Fire TV stores remain open**. Source: https://developer.amazon.com/docs/app-submission/release-notes.html ; https://www.aftvnews.com/amazon-is-shutting-down-its-appstore-for-android-devices/
- Fire TV is moving to **Vega OS** (Linux-based, no Android apps). Out of scope for KinGuard.
- **Reports (unconfirmed by Amazon) that future Fire tablets move to standard Android** (possibly with Google Play). Watch: may simplify (use `gms` flavor) or force a second listing. **[VERIFY quarterly]**
- Amazon asked developers to report significant app changes via Developer Console (release note, Jul 2026).

## Build/feature implications (`fire` flavor)
- No Google Play Services: push via **Amazon Device Messaging (ADM)** or our own WebSocket (contract: WebSocket primary); maps via OpenStreetMap/MapLibre; no Play Integrity → own attestation heuristics.
- Fire tablets are often **Wi-Fi only** → location is coarse (Wi-Fi based); set parent expectations in capability panel.
- **Amazon Kids / Kids+ profiles**: third-party apps must be explicitly added to a child profile by the parent; Accessibility/VPN behaviour inside Kids profiles must be tested. Recommended setup: child uses a standard (non-Kids) profile with KinGuard, or KinGuard alongside Amazon Kids — document both. **[VERIFY in teardown]**
- Silk browser must be covered by the DNS filter (B3 test).
- Device Owner QR provisioning may not be available on Fire OS **[VERIFY]**; rely on Device Admin + tamper alerts.

## Policy checklist
| Item | Action |
|---|---|
| Content policy — apps that collect personal data must have a privacy policy and disclose collection | Link `privacy-policy-draft.md` |
| Apps for children / COPPA | Amazon requires COPPA compliance for apps directed at children; declare accurately in "Target audience"/"Children" questionnaire **[VERIFY current form]** |
| Monitoring/spyware | Amazon prohibits apps that collect data without user knowledge; our always-visible design + disclosure text from Play listing reused |
| Accessibility and VPN permissions | No Play-style declaration forms, but reviewers test; include reviewer notes and demo accounts |
| Testing | Amazon Live App Testing; test on at least 2 Fire tablet generations |
| Payments | If selling subscriptions inside the Fire app, Amazon In-App Purchasing is required for digital goods **[VERIFY]**; alternative: child agent free, subscription sold in parent app/web |

## Reviewer notes (draft)
> KinGuard Child is a parental control app installed by a parent on their child's Fire tablet. It is always visible (persistent notification + icon). Test: sign into the parent web dashboard with the demo account, create a pairing code, enter it in the tablet app, accept the disclosure screens, then press Pause in the dashboard; the tablet locks within seconds. Accessibility is used only to detect the foreground app/browser domain for enforcement; the local VPN filters DNS only.
