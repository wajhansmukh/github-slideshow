# Apple — Family Controls (Distribution) entitlement + App Review notes

_Draft. Apple's request form questions change; adapt text to the live form. Not legal advice._

## Facts and lead time
- The `com.apple.developer.family-controls` entitlement works in development without approval, but **distribution (TestFlight/App Store) requires Apple's approval** via the Family Controls (Distribution) request form (Account → request capability) — URL as of 2025: https://developer.apple.com/contact/request/family-controls-distribution **[VERIFY]**.
- Review time is **unpublished**; 2026 developer-forum reports range from days to more than a month, some with no response. Sources: https://developer.apple.com/forums/thread/809190 , https://developer.apple.com/forums/thread/827181 , https://developer.apple.com/forums/thread/818553 . Apple DTS suggested filing a code-level support request with Team ID + bundle IDs if no response.
- A forum reply suggests approval is now **team-scoped** (not per bundle ID); still list every bundle ID (app + `ShieldConfiguration`, `ShieldAction`, `DeviceActivityMonitor`, `DeviceActivityReport` extensions) **[VERIFY]**.
- **Prerequisite**: Apple Developer Program **organisation** membership (needs legal entity + D-U-N-S number). → Company formation and D-U-N-S are on the critical path; submit the request the day the account is active.

## Bundle IDs (proposed — confirm with iOS team)
- `com.kinguard.child` (child app)
- `com.kinguard.child.monitor` (DeviceActivityMonitor extension)
- `com.kinguard.child.shield` (ShieldConfiguration extension)
- `com.kinguard.child.shieldaction` (ShieldAction extension)
- `com.kinguard.child.report` (DeviceActivityReport extension)
- `com.kinguard.parent` (parent app — likely does not need the entitlement unless it uses FamilyActivityPicker on the parent device **[VERIFY architecture]**)

## Draft entitlement request text

**App name:** KinGuard (working name)

**Describe your app and how it will use Family Controls:**
> KinGuard is a parental control service for families with children under 18, available on iOS, Android, Amazon Fire tablets and Windows. On iOS, a parent installs the KinGuard child app on their child's iPhone or iPad, which must be part of the parent's Family Sharing group. The app requests authorization with `AuthorizationCenter.requestAuthorization(for: .child)`, so a parent or guardian in Family Sharing must approve.
>
> We use **FamilyControls** for authorization and `FamilyActivityPicker` so the parent selects apps, categories and web domains to manage; **ManagedSettings** to shield selected apps/categories/web domains, enforce bedtime and school schedules, apply an instant "pause" from the parent, and prevent removal of the app while authorized; and **DeviceActivity** to enforce daily screen-time budgets and per-app limits through schedules and thresholds, and a **DeviceActivityReport** extension to show usage summaries on the device.
>
> We do not attempt to read messages, browsing content, or any other app's content, and we do not extract the opaque application tokens' identities or DeviceActivity report data off the device. The child can always see the app and a screen explaining what their parent can see. Settings sync from the parent's KinGuard app through our server; enforcement happens on the device through ManagedSettings so it works offline.

**Who are the users?**
> Parents/guardians (account holders, 18+) and their children under 18 in the same Family Sharing group.

**Data and privacy:**
> We collect the minimum data needed: device model/OS version, policy acknowledgment, whether protections are active, and location only when the parent enables location features (with iOS location permission and visible indication). We do not sell or share data, use no advertising SDKs, and comply with COPPA, GDPR/UK GDPR and the UK Age Appropriate Design Code. Privacy policy: <URL>.

**Extensions requiring the entitlement:** list bundle IDs above.

## App Review notes (draft, App Store Connect "Notes")
> KinGuard is a parental control app built on Apple's Screen Time API (FamilyControls, ManagedSettings, DeviceActivity), approved for the Family Controls (Distribution) entitlement on <date>, Team ID <id>.
>
> **To test:** 1) Sign in to the parent app on device A with demo account `review@…` / `…`. 2) On device B (signed into a child Apple ID in the same Family Sharing group), open KinGuard Child, tap "Connect", enter the pairing code shown in the parent app, and approve Screen Time authorization with the parent's Apple ID. 3) In the parent app, tap Pause — device B shows the shield within ~3 seconds. 4) Choose apps to block via the Apple app picker; set a 15-minute limit.
>
> **Privacy:** no message, browsing-content or keystroke access; usage reports are rendered only on-device by the DeviceActivityReport extension. Location is optional, requested only when the parent enables Places, with a visible explanation to the child. We do not use VPN or MDM profiles on iOS. Demo Family Sharing accounts available on request; video walkthrough: <URL>.

## App Review Guidelines to self-check **[VERIFY current text]**
- 5.1.1 / 5.1.2 data collection, consent, minimisation; account deletion in-app (5.1.1(v)).
- 5.4 (VPN) and 5.5 (MDM): **not used in MVP** — avoids extra scrutiny (2019 rules allow parental-control use under strict data limits).
- 2.5.x background behaviour; 4.x design.
- Not in Kids category (the child app is a utility installed by parents) — still meet 1.3/5.1.4 spirit: no ads, no third-party analytics.
- Texas SB 2420: integrate **Declared Age Range** and **Significant Change** (PermissionKit) APIs; handle consent-revoked server notifications. Source: https://developer.apple.com/news/?id=8jzbigf4

## iOS honesty list (for store copy and in-app capability panel)
Can: block apps/categories/domains, schedules, limits, instant pause, location (with permission), request flow, prevent app deletion while authorized.
Cannot: read messages/social content, see full browsing history off-device, see per-app minutes on the parent's device except via Apple's on-device report, monitor without Family Sharing.
