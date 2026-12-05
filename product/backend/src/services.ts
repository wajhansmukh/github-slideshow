import { randomUUID, createHash, randomBytes, randomInt } from 'node:crypto';
import type pg from 'pg';
import type { Hub, Command } from './hub.js';
import { HttpError, notFound } from './errors.js';
import { DEFAULT_TIME_ZONE, localDayMinute } from './tz.js';
import { EventSchema, type DeviceEvent, type Policy, type PolicyBody } from './schemas.js';

type Queryable = pg.Pool | pg.PoolClient;

export const ONLINE_GRACE_MS = 2 * 60_000; // HTTP-only agents count as online if seen within 2 min

// ---------------- mapping helpers ----------------
export type AgeBand = 'under8' | '8to12' | '13to17';
export function ageBandFor(birthYear: number, now = new Date()): AgeBand {
  const age = now.getUTCFullYear() - birthYear;
  if (age < 8) return 'under8';
  if (age <= 12) return '8to12';
  return '13to17';
}
const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);

export function mapChild(r: any) {
  return {
    id: r.id, familyId: r.family_id, displayName: r.display_name, birthYear: r.birth_year,
    ageBand: ageBandFor(r.birth_year), timeZone: r.time_zone ?? DEFAULT_TIME_ZONE,
    parentalConsent: r.parental_consent ?? null,
  };
}
export function mapParent(r: any) {
  return { id: r.id, familyId: r.family_id, email: r.email, displayName: r.display_name };
}
export function mapFamily(r: any) {
  return { id: r.id, name: r.name, createdAt: iso(r.created_at) };
}
export function mapAlert(r: any) {
  return {
    id: r.id, childId: r.child_id, deviceId: r.device_id, type: r.type, severity: r.severity,
    message: r.message, createdAt: iso(r.created_at), read: r.read,
  };
}
export function mapRequest(r: any) {
  return {
    id: r.id, childId: r.child_id, deviceId: r.device_id, kind: r.kind,
    target: r.target ?? undefined, minutes: r.minutes ?? undefined, message: r.message ?? undefined,
    eventId: r.event_id ?? undefined,
    status: r.status,
    answeredMinutes: r.approved_minutes ?? undefined, // v1.1 name
    /** @deprecated v1.4: use answeredMinutes; removed in the next release. */
    approvedMinutes: r.approved_minutes ?? undefined,
    createdAt: iso(r.created_at), answeredAt: iso(r.answered_at) ?? undefined,
  };
}

export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
export const newDeviceToken = () => randomBytes(32).toString('base64url');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
export function newPairingCode(): string {
  let s = '';
  for (let i = 0; i < 8; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

export function defaultPolicyBody(band: AgeBand): PolicyBody {
  const blocked: Record<AgeBand, PolicyBody['web']['blockedCategories']> = {
    under8: ['adult', 'gambling', 'violence', 'drugs', 'weapons', 'dating', 'proxy_vpn', 'malware', 'social_media', 'chat'],
    '8to12': ['adult', 'gambling', 'violence', 'drugs', 'weapons', 'dating', 'proxy_vpn', 'malware'],
    '13to17': ['adult', 'gambling', 'drugs', 'dating', 'proxy_vpn', 'malware'],
  };
  return {
    paused: false,
    schedules: [],
    appRules: [],
    web: {
      blockedCategories: blocked[band], allowDomains: [], blockDomains: [], safeSearch: true,
      youtubeRestricted: band !== '13to17', blockVpnAndProxyApps: true,
    },
    location: { enabled: false, geofences: [] },
  };
}

/** True if `now`, seen in zone `tz`, falls inside any schedule window. Overnight windows (start > end) are supported. */
export function inScheduleWindow(schedules: PolicyBody['schedules'], now = new Date(), tz = 'UTC'): boolean {
  const { day, minute: t } = localDayMinute(now, tz);
  const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  for (const s of schedules) {
    const start = toMin(s.start), end = toMin(s.end);
    if (start === end) { if (s.days.includes(day)) return true; continue; }
    if (start < end) { if (s.days.includes(day) && t >= start && t < end) return true; continue; }
    if (s.days.includes(day) && t >= start) return true;
    if (s.days.includes((day + 6) % 7) && t < end) return true;
  }
  return false;
}

// ---------------- service ----------------
export class Services {
  constructor(public db: pg.Pool, public hub: Hub) {}

  async tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
    const c = await this.db.connect();
    try {
      await c.query('BEGIN');
      const r = await fn(c);
      await c.query('COMMIT');
      return r;
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      c.release();
    }
  }

  /** Loads a child only if it belongs to the family; otherwise 404 (do not leak existence). */
  async childForFamily(childId: string, familyId: string) {
    if (!/^[0-9a-f-]{36}$/i.test(childId)) throw notFound('child');
    const r = await this.db.query('SELECT * FROM children WHERE id = $1 AND family_id = $2', [childId, familyId]);
    if (!r.rowCount) throw notFound('child');
    return r.rows[0];
  }

  // ---------- policy ----------
  private rowToPolicy(r: any): Policy {
    const body = r.body as PolicyBody;
    return {
      childId: r.child_id,
      version: r.version,
      updatedAt: iso(r.updated_at)!,
      ...body,
      bonusMinutesToday: r.bonus_today,
      timeZone: r.time_zone,
    };
  }
  // "Today" (bonus reset) is evaluated in the child's time zone.
  private policySelect = `SELECT p.child_id, p.version, p.updated_at, p.body, c.time_zone,
      CASE WHEN p.bonus_date = (now() AT TIME ZONE c.time_zone)::date THEN p.bonus_minutes ELSE 0 END AS bonus_today
      FROM policies p JOIN children c ON c.id = p.child_id WHERE p.child_id = $1`;

  async getPolicy(childId: string, q: Queryable = this.db): Promise<Policy> {
    const r = await q.query(this.policySelect, [childId]);
    if (!r.rowCount) throw notFound('policy');
    return this.rowToPolicy(r.rows[0]);
  }

  async createInitialPolicy(c: Queryable, childId: string, band: AgeBand) {
    const body = defaultPolicyBody(band);
    await c.query('INSERT INTO policies (child_id, version, body) VALUES ($1, 1, $2)', [childId, body]);
    const p = await this.getPolicy(childId, c);
    await c.query('INSERT INTO policy_versions (child_id, version, policy) VALUES ($1, 1, $2)', [childId, p]);
  }

  /**
   * Atomically derives a new policy version from the current one, stores it (+history) and pushes
   * `policy_update` to every connected device of the child.
   */
  async updatePolicy(
    childId: string,
    mutate: (cur: { body: PolicyBody; bonus: number }) => { body: PolicyBody; bonus: number },
    actorParentId?: string,
  ): Promise<Policy> {
    const policy = await this.tx(async (c) => {
      const r = await c.query(this.policySelect + ' FOR UPDATE OF p', [childId]);
      if (!r.rowCount) throw notFound('policy');
      const cur = r.rows[0];
      const next = mutate({ body: cur.body, bonus: cur.bonus_today });
      await c.query(
        `UPDATE policies SET version = version + 1, updated_at = now(), body = $2,
           bonus_minutes = $3,
           bonus_date = (now() AT TIME ZONE (SELECT time_zone FROM children WHERE id = $1))::date
         WHERE child_id = $1`,
        [childId, next.body, next.bonus],
      );
      const p = await this.getPolicy(childId, c);
      await c.query('INSERT INTO policy_versions (child_id, version, policy, created_by) VALUES ($1,$2,$3,$4)', [
        childId, p.version, p, actorParentId ?? null,
      ]);
      return p;
    });
    await this.sendToChild(childId, 'policy_update', { policy });
    return policy;
  }

  // ---------- commands ----------
  async sendCommand(deviceId: string, type: Command['type'], data: Record<string, unknown>): Promise<Command> {
    const cmd: Command = { id: randomUUID(), type, issuedAt: new Date().toISOString(), data };
    const delivered = this.hub.sendToDevice(deviceId, cmd);
    await this.db.query('INSERT INTO commands (id, device_id, type, data, issued_at, delivered) VALUES ($1,$2,$3,$4,$5,$6)', [
      cmd.id, deviceId, type, data, cmd.issuedAt, delivered,
    ]);
    return cmd;
  }
  async sendToChild(childId: string, type: Command['type'], data: Record<string, unknown>) {
    const devs = await this.db.query('SELECT id FROM devices WHERE child_id = $1 AND revoked_at IS NULL', [childId]);
    await Promise.all(devs.rows.map((d) => this.sendCommand(d.id, type, data)));
  }
  async ackCommand(deviceId: string, commandId: string) {
    this.hub.resolveAck(commandId);
    await this.db.query('UPDATE commands SET acked_at = now() WHERE id = $1 AND device_id = $2 AND acked_at IS NULL', [commandId, deviceId]);
  }

  /** Called when a device (re)connects: bring it up to date. */
  async syncDeviceOnConnect(device: any) {
    const policy = await this.getPolicy(device.child_id);
    if (device.applied_policy_version < policy.version) {
      await this.sendCommand(device.id, 'policy_update', { policy });
    }
    // Re-deliver request answers that never reached the device (last 24 h).
    const pending = await this.db.query(
      `SELECT * FROM commands WHERE device_id = $1 AND delivered = false AND type = 'request_answer'
         AND issued_at > now() - interval '24 hours' ORDER BY issued_at`,
      [device.id],
    );
    for (const c of pending.rows) {
      const cmd: Command = { id: c.id, type: c.type, issuedAt: iso(c.issued_at)!, data: c.data };
      if (this.hub.sendToDevice(device.id, cmd)) await this.db.query('UPDATE commands SET delivered = true WHERE id = $1', [c.id]);
    }
  }

  // ---------- devices ----------
  mapDevice(r: any) {
    const lastSeen = r.last_seen_at ? new Date(r.last_seen_at) : null;
    const online = this.hub.isDeviceConnected(r.id) || (!!lastSeen && Date.now() - lastSeen.getTime() < ONLINE_GRACE_MS);
    return {
      id: r.id, childId: r.child_id, platform: r.platform, model: r.model, osVersion: r.os_version,
      agentVersion: r.agent_version, lastSeenAt: iso(lastSeen), online,
      appliedPolicyVersion: r.applied_policy_version, tamperState: r.tamper_state,
    };
  }
  async familyOfChild(childId: string): Promise<string> {
    const r = await this.db.query('SELECT family_id FROM children WHERE id = $1', [childId]);
    return r.rows[0]?.family_id;
  }
  async pushDeviceStatus(deviceId: string) {
    const r = await this.db.query('SELECT d.*, c.family_id FROM devices d JOIN children c ON c.id = d.child_id WHERE d.id = $1', [deviceId]);
    if (!r.rowCount) return;
    this.hub.pushToFamily(r.rows[0].family_id, { kind: 'device_status', payload: this.mapDevice(r.rows[0]) });
  }
  async deviceByToken(token: string | undefined) {
    if (!token) return null;
    const r = await this.db.query('SELECT * FROM devices WHERE token_hash = $1 AND revoked_at IS NULL', [hashToken(token)]);
    return r.rows[0] ?? null;
  }

  // ---------- device removal (v1.3) ----------
  /**
   * Online: send `release`, wait up to `ackTimeoutMs` for the ack, then revoke.
   * Offline (or no ack): revoke now and leave a one-time release ticket so `release` is delivered on next connect.
   */
  async removeDevice(deviceId: string, familyId: string, ackTimeoutMs: number) {
    if (!/^[0-9a-f-]{36}$/i.test(deviceId)) throw notFound('device');
    const r = await this.db.query(
      `SELECT d.* FROM devices d JOIN children c ON c.id = d.child_id WHERE d.id = $1 AND c.family_id = $2 AND d.revoked_at IS NULL`,
      [deviceId, familyId],
    );
    if (!r.rowCount) throw notFound('device');
    const device = r.rows[0];
    let acked = false;
    let commandId: string;
    if (this.hub.isDeviceConnected(deviceId)) {
      const cmdId = randomUUID();
      commandId = cmdId;
      const ackP = this.hub.waitForAck(cmdId, ackTimeoutMs); // register before sending to avoid a race
      const cmd: Command = { id: cmdId, type: 'release', issuedAt: new Date().toISOString(), data: {} };
      const delivered = this.hub.sendToDevice(deviceId, cmd);
      await this.db.query('INSERT INTO commands (id, device_id, type, data, issued_at, delivered) VALUES ($1,$2,$3,$4,$5,$6)', [
        cmd.id, deviceId, 'release', {}, cmd.issuedAt, delivered,
      ]);
      acked = delivered ? await ackP : false;
    } else {
      commandId = randomUUID();
      await this.db.query(`INSERT INTO commands (id, device_id, type, data, delivered) VALUES ($1,$2,'release','{}',false)`, [commandId, deviceId]);
    }
    await this.db.query('UPDATE devices SET revoked_at = now() WHERE id = $1', [deviceId]);
    await this.db.query(
      `INSERT INTO device_releases (device_id, command_id, expires_at, delivered_at, consumed_at)
       VALUES ($1, $2, now() + interval '30 days', $3, $3)`,
      [deviceId, commandId, acked ? new Date() : null],
    );
    this.hub.disconnectDevice(deviceId, 4001, 'device removed');
    const familyIdOfChild = await this.familyOfChild(device.child_id);
    this.hub.pushToFamily(familyIdOfChild, { kind: 'device_status', payload: { ...this.mapDevice({ ...device, last_seen_at: device.last_seen_at }), online: false, removed: true } });
    return { deviceId, released: acked, releasePending: !acked };
  }

  /** A revoked device that still holds an unconsumed release ticket (looked up by its old token). */
  async pendingReleaseByToken(token: string | undefined) {
    if (!token) return null;
    const r = await this.db.query(
      `SELECT d.id, d.child_id, r.command_id FROM devices d JOIN device_releases r ON r.device_id = d.id
        WHERE d.token_hash = $1 AND d.revoked_at IS NOT NULL AND r.consumed_at IS NULL AND r.expires_at > now()`,
      [hashToken(token)],
    );
    return r.rows[0] ?? null;
  }
  releaseCommand(commandId: string): Command {
    return { id: commandId, type: 'release', issuedAt: new Date().toISOString(), data: {} };
  }
  async markReleaseDelivered(deviceId: string, consumed: boolean) {
    await this.db.query(
      `UPDATE device_releases SET delivered_at = COALESCE(delivered_at, now()), consumed_at = CASE WHEN $2 THEN now() ELSE consumed_at END
        WHERE device_id = $1`,
      [deviceId, consumed],
    );
    await this.db.query(`UPDATE commands SET delivered = true, acked_at = CASE WHEN $2 THEN now() ELSE acked_at END
        WHERE device_id = $1 AND type = 'release'`, [deviceId, consumed]);
  }

  // ---------- alerts ----------
  async createAlert(a: { childId: string; deviceId?: string | null; type: string; severity: 'info' | 'warning' | 'critical'; message: string }) {
    const r = await this.db.query(
      'INSERT INTO alerts (id, child_id, device_id, type, severity, message) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [randomUUID(), a.childId, a.deviceId ?? null, a.type, a.severity, a.message],
    );
    const alert = mapAlert(r.rows[0]);
    const familyId = await this.familyOfChild(a.childId);
    this.hub.pushToFamily(familyId, { kind: 'alert', payload: alert });
    return alert;
  }

  // ---------- events ----------
  async ingestEvents(device: any, raw: unknown[]): Promise<{ accepted: number; rejected: { index: number; error: string }[] }> {
    const rejected: { index: number; error: string }[] = [];
    let accepted = 0;
    const childName = (await this.db.query('SELECT display_name FROM children WHERE id = $1', [device.child_id])).rows[0]?.display_name ?? 'Child';
    for (let i = 0; i < raw.length; i++) {
      const parsed = EventSchema.safeParse(raw[i]);
      if (!parsed.success) {
        rejected.push({ index: i, error: parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ') });
        continue;
      }
      const ev = parsed.data;
      const ins = await this.db.query(
        `INSERT INTO events (id, device_id, child_id, type, occurred_at, data) VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (id) DO NOTHING RETURNING id`,
        [ev.id, device.id, device.child_id, ev.type, ev.occurredAt, ev.data],
      );
      accepted++; // duplicates are accepted idempotently (no side effects re-run)
      if (ins.rowCount) await this.applyEventEffects(device, ev, childName);
    }
    const wasAlerted = device.offline_alerted;
    await this.db.query('UPDATE devices SET last_seen_at = now(), offline_alerted = false WHERE id = $1', [device.id]);
    if (wasAlerted) await this.pushDeviceStatus(device.id);
    return { accepted, rejected };
  }

  private async applyEventEffects(device: any, ev: DeviceEvent, childName: string) {
    const childId = device.child_id;
    switch (ev.type) {
      case 'heartbeat':
        await this.db.query('UPDATE devices SET applied_policy_version = GREATEST(applied_policy_version, $2) WHERE id = $1', [device.id, ev.data.appliedPolicyVersion]);
        break;
      case 'policy_applied':
        await this.db.query('UPDATE devices SET applied_policy_version = GREATEST(applied_policy_version, $2) WHERE id = $1', [device.id, ev.data.version]);
        await this.pushDeviceStatus(device.id);
        break;
      case 'tamper': {
        const severe = ['permission_revoked', 'admin_removed', 'agent_stopped', 'uninstall_attempt', 'safe_mode'].includes(ev.data.kind);
        await this.db.query(
          `UPDATE devices SET tamper_state = CASE WHEN tamper_state = 'compromised' OR $2 THEN 'compromised' ELSE 'warning' END WHERE id = $1`,
          [device.id, severe],
        );
        await this.createAlert({
          childId, deviceId: device.id, type: 'tamper', severity: 'critical',
          message: `${childName}'s ${device.model}: tamper detected (${ev.data.kind.replace(/_/g, ' ')})${ev.data.detail ? ` - ${ev.data.detail}` : ''}`,
        });
        await this.pushDeviceStatus(device.id);
        break;
      }
      case 'app_installed':
        await this.createAlert({ childId, deviceId: device.id, type: 'app_installed', severity: 'info', message: `${childName} installed ${ev.data.appName || ev.data.appId}` });
        break;
      case 'geofence': {
        const p = await this.getPolicy(childId);
        const gf = p.location.geofences.find((g) => g.id === ev.data.geofenceId);
        await this.createAlert({
          childId, deviceId: device.id, type: 'geofence', severity: 'info',
          message: `${childName} ${ev.data.transition === 'enter' ? 'arrived at' : 'left'} ${gf?.name ?? 'a saved place'}`,
        });
        break;
      }
      case 'web_visit':
        if (ev.data.blocked && ev.data.category === 'adult') {
          await this.createAlert({ childId, deviceId: device.id, type: 'web_blocked_adult', severity: 'warning', message: `Blocked adult site for ${childName}: ${ev.data.domain}` });
        }
        break;
      case 'request': {
        const r = await this.db.query(
          `INSERT INTO requests (id, child_id, device_id, event_id, kind, target, minutes, message)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
          [randomUUID(), childId, device.id, ev.id, ev.data.kind, ev.data.target ?? null, ev.data.minutes ?? null, ev.data.message ?? null],
        );
        const req = mapRequest(r.rows[0]);
        const what =
          ev.data.kind === 'more_time' ? `${ev.data.minutes ?? 'more'} more minutes`
          : ev.data.kind === 'unblock_app' ? `access to app ${ev.data.target ?? ''}`.trim()
          : `access to site ${ev.data.target ?? ''}`.trim();
        this.hub.pushToFamily(await this.familyOfChild(childId), { kind: 'request', payload: req });
        await this.createAlert({ childId, deviceId: device.id, type: 'request', severity: 'info', message: `${childName} asks for ${what}` });
        break;
      }
      default:
        break; // app_usage, location: stored only
    }
  }

  // ---------- requests ----------
  async answerRequest(requestId: string, familyId: string, parentId: string, approved: boolean, minutes?: number) {
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) throw notFound('request');
    const r = await this.db.query(
      `SELECT r.*, d.platform FROM requests r JOIN children c ON c.id = r.child_id
       LEFT JOIN devices d ON d.id = r.device_id WHERE r.id = $1 AND c.family_id = $2`,
      [requestId, familyId],
    );
    if (!r.rowCount) throw notFound('request');
    const req = r.rows[0];
    if (req.status !== 'pending') throw new HttpError(409, 'already_answered', 'request was already answered');

    let grantedMinutes: number | undefined;
    if (approved) {
      if (req.kind === 'more_time') {
        grantedMinutes = minutes ?? req.minutes ?? undefined;
        if (!grantedMinutes) throw new HttpError(400, 'validation_error', 'minutes is required to approve a more_time request');
      }
      if ((req.kind === 'unblock_app' || req.kind === 'unblock_site') && !req.target) {
        throw new HttpError(400, 'validation_error', 'request has no target to unblock');
      }
    }
    // Claim the request atomically so concurrent answers cannot double-apply.
    const upd = await this.db.query(
      `UPDATE requests SET status = $2, approved_minutes = $3, answered_by = $4, answered_at = now()
       WHERE id = $1 AND status = 'pending' RETURNING *`,
      [requestId, approved ? 'approved' : 'denied', grantedMinutes ?? null, parentId],
    );
    if (!upd.rowCount) throw new HttpError(409, 'already_answered', 'request was already answered');

    if (approved) {
      await this.updatePolicy(req.child_id, ({ body, bonus }) => {
        const b = structuredClone(body);
        if (req.kind === 'more_time') return { body: b, bonus: Math.min(1440, bonus + grantedMinutes!) };
        if (req.kind === 'unblock_app') {
          const platform = req.platform ?? 'android';
          b.appRules = b.appRules.filter((x) => !(x.appId === req.target && x.platform === platform));
          b.appRules.push({ appId: req.target, platform, action: 'allow' });
        } else {
          const d = String(req.target).toLowerCase();
          b.web.blockDomains = b.web.blockDomains.filter((x) => x.toLowerCase() !== d);
          if (!b.web.allowDomains.some((x) => x.toLowerCase() === d)) b.web.allowDomains.push(d);
        }
        return { body: b, bonus };
      }, parentId);
    }
    const data: Record<string, unknown> = { requestId, eventId: req.event_id, approved };
    if (grantedMinutes) data.minutes = grantedMinutes;
    if (req.device_id) await this.sendCommand(req.device_id, 'request_answer', data);
    else await this.sendToChild(req.child_id, 'request_answer', data);
    return mapRequest(upd.rows[0]);
  }

  // ---------- offline detection ----------
  async checkOfflineDevices(thresholdMinutes: number, now = new Date()): Promise<number> {
    const r = await this.db.query(
      `SELECT d.*, c.display_name AS child_name, c.time_zone, p.body AS policy_body
         FROM devices d JOIN children c ON c.id = d.child_id JOIN policies p ON p.child_id = d.child_id
        WHERE d.revoked_at IS NULL AND d.offline_alerted = false
          AND d.last_seen_at IS NOT NULL AND d.last_seen_at < $1`,
      [new Date(now.getTime() - thresholdMinutes * 60_000)],
    );
    let created = 0;
    for (const d of r.rows) {
      if (this.hub.isDeviceConnected(d.id)) continue;
      if (inScheduleWindow(d.policy_body.schedules ?? [], now, d.time_zone)) continue; // expected downtime (bedtime etc.)
      const claimed = await this.db.query('UPDATE devices SET offline_alerted = true WHERE id = $1 AND offline_alerted = false', [d.id]);
      if (!claimed.rowCount) continue;
      await this.createAlert({
        childId: d.child_id, deviceId: d.id, type: 'device_offline', severity: 'warning',
        message: `${d.child_name}'s ${d.model} has been offline for more than ${thresholdMinutes} minutes`,
      });
      await this.pushDeviceStatus(d.id);
      created++;
    }
    return created;
  }
}
