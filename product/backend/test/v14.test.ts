import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startTestServer, registerParent, createChild, pairDevice, ev, type TestServer } from './helpers.js';

let s: TestServer;
beforeAll(async () => { s = await startTestServer({ corsOrigins: ['http://dash.example'] }); });
afterAll(async () => { await s?.close(); });

const year = new Date().getUTCFullYear() - 9;
const consent = { given: true, method: 'card_check', version: '2026-12', at: '2026-12-05T10:00:00Z' };

describe('v1.4 CORS', () => {
  it('allows configured origins only', async () => {
    const pre = await fetch(`${s.base}/v1/children`, {
      method: 'OPTIONS',
      headers: { origin: 'http://dash.example', 'access-control-request-method': 'PUT', 'access-control-request-headers': 'authorization,content-type' },
    });
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-origin')).toBe('http://dash.example');
    expect(pre.headers.get('access-control-allow-methods')).toContain('PUT');
    const ok = await fetch(`${s.base}/health`, { headers: { origin: 'http://dash.example' } });
    expect(ok.headers.get('access-control-allow-origin')).toBe('http://dash.example');
    const evil = await fetch(`${s.base}/health`, { headers: { origin: 'http://evil.example' } });
    expect(evil.headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('v1.4 parental consent', () => {
  it('stores consent per child, defaulting to the consent given at registration', async () => {
    const reg = await s.api('POST', '/v1/auth/register', {
      body: { email: `c${Date.now()}@example.com`, password: 'correct horse', displayName: 'P', familyName: 'F', parentalConsent: consent },
    });
    expect(reg.status).toBe(201);
    const token = reg.body.token;
    const inherited = await createChild(s, token);
    expect(inherited.parentalConsent).toEqual(consent);
    const own = { ...consent, method: 'id_document', version: '2026-12b' };
    const explicit = await s.api('POST', '/v1/children', { token, body: { displayName: 'B', birthYear: year, parentalConsent: own } });
    expect(explicit.body.parentalConsent).toEqual(own);
    const list = (await s.api('GET', '/v1/children', { token })).body;
    expect(list.map((c: any) => c.parentalConsent.method).sort()).toEqual(['card_check', 'id_document']);
  });

  it('rejects consent that is not given or malformed; consent stays optional', async () => {
    const { token } = await registerParent(s);
    expect((await createChild(s, token)).parentalConsent).toBeNull();
    const bad1 = await s.api('POST', '/v1/children', { token, body: { displayName: 'X', birthYear: year, parentalConsent: { ...consent, given: false } } });
    expect(bad1.status).toBe(400);
    const bad2 = await s.api('POST', '/v1/children', { token, body: { displayName: 'X', birthYear: year, parentalConsent: { given: true } } });
    expect(bad2.status).toBe(400);
  });
});

describe('v1.4 Request.answeredMinutes', () => {
  it('returns answeredMinutes plus deprecated approvedMinutes alias', async () => {
    const { token } = await registerParent(s);
    const child = await createChild(s, token);
    const dev = await pairDevice(s, token, child.id);
    await s.api('POST', '/v1/devices/events', { token: dev.deviceToken, body: { events: [ev('request', { kind: 'more_time', minutes: 25 })] } });
    const req = (await s.api('GET', '/v1/requests?status=pending', { token })).body[0];
    expect(req.answeredMinutes).toBeUndefined();
    const ans = await s.api('POST', `/v1/requests/${req.id}/answer`, { token, body: { approved: true, minutes: 15 } });
    expect(ans.body.answeredMinutes).toBe(15);
    expect(ans.body.approvedMinutes).toBe(15);
    const listed = (await s.api('GET', '/v1/requests?status=approved', { token })).body[0];
    expect(listed.answeredMinutes).toBe(15);
  });
});

describe('v1.4 AppRule appId "*"', () => {
  it('accepts a catch-all block rule and validates it', async () => {
    const { token } = await registerParent(s);
    const child = await createChild(s, token);
    const cur = (await s.api('GET', `/v1/children/${child.id}/policy`, { token })).body;
    const star = { appId: '*', platform: 'android', action: 'block', requiresApproval: true };
    const ok = await s.api('PUT', `/v1/children/${child.id}/policy`, {
      token, body: { ...cur, appRules: [star, { appId: 'com.school', platform: 'android', action: 'allow' }] },
    });
    expect(ok.status).toBe(200);
    expect(ok.body.appRules[0]).toEqual(star);

    const put = (appRules: unknown[]) => s.api('PUT', `/v1/children/${child.id}/policy`, { token, body: { ...cur, appRules } });
    expect((await put([{ ...star, action: 'allow' }])).status).toBe(400); // "*" must be block
    expect((await put([star, star])).status).toBe(400); // one per platform
    expect((await put([{ ...star, appId: 'com.*' }])).status).toBe(400); // no partial wildcards
    expect((await put([star, { ...star, platform: 'windows' }])).status).toBe(200);
  });

  it('approving unblock_app under "*" adds an explicit allow rule (specific beats "*")', async () => {
    const { token } = await registerParent(s);
    const child = await createChild(s, token);
    const dev = await pairDevice(s, token, child.id);
    const cur = (await s.api('GET', `/v1/children/${child.id}/policy`, { token })).body;
    await s.api('PUT', `/v1/children/${child.id}/policy`, { token, body: { ...cur, appRules: [{ appId: '*', platform: 'android', action: 'block', requiresApproval: true }] } });
    await s.api('POST', '/v1/devices/events', { token: dev.deviceToken, body: { events: [ev('request', { kind: 'unblock_app', target: 'com.newgame' })] } });
    const req = (await s.api('GET', '/v1/requests?status=pending', { token })).body[0];
    await s.api('POST', `/v1/requests/${req.id}/answer`, { token, body: { approved: true } });
    const rules = (await s.api('GET', `/v1/children/${child.id}/policy`, { token })).body.appRules;
    expect(rules).toEqual(expect.arrayContaining([
      { appId: '*', platform: 'android', action: 'block', requiresApproval: true },
      { appId: 'com.newgame', platform: 'android', action: 'allow' },
    ]));
  });
});
