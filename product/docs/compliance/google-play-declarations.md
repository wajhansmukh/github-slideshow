# Google Play — policy map and draft declarations (Android child agent, `gms` flavor)

_Draft. Verify against live Play Console policy pages at submission time. Not legal advice._

## Policy map

| Policy | Requirement (summary) | KinGuard implementation | Source |
|---|---|---|---|
| **Stalkerware / monitoring apps** (Malware policy + `isMonitoringTool`) | Declare `android:isMonitoringTool` = `child_monitoring` in the manifest of **every version code on every track**; persistent notification whenever running; unique icon; disclose monitoring in store description; not presented as spy/surveillance; **must not be used to track another adult (e.g. spouse) even with consent**; Play Protect will show a monitoring-app notice | Manifest `<meta-data android:name="android.app.isMonitoringTool" android:value="child_monitoring"/>` (exact syntax **[VERIFY]**); foreground service with ongoing notification "KinGuard is active — your parent can see…"; launcher icon cannot be hidden; adult-monitoring safeguards | https://support.google.com/googleplay/android-developer/answer/12955211 , https://support.google.com/googleplay/android-developer/answer/9888380 |
| **Accessibility API** | Not an accessibility tool → do **not** set `isAccessibilityTool`; must show a **separate in-app prominent disclosure + affirmative consent** (not only in privacy policy); declare use in Play Console; no autonomous AI-driven actions via Accessibility (deterministic rules OK); stricter 2026 enforcement; Android Advanced Protection may restrict non-tool Accessibility apps | Used only for: foreground app detection fallback, browser domain reading, showing block screen. Prominent disclosure screen before enabling. Design must degrade gracefully if Accessibility is unavailable (UsageStats + VPN DNS still work) | https://support.google.com/googleplay/android-developer/answer/10964491 ; https://www.malwarebytes.com/blog/mobile/2026/03/google-cracks-down-on-android-apps-abusing-accessibility |
| **VpnService** | Declaration form required; parental control is a **permitted use**; separate prominent disclosure explaining why; resubmit if use changes; VPN apps must not manipulate ads | Local, on-device DNS-only VPN for web filtering; no traffic leaves device via our VPN except DNS to our resolver; no ad manipulation | https://support.google.com/googleplay/android-developer/answer/12564964 |
| **Background location** | Declaration + video; must be core feature; prominent disclosure; request foreground first | Only when parent enables geofences/locate; use Geofencing API | Play "Location permissions" policy **[VERIFY current URL]** |
| **Device Admin / Device Owner** | Device Admin allowed for legitimate uses with disclosure; must not prevent uninstall without user awareness | Device Admin to require parent PIN for uninstall (disclosed); Device Owner via QR provisioning on reset devices (optional, documented) | Play "Device and network abuse" / permissions policy **[VERIFY]** |
| **QUERY_ALL_PACKAGES** | Permission declaration; parental control/device management is an accepted use case **[VERIFY]** | Needed for app inventory and new-install alerts | Play package visibility policy |
| **Usage access** (`PACKAGE_USAGE_STATS`) | Special access granted by user; disclose | Disclosure in setup | — |
| **Foreground service types** (Android 14+) | Declare FGS type + Play Console declaration | `specialUse` or `dataSync`/`location` as appropriate **[VERIFY best type]** | Play FGS policy |
| **Families policy** | Applies if target audience includes children | **Decision for counsel**: child agent target audience. Option A (common in market): target audience "18+" — the parent installs and configures it on the child's device; listing and onboarding addressed to parents. Option B: include under-13 audience → Families policy (no ads SDKs, Families-certified SDKs only, restricted permissions may conflict with Accessibility/location). Recommend A, while still complying with COPPA in substance **[VERIFY with counsel + Play support]** | Play Families policies |
| **Age Signals API** | Available globally (2026); Texas users from 28 May 2026 | Integrate in child agent and parent app | https://android-developers.googleblog.com/2026/07/google-play-age-signals-api-safer-experiences.html |
| **Data safety form** | Accurate declaration of collection/sharing | Mirror `privacy-policy-draft.md` | — |
| **Developer account** | Organisation account (D-U-N-S) recommended; new personal accounts require closed testing (12 testers × 14 days) before production **[VERIFY]** | Use organisation account | — |

## Draft declaration texts (paste-ready, edit as needed)

### Monitoring app (store description, required disclosure)
> KinGuard is a parental control app for parents and guardians of children under 18. It must be installed by a parent on a child's device and is **always visible** on that device: it shows a persistent notification and its own icon while active, and the child can open it at any time to see exactly what their parent can see. KinGuard can show the parent the apps used and for how long, the website domains visited (not full addresses or page contents), the device's location when the parent enables location features, and alerts if protections are switched off. KinGuard must not be used to monitor adults.

### Accessibility API — Play Console declaration
> KinGuard is a parental control app (isMonitoringTool=child_monitoring). It uses the AccessibilityService API, after a separate in-app prominent disclosure and the user's affirmative consent, for three core features configured by the child's parent: (1) detecting which app is in the foreground so screen-time limits and app blocks can be enforced in real time; (2) reading the domain of the website open in a browser so the parent's web filter rules can be applied, and showing a block screen when a domain is blocked; (3) detecting attempts to open settings screens used to disable protection. The service performs only deterministic, rule-based actions defined by the parent (e.g. return to the home screen, show a block screen). It does not read or store text the user types, message content, passwords or screen contents, and does not take autonomous or AI-driven actions. Domain names are sent to our servers only for the parent's activity report.

**In-app prominent disclosure (shown before the system Accessibility screen):**
> **KinGuard needs Accessibility access.** Your parent's rules use it to see which app or website is open, so KinGuard can block apps, stop apps when time is up, and block websites your parent chose. KinGuard does **not** read your messages, what you type, or your passwords. Website names (like "example.com") — never full pages — are shared with your parent. [Continue] [Not now]

### VpnService declaration
> Core functionality: No — VPN is not the core function. Permitted use: Parental control. KinGuard creates a local, on-device VPN interface used only to filter DNS requests according to web-filtering rules set by the child's parent (blocking categories such as adult content, enforcing SafeSearch). Traffic is not routed through a remote VPN server; only DNS queries are resolved by KinGuard's filtering resolver. We do not collect, modify or monetise user traffic, inject or block ads for monetisation, or redirect traffic to other apps. A separate prominent disclosure explains this before the VPN connection request.

**In-app disclosure:**
> **KinGuard uses a VPN connection on this device to filter websites.** It checks website names against your parent's rules and blocks the ones they chose. Your internet traffic is not sent through a KinGuard server. [Continue]

### Background location declaration
> KinGuard is a parental control app. Background location is used only when the child's parent turns on "Places" (geofence arrival/departure alerts, e.g. school or home) or requests the device's current location. It uses the Android Geofencing API and on-demand location requests; continuous location history is off by default. The child device shows a persistent notification while location sharing is on. Location is shared only with the child's parent(s) in the same family account and is deleted after the retention period. Video: shows parent enabling Places, the disclosure on the child device, and the arrival alert.

**In-app disclosure (child device):**
> **Your parent turned on location.** KinGuard collects this device's location, including when the app is closed or not in use, to tell your parent when you arrive at or leave places they set (like school) and when they ask where the device is. You'll see a notification whenever location is on.

### Data safety (summary)
Collected: location (precise, optional), app activity (app interactions, installed apps), web browsing (domains), device IDs, crash logs. Shared with third parties: **No** (processors only). Encrypted in transit: Yes. Deletion request: Yes. Purpose: app functionality, account management, security.
