import { randomUUID } from 'node:crypto';
import WebSocket from 'ws';
import pg from 'pg';
import { buildApp } from '../src/app.js';
import { runMigrations } from '../src/migrate.js';

export const TEST_DB = process.env.TEST_DATABASE_URL ?? 'postgres://kinguard:kinguard@localhost:5432/kinguard_test';

export async function startTestServer(extra: Partial<Parameters<typeof buildApp>[0]> & { keepData?: boolean } = {}) {
  await runMigrations(TEST_DB);
  const pool = new pg.Pool({ connectionString: TEST_DB });
  if (!extra.keepData) await pool.query(
    'TRUNCATE families, parents, children, policies, policy_versions, pairing_codes, devices, events, commands, alerts, requests CASCADE',
  );
  const built = await buildApp({ pool, jwtSecret: 'test-secret', offlineCheckIntervalMs: 0, rateLimit: false, ...extra });
  await built.app.listen({ port: 0, host: '127.0.0.1' });
  const addr = built.app.server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;
  const wsBase = `ws://127.0.0.1:${addr.port}`;

  async function api(method: string, path: string, opts: { token?: string; body?: unknown } = {}) {
    const res = await fetch(base + path, {
      method,
      headers: {
        ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : undefined };
  }

  async function close() {
    await built.app.close();
    await pool.end();
  }
  return { ...built, base, wsBase, api, close };
}
export type TestServer = Awaited<ReturnType<typeof startTestServer>>;

/** Opens a WebSocket and buffers incoming JSON messages so tests can wait for a predicate. */
export async function openWs(url: string) {
  const ws = new WebSocket(url);
  const messages: any[] = [];
  const waiters: { pred: (m: any) => boolean; resolve: (m: any) => void }[] = [];
  ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    messages.push(m);
    for (const w of [...waiters]) if (w.pred(m)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(m); }
  });
  await new Promise<void>((resolve, reject) => { ws.once('open', () => resolve()); ws.once('error', reject); });
  function waitFor(pred: (m: any) => boolean, timeoutMs = 3000): Promise<any> {
    const existing = messages.find(pred);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`timed out after ${timeoutMs}ms waiting for WS message`)), timeoutMs);
      waiters.push({ pred, resolve: (m) => { clearTimeout(t); resolve(m); } });
    });
  }
  return { ws, messages, waitFor, send: (m: unknown) => ws.send(JSON.stringify(m)), close: () => ws.close() };
}

let counter = 0;
export async function registerParent(s: TestServer, familyName = 'Fam') {
  const email = `p${Date.now()}_${counter++}@example.com`;
  const r = await s.api('POST', '/v1/auth/register', { body: { email, password: 'correct horse', displayName: 'Pat', familyName } });
  if (r.status !== 201) throw new Error(JSON.stringify(r.body));
  return { ...r.body, email, password: 'correct horse' } as { token: string; parent: any; family: any; email: string; password: string };
}

export async function createChild(s: TestServer, token: string, displayName = 'Sam', birthYear = new Date().getUTCFullYear() - 10) {
  const r = await s.api('POST', '/v1/children', { token, body: { displayName, birthYear } });
  if (r.status !== 201) throw new Error(JSON.stringify(r.body));
  return r.body;
}

export async function pairDevice(s: TestServer, token: string, childId: string, platform = 'android') {
  const code = (await s.api('POST', `/v1/children/${childId}/pairing-code`, { token })).body.code;
  const r = await s.api('POST', '/v1/devices/pair', { body: { code, platform, model: 'Pixel 8', osVersion: '15', agentVersion: '0.1.0' } });
  if (r.status !== 201) throw new Error(JSON.stringify(r.body));
  return r.body as { deviceId: string; deviceToken: string; childId: string; policy: any };
}

export const ev = (type: string, data: unknown) => ({ id: randomUUID(), type, occurredAt: new Date().toISOString(), data });
