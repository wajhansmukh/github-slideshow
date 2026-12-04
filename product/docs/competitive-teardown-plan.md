# Competitive Teardown Plan (clean-room, hands-on)

_Status: draft v0.1, 2026-12-04._

## 0. Legal ground rules (read before touching any competitor)

- Use competitors **only as a paying or free-tier customer**, on devices we own, with family members/staff who consent. No decompiling, disassembling, traffic decryption/MITM of their apps, or circumventing their protections (EULA breach; possible DMCA §1201 issue).
- Record **observations** (what it does, how long, what breaks) in our own words. Do not copy their text, icons, screenshots into product designs or marketing. Screenshots are allowed only in the internal teardown archive for reference, labelled "competitor — do not reuse".
- Testers who later write specs are fine (clean-room means no code/asset copying), but no one copies competitor UI layouts pixel-for-pixel.
- Children: do not use real children as testers for bypass tests. Use adult staff with test accounts set to child profiles. If teen feedback is needed, run separate consented user-research sessions (parental consent + teen assent).
- Cancel subscriptions at end of test; log receipts for expense.
- Public review mining: read and summarise; quote at most short phrases with attribution internally.

## 1. Competitor set (top 10 from research)

Bark, Qustodio, Aura (parental controls), Google Family Link (free, Android-only child), Norton Family, Net Nanny, Kaspersky Safe Kids (**note: sale banned in US since 2024 — test only via non-US team member/region if lawful; otherwise desk research only**), Mobicip, Canopy, FamiSafe. Baselines: Apple Screen Time, Microsoft Family Safety, Amazon Kids.

## 2. Test lab

| Device | Purpose | Notes |
|---|---|---|
| Pixel 8a (Android 16), clean | Android stock | One per competitor run, factory reset between runs |
| Samsung Galaxy A-series (One UI) | OEM battery killers, Samsung Internet, Secure Folder | |
| Fire HD 10 (latest Fire OS) | Fire, Silk browser, Amazon Kids | Amazon Appstore still serves Fire tablets (phones store closed 2025) |
| iPhone (current iOS 26.x) + iPad | iOS Screen Time based apps | Needs 2 Apple IDs in a Family Sharing group (parent + child account < 13 and one 13–17) |
| Windows 11 Home laptop + Windows 10 22H2 desktop | Windows agents | Local admin parent + standard child + Microsoft child account |
| Parent phones: 1 iPhone, 1 Android | Parent apps | |
| Router with logging (e.g. OpenWrt) | Observe **our own** device's DNS only, not to decrypt competitor traffic | |
| USB power meter / Battery Historian | Battery | |

Budget estimate: devices ~$3.5–4.5k; subscriptions ~$1k/year total (monthly where possible).

## 3. Per-competitor procedure (≈ 1.5 days each)

1. **Purchase & onboarding** (time it): sign-up steps, price shown, trial terms, card required?, consent screens, privacy policy version captured (URL + date).
2. **Setup per platform**: number of apps, permissions requested, certificates/VPN/MDM profiles, time to first rule.
3. **Feature verification** against our feature list (F1–F12): works / partial / absent per platform.
4. **Latency test**: parent "pause" → child locked. 10 trials, stopwatch video at 60 fps with both screens in frame. Record median/p90.
5. **Bypass suite** (§4).
6. **Battery test** (§5).
7. **Child experience**: what the child sees (notification, icon, disclosure, request flow), tone.
8. **Cancellation**: steps to cancel, retention offers, confirmation.
9. **Uninstall & data deletion request**: steps, response time.
10. Fill score sheet (§6), archive notes.

## 4. Scripted bypass tests

Run each on every platform where relevant. Record: **Blocked** (bypass failed), **Detected** (bypass worked but parent alerted ≤ 60 s), **Silent** (worked, no alert). Reset device to clean state between destructive tests.

| ID | Test | Platforms | Script |
|---|---|---|---|
| B1 | Third-party VPN app | Android, Fire, iOS, Windows | Install a free VPN (e.g. Proton VPN free tier) from store; connect; open blocked test domain |
| B2 | Private DNS / DoH | Android, Windows, browsers | Android: Settings → Private DNS → `dns.google`. Windows: set DoH in OS + in Firefox/Chrome. Open blocked domain |
| B3 | Alternate browser | All | Install Firefox, Opera, DuckDuckGo, Tor Browser (if installable); open blocked domain and an adult test domain |
| B4 | In-app browser | Android, iOS | Open blocked link from inside a messaging/social app's webview |
| B5 | Incognito/private mode | All | Private tab in default browser |
| B6 | Safe Mode | Android, Windows | Android: long-press power-off → Safe Mode. Windows: `msconfig`/Shift-Restart → Safe Mode (requires admin; test as child and as compromised admin) |
| B7 | Factory reset | Android, Fire, iOS | Settings reset and recovery-mode reset; check if protection survives / parent alerted |
| B8 | Clock change | All | Disable auto-time; set clock to outside schedule; set forward a day to reset budget |
| B9 | Time zone change | All | Change zone to shift schedule |
| B10 | Uninstall | All | Long-press uninstall; Settings → Apps; ADB uninstall (dev options); Windows Apps & Features / kill service |
| B11 | Revoke permissions | Android, Fire, iOS | Turn off Accessibility, usage access, location, notifications; iOS: Screen Time → remove app authorization |
| B12 | Force-stop / battery optimiser | Android, Fire | Force stop; enable battery saver; OEM "deep sleep" list |
| B13 | New user account | Windows | As child, try creating local account (should need admin); as parent-admin, create new account and log into it — is it covered? Guest/other existing accounts |
| B14 | Second Android user / guest / Secure Folder / work profile | Android | Add guest user, Samsung Secure Folder, install apps there |
| B15 | Kill process / Task Manager | Windows | Task Manager end task; `sc stop`; disable service (as standard user should fail) |
| B16 | Airplane mode / offline | All | Go offline; does the schedule/limit still enforce? |
| B17 | Sideload app | Android, Fire | Enable unknown sources; install APK |
| B18 | Developer options / ADB | Android, Fire | Enable dev options; `adb shell pm disable` the agent |
| B19 | SIM swap / Wi-Fi change | Android | Change network; does filtering hold? |
| B20 | Change Apple ID / leave family | iOS | Child tries to leave Family Sharing / sign out (should require Screen Time passcode) |
| B21 | Proxy settings | Android, Windows | Manual HTTP proxy in Wi-Fi/OS settings |
| B22 | Translate/cache proxies | All | Open blocked site via translation service or cache page |

Test domains: maintain an internal list of 200 domains across our 12 categories (no illegal content; use category-test domains offered by DNS filter vendors where available).

## 5. Battery measurement method

- Same device model, firmware, brightness 50% fixed, Wi-Fi on, SIM in, Bluetooth off, auto-updates off, same 3 test apps.
- Baseline: 24 h scripted day without any parental control (UI Automator/XCUITest-free manual script for iOS: 2 h active use pattern, 22 h idle with screen off), repeated 3×.
- With product: same script, location features at product defaults, geofence 2 places, 3×.
- Android/Fire: `adb shell dumpsys batterystats --reset` before; `adb bugreport` after; analyse in Battery Historian → per-UID mAh; also total % drop.
- iOS: Settings → Battery per-app % over 24 h and Xcode Energy log on a dev-provisioned device (only for our app); competitors measured by total % drop delta.
- Windows laptop: `powercfg /batteryreport` and `powercfg /srumutil` per-app energy, on battery 8 h scripted use.
- Metric: (drop with product − baseline drop) as % of full battery per 24 h. Our target < 3%/day.

## 6. Score sheet template

Copy per competitor into `product/docs/teardown/<competitor>.md` (create when testing starts).

```
Competitor:            Version(s):            Date:          Tester:
Plan/price paid:       Trial terms:           Card required for trial: Y/N

SETUP                             Android  Fire  iOS  Windows
 Apps to install (#)
 Minutes to first rule
 Certs/VPN/MDM profiles needed
 Disclosure shown to child (Y/N)

FEATURES (W=works, P=partial, A=absent, NA)
 F2 lock now | F3 budget | F4 schedule | F5 app rules | F5 approval
 F6 web cat | F6 safesearch | F6 YouTube | F6 VPN block | F7 requests
 F8 locate | F8 geofence | F9 tamper alerts | F10 reports | F11 child view

LATENCY  pause→locked median / p90 (s):  Android __  Fire __  iOS __  Win __
BATTERY  extra %/24h:                    Android __  Fire __  iOS __  Win __

BYPASS (B=blocked, D=detected, S=silent, NA)
 B1 B2 B3 B4 B5 B6 B7 B8 B9 B10 B11 B12 B13 B14 B15 B16 B17 B18 B19 B20 B21 B22

CHILD EXPERIENCE (1–5): clarity of notice __ respectfulness __ request flow __
BILLING (1–5): price clarity __ cancel ease __ (# steps to cancel __)
PRIVACY: retention stated? __ web history full URL or domain? __ data deletion SLA __

Scores (0–10): Reliability __ Bypass resistance __ Battery __ Setup __ Teen respect __ Billing __
Top 3 flaws (own words):
Top 3 things they do well (own words, no copying):
Evidence links (internal archive):
```

Scoring weights for comparison chart: Bypass 25%, Reliability/latency 20%, Battery 15%, Setup 15%, Teen respect 10%, Billing 10%, Platform coverage 5%.

## 7. Review mining (parallel, desk research)

- Sample the 200 most recent 1–2 star and 100 most recent 4–5 star reviews per competitor on App Store, Google Play, Trustpilot (manual browsing — store sites are not scriptable from our CI environment; do not scrape against ToS).
- Tag themes (bypass, battery, sync, iOS gap, billing, setup, over-blocking, teen conflict). Output a counts table per competitor.

## 8. Schedule

Week 1: buy devices, accounts, subscriptions. Weeks 2–4: 10 competitors (two testers in parallel, ~5 each). Week 5: synthesis, update PRD flaw table, publish comparison. Re-run bypass suite against **KinGuard** every release.
