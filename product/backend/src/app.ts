import Fastify, { type FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import { WebSocketServer, type WebSocket } from 'ws';
import { ZodError } from 'zod';
import rateLimit from '@fastify/rate-limit';
import cors from '@fastify/cors';
import { DEFAULT_TIME_ZONE } from './tz.js';
import { Hub } from './hub.js';
import { HttpError, notFound, unauthorized } from './errors.js';
import { requireParent, signParentToken, verifyParentToken, bearer } from './auth.js';
import {
  Services, mapChild, mapParent, mapFamily, mapAlert, mapRequest, ageBandFor, hashToken, newDeviceToken, newPairingCode,
} from './services.js';
import {
  RegisterSchema, LoginSchema, CreateChildSchema, PolicyInputSchema, LockSchema, AnswerSchema, ActivityQuerySchema,
  PairSchema, EventBatchSchema, PatchChildSchema, PushTokenSchema,
} from './schemas.js';

export interface AppOptions {
  databaseUrl?: string;
  pool?: pg.Pool;
  jwtSecret: string;
  jwtExpiresIn?: string;
  logger?: boolean | object;
  offlineCheckIntervalMs?: number; // 0 disables the job
  offlineThresholdMinutes?: number;
  /** Per-IP limits for brute-forceable endpoints; `false` disables (not recommended outside tests). */
  rateLimit?: { loginMax: number; pairMax: number; timeWindowMs: number } | false;
  /** How long DELETE /v1/devices/:id waits for the device to ack `release` (default 10 s). */
  releaseAckTimeoutMs?: number;
  /** v1.4: allowed browser origins for CORS (exact match). Empty/undefined = CORS disabled. */
  corsOrigins?: string[];
}

const PAIRING_TTL_MS = 15 * 60_000;
// Precomputed so that login timing does not reveal whether an email exists.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 10);

export async function buildApp(opts: AppOptions) {
  const app: FastifyInstance = Fastify({ logger: opts.logger ?? false, bodyLimit: 1024 * 1024 });
  const pool = opts.pool ?? new pg.Pool({ connectionString: opts.databaseUrl });
  const ownsPool = !opts.pool;
  const hub = new Hub();
  const svc = new Services(pool, hub);
  const secret = opts.jwtSecret;
  const expiresIn = opts.jwtExpiresIn ?? '7d';

  app.decorate('svc', svc);

  const origins = (opts.corsOrigins ?? []).filter(Boolean);
  if (origins.length) {
    await app.register(cors, {
      origin: origins.includes('*') ? true : origins,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Authorization', 'Content-Type'],
      maxAge: 600,
    });
  }

  const rl = opts.rateLimit === undefined ? { loginMax: 10, pairMax: 20, timeWindowMs: 60_000 } : opts.rateLimit;
  await app.register(rateLimit, {
    global: false,
    errorResponseBuilder: (_req, ctx) => ({
      statusCode: 429, error: 'rate_limited', message: `too many attempts, retry in ${Math.ceil(ctx.ttl / 1000)} s`,
    }),
  });
  const limit = (max: number | undefined) => ({
    rateLimit: { max: rl && max ? max : Number.MAX_SAFE_INTEGER, timeWindow: rl ? rl.timeWindowMs : 60_000 },
  });

  app.setErrorHandler((err: any, req, reply) => {
    if (err instanceof ZodError) {
      return reply.code(400).send({ error: 'validation_error', message: 'invalid request', details: err.issues });
    }
    if (err.statusCode === 429) return reply.code(429).send({ error: 'rate_limited', message: err.message });
    if (err instanceof HttpError) {
      return reply.code(err.statusCode).send({ error: err.code, message: err.message, details: err.details });
    }
    if (err.validation || err.statusCode === 400 || err.code === 'FST_ERR_CTP_INVALID_JSON_BODY' || err.code === 'FST_ERR_CTP_EMPTY_JSON_BODY') {
      return reply.code(400).send({ error: 'bad_request', message: err.message });
    }
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ error: 'error', message: err.message });
    req.log.error(err);
    return reply.code(500).send({ error: 'internal_error', message: 'internal server error' });
  });

  app.get('/health', async () => {
    await pool.query('SELECT 1');
    return { ok: true };
  });

  // ------------------------------------------------------------------ auth
  app.post('/v1/auth/register', async (req, reply) => {
    const b = RegisterSchema.parse(req.body);
    const hash = await bcrypt.hash(b.password, 12);
    try {
      const res = await svc.tx(async (c) => {
        const fam = await c.query('INSERT INTO families (id, name) VALUES ($1,$2) RETURNING *', [randomUUID(), b.familyName]);
        const par = await c.query(
          'INSERT INTO parents (id, family_id, email, display_name, password_hash, parental_consent) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
          [randomUUID(), fam.rows[0].id, b.email.toLowerCase(), b.displayName, hash, b.parentalConsent ?? null],
        );
        return { family: mapFamily(fam.rows[0]), parent: mapParent(par.rows[0]) };
      });
      const token = signParentToken(secret, expiresIn, { parentId: res.parent.id, familyId: res.family.id });
      return reply.code(201).send({ token, ...res });
    } catch (e: any) {
      if (e.code === '23505') throw new HttpError(409, 'email_taken', 'an account with this email already exists');
      throw e;
    }
  });

  app.post('/v1/auth/login', { config: limit(rl ? rl.loginMax : undefined) }, async (req) => {
    const b = LoginSchema.parse(req.body);
    const r = await pool.query('SELECT * FROM parents WHERE lower(email) = lower($1)', [b.email]);
    const row = r.rows[0];
    const ok = await bcrypt.compare(b.password, row?.password_hash ?? DUMMY_HASH);
    if (!row || !ok) throw new HttpError(401, 'invalid_credentials', 'invalid email or password');
    return { token: signParentToken(secret, expiresIn, { parentId: row.id, familyId: row.family_id }), parent: mapParent(row) };
  });

  // ------------------------------------------------------------------ children
  app.get('/v1/children', async (req) => {
    const { familyId } = requireParent(secret, req);
    const r = await pool.query('SELECT * FROM children WHERE family_id = $1 ORDER BY created_at', [familyId]);
    return r.rows.map(mapChild);
  });

  app.post('/v1/children', async (req, reply) => {
    const { familyId, parentId } = requireParent(secret, req);
    const b = CreateChildSchema.parse(req.body);
    // v1.4: per-child consent; falls back to the consent the parent gave at registration.
    const consent = b.parentalConsent ?? (await pool.query('SELECT parental_consent FROM parents WHERE id = $1', [parentId])).rows[0]?.parental_consent ?? null;
    const child = await svc.tx(async (c) => {
      const r = await c.query(
        'INSERT INTO children (id, family_id, display_name, birth_year, time_zone, parental_consent) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
        [randomUUID(), familyId, b.displayName, b.birthYear, b.timeZone ?? DEFAULT_TIME_ZONE, consent],
      );
      await svc.createInitialPolicy(c, r.rows[0].id, ageBandFor(b.birthYear));
      return mapChild(r.rows[0]);
    });
    return reply.code(201).send(child);
  });

  app.patch<{ Params: { id: string } }>('/v1/children/:id', async (req) => {
    const { familyId, parentId } = requireParent(secret, req);
    const cur = await svc.childForFamily(req.params.id, familyId);
    const b = PatchChildSchema.parse(req.body);
    const r = await pool.query(
      `UPDATE children SET display_name = COALESCE($2, display_name), birth_year = COALESCE($3, birth_year),
         time_zone = COALESCE($4, time_zone) WHERE id = $1 RETURNING *`,
      [req.params.id, b.displayName ?? null, b.birthYear ?? null, b.timeZone ?? null],
    );
    // Policy.timeZone mirrors Child.timeZone, so a zone change is a new policy version pushed to devices.
    if (b.timeZone && b.timeZone !== cur.time_zone) await svc.updatePolicy(req.params.id, (p) => p, parentId);
    return mapChild(r.rows[0]);
  });

  app.get<{ Params: { id: string } }>('/v1/children/:id/policy', async (req) => {
    const { familyId } = requireParent(secret, req);
    await svc.childForFamily(req.params.id, familyId);
    return svc.getPolicy(req.params.id);
  });

  app.put<{ Params: { id: string } }>('/v1/children/:id/policy', async (req) => {
    const { familyId, parentId } = requireParent(secret, req);
    await svc.childForFamily(req.params.id, familyId);
    const { bonusMinutesToday, ...body } = PolicyInputSchema.parse(req.body);
    return svc.updatePolicy(req.params.id, (cur) => ({ body, bonus: bonusMinutesToday ?? cur.bonus }), parentId);
  });

  app.post<{ Params: { id: string } }>('/v1/children/:id/lock', async (req, reply) => {
    const { familyId, parentId } = requireParent(secret, req);
    await svc.childForFamily(req.params.id, familyId);
    const { until } = LockSchema.parse(req.body ?? {});
    // Instant command first (lowest latency), then persist in policy so it survives offline/reboot.
    await svc.sendToChild(req.params.id, 'lock_now', until ? { until } : {});
    await svc.updatePolicy(req.params.id, ({ body, bonus }) => ({ body: { ...body, paused: true, pausedUntil: until ?? null }, bonus }), parentId);
    return reply.code(204).send();
  });

  app.post<{ Params: { id: string } }>('/v1/children/:id/unlock', async (req, reply) => {
    const { familyId, parentId } = requireParent(secret, req);
    await svc.childForFamily(req.params.id, familyId);
    await svc.sendToChild(req.params.id, 'unlock', {});
    await svc.updatePolicy(req.params.id, ({ body, bonus }) => ({ body: { ...body, paused: false, pausedUntil: null }, bonus }), parentId);
    return reply.code(204).send();
  });

  app.post<{ Params: { id: string } }>('/v1/children/:id/pairing-code', async (req, reply) => {
    const { familyId } = requireParent(secret, req);
    await svc.childForFamily(req.params.id, familyId);
    const expiresAt = new Date(Date.now() + PAIRING_TTL_MS);
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = newPairingCode();
      try {
        await pool.query('DELETE FROM pairing_codes WHERE expires_at < now() - interval \'1 day\'');
        await pool.query('INSERT INTO pairing_codes (code, child_id, expires_at) VALUES ($1,$2,$3)', [code, req.params.id, expiresAt]);
        return reply.code(201).send({ code, expiresAt: expiresAt.toISOString() });
      } catch (e: any) {
        if (e.code !== '23505') throw e;
      }
    }
    throw new Error('could not allocate pairing code');
  });

  app.get<{ Params: { id: string } }>('/v1/children/:id/devices', async (req) => {
    const { familyId } = requireParent(secret, req);
    await svc.childForFamily(req.params.id, familyId);
    const r = await pool.query('SELECT * FROM devices WHERE child_id = $1 AND revoked_at IS NULL ORDER BY created_at', [req.params.id]);
    return r.rows.map((d) => svc.mapDevice(d));
  });

  app.get<{ Params: { id: string } }>('/v1/children/:id/activity', async (req) => {
    const { familyId } = requireParent(secret, req);
    await svc.childForFamily(req.params.id, familyId);
    const q = ActivityQuerySchema.parse(req.query);
    const to = q.to ? new Date(q.to) : new Date();
    const from = q.from ? new Date(q.from) : new Date(to.getTime() - 24 * 3600_000);
    const r = await pool.query(
      `SELECT id, device_id, type, occurred_at, data FROM events
        WHERE child_id = $1 AND type IN ('app_usage','web_visit','location') AND occurred_at >= $2 AND occurred_at <= $3
        ORDER BY occurred_at LIMIT 10000`,
      [req.params.id, from, to],
    );
    const out = { appUsage: [] as unknown[], webVisits: [] as unknown[], locations: [] as unknown[] };
    for (const e of r.rows) {
      const item = { id: e.id, deviceId: e.device_id, occurredAt: new Date(e.occurred_at).toISOString(), ...e.data };
      if (e.type === 'app_usage') out.appUsage.push(item);
      else if (e.type === 'web_visit') out.webVisits.push(item);
      else out.locations.push(item);
    }
    return out;
  });

  // ------------------------------------------------------------------ alerts & requests
  app.get<{ Querystring: { unread?: string } }>('/v1/alerts', async (req) => {
    const { familyId } = requireParent(secret, req);
    const unread = req.query.unread === 'true';
    const r = await pool.query(
      `SELECT a.* FROM alerts a JOIN children c ON c.id = a.child_id
        WHERE c.family_id = $1 ${unread ? 'AND a.read = false' : ''} ORDER BY a.created_at DESC LIMIT 500`,
      [familyId],
    );
    return r.rows.map(mapAlert);
  });

  // Extension (not in contract): mark an alert read.
  app.post<{ Params: { id: string } }>('/v1/alerts/:id/read', async (req, reply) => {
    const { familyId } = requireParent(secret, req);
    if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw notFound('alert');
    const r = await pool.query(
      `UPDATE alerts a SET read = true FROM children c WHERE a.id = $1 AND c.id = a.child_id AND c.family_id = $2`,
      [req.params.id, familyId],
    );
    if (!r.rowCount) throw notFound('alert');
    return reply.code(204).send();
  });

  app.get<{ Querystring: { status?: string } }>('/v1/requests', async (req) => {
    const { familyId } = requireParent(secret, req);
    const status = req.query.status;
    if (status && !['pending', 'approved', 'denied'].includes(status)) throw new HttpError(400, 'validation_error', 'invalid status');
    const r = await pool.query(
      `SELECT r.* FROM requests r JOIN children c ON c.id = r.child_id
        WHERE c.family_id = $1 AND ($2::text IS NULL OR r.status = $2) ORDER BY r.created_at DESC LIMIT 500`,
      [familyId, status ?? null],
    );
    return r.rows.map(mapRequest);
  });

  app.post<{ Params: { id: string } }>('/v1/requests/:id/answer', async (req) => {
    const { familyId, parentId } = requireParent(secret, req);
    const b = AnswerSchema.parse(req.body);
    return svc.answerRequest(req.params.id, familyId, parentId, b.approved, b.minutes);
  });

  // ------------------------------------------------------------------ device endpoints
  app.post('/v1/devices/pair', { config: limit(rl ? rl.pairMax : undefined) }, async (req, reply) => {
    const b = PairSchema.parse(req.body);
    const code = b.code.toUpperCase().replace(/[\s-]/g, '');
    const token = newDeviceToken();
    const result = await svc.tx(async (c) => {
      const claimed = await c.query(
        `UPDATE pairing_codes SET used_at = now() WHERE code = $1 AND used_at IS NULL AND expires_at > now() RETURNING child_id`,
        [code],
      );
      if (!claimed.rowCount) throw new HttpError(400, 'invalid_code', 'pairing code is invalid, expired or already used');
      const childId = claimed.rows[0].child_id;
      const d = await c.query(
        `INSERT INTO devices (id, child_id, platform, model, os_version, agent_version, token_hash, last_seen_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7, now()) RETURNING *`,
        [randomUUID(), childId, b.platform, b.model, b.osVersion, b.agentVersion, hashToken(token)],
      );
      const child = await c.query('SELECT display_name, time_zone FROM children WHERE id = $1', [childId]);
      return {
        device: d.rows[0], childId, childDisplayName: child.rows[0].display_name, childTimeZone: child.rows[0].time_zone,
        policy: await svc.getPolicy(childId, c),
      };
    });
    await svc.pushDeviceStatus(result.device.id);
    return reply.code(201).send({
      deviceId: result.device.id, deviceToken: token, childId: result.childId, policy: result.policy,
      childDisplayName: result.childDisplayName, childTimeZone: result.childTimeZone,
    });
  });

  const requireDevice = async (req: any) => {
    const d = await svc.deviceByToken(bearer(req));
    if (!d) throw unauthorized('valid device token required');
    return d;
  };

  app.post('/v1/devices/events', async (req) => {
    const device = await requireDevice(req);
    const { events } = EventBatchSchema.parse(req.body);
    return svc.ingestEvents(device, events);
  });

  // v1.3: remove a device. Sends `release` first if online (waits for ack), then revokes the token.
  app.delete<{ Params: { id: string } }>('/v1/devices/:id', async (req) => {
    const { familyId } = requireParent(secret, req);
    return svc.removeDevice(req.params.id, familyId, opts.releaseAckTimeoutMs ?? 10_000);
  });

  app.post('/v1/devices/push-token', async (req, reply) => {
    const device = await requireDevice(req);
    const b = PushTokenSchema.parse(req.body);
    await pool.query('UPDATE devices SET push_provider = $2, push_token = $3, push_token_updated_at = now() WHERE id = $1', [
      device.id, b.provider, b.token,
    ]);
    return reply.code(204).send();
  });

  app.get('/v1/devices/policy', async (req, reply) => {
    const released = await svc.pendingReleaseByToken(bearer(req));
    if (released) {
      // HTTP-only agents: hand over the release command once (ticket consumed on delivery).
      await svc.markReleaseDelivered(released.id, true);
      return reply.code(410).send({ error: 'device_removed', message: 'device was removed by a parent', command: svc.releaseCommand(released.command_id) });
    }
    const device = await requireDevice(req);
    await pool.query('UPDATE devices SET last_seen_at = now(), offline_alerted = false WHERE id = $1', [device.id]);
    return svc.getPolicy(device.child_id);
  });

  // ------------------------------------------------------------------ WebSockets
  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
  const alive = new WeakMap<WebSocket, boolean>();

  app.server.on('upgrade', async (req, socket, head) => {
    try {
      const url = new URL(req.url ?? '/', 'http://x');
      const token = url.searchParams.get('token') ?? (req.headers.authorization?.replace(/^Bearer\s+/i, '') || undefined);
      if (url.pathname === '/v1/devices/ws') {
        const device = await svc.deviceByToken(token ?? undefined);
        if (device) return wss.handleUpgrade(req, socket, head, (ws) => onDevice(ws, device));
        // Removed device with an unconsumed one-time release ticket: accept once, in release-only mode.
        const released = await svc.pendingReleaseByToken(token ?? undefined);
        if (released) return wss.handleUpgrade(req, socket, head, (ws) => onReleasedDevice(ws, released));
        return reject(socket, 401);
      } else if (url.pathname === '/v1/parents/ws') {
        const claims = verifyParentToken(secret, token ?? undefined);
        if (!claims) return reject(socket, 401);
        wss.handleUpgrade(req, socket, head, (ws) => onParent(ws, claims.familyId));
      } else {
        reject(socket, 404);
      }
    } catch (err) {
      app.log.error(err);
      reject(socket, 500);
    }
  });

  function reject(socket: any, status: number) {
    const text = status === 401 ? 'Unauthorized' : status === 404 ? 'Not Found' : 'Internal Server Error';
    socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    socket.destroy();
  }

  async function onDevice(ws: WebSocket, device: any) {
    alive.set(ws, true);
    ws.on('pong', () => alive.set(ws, true));
    hub.addDevice(device.id, device.child_id, ws);
    // Serialise message handling per socket so events are processed in order.
    let chain: Promise<unknown> = Promise.resolve();
    ws.on('message', (raw) => {
      chain = chain.then(async () => {
        let msg: any;
        try {
          msg = JSON.parse(raw.toString());
        } catch {
          return ws.send(JSON.stringify({ error: 'invalid_json' }));
        }
        const fresh = (await pool.query('SELECT * FROM devices WHERE id = $1 AND revoked_at IS NULL', [device.id])).rows[0];
        if (!fresh) return ws.close(4001, 'device revoked');
        if (msg && typeof msg.commandId === 'string' && !msg.type) {
          await svc.ackCommand(device.id, msg.commandId);
          await pool.query('UPDATE devices SET last_seen_at = now() WHERE id = $1', [device.id]);
          return;
        }
        const events = Array.isArray(msg?.events) ? msg.events : [msg];
        const res = await svc.ingestEvents(fresh, events);
        if (res.rejected.length) ws.send(JSON.stringify({ error: 'rejected_events', rejected: res.rejected }));
      }).catch((err) => app.log.error(err));
    });
    ws.on('close', async () => {
      if (hub.removeDevice(device.id, ws)) {
        await pool.query('UPDATE devices SET last_seen_at = now() WHERE id = $1', [device.id]).catch(() => {});
        await svc.pushDeviceStatus(device.id).catch(() => {});
      }
    });
    ws.on('error', () => {});
    try {
      await pool.query('UPDATE devices SET last_seen_at = now(), offline_alerted = false WHERE id = $1', [device.id]);
      await svc.syncDeviceOnConnect(device);
      await svc.pushDeviceStatus(device.id);
    } catch (err) {
      app.log.error(err);
    }
  }

  function onReleasedDevice(ws: WebSocket, released: { id: string; command_id: string }) {
    alive.set(ws, true);
    ws.on('pong', () => alive.set(ws, true));
    ws.on('error', () => {});
    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg?.commandId === released.command_id) {
          await svc.markReleaseDelivered(released.id, true);
          ws.close(4001, 'device removed');
        }
      } catch { /* ignore everything else: this socket only carries the release */ }
    });
    ws.send(JSON.stringify(svc.releaseCommand(released.command_id)));
    svc.markReleaseDelivered(released.id, false).catch((err) => app.log.error(err));
  }

  function onParent(ws: WebSocket, familyId: string) {
    alive.set(ws, true);
    ws.on('pong', () => alive.set(ws, true));
    hub.addParent(familyId, ws);
    ws.on('close', () => hub.removeParent(familyId, ws));
    ws.on('error', () => {});
    ws.on('message', () => {}); // parents do not send anything yet
  }

  // Heartbeat: drop dead sockets every 30 s.
  const pingTimer = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.get(ws)) { ws.terminate(); continue; }
      alive.set(ws, false);
      ws.ping();
    }
  }, 30_000);
  pingTimer.unref();

  // Offline detection job.
  let offlineTimer: NodeJS.Timeout | undefined;
  const threshold = opts.offlineThresholdMinutes ?? 30;
  if ((opts.offlineCheckIntervalMs ?? 60_000) > 0) {
    offlineTimer = setInterval(() => {
      svc.checkOfflineDevices(threshold).catch((err) => app.log.error(err));
    }, opts.offlineCheckIntervalMs ?? 60_000);
    offlineTimer.unref();
  }

  app.addHook('onClose', async () => {
    clearInterval(pingTimer);
    if (offlineTimer) clearInterval(offlineTimer);
    hub.closeAll();
    wss.close();
    if (ownsPool) await pool.end();
  });

  return { app, svc, hub, pool };
}

declare module 'fastify' {
  interface FastifyInstance { svc: Services }
}
