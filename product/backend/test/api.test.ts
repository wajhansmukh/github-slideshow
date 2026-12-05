import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startTestServer, openWs, registerParent, createChild, pairDevice, ev, type TestServer } from './helpers.js';

let s: TestServer;
beforeAll(async () => { s = await startTestServer(); });
afterAll(async () => { await s?.close(); });

describe('auth', () => {
  it('registers and logs in', async () => {
    const reg = await registerParent(s, 'Smiths');
    expect(reg.token).toBeTypeOf('string');
    expect(reg.family.name).toBe('Smiths');
    expect(reg.parent.familyId).toBe(reg.family.id);

    const login = await s.api('POST', '/v1/auth/login', { body: { email: reg.email.toUpperCase(), password: reg.password } });
    expect(login.status).toBe(200);
    expect(login.body.parent.id).toBe(reg.parent.id);

    const bad = await s.api('POST', '/v1/auth/login', { body: { email: reg.email, password: 'wrong password' } });
    expect(bad.status).toBe(401);

    const dup = await s.api('POST', '/v1/auth/register', { body: { email: reg.email, password: 'whatever123', displayName: 'X', familyName: 'Y' } });
    expect(dup.status).toBe(409);
  });

  it('rejects missing / invalid tokens', async () => {
    expect((await s.api('GET', '/v1/children')).status).toBe(401);
    expect((await s.api('GET', '/v1/children', { token: 'garbage' })).status).toBe(401);
  });
});

describe('children & policy', () => {
  it('creates a child with a default v1 policy', async () => {
    const { token } = await registerParent(s);
    const child = await createChild(s, token, 'Ava', new Date().getUTCFullYear() - 6);
    expect(child.ageBand).toBe('under8');
    const list = await s.api('GET', '/v1/children', { token });
    expect(list.body).toHaveLength(1);
    const pol = await s.api('GET', `/v1/children/${child.id}/policy`, { token });
    expect(pol.status).toBe(200);
    expect(pol.body.version).toBe(1);
    expect(pol.body.web.blockedCategories).toContain('adult');
    expect(pol.body.bonusMinutesToday).toBe(0);

    const bad = await s.api('POST', '/v1/children', { token, body: { displayName: 'Old', birthYear: 1970 } });
    expect(bad.status).toBe(400);
  });
});

describe('pairing', () => {
  it('pairs a device with a single-use 8-char code', async () => {
    const { token } = await registerParent(s);
    const child = await createChild(s, token);
    const pc = await s.api('POST', `/v1/children/${child.id}/pairing-code`, { token });
    expect(pc.status).toBe(201);
    expect(pc.body.code).toMatch(/^[A-Z2-9]{8}$/);
    const ttl = new Date(pc.body.expiresAt).getTime() - Date.now();
    expect(ttl).toBeGreaterThan(14 * 60_000);
    expect(ttl).toBeLessThanOrEqual(15 * 60_000);

    const body = { code: pc.body.code.toLowerCase(), platform: 'windows', model: 'Surface', osVersion: '11', agentVersion: '0.1.0' };
    const pair = await s.api('POST', '/v1/devices/pair', { body });
    expect(pair.status).toBe(201);
    expect(pair.body.childId).toBe(child.id);
    expect(pair.body.deviceToken.length).toBeGreaterThan(30);
    expect(pair.body.policy.version).toBe(1);

    const reuse = await s.api('POST', '/v1/devices/pair', { body });
    expect(reuse.status).toBe(400);

    const devices = await s.api('GET', `/v1/children/${child.id}/devices`, { token });
    expect(devices.body).toHaveLength(1);
    expect(devices.body[0]).toMatchObject({ platform: 'windows', tamperState: 'ok', online: true });

    const devPolicy = await s.api('GET', '/v1/devices/policy', { token: pair.body.deviceToken });
    expect(devPolicy.status).toBe(200);
    expect((await s.api('GET', '/v1/devices/policy', { token: 'nope' })).status).toBe(401);
  });

  it('rejects expired codes', async () => {
    const { token } = await registerParent(s);
    const child = await createChild(s, token);
    const pc = await s.api('POST', `/v1/children/${child.id}/pairing-code`, { token });
    await s.pool.query("UPDATE pairing_codes SET expires_at = now() - interval '1 second' WHERE code = $1", [pc.body.code]);
    const pair = await s.api('POST', '/v1/devices/pair', { body: { code: pc.body.code, platform: 'ios', model: 'iPad', osVersion: '18', agentVersion: '0.1' } });
    expect(pair.status).toBe(400);
  });
});

describe('realtime', () => {
  it('pushes policy_update to a connected device within 3 s and records the ack', async () => {
    const { token } = await registerParent(s);
    const child = await createChild(s, token);
    const dev = await pairDevice(s, token, child.id);
    const device = await openWs(`${s.wsBase}/v1/devices/ws?token=${dev.deviceToken}`);
    // device starts at applied v0 -> server syncs current policy on connect
    await device.waitFor((m) => m.type === 'policy_update' && m.data.policy.version === 1);

    const cur = (await s.api('GET', `/v1/children/${child.id}/policy`, { token })).body;
    const started = Date.now();
    const put = await s.api('PUT', `/v1/children/${child.id}/policy`, {
      token,
      body: { ...cur, version: 999, dailyBudgetMinutes: 90, schedules: [{ id: 'bed', name: 'Bedtime', days: [0, 1, 2, 3, 4, 5, 6], start: '21:00', end: '07:00', mode: 'block_all' }] },
    });
    expect(put.status).toBe(200);
    expect(put.body.version).toBe(2);
    const cmd = await device.waitFor((m) => m.type === 'policy_update' && m.data.policy.version === 2, 3000);
    expect(Date.now() - started).toBeLessThan(3000);
    expect(cmd.data.policy.dailyBudgetMinutes).toBe(90);
    expect(cmd.id).toBeTypeOf('string');

    device.send(ev('policy_applied', { version: 2 }));
    await expect.poll(async () => (await s.api('GET', `/v1/children/${child.id}/devices`, { token })).body[0].appliedPolicyVersion, { timeout: 2000 }).toBe(2);
    device.close();
  });

  it('lock/unlock sends lock_now + unlock and persists paused', async () => {
    const { token } = await registerParent(s);
    const child = await createChild(s, token);
    const dev = await pairDevice(s, token, child.id);
    const device = await openWs(`${s.wsBase}/v1/devices/ws?token=${dev.deviceToken}`);
    expect((await s.api('POST', `/v1/children/${child.id}/lock`, { token, body: {} })).status).toBe(204);
    await device.waitFor((m) => m.type === 'lock_now');
    await device.waitFor((m) => m.type === 'policy_update' && m.data.policy.paused === true);
    expect((await s.api('POST', `/v1/children/${child.id}/unlock`, { token })).status).toBe(204);
    await device.waitFor((m) => m.type === 'unlock');
    expect((await s.api('GET', `/v1/children/${child.id}/policy`, { token })).body.paused).toBe(false);
    device.close();
  });

  it('tamper event -> critical alert pushed on parent WS', async () => {
    const { token } = await registerParent(s);
    const child = await createChild(s, token);
    const dev = await pairDevice(s, token, child.id);
    const parent = await openWs(`${s.wsBase}/v1/parents/ws?token=${token}`);

    const res = await s.api('POST', '/v1/devices/events', { token: dev.deviceToken, body: { events: [ev('tamper', { kind: 'admin_removed' })] } });
    expect(res.body.accepted).toBe(1);
    const push = await parent.waitFor((m) => m.kind === 'alert' && m.payload.type === 'tamper', 3000);
    expect(push.payload.severity).toBe('critical');
    expect(push.payload.childId).toBe(child.id);

    const alerts = await s.api('GET', '/v1/alerts?unread=true', { token });
    expect(alerts.body.some((a: any) => a.type === 'tamper' && a.severity === 'critical')).toBe(true);
    const devs = await s.api('GET', `/v1/children/${child.id}/devices`, { token });
    expect(devs.body[0].tamperState).toBe('compromised');
    parent.close();
  });

  it('creates the other automatic alerts and stores activity', async () => {
    const { token } = await registerParent(s);
    const child = await createChild(s, token);
    const dev = await pairDevice(s, token, child.id);
    const res = await s.api('POST', '/v1/devices/events', {
      token: dev.deviceToken,
      body: {
        events: [
          ev('app_installed', { appId: 'com.game', appName: 'Game' }),
          ev('web_visit', { domain: 'bad.example', category: 'adult', blocked: true }),
          ev('web_visit', { domain: 'https://x.com/path?q=1', blocked: false }), // rejected: full URL
          ev('app_usage', { appId: 'com.game', minutes: 12, date: '2026-12-04' }),
          ev('location', { lat: 1, lng: 2, accuracyMeters: 10 }),
        ],
      },
    });
    expect(res.body.accepted).toBe(4);
    expect(res.body.rejected).toHaveLength(1);
    const types = (await s.api('GET', '/v1/alerts', { token })).body.map((a: any) => `${a.type}:${a.severity}`);
    expect(types).toEqual(expect.arrayContaining(['app_installed:info', 'web_blocked_adult:warning']));
    const act = await s.api('GET', `/v1/children/${child.id}/activity`, { token });
    expect(act.body.appUsage).toHaveLength(1);
    expect(act.body.webVisits).toHaveLength(1);
    expect(act.body.locations).toHaveLength(1);
  });

  it('offline job raises a warning once', async () => {
    const { token } = await registerParent(s);
    const child = await createChild(s, token);
    const dev = await pairDevice(s, token, child.id);
    await s.pool.query("UPDATE devices SET last_seen_at = now() - interval '31 minutes' WHERE id = $1", [dev.deviceId]);
    expect(await s.svc.checkOfflineDevices(30)).toBe(1);
    expect(await s.svc.checkOfflineDevices(30)).toBe(0);
    const alerts = (await s.api('GET', '/v1/alerts', { token })).body;
    expect(alerts.filter((a: any) => a.type === 'device_offline' && a.severity === 'warning')).toHaveLength(1);
  });
});

describe('requests', () => {
  it('approve more_time adds bonus minutes, bumps policy and sends request_answer', async () => {
    const { token } = await registerParent(s);
    const child = await createChild(s, token);
    const dev = await pairDevice(s, token, child.id);
    const device = await openWs(`${s.wsBase}/v1/devices/ws?token=${dev.deviceToken}`);
    const parent = await openWs(`${s.wsBase}/v1/parents/ws?token=${token}`);

    device.send(ev('request', { kind: 'more_time', minutes: 15, message: 'finishing homework video' }));
    const reqPush = await parent.waitFor((m) => m.kind === 'request');
    await parent.waitFor((m) => m.kind === 'alert' && m.payload.type === 'request' && m.payload.severity === 'info');

    const pending = await s.api('GET', '/v1/requests?status=pending', { token });
    expect(pending.body).toHaveLength(1);
    const reqId = pending.body[0].id;
    expect(reqId).toBe(reqPush.payload.id);

    const ans = await s.api('POST', `/v1/requests/${reqId}/answer`, { token, body: { approved: true, minutes: 20 } });
    expect(ans.status).toBe(200);
    expect(ans.body.status).toBe('approved');
    const answer = await device.waitFor((m) => m.type === 'request_answer');
    expect(answer.data).toEqual({ requestId: reqId, eventId: pending.body[0].eventId, approved: true, minutes: 20 });
    const upd = await device.waitFor((m) => m.type === 'policy_update' && m.data.policy.bonusMinutesToday === 20);
    expect(upd.data.policy.version).toBe(2);

    const again = await s.api('POST', `/v1/requests/${reqId}/answer`, { token, body: { approved: false } });
    expect(again.status).toBe(409);
    expect((await s.api('GET', '/v1/requests?status=pending', { token })).body).toHaveLength(0);
    device.close();
    parent.close();
  });

  it('deny sends request_answer without changing the policy', async () => {
    const { token } = await registerParent(s);
    const child = await createChild(s, token);
    const dev = await pairDevice(s, token, child.id);
    await s.api('POST', '/v1/devices/events', { token: dev.deviceToken, body: { events: [ev('request', { kind: 'unblock_site', target: 'example.org' })] } });
    const reqId = (await s.api('GET', '/v1/requests?status=pending', { token })).body[0].id;
    const ans = await s.api('POST', `/v1/requests/${reqId}/answer`, { token, body: { approved: false } });
    expect(ans.body.status).toBe('denied');
    expect((await s.api('GET', `/v1/children/${child.id}/policy`, { token })).body.version).toBe(1);
  });
});

describe('authorization', () => {
  it("a parent cannot read or modify another family's child", async () => {
    const a = await registerParent(s, 'A');
    const b = await registerParent(s, 'B');
    const childA = await createChild(s, a.token);
    for (const [m, p] of [
      ['GET', `/v1/children/${childA.id}/policy`],
      ['GET', `/v1/children/${childA.id}/devices`],
      ['GET', `/v1/children/${childA.id}/activity`],
      ['POST', `/v1/children/${childA.id}/pairing-code`],
      ['POST', `/v1/children/${childA.id}/lock`],
    ] as const) {
      expect((await s.api(m, p, { token: b.token, body: m === 'POST' ? {} : undefined })).status).toBe(404);
    }
    const put = await s.api('PUT', `/v1/children/${childA.id}/policy`, { token: b.token, body: {} });
    expect(put.status).toBe(404);
    expect((await s.api('GET', '/v1/children', { token: b.token })).body).toHaveLength(0);

    // requests and alerts are family-scoped too
    const dev = await pairDevice(s, a.token, childA.id);
    await s.api('POST', '/v1/devices/events', { token: dev.deviceToken, body: { events: [ev('request', { kind: 'more_time', minutes: 5 })] } });
    const reqId = (await s.api('GET', '/v1/requests', { token: a.token })).body[0].id;
    expect((await s.api('GET', '/v1/requests', { token: b.token })).body).toHaveLength(0);
    expect((await s.api('GET', '/v1/alerts', { token: b.token })).body).toHaveLength(0);
    expect((await s.api('POST', `/v1/requests/${reqId}/answer`, { token: b.token, body: { approved: true } })).status).toBe(404);
    // a device token is not a parent token
    expect((await s.api('GET', '/v1/children', { token: dev.deviceToken })).status).toBe(401);
  });
});

describe('websocket auth', () => {
  it('rejects bad tokens on both sockets', async () => {
    await expect(openWs(`${s.wsBase}/v1/devices/ws?token=bad`)).rejects.toThrow(/401/);
    await expect(openWs(`${s.wsBase}/v1/parents/ws?token=bad`)).rejects.toThrow(/401/);
  });
});
