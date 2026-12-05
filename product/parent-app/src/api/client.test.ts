import { describe, expect, it, vi } from 'vitest';
import { ApiError, HttpApiClient, normalizeBaseUrl, parseParentWsMessage, toPolicyInput } from './client';
import { buildPresetPolicy } from '../domain/presets';

const CHILD = '11111111-1111-4111-8111-111111111111';

function mockFetch(status: number, body?: unknown) {
  return vi.fn(async (_url: string, _init?: RequestInit) =>
    new Response(status === 204 ? null : body === undefined ? '' : JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

function client(fetchImpl: ReturnType<typeof mockFetch>) {
  const c = new HttpApiClient({ baseUrl: 'http://api.test/', fetchImpl: fetchImpl as unknown as typeof fetch });
  c.setToken('jwt-123');
  return c;
}

const child = { id: CHILD, familyId: 'f1', displayName: 'Maya', birthYear: 2016, ageBand: '8to12' };

describe('HttpApiClient', () => {
  it('sends bearer token to /v1 prefixed URL and parses children', async () => {
    const f = mockFetch(200, [child]);
    const res = await client(f).listChildren();
    expect(res).toEqual([child]);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('http://api.test/v1/children');
    expect((init!.headers as Record<string, string>).Authorization).toBe('Bearer jwt-123');
    expect(init!.method).toBe('GET');
  });

  it('omits Authorization when no token', async () => {
    const f = mockFetch(200, { token: 't', parent: { id: 'p', familyId: 'f', email: 'a@b.c', displayName: 'A' } });
    const c = new HttpApiClient({ baseUrl: 'http://api.test', fetchImpl: f as unknown as typeof fetch });
    await c.login({ email: 'a@b.c', password: 'x' });
    const [, init] = f.mock.calls[0];
    expect((init!.headers as Record<string, string>).Authorization).toBeUndefined();
    expect(JSON.parse(init!.body as string)).toEqual({ email: 'a@b.c', password: 'x' });
  });

  it('PUT policy strips version and returns the server policy', async () => {
    const policy = { ...buildPresetPolicy(CHILD, '8to12'), version: 7 };
    const f = mockFetch(200, { ...policy, version: 8 });
    const saved = await client(f).putPolicy(CHILD, policy);
    expect(saved.version).toBe(8);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe(`http://api.test/v1/children/${CHILD}/policy`);
    expect(init!.method).toBe('PUT');
    const body = JSON.parse(init!.body as string);
    expect(body).not.toHaveProperty('version');
    expect(body.web.blockedCategories).toContain('adult');
  });

  it('handles 204 for lock/unlock and sends until', async () => {
    const f = mockFetch(204);
    await expect(client(f).lock(CHILD, '2026-12-04T20:00:00Z')).resolves.toBeUndefined();
    expect(JSON.parse(f.mock.calls[0][1]!.body as string)).toEqual({ until: '2026-12-04T20:00:00Z' });
    await client(f).unlock(CHILD);
    expect(f.mock.calls[1][0]).toBe(`http://api.test/v1/children/${CHILD}/unlock`);
  });

  it('encodes activity range as query params', async () => {
    const f = mockFetch(200, { appUsage: [], webVisits: [], locations: [] });
    await client(f).getActivity(CHILD, { from: '2026-12-01T00:00:00.000Z', to: '2026-12-04T10:00:00.000Z' });
    const url = new URL(f.mock.calls[0][0]);
    expect(url.pathname).toBe(`/v1/children/${CHILD}/activity`);
    expect(url.searchParams.get('from')).toBe('2026-12-01T00:00:00.000Z');
    expect(url.searchParams.get('to')).toBe('2026-12-04T10:00:00.000Z');
  });

  it('builds alert and request query strings', async () => {
    const f = mockFetch(200, []);
    const c = client(f);
    await c.listAlerts({ unread: true });
    await c.listRequests({ status: 'pending' });
    expect(f.mock.calls[0][0]).toBe('http://api.test/v1/alerts?unread=true');
    expect(f.mock.calls[1][0]).toBe('http://api.test/v1/requests?status=pending');
  });

  it('only sends minutes when approving a request', async () => {
    const req = { id: 'r1', childId: CHILD, kind: 'more_time', status: 'denied', createdAt: '2026-12-04T10:00:00Z' };
    const f = mockFetch(200, req);
    await client(f).answerRequest('r1', { approved: false, minutes: 30 });
    expect(JSON.parse(f.mock.calls[0][1]!.body as string)).toEqual({ approved: false });
    await client(f).answerRequest('r1', { approved: true, minutes: 30 });
    expect(JSON.parse(f.mock.calls[1][1]!.body as string)).toEqual({ approved: true, minutes: 30 });
  });

  it('throws ApiError with server message on non-2xx', async () => {
    const f = mockFetch(401, { message: 'Bad token' });
    const err = await client(f).listChildren().catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(401);
    expect(err.message).toBe('Bad token');
  });

  it('throws ApiError when the response does not match the contract', async () => {
    const f = mockFetch(200, [{ id: CHILD, displayName: 'no family id' }]);
    const err = await client(f).listChildren().catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toMatch(/Unexpected response/);
  });

  it('wraps network failures as status 0', async () => {
    const f = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const err = await client(f as any).listChildren().catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(0);
  });

  it('pairing code must be 8 chars', async () => {
    const ok = await client(mockFetch(200, { code: 'ABCD2345', expiresAt: '2026-12-04T10:15:00Z' })).createPairingCode(CHILD);
    expect(ok.code).toBe('ABCD2345');
    await expect(client(mockFetch(200, { code: 'SHORT', expiresAt: 'x' })).createPairingCode(CHILD)).rejects.toBeInstanceOf(ApiError);
  });

  it('markAlertRead resolves false when the backend lacks the endpoint', async () => {
    expect(await client(mockFetch(404, { message: 'Not found' })).markAlertRead('a1')).toBe(false);
    expect(await client(mockFetch(204)).markAlertRead('a1')).toBe(true);
  });

  it('builds the parent WS URL with token', () => {
    const c = client(mockFetch(200));
    expect(c.wsUrl()).toBe('ws://api.test/v1/parents/ws?token=jwt-123');
    const s = new HttpApiClient({ baseUrl: 'https://api.example.com' });
    s.setToken('a b');
    expect(s.wsUrl()).toBe('wss://api.example.com/v1/parents/ws?token=a%20b');
  });

  it('subscribe connects, delivers parsed messages, and reconnects after close', async () => {
    vi.useFakeTimers();
    const sockets: any[] = [];
    class FakeWS {
      onopen?: () => void;
      onmessage?: (e: { data: string }) => void;
      onclose?: () => void;
      onerror?: () => void;
      constructor(public url: string) {
        sockets.push(this);
      }
      close() {
        this.onclose?.();
      }
    }
    const c = new HttpApiClient({ baseUrl: 'http://api.test', WebSocketImpl: FakeWS as any, reconnectDelaysMs: [100] });
    c.setToken('t');
    const onMessage = vi.fn();
    const statuses: string[] = [];
    const unsub = c.subscribe({ onMessage, onStatus: (s) => statuses.push(s) });
    sockets[0].onopen();
    sockets[0].onmessage({ data: JSON.stringify({ kind: 'device_status', payload: { id: 'd1', online: false } }) });
    sockets[0].onmessage({ data: 'garbage' });
    expect(onMessage).toHaveBeenCalledTimes(1);
    expect(onMessage.mock.calls[0][0]).toEqual({ kind: 'device_status', payload: { id: 'd1', online: false } });
    sockets[0].onclose();
    vi.advanceTimersByTime(100);
    expect(sockets).toHaveLength(2);
    unsub();
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(2);
    expect(statuses).toEqual(['connecting', 'open', 'closed', 'connecting', 'closed']);
    vi.useRealTimers();
  });
});

describe('parseParentWsMessage', () => {
  it('accepts alert/request and rejects unknown kinds', () => {
    const alert = { id: 'a', childId: CHILD, deviceId: 'd', type: 'tamper', severity: 'critical', message: 'x', createdAt: 't', read: false };
    expect(parseParentWsMessage(JSON.stringify({ kind: 'alert', payload: alert }))?.kind).toBe('alert');
    expect(parseParentWsMessage(JSON.stringify({ kind: 'nope', payload: {} }))).toBeNull();
    expect(parseParentWsMessage('{')).toBeNull();
  });
});

describe('toPolicyInput', () => {
  it('removes version only', () => {
    const p = { ...buildPresetPolicy(CHILD, 'under8'), version: 3 };
    const input = toPolicyInput(p);
    expect(input).not.toHaveProperty('version');
    expect(input.childId).toBe(CHILD);
  });
});

describe('normalizeBaseUrl / runtime server address', () => {
  it('accepts LAN addresses and VPS URLs', () => {
    expect(normalizeBaseUrl('192.168.1.20:3000')).toBe('http://192.168.1.20:3000');
    expect(normalizeBaseUrl(' https://kinguard.example.org/ ')).toBe('https://kinguard.example.org');
    expect(normalizeBaseUrl('http://nas.local:3000/v1/')).toBe('http://nas.local:3000');
    expect(normalizeBaseUrl('https://example.org/kinguard/')).toBe('https://example.org/kinguard');
  });
  it('rejects junk and non-http schemes', () => {
    expect(normalizeBaseUrl('')).toBe('');
    expect(normalizeBaseUrl('ftp://x.org')).toBe('');
    expect(normalizeBaseUrl('http://')).toBe('');
  });
  it('setBaseUrl switches the server used for requests and health', async () => {
    const f = mockFetch(200, []);
    const c = client(f);
    c.setBaseUrl('10.0.0.5:8080');
    await c.listChildren();
    expect(f.mock.calls[0][0]).toBe('http://10.0.0.5:8080/v1/children');
    expect(await c.health()).toBe(true);
    expect(f.mock.calls[1][0]).toBe('http://10.0.0.5:8080/health');
    const down = new HttpApiClient({ baseUrl: 'http://x', fetchImpl: (async () => { throw new Error('ECONNREFUSED'); }) as any });
    expect(await down.health()).toBe(false);
  });
  it('sends timeZone when creating a child', async () => {
    const f = mockFetch(200, { ...child, timeZone: 'Asia/Dubai' });
    const created = await client(f).createChild({ displayName: 'Maya', birthYear: 2016, timeZone: 'Asia/Dubai' });
    expect(created.timeZone).toBe('Asia/Dubai');
    expect(JSON.parse(f.mock.calls[0][1]!.body as string)).toMatchObject({ timeZone: 'Asia/Dubai' });
  });
});
