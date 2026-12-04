# Data retention schedule (default: short)

_Draft for counsel review. Retention clocks run from event time. Deletion = hard delete from primary DB; backups roll off within 35 days. Not legal advice._

| Data (CONTRACT entity/event) | Stored as | Default retention | Parent-configurable? | Notes |
|---|---|---|---|---|
| Parent account (email, name, password hash, MFA) | Account | Life of account + 30 days after deletion request | No | Password hash: Argon2id |
| Child profile (displayName, birthYear, ageBand) | Account | Life of child profile | Delete any time | No full DOB; display name can be a nickname |
| Device record (model, OS, agentVersion, lastSeen) | Device | Until unpaired + 30 days | Unpair | |
| Policy + version history | Policy | Current + last 20 versions, max 90 days | No | Needed for audit / child change log |
| `web_visit` | **Domain only** (+category, blocked flag), aggregated per domain per hour | **30 days** | Shorter (7 days) or off | Never full URL, path, query, page title |
| `app_usage` | Per app per day minutes | **90 days** | Shorter | Weekly report needs ≥ 14 days |
| `app_installed` | appId, name, time | 90 days | — | |
| `location` (on-demand locate) | lat/lng/accuracy | **24 hours** | — | Shown once to parent |
| Location history (opt-in) | lat/lng samples | **7 days** max | Off by default | Field-level encrypted |
| `geofence` transitions | geofenceId, transition, time | 30 days | Shorter | |
| `tamper` events / alerts | type, time, detail | 90 days | — | Security value |
| `request` (child requests) + answers | kind, target, message | 30 days | — | Message free text: max 200 chars |
| `heartbeat` | battery, version | 7 days (raw); daily aggregate 90 days | — | |
| Parent action audit log (who changed what) | Audit | 1 year | — | Security / dispute resolution; shown to child as change log (last 30 days) |
| Security logs (auth, IP, device tokens) | Logs | 90 days | — | IPs truncated after 30 days |
| VPC consent records | Consent | Life of account + 3 years **[VERIFY limitation period]** | — | Proof of consent |
| ID/selfie used for VPC (if vendor method) | Vendor | Deleted immediately after verification | — | Contractual |
| Billing records | Payment processor | Per tax law (e.g. 7 years) **[VERIFY by jurisdiction]** | — | No child data |
| Support tickets | Helpdesk | 1 year after closure | — | Redact child data |
| Crash reports | Crash tool | 90 days | — | No PII in payloads; scrubbing |
| Backups | Encrypted snapshots | 35 days rolling | — | |

Rules:
1. **Child turns 18** (by birthYear, on 1 Jan of the year they turn 18 + 0 days, or the parent-entered birthday if collected later): monitoring stops, child device shows "Monitoring has ended", activity data deleted after 30 days. (See threat model T-A3.)
2. **Account deletion**: all family data deleted ≤ 30 days (target 7); devices receive an unpair command.
3. **Inactive accounts**: no login and no device heartbeat for 12 months → warn by email, delete after 30 further days.
4. Aggregated, de-identified statistics (e.g. average latency, crash rates) may be kept indefinitely; must not contain child identifiers.
5. Retention jobs run daily; failures page on-call; quarterly audit samples verify deletion.
