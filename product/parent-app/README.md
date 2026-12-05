# KinGuard parent app

Expo (SDK 58) + React Native + TypeScript + expo-router. Runs as an **Android app** (sideloaded APK) and as a
**web dashboard**. Talks to the self-hosted backend in `product/backend` per `product/CONTRACT.md`.
See `CONTRACT-NOTES.md` for gaps and assumptions.

## What's in it
- Sign up (with a UAE under-13 parental-consent step) and log in.
- Family home: one card per child with devices online, time used today vs budget, a large **Pause all devices**
  toggle (optimistic, rolls back on error) and an alerts badge.
- Child detail tabs: Overview, Screen time (budget, bonus time, schedules editor with overnight windows and UAE
  school-week templates), Apps (allow/limit/block, new-app approval), Web (12 contract categories, allow/block domains,
  SafeSearch, YouTube restricted, block VPN apps), Location (map placeholder, places editor), Activity (7-day chart,
  top apps, blocked sites, table view).
- Add child (age-band presets, default time zone Asia/Dubai) and Add device (8-char pairing code, Android and Windows
  steps, a plain-language note that monitoring is visible to the child).
- Alerts and Requests inboxes (approve with +minutes, or deny). Live updates come over `WS /v1/parents/ws`.
- Settings: language (English / العربية, full RTL), **server address** (with a connection test), privacy/consent.
  Billing is hidden for personal use.
- Mock mode: an in-memory fake API with demo data and simulated live events.

## Setup
```bash
cd product/parent-app
npm install
```

## Run
```bash
# Web dashboard with demo data (no backend needed)
npm run web:mock

# Web dashboard against a backend (set the default; it can also be changed in the app)
EXPO_PUBLIC_API_URL=http://192.168.1.20:8080 npm run web
```
Environment variables (see `.env.example`):

| Variable | Default | Meaning |
|---|---|---|
| `EXPO_PUBLIC_MOCK` | unset | `1` = in-memory fake API |
| `EXPO_PUBLIC_API_URL` | `http://localhost:8080` | Default server address (backend default port) |
| `EXPO_PUBLIC_MOCK_FAIL_RATE` | `0` | Mock only: share of writes that fail, to demo rollback |
| `EXPO_PUBLIC_CHILD_PLATFORMS` | `android,windows` | Child platforms offered in Add device |
| `EXPO_PUBLIC_SHOW_BILLING` | unset | `1` shows the subscription card |

### Server address
On the login screen, tap **Server settings**; after login use **Settings > Server address**. Enter e.g.
`192.168.1.20:8080` or `https://kinguard.example.org`, tap **Test connection** (calls `/health`), then **Save**.
- Android allows plain `http://` so home-network servers work. Use https on a VPS.
- Web dashboard: the backend currently sends no CORS headers. Serve the dashboard from the same origin as the API
  (for example one reverse proxy: `/` -> `dist/`, `/v1` and `/health` -> backend), or add CORS to the backend. A
  dashboard opened over `https://` cannot call an `http://` API.

## Android app (sideload)
Option A, build an APK locally with EAS (needs Android SDK + JDK 17; no Expo cloud build):
```bash
npx eas-cli@latest build --platform android --profile preview --local   # or: npm run android:apk
# -> build-*.apk; install with: adb install build-*.apk
```
Use `--profile demo` for an APK with mock data. Profiles are in `eas.json`.

Option B, run on a USB-connected phone or emulator (generates `android/` on the fly; it is gitignored):
```bash
npx expo run:android            # debug build
npx expo run:android --variant release
```
Package id: `app.kinguard.parent`. The child-side agent is a separate app (`product/android`).

## Web build
```bash
npx expo export --platform web   # -> dist/ (static SPA; serve with any static server, SPA fallback to index.html)
```

## Checks
```bash
npx tsc --noEmit
npm test            # Vitest: API client, mock API, presets, schedules, time zones, i18n, feature flags
```

## Layout
```
src/app/            routes (expo-router): login, signup, index (family), alerts, requests, settings,
                    child/[id], add-child, add-device/[childId]
src/api/            zod schemas, typed HTTP client (+ WebSocket), mock API
src/domain/         presets (UAE school week), schedule validation, time zones, usage helpers
src/i18n/           en + ar dictionaries, plural rules, RTL provider
src/state/          TanStack Query hooks (optimistic updates), auth, server address, realtime, consent, toasts
src/components/     screens' building blocks (child tabs, nav, pause toggle, server settings)
src/config/         feature flags (child platforms, billing)
src/ui/             accessible primitives and theme (WCAG AA colours, 44 px touch targets)
```

## Accessibility
Every control has a role and label (switches, radios and checkboxes announce their state). Text scales with the
system font size, and layouts wrap instead of using fixed heights. Colours meet WCAG AA, and charts have a table view.
