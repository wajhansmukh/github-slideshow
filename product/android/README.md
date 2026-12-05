# KinGuard Android + Amazon Fire agent

The child-device agent for KinGuard (working name). It enforces the parent's policy **on the
device**, including offline. It syncs with the backend over a WebSocket (commands) and REST
(events). It is built to `product/CONTRACT.md`; gaps and decisions are in
[`CONTRACT-NOTES.md`](CONTRACT-NOTES.md).

> **Current scope: personal / family use.** The APK is sideloaded and the recommended setup is
> **Device Owner**. Store publication (Google Play, Amazon Appstore) is deferred. The notes for it
> are kept at the end of this file.

**Monitoring is always visible to the child.** There is a disclosure screen before pairing, a
persistent notification, a visible launcher icon, a status screen that lists what is shared, and a
Device Owner lock-screen message. There is no stealth mode, no icon hiding, no keylogging, no
screen or message reading, and no camera or microphone use. The accessibility service cannot read
window content (`canRetrieveWindowContent=false`).

---

## 1. Personal install in 15 minutes

You need:
- **Android Studio** (Ladybug or newer) with JDK 17.
- A **KinGuard backend** reachable over HTTPS/WSS from the phone (see `product/backend`).
- The parent app or dashboard, to create a child and a pairing code.
- The child's Android phone (Android 9 or newer) and a USB cable.

**Device Owner can only be set on a phone with no accounts.** In practice that means a freshly
factory-reset phone. Back up the child's data first.

### Step 1: build the APK (about 5 minutes)

1. Point the app at your backend. Add this line to `product/android/gradle.properties`, or to
   `~/.gradle/gradle.properties` to keep it out of git:
   ```properties
   kinguard.apiBaseUrl=https://kinguard.your-domain.example
   ```
   The WebSocket URL is derived from it (`wss://.../v1/devices/ws`).
2. In Android Studio, choose **File > Open** and select `product/android`. Let Gradle sync; it
   writes `local.properties` with your SDK path.
3. In **Build Variants**, select **`gmsDebug`** for the first install. The debug build keeps adb
   working, so you can update and remove it easily (see step 6).
   - The gms build does **not** need Firebase or a `google-services.json`. Commands arrive over
     our own WebSocket.
   - Use `fireDebug` for Amazon Fire tablets (no Device Owner on Fire; see section 3).
4. Choose **Build > Build App Bundle(s) / APK(s) > Build APK(s)**, or run this from a terminal:
   ```bash
   cd product/android
   ./gradlew :app:assembleGmsDebug
   # -> app/build/outputs/apk/gms/debug/app-gms-debug.apk
   ```

### Step 2: prepare the phone (about 3 minutes)

1. Factory reset the phone: **Settings > System > Reset options > Erase all data**.
2. Go through the setup wizard, but **skip adding a Google account**. Connect to Wi-Fi only.
3. Enable developer options: **Settings > About phone**, then tap **Build number** 7 times.
4. Turn on **Settings > System > Developer options > USB debugging**. Connect the cable and
   accept the "Allow USB debugging" prompt on the phone.

### Step 3: install and make KinGuard the Device Owner (1 minute)

```bash
adb install -t app/build/outputs/apk/gms/debug/app-gms-debug.apk     # -t because debug builds are testOnly
adb shell dpm set-device-owner com.kinguard.agent/.admin.KinDeviceAdminReceiver
# Expected output: "Success: Device owner set to package com.kinguard.agent"
```
If you get `Not allowed to set the device owner because there are already some accounts`, an
account is still on the phone. Remove it, or reset again.

As soon as KinGuard becomes Device Owner it applies the restrictions in section 2: factory reset,
Safe Mode, new users, unknown sources, date/time, VPN settings and uninstalling KinGuard are all
blocked. Its DNS filter is set as the always-on VPN. You can now add the child's Google account
if you want Play Store access.

### Step 4: pair, together with your child (3 minutes)

1. In the parent app, open the child and tap **Pairing code**. You get an 8-character code that
   expires.
2. Open **KinGuard** on the phone. Read the disclosure screen with your child, tick "A parent or
   guardian is setting this up with me", and continue.
3. Enter the code and tap **Connect**. The phone calls `POST /v1/devices/pair`.
4. Work through the permission steps. Each step opens the right system screen:
   notifications, usage access, **Accessibility** (shows the block screen), web filter VPN
   (already granted by Device Owner), uninstall protection (already granted), and optionally
   location and battery. Tap **Finish**.

### Step 5: check that it works (2 minutes)

- A **"KinGuard is active"** notification is showing and can't be removed.
- In the parent app, tap **Lock now**. The phone should show the block screen within about 3 s.
  Tap **Unlock** to release it.
- **Settings > System > Reset options** is greyed out ("Blocked by your admin"), and so are the
  date/time and VPN settings.
- Run `adb shell dumpsys device_policy | grep -i "device owner"` to confirm KinGuard is the owner.
- Optional: with web filtering on, `www.google.com` should only return SafeSearch results.

### Step 6: updating and removing it later

| Build | Update | Remove Device Owner and uninstall |
|---|---|---|
| **Debug** (`-t`, testOnly, adb kept) | `adb install -r -t app-gms-debug.apk` | `adb shell dpm remove-active-admin com.kinguard.agent/.admin.KinDeviceAdminReceiver` then `adb uninstall com.kinguard.agent` |
| **Release** (signed, adb blocked) | Not possible yet. In-app self-update is an open item (CONTRACT-NOTES) | **Remove the device in the parent app** (`DELETE /v1/devices/:id`, contract v1.3). See "Parent-authorised removal" below, then uninstall KinGuard normally. |

#### Parent-authorised removal (the `release` command)

When a parent removes the device, the backend sends the Command `release`. If the phone is
offline, it is delivered on the next connect. The agent then does the following, in this order:
1. acks the command, so the server can revoke the token;
2. clears every Device Owner user restriction, unsuspends apps, allows uninstalling, turns off
   the always-on VPN, and re-allows manual date/time;
3. wipes local policy/state and the event queue, stops the DNS VPN, closes the socket, and stops
   the foreground service;
4. shows "Monitoring has been removed from this device" (English and Arabic);
5. calls `clearDeviceOwnerApp` (or `removeActiveAdmin` on the Accessibility path).

The phone is now an ordinary phone and KinGuard can be uninstalled from Settings. A revoked
token (401 / WebSocket close 4001) triggers the same teardown, so a device is never left
restricted after it stops being managed.

> Trade-off: a debug build keeps USB debugging available. A child with a computer and adb
> knowledge could use it to remove KinGuard (KinGuard reports `admin_removed`). Switch to a
> release build signed with **your own key** once you are happy with the setup. Factory reset is
> blocked, so on a release build **removing the device in the parent app (`release`) is the way
> to free the phone**. Keep your backend and parent account available.

---

## 2. Device Owner hardening (the recommended path)

`admin/DeviceOwnerPolicies.kt` applies these at provisioning, at every boot, and when onboarding
opens:

| Restriction / setting | Bypass it closes |
|---|---|
| `DISALLOW_FACTORY_RESET` | Wiping the phone to remove controls |
| `DISALLOW_SAFE_BOOT` | Safe Mode, which disables all third-party apps |
| `DISALLOW_ADD_USER`, `DISALLOW_ADD_MANAGED_PROFILE` | Guest or second user, and work-profile "app cloners" |
| `DISALLOW_INSTALL_UNKNOWN_SOURCES` (+`_GLOBALLY`) | Sideloaded VPNs, browsers and cloned apps (applied after our own install) |
| `DISALLOW_CONFIG_DATE_TIME` + `setAutoTimeEnabled` | Changing the clock to get more screen time |
| `DISALLOW_CONFIG_VPN` + `setAlwaysOnVpnPackage(us)` | Turning off our DNS filter or switching to another VPN |
| `DISALLOW_CONFIG_PRIVATE_DNS` + `setGlobalPrivateDnsModeOpportunistic` | Private DNS (DoT) that skips the filter |
| `setUninstallBlocked(us)` + `DISALLOW_APPS_CONTROL` | Uninstalling, force-stopping or clearing KinGuard's data |
| `DISALLOW_DEBUGGING_FEATURES` (release builds only) | Removal with adb (`pm uninstall`, `dpm remove-active-admin`) |
| `setPackagesSuspended` for apps with specific `block` / `requiresApproval` rules | Blocked apps can't open at all, even if Accessibility is off (the `"*"` wildcard is enforced by the overlay) |
| `setDeviceOwnerLockScreenInfo` | Disclosure: "This device is managed by your family with KinGuard." |

**QR provisioning** is an alternative to adb, also on a freshly reset phone: tap the welcome
screen 6 times and scan this:
```json
{
  "android.app.extra.PROVISIONING_DEVICE_ADMIN_COMPONENT_NAME": "com.kinguard.agent/.admin.KinDeviceAdminReceiver",
  "android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_DOWNLOAD_LOCATION": "https://your-host/kinguard.apk",
  "android.app.extra.PROVISIONING_DEVICE_ADMIN_SIGNATURE_CHECKSUM": "<base64url SHA-256 of the signing certificate>",
  "android.app.extra.PROVISIONING_ADMIN_EXTRAS_BUNDLE": { "kinguard.pairing_code": "AB12CD34" }
}
```
`GetProvisioningModeActivity` and `AdminPolicyComplianceActivity` handle the Android 10+ flow,
and the pairing code is pre-filled.

### Fallback: a phone you don't want to wipe (Accessibility path)

Install the APK normally and pair. Then enable **device admin**, **Accessibility**, **usage
access** and the **VPN** in the permission steps. Enforcement works the same way: overlay, DNS
filter, budgets, schedules. What is weaker without Device Owner:
- The child can factory reset or use Safe Mode. Safe Mode is reported after the next normal boot,
  and a reset shows up as the device going offline.
- Uninstalling requires deactivating device admin first, which sends `uninstall_attempt` and
  `admin_removed` alerts. It isn't prevented.
- Another VPN or Private DNS can replace the filter. This sends `vpn_detected` /
  `permission_revoked` alerts.
- Changing the clock doesn't help the child, because enforcement uses server-anchored time, but
  it is only reported, not prevented.

---

## 3. Architecture

```
product/android
├── tools/build_categories.py   UT1 lists -> categories.kgcb (stdlib-only Python)
├── core/   pure Kotlin/JVM, no Android deps, fully unit-tested (108 tests)
│   ├── model/      Contract JSON (kotlinx.serialization): Policy, Event, Command, PairResponse...
│   ├── policy/     PolicyEngine: (now, zone, foregroundApp, usageToday, policy, state) -> Allow | Block(reason)
│   ├── web/        WebFilter (allow/block lists + subdomains, categories via CategoryLookup /
│   │               BloomCategoryLookup + CategoryPack (KGCB format),
│   │               SafeSearch / YouTube Restricted rewrites, DoH bypass blocking), VisitReporter
│   ├── dns/        DNS wire format + IPv4/UDP framing + DnsFilterEngine (for the VpnService)
│   ├── tamper/     TrustedClock (server-anchored monotonic time, clock-change detection),
│   │               TamperMonitor (protection diffs -> tamper events), BootGapDetector
│   ├── queue/      EventQueue (persistent, dedupe, coalescing, priority, bounded) + ExponentialBackoff
│   ├── command/    CommandProcessor state machine + DeviceState (locks, grants, pending requests)
│   ├── usage/      UsageAggregator (UsageEvents -> per-app minutes)
│   └── location/   GeofenceEvaluator (client-side, with hysteresis; Fire has no GeofencingClient)
└── app/    Android (compileSdk/targetSdk 35, minSdk 28 = Android 9 / Fire OS 7+)
    ├── Agent.kt            controller: commands -> core -> effects; pairing / unpairing
    ├── TrustedTime.kt      core TrustedClock bound to wall clock, elapsedRealtime and BOOT_COUNT
    ├── net/                ApiClient (OkHttp REST), AgentSocket (WS, reconnect + jittered backoff,
    │                       network callback), EventUploader (drains the offline queue)
    ├── service/            AgentService (foreground service + persistent notification), WatchdogWorker
    ├── enforce/            KinAccessibilityService (foreground app, block overlay), Enforcer,
    │                       UsageCollector (UsageStatsManager), ProtectionChecker, SystemApps
    ├── vpn/DnsVpnService   local DNS-only VPN (not a tunnel)
    ├── admin/              DeviceAdminReceiver, DeviceOwnerPolicies, QR provisioning activities
    ├── receivers/          Boot, time/time-zone change
    ├── location/           LocationSource interface, LocationManager impl, LocationReporter
    ├── ui/                 Disclosure -> Pairing -> Permissions -> Main (status + requests)
    ├── src/gms/            Fused location (falls back to LocationManager), optional FCM wake-up
    └── src/fire/           LocationManager only, WebSocket only (ADM is a future option)
```

**Data flow.** Parent action -> backend -> `Command` over the WebSocket -> `CommandProcessor` ->
new `DeviceState` (persisted atomically) + effects (`ApplyPolicy`, `Reevaluate`, `Ack`...) ->
`Enforcer` runs `PolicyEngine` -> overlay shown or hidden. Events (`policy_applied`, `tamper`,
`app_usage`...) go into the persistent `EventQueue` -> `POST /v1/devices/events`.
Enforcement uses only local state, so it keeps working offline.

**DNS-only VPN.** Only `10.111.222.2` (the virtual resolver) and a list of well-known public
resolver IPs are routed into the TUN. All other traffic uses the normal network. Queries are
decided by `WebFilter`:
- blocked queries get a sinkhole answer (`0.0.0.0` / `::`);
- DoH endpoints and Firefox's canary domain get NXDOMAIN;
- SafeSearch hosts are answered as a CNAME to `forcesafesearch.google.com` /
  `strict.bing.com` / `safe.duckduckgo.com` / `restrict.youtube.com`;
- allowed queries are forwarded unchanged to the real resolver over a `protect()`ed socket.

TCP to the hijacked resolver IPs (DoH/DoT by IP) is dropped.

**Time.** "Today" is evaluated in `Child.timeZone` (default `Asia/Dubai`). Instants come from
`TrustedClock`, anchored to the server's `Date` header plus `elapsedRealtime`, so changing the
device clock or time zone does not change enforcement.

**Localization.** English and Arabic (`values-ar`) for every child-facing string, including the
disclosure and the block screen. `supportsRtl="true"`, layouts use only start/end, and codes and
domains are forced LTR. **The Arabic copy needs review by a native speaker before launch.**

## 4. Building and testing

```bash
# Pure-JVM core: no Android SDK needed. Runs anywhere with JDK 17+.
cd product/android
./gradlew -p core test

# Full app (needs the Android SDK, i.e. Android Studio or ANDROID_HOME)
./gradlew :app:assembleGmsDebug :app:assembleFireDebug
./gradlew :app:assembleGmsRelease    # configure signing for your own key first
```
The root build uses AGP 8.7.3 and Kotlin 2.1.20. `core/settings.gradle.kts` lets `core` build on
its own in environments without Google Maven or the Android SDK.

## 4a. Website categories (UT1 lists, CC BY-SA 4.0)

Category blocking (`blockedCategories`) uses a compact on-device pack, `categories.kgcb`. It is a
set of per-category Bloom filters with about 0.1% false positives per probe, about 1.8 bytes per
domain, and is read by `core` `BloomCategoryLookup`. The lookup is pluggable (`CategoryLookup`).
The parent's `allowDomains` override false positives.

- **Source:** *Blacklists UT1*, Université Toulouse Capitole (Fabrice Prigent),
  <https://dsi.ut-capitole.fr/blacklists/>. **Licence: Creative Commons BY-SA 4.0.** Attribution
  is required, and the generated pack is a derivative under the same licence. Show this credit
  in the app's about/licences screen if you distribute the APK beyond your own family.
- **Build it:**
  ```bash
  ./gradlew :app:buildCategories                                     # official UT1 tarballs
  ./gradlew :app:buildCategories -Pkinguard.categoriesSource=mirror  # GitHub mirror olbat/ut1-blacklists
  ./gradlew :app:assembleGmsDebug -Pkinguard.categories=true         # build pack + APK in one go
  # or directly: python3 tools/build_categories.py --out app/build/generated/categories/categories.kgcb
  ```
  Output goes to `app/build/generated/categories/` and is packaged as an uncompressed asset. If
  the asset is missing, category blocking is simply off. Domain lists, SafeSearch and DoH
  blocking still work.
- **Mapping:** adult<-`adult`; gambling<-`gambling`; drugs<-`drogue`; dating<-`dating`;
  proxy_vpn<-`vpn`+`redirector`; malware<-`malware`+`phishing`+`cryptojacking`;
  social_media<-`social_networks`; gaming<-`games`; streaming<-`audio-video`; chat<-`chat`;
  violence<-`agressif`. UT1 has no `weapons` list.
- **Measured (mirror, 2026-12-05):** 11 categories, about 5.05 M domains in total (adult 4.59 M),
  giving an 8.9 MB pack built in about 40 s. The official UT1 host was blocked from this build
  environment; the mirror worked.

## 4b. App approval mode (contract v1.4)

`AppRule { appId: "*", action: "block", requiresApproval: true }` blocks every app without a
specific rule until the parent approves it. The child sees "This app needs your parent's
approval" with an **Ask to use this app** button, which sends an `unblock_app` request. An
approval applies immediately as a temporary grant; the server then adds an explicit `allow`
rule. Specific rules always win over `"*"`. KinGuard itself, the dialer and emergency apps, the
launcher, system UI, keyboards, Settings and Contacts are exempt. Preinstalled consumer apps
(browser, video, store) are **not** exempt.

## 5. Bypass-hardening checklist

| Bypass | Device Owner path | Accessibility-only path |
|---|---|---|
| Factory reset | Blocked (`DISALLOW_FACTORY_RESET`). Also add FRP with the parent's Google account (TODO: needs the account id from the parent app) | Not preventable; shows up as offline > 30 min |
| Safe Mode | Blocked (`DISALLOW_SAFE_BOOT`) | Reported after the fact (`safe_mode`, from the boot-count gap) |
| Uninstall / force stop / clear data | Blocked | Admin deactivation alert (`uninstall_attempt`, `admin_removed`) |
| Disable Accessibility / usage access | Reported (`permission_revoked`); blocked apps stay suspended | Reported |
| Other VPN apps / VPN off | Blocked (always-on + `DISALLOW_CONFIG_VPN`) | Reported (`vpn_detected`, `permission_revoked`); the `proxy_vpn` category blocks VPN sites |
| Private DNS / DoH / hard-coded resolvers | Private DNS forced to opportunistic; DoH hosts and resolver IPs sinkholed | DoH hosts and resolver IPs sinkholed; strict Private DNS is reported only |
| Clock or time-zone change | Blocked (`DISALLOW_CONFIG_DATE_TIME`); enforcement uses trusted time anyway | Has no effect on enforcement; reported (`clock_changed`) |
| Other browsers / in-app browsers | DNS filter covers all apps; unknown-source browsers can't be installed | DNS filter covers all apps |
| New user / guest / work profile | Blocked | Not preventable |
| Sideloading | Blocked (after our install) | Not preventable |
| adb | Blocked in release builds | Not preventable |

Not covered yet: Device Owner self-update, FRP account binding, and a parent PIN for on-device
actions. See CONTRACT-NOTES.

## 6. Store publication (deferred, kept for later)

**Google Play**
- Monitoring app: the manifest already has
  `<meta-data android:name="android.content.isMonitoringTool" android:value="child_monitoring"/>`.
  Complete the Play Console declaration (Stalkerware / monitoring policy). This requires the
  persistent notification, visible icon and in-app disclosure, all of which are implemented.
- Accessibility API: `isAccessibilityTool="false"`, a prominent disclosure dialog before
  enabling (implemented), the Console declaration, and a video of the flow.
- VpnService: VPN as core functionality (parental web filtering), with the disclosure dialog
  implemented. Declare it in the Console.
- Background location: needs its own disclosure (implemented), the Console declaration, and a
  video.
- Foreground service type `specialUse`: describe it in the Console (the manifest property text
  is already there).
- Play doesn't distribute Device Owner apps for consumer QR provisioning in the same way.
  Consumer Play installs would use the Accessibility path.

**Amazon Appstore (Fire)**
- Build `fireRelease`: no Google Play Services, LocationManager (network provider, no GPS on Fire
  tablets), WebSocket only. Amazon Device Messaging would be a future wake-up channel; there is a
  manifest placeholder in `src/fire`.
- Amazon Kids profiles can hide third-party apps. Install in the parent's adult profile and treat
  KinGuard as the enforcer there, or use the Amazon Kids parental controls alongside it.
- Device Owner isn't available through the Fire OS setup flow (no QR provisioning).
  `adb shell dpm set-device-owner` may work on some Fire OS versions; this is untested.

## 7. Verification status

- `core`: **108 unit tests pass** (`./gradlew -p core test`, JDK 21, Kotlin 2.1.20). One of
  them is an optional smoke test that runs only when `KINGUARD_CATEGORY_PACK` points at a real
  pack; it passed against the 8.9 MB UT1 pack built here.
- `app`: **not built with AGP here** (no Android SDK and no Google Maven in this environment). All
  Kotlin sources (main + gms + fire) were type-checked against the Android 15 (API 35) framework
  jar, using stubs for the AndroidX / Material / Play Services signatures. Resources, the
  manifest merge and runtime behaviour on a real device are **unverified**. Test on a device
  before relying on this.
