import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startTestServer, openWs, registerParent, createChild, pairDevice, ev, type TestServer } from './helpers.js';
import { localDayMinute } from '../src/tz.js';

let s: TestServer;
beforeAll(async () => { s = await startTestServer({ releaseAckTimeoutMs: 600 }); });
afterAll(async () => { await s?.close(); });

const year = new Date().getUTCFullYear() - 10;

describe('v1.1/v1.3 time zones', () => {
  it('defaults Child.timeZone to Asia/Dubai, accepts IANA zones, rejects junk', async () => {
    const { token } = await registerParent(s);
    const def = await createChild(s, token);
    expect(def.timeZone).toBe('Asia/Dubai');
    const ny = await s.api('POST', '/v1/children', { token, body: { displayName: 'NY', birthYear: year, timeZone: 'America/New_York' } });
    expect(ny.status).toBe(201);
    expect(ny.body.timeZone).toBe('America/New_York');
    const bad = await s.api('POST', '/v1/children', { token, body: { displayName: 'X', birthYear: year, timeZone: 'Mars/Olympus' } });
    expect(bad.status).toBe(400);
    expect((await s.api('GET', `/v1/children/${def.id}/policy`, { token })).body.timeZone).toBe('Asia/Dubai');
  });

  it('pair response has childTimeZone; PATCH timeZone bumps + pushes policy with the new zone', async () => {
    const { token } = await registerParent(s);
    const child = await createChild(s, token);
    const dev = await pairDevice(s, token, child.id);
    expect((dev as any).childTimeZone).toBe('Asia/Dubai');
    expect(dev.policy.timeZone).toBe('Asia/Dubai');
    const device = await openWs(`${s.wsBase}/v1/devices/ws?token=${dev.deviceToken}`);
    await device.waitFor((m) => m.type === 'policy_update' && m.data.policy.version === 1);

    const patch = await s.api('PATCH', `/v1/children/${child.id}`, { token, body: { timeZone: 'Europe/London', displayName: 'Sammy' } });
    expect(patch.status).toBe(200);
    expect(patch.body).toMatchObject({ timeZone: 'Europe/London', displayName: 'Sammy' });
    const push = await device.waitFor((m) => m.type === 'policy_update' && m.data.policy.version === 2);
    expect(push.data.policy.timeZone).toBe('Europe/London');

    expect((await s.api('PATCH', `/v1/children/${child.id}`, { token, body: { timeZone: 'Nope/Nope' } })).status).toBe(400);
    expect((await s.api('PATCH', `/v1/children/${child.id}`, { token, body: {} })).status).toBe(400);
    const other = await registerParent(s);
    expect((await s.api('PATCH', `/v1/children/${child.id}`, { token: other.token, body: { displayName: 'x' } })).status).toBe(404);
    device.close();
  });

  it('bonusMinutesToday resets by the child-local date', async () => {
    const { token } = await registerParent(s);
    // UTC+14 vs UTC-11: 25 h apart, so the local dates always differ.
    const child = (await s.api('POST', '/v1/children', { token, body: { displayName: 'K', birthYear: year, timeZone: 'Pacific/Kiritimati' } })).body;
    const cur = (await s.api('GET', `/v1/children/${child.id}/policy`, { token })).body;
    const put = await s.api('PUT', `/v1/children/${child.id}/policy`, { token, body: { ...cur, bonusMinutesToday: 30 } });
    expect(put.body.bonusMinutesToday).toBe(30);
    await s.pool.query("UPDATE children SET time_zone = 'Pacific/Pago_Pago' WHERE id = $1", [child.id]);
    expect((await s.api('GET', `/v1/children/${child.id}/policy`, { token })).body.bonusMinutesToday).toBe(0);
  });

  it('offline alert skips schedules evaluated in the child zone', async () => {
    const { token } = await registerParent(s);
    const child = (await s.api('POST', '/v1/children', { token, body: { displayName: 'T', birthYear: year, timeZone: 'Asia/Tokyo' } })).body;
    const dev = await pairDevice(s, token, child.id);
    const { minute } = localDayMinute(new Date(), 'Asia/Tokyo');
    const fmt = (m: number) => { const x = ((m % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
    // Active now in Tokyo (local now ± 1 h); in UTC that window is 9 h away, i.e. not active.
    const sched = { id: 's', name: 'Quiet', days: [0, 1, 2, 3, 4, 5, 6], start: fmt(minute - 60), end: fmt(minute + 60), mode: 'block_all' };
    const cur = (await s.api('GET', `/v1/children/${child.id}/policy`, { token })).body;
    await s.api('PUT', `/v1/children/${child.id}/policy`, { token, body: { ...cur, schedules: [sched] } });
    await s.pool.query("UPDATE devices SET last_seen_at = now() - interval '31 minutes' WHERE id = $1", [dev.deviceId]);
    expect(await s.svc.checkOfflineDevices(30)).toBe(0);
    await s.api('PUT', `/v1/children/${child.id}/policy`, { token, body: { ...cur, schedules: [] } });
    expect(await s.svc.checkOfflineDevices(30)).toBe(1);
  });

  it('localDayMinute converts correctly', () => {
    expect(localDayMinute(new Date('2026-12-05T21:30:00Z'), 'Asia/Dubai')).toEqual({ day: 0, minute: 90 }); // Sun 01:30
    expect(localDayMinute(new Date('2026-12-05T21:30:00Z'), 'UTC')).toEqual({ day: 6, minute: 21 * 60 + 30 });
  });
});

describe('v1.3 request eventId', () => {
  it('Request.eventId and request_answer.data.eventId carry the device event id', async () => {
    const { token } = await registerParent(s);
    const child = await createChild(s, token);
    const dev = await pairDevice(s, token, child.id);
    const device = await openWs(`${s.wsBase}/v1/devices/ws?token=${dev.deviceToken}`);
    const e = ev('request', { kind: 'more_time', minutes: 10 });
    device.send(e);
    await expect.poll(async () => (await s.api('GET', '/v1/requests?status=pending', { token })).body.length).toBe(1);
    const req = (await s.api('GET', '/v1/requests?status=pending', { token })).body[0];
    expect(req.eventId).toBe(e.id);
    const ans = await s.api('POST', `/v1/requests/${req.id}/answer`, { token, body: { approved: true } });
    expect(ans.body).toMatchObject({ eventId: e.id, answeredMinutes: 10, status: 'approved' });
    const cmd = await device.waitFor((m) => m.type === 'request_answer');
    expect(cmd.data).toEqual({ requestId: req.id, eventId: e.id, approved: true, minutes: 10 });
    device.close();
  });
});

const closed = (ws: { ws: import('ws').WebSocket }) =>
  new Promise<number>((resolve) => ws.ws.once('close', (code) => resolve(code)));

describe('v1.3 device removal', () => {
  it('online device: release -> ack -> revoked', async () => {
    const { token } = await registerParent(s);
    const child = await createChild(s, token);
    const dev = await pairDevice(s, token, child.id);
    const device = await openWs(`${s.wsBase}/v1/devices/ws?token=${dev.deviceToken}`);
    device.ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.type === 'release') device.send({ commandId: m.id });
    });
    const parent = await openWs(`${s.wsBase}/v1/parents/ws?token=${token}`);
    const gone = closed(device);
    const del = await s.api('DELETE', `/v1/devices/${dev.deviceId}`, { token });
    expect(del.status).toBe(200);
    expect(del.body).toEqual({ deviceId: dev.deviceId, released: true, releasePending: false });
    expect(await gone).toBe(4001);
    await parent.waitFor((m) => m.kind === 'device_status' && m.payload.removed === true);
    expect((await s.api('GET', '/v1/devices/policy', { token: dev.deviceToken })).status).toBe(401);
    await expect(openWs(`${s.wsBase}/v1/devices/ws?token=${dev.deviceToken}`)).rejects.toThrow(/401/);
    expect((await s.api('GET', `/v1/children/${child.id}/devices`, { token })).body).toHaveLength(0);
    parent.close();
  });

  it('online device that does not ack in time: revoked, release re-delivered once on reconnect', async () => {
    const { token } = await registerParent(s);
    const child = await createChild(s, token);
    const dev = await pairDevice(s, token, child.id);
    const device = await openWs(`${s.wsBase}/v1/devices/ws?token=${dev.deviceToken}`);
    const del = await s.api('DELETE', `/v1/devices/${dev.deviceId}`, { token });
    expect(del.body).toMatchObject({ released: false, releasePending: true });
    await device.waitFor((m) => m.type === 'release');

    const again = await openWs(`${s.wsBase}/v1/devices/ws?token=${dev.deviceToken}`);
    const rel = await again.waitFor((m) => m.type === 'release');
    const gone = closed(again);
    again.send({ commandId: rel.id });
    expect(await gone).toBe(4001);
    await expect(openWs(`${s.wsBase}/v1/devices/ws?token=${dev.deviceToken}`)).rejects.toThrow(/401/);
  });

  it('offline device: revoked immediately, release delivered on next WS connect (ticket is one-time)', async () => {
    const { token } = await registerParent(s);
    const child = await createChild(s, token);
    const dev = await pairDevice(s, token, child.id);
    const t0 = Date.now();
    const del = await s.api('DELETE', `/v1/devices/${dev.deviceId}`, { token });
    expect(Date.now() - t0).toBeLessThan(500); // no ack wait when offline
    expect(del.body).toMatchObject({ released: false, releasePending: true });
    // Normal APIs are closed to the revoked token...
    expect((await s.api('POST', '/v1/devices/events', { token: dev.deviceToken, body: { events: [] } })).status).toBe(401);
    // ...but the WS accepts it once to deliver `release`.
    const ws = await openWs(`${s.wsBase}/v1/devices/ws?token=${dev.deviceToken}`);
    const rel = await ws.waitFor((m) => m.type === 'release');
    expect(rel.data).toEqual({});
    ws.send(ev('heartbeat', { batteryPct: 50, appliedPolicyVersion: 1 })); // ignored in release-only mode
    const gone = closed(ws);
    ws.send({ commandId: rel.id });
    expect(await gone).toBe(4001);
    await expect(openWs(`${s.wsBase}/v1/devices/ws?token=${dev.deviceToken}`)).rejects.toThrow(/401/);
  });

  it('offline HTTP-only device gets release as 410 from GET /v1/devices/policy, once', async () => {
    const { token } = await registerParent(s);
    const child = await createChild(s, token);
    const dev = await pairDevice(s, token, child.id);
    await s.api('DELETE', `/v1/devices/${dev.deviceId}`, { token });
    const r = await s.api('GET', '/v1/devices/policy', { token: dev.deviceToken });
    expect(r.status).toBe(410);
    expect(r.body.command.type).toBe('release');
    expect((await s.api('GET', '/v1/devices/policy', { token: dev.deviceToken })).status).toBe(401);
  });

  it("cannot remove another family's device; unknown id is 404", async () => {
    const a = await registerParent(s);
    const b = await registerParent(s);
    const child = await createChild(s, a.token);
    const dev = await pairDevice(s, a.token, child.id);
    expect((await s.api('DELETE', `/v1/devices/${dev.deviceId}`, { token: b.token })).status).toBe(404);
    expect((await s.api('DELETE', `/v1/devices/not-a-uuid`, { token: a.token })).status).toBe(404);
    expect((await s.api('DELETE', `/v1/devices/${dev.deviceId}`)).status).toBe(401);
    expect((await s.api('GET', `/v1/children/${child.id}/devices`, { token: a.token })).body).toHaveLength(1);
  });
});

describe('v1.3 push token', () => {
  it('stores the push token for the authenticated device', async () => {
    const { token } = await registerParent(s);
    const child = await createChild(s, token);
    const dev = await pairDevice(s, token, child.id);
    const r = await s.api('POST', '/v1/devices/push-token', { token: dev.deviceToken, body: { provider: 'fcm', token: 'fcm-abc' } });
    expect(r.status).toBe(204);
    const row = (await s.pool.query('SELECT push_provider, push_token FROM devices WHERE id = $1', [dev.deviceId])).rows[0];
    expect(row).toEqual({ push_provider: 'fcm', push_token: 'fcm-abc' });
    expect((await s.api('POST', '/v1/devices/push-token', { token: dev.deviceToken, body: { provider: 'sms', token: 'x' } })).status).toBe(400);
    expect((await s.api('POST', '/v1/devices/push-token', { body: { provider: 'fcm', token: 'x' } })).status).toBe(401);
  });
});

describe('rate limiting', () => {
  it('limits /v1/auth/login and /v1/devices/pair per IP', async () => {
    const limited = await startTestServer({ keepData: true, rateLimit: { loginMax: 3, pairMax: 3, timeWindowMs: 60_000 } });
    try {
      const login = () => limited.api('POST', '/v1/auth/login', { body: { email: 'nobody@example.com', password: 'wrong-password' } });
      for (let i = 0; i < 3; i++) expect((await login()).status).toBe(401);
      const blocked = await login();
      expect(blocked.status).toBe(429);
      expect(blocked.body.error).toBe('rate_limited');

      const pair = () => limited.api('POST', '/v1/devices/pair', { body: { code: 'AAAAAAAA', platform: 'android', model: 'x', osVersion: '1', agentVersion: '1' } });
      for (let i = 0; i < 3; i++) expect((await pair()).status).toBe(400);
      expect((await pair()).status).toBe(429);
      // other routes are not limited
      expect((await limited.api('GET', '/health')).status).toBe(200);
    } finally {
      await limited.close();
    }
  });
});
