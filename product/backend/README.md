# KinGuard backend (MVP)

Fastify + PostgreSQL + `ws` implementation of `product/CONTRACT.md`. Node 22, TypeScript, zod, bcrypt (bcryptjs), JWT.

## Run locally

```bash
cd product/backend
npm install
cp .env.example .env          # adjust DATABASE_URL / JWT_SECRET
npm run migrate               # applies migrations/*.sql
npm run dev                   # http://localhost:8080 (tsx watch)
# or: npm run build && npm start
```

Need a local Postgres? With the Debian/Ubuntu packages:
```bash
sudo pg_ctlcluster 16 main start
sudo -u postgres psql -c "CREATE ROLE kinguard LOGIN PASSWORD 'kinguard' CREATEDB;" \
  -c "CREATE DATABASE kinguard OWNER kinguard;" -c "CREATE DATABASE kinguard_test OWNER kinguard;"
```

## Docker

```bash
JWT_SECRET=$(openssl rand -base64 48) docker compose up --build
```
The API container runs pending migrations on start (`MIGRATE_ON_START=false` disables).

## Tests

```bash
npm test     # Vitest; uses TEST_DATABASE_URL (default postgres://kinguard:kinguard@localhost:5432/kinguard_test)
```
The test DB is **truncated** at the start of each run. Tests start the real server on a random port and drive it
over HTTP and real WebSockets (fake device + fake parent dashboard).

## Layout

| Path | What |
|---|---|
| `migrations/*.sql` | Plain SQL migrations, applied in order by `src/migrate.ts` (tracked in `schema_migrations`) |
| `src/app.ts` | Routes, WebSocket upgrade handling, background jobs |
| `src/services.ts` | Policy versioning, commands, event ingestion, alert rules, requests, offline detection |
| `src/schemas.ts` | zod schemas for all inputs (policy, events, ...) |
| `src/hub.ts` | In-memory registry of connected devices / parent dashboards |
| `openapi.yaml` | OpenAPI 3.1 description of the REST API (WS protocols described in `info.description`) |
| `CONTRACT-NOTES.md` | Gaps in the contract and the decisions taken |

## Protocol quick reference

- Parent: register/login -> JWT. `POST /v1/children/:id/pairing-code` -> 8-char code (15 min, single use).
- Device: `POST /v1/devices/pair` -> `deviceToken` (stored server-side as SHA-256 hash only), then
  `WS /v1/devices/ws?token=...`. On connect the server sends `policy_update` if the device's applied version is behind.
- Device sends `Event` objects (or `{events: [...]}`) and command acks `{commandId}` over WS; or `POST /v1/devices/events`.
- `PUT /v1/children/:id/policy` -> `version+1`, `policy_update` pushed to the child's connected devices.
- `lock`/`unlock` send `lock_now`/`unlock` immediately and also persist `paused` in a new policy version (so it holds offline).
- Parent dashboard: `WS /v1/parents/ws?token=<JWT>` receives `{kind: "alert"|"device_status"|"request", payload}`.

### v1.1 – v1.4 additions

- `Child.timeZone` (IANA, default `Asia/Dubai`) on `POST /v1/children` and `PATCH /v1/children/:id`. Bonus-minute reset
  and offline-alert schedule skipping use the child's local date/time. Every policy carries `timeZone`; pair response has `childTimeZone`.
- `Request.eventId`; `request_answer` data includes `eventId`. `Request.answeredMinutes` (`approvedMinutes` = deprecated alias).
- `DELETE /v1/devices/:id`: online -> Command `release`, wait <= 10 s for `{commandId}` ack, then revoke. Offline / no ack ->
  revoke now; the old token is accepted **once** more (WS, or 410 on `GET /v1/devices/policy`) to deliver `release`.
- `POST /v1/devices/push-token { provider: "fcm"|"apns", token }` -> 204 (stored only; no push sending yet).
- Rate limits (per IP, in-memory): login 10/min, pair 20/min -> 429 `rate_limited`.
- CORS: set `CORS_ORIGINS` (comma-separated exact origins) for the separately served web dashboard.
- `parentalConsent { given: true, method, version, at }` on register and `POST /v1/children`, stored per child
  (a child without its own record inherits the consent given at registration).
- `AppRule.appId: "*"` = catch-all (only with `action: "block"`, max one per platform); specific rules win.

Automatic alerts: tamper (critical), offline > 30 min outside schedules (warning, job every 60 s),
app_installed (info), geofence (info), request (info), blocked adult web visit (warning).
