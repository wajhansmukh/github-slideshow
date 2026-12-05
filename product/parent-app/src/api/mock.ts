/**
 * In-memory fake backend so the dashboard is demoable without product/backend.
 * Enabled with EXPO_PUBLIC_MOCK=1. Behaviour follows CONTRACT.md as closely as
 * possible (policy versions bump on every change, lock sets paused, approving a
 * more_time request adds bonus minutes, etc.).
 */
import type { ApiClient, NewChildInput, RealtimeHandlers, RegisterInput } from './client';
import { ApiError, toPolicyInput } from './client';
import type {
  Activity,
  Alert,
  Child,
  ChildRequest,
  Device,
  Family,
  PairingCode,
  Parent,
  ParentWsMessage,
  Policy,
  PolicyInput,
  Subscription,
} from './schemas';
import { PolicySchema } from './schemas';
import { ageBandForBirthYear, buildPresetPolicy, newId } from '../domain/presets';
import { dateKeyInZone, DEFAULT_CHILD_TIME_ZONE, isValidTimeZone } from '../domain/timezone';

export interface MockOptions {
  latencyMs?: number;
  /** 0..1 probability that a mutating call fails (to demo optimistic rollback). */
  failRate?: number;
  /** Emit simulated live events while subscribed. */
  simulateRealtime?: boolean;
  seed?: boolean;
  now?: () => Date;
}

const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

export class MockApiClient implements ApiClient {
  readonly mode = 'mock' as const;
  private token: string | null = null;
  private opts: Required<Omit<MockOptions, 'now'>> & { now: () => Date };
  private family: Family;
  private parent: Parent;
  private children: Child[] = [];
  private policies = new Map<string, Policy>();
  private devices: Device[] = [];
  private activity = new Map<string, Activity>();
  private alerts: Alert[] = [];
  private requests: ChildRequest[] = [];
  private subscription: Subscription = {
    plan: 'Family (unlimited kids & devices)',
    status: 'active',
    priceLabel: '$7.99 / month',
    renewsAt: null,
  };
  private listeners = new Set<RealtimeHandlers>();
  private simTimer: ReturnType<typeof setInterval> | null = null;
  private forcedFailures = 0;

  constructor(opts: MockOptions = {}) {
    this.opts = {
      latencyMs: opts.latencyMs ?? 250,
      failRate: opts.failRate ?? 0,
      simulateRealtime: opts.simulateRealtime ?? true,
      seed: opts.seed ?? true,
      now: opts.now ?? (() => new Date()),
    };
    const now = this.opts.now();
    this.family = { id: newId(), name: 'Al Mansoori family', createdAt: now.toISOString() };
    this.parent = { id: newId(), familyId: this.family.id, email: 'demo@kinguard.test', displayName: 'Layla' };
    this.subscription.renewsAt = new Date(now.getTime() + 18 * 86400000).toISOString();
    if (this.opts.seed) this.seed();
  }

  /** Test/demo helper: make the next `n` mutating calls fail. */
  failNext(n = 1) {
    this.forcedFailures += n;
  }

  setToken(token: string | null) {
    this.token = token;
  }

  async health() {
    return true;
  }

  // ---------- helpers ----------
  private async delay() {
    if (this.opts.latencyMs > 0) await new Promise((r) => setTimeout(r, this.opts.latencyMs));
  }
  private requireAuth() {
    if (!this.token) throw new ApiError('Not signed in', 401);
  }
  private async read<T>(fn: () => T): Promise<T> {
    await this.delay();
    this.requireAuth();
    return clone(fn());
  }
  private async write<T>(fn: () => T): Promise<T> {
    await this.delay();
    this.requireAuth();
    if (this.forcedFailures > 0) {
      this.forcedFailures--;
      throw new ApiError('Simulated server error (mock)', 503);
    }
    if (this.opts.failRate > 0 && Math.random() < this.opts.failRate) {
      throw new ApiError('Simulated server error (mock)', 503);
    }
    return clone(fn());
  }
  private child(childId: string): Child {
    const c = this.children.find((x) => x.id === childId);
    if (!c) throw new ApiError('Child not found', 404);
    return c;
  }
  private bump(childId: string, patch: (p: Policy) => Policy) {
    const cur = this.policies.get(childId)!;
    const next = { ...patch(cur), version: cur.version + 1, updatedAt: this.opts.now().toISOString() };
    this.policies.set(childId, next);
    // Online devices "apply" instantly in the mock.
    for (const d of this.devices) if (d.childId === childId && d.online) d.appliedPolicyVersion = next.version;
    return next;
  }
  private emit(msg: ParentWsMessage) {
    for (const l of this.listeners) l.onMessage(clone(msg));
  }

  // ---------- auth ----------
  async register(input: RegisterInput) {
    await this.delay();
    if (!input.email.includes('@')) throw new ApiError('Enter a valid email address', 400);
    if (input.password.length < 8) throw new ApiError('Password must be at least 8 characters', 400);
    this.family = { id: newId(), name: input.familyName, createdAt: this.opts.now().toISOString() };
    this.parent = { id: newId(), familyId: this.family.id, email: input.email, displayName: input.displayName };
    this.children = [];
    this.devices = [];
    this.alerts = [];
    this.requests = [];
    this.policies.clear();
    this.activity.clear();
    return { token: 'mock-token', parent: clone(this.parent), family: clone(this.family) };
  }
  async login(input: { email: string; password: string }) {
    await this.delay();
    if (!input.email.includes('@') || !input.password) throw new ApiError('Wrong email or password', 401);
    return { token: 'mock-token', parent: { ...clone(this.parent), email: input.email } };
  }

  // ---------- children & policy ----------
  listChildren() {
    return this.read(() => this.children);
  }
  createChild(input: NewChildInput) {
    return this.write(() => {
      if (!input.displayName.trim()) throw new ApiError('Name is required', 400);
      if (input.timeZone && !isValidTimeZone(input.timeZone)) throw new ApiError('Invalid timeZone', 400);
      const c: Child = {
        id: newId(),
        familyId: this.family.id,
        displayName: input.displayName.trim(),
        birthYear: input.birthYear,
        ageBand: ageBandForBirthYear(input.birthYear, this.opts.now()),
        timeZone: input.timeZone ?? DEFAULT_CHILD_TIME_ZONE,
      };
      this.children.push(c);
      this.policies.set(c.id, { ...buildPresetPolicy(c.id, c.ageBand, { now: this.opts.now() }), version: 1 });
      this.activity.set(c.id, { appUsage: [], webVisits: [], locations: [] });
      return c;
    });
  }
  getPolicy(childId: string) {
    return this.read(() => {
      this.child(childId);
      return this.policies.get(childId)!;
    });
  }
  putPolicy(childId: string, policy: PolicyInput | Policy) {
    return this.write(() => {
      this.child(childId);
      const input = toPolicyInput(policy);
      const parsed = PolicySchema.omit({ version: true }).safeParse(input);
      if (!parsed.success) throw new ApiError(`Invalid policy: ${parsed.error.message}`, 400);
      return this.bump(childId, () => ({ ...parsed.data, childId, version: 0 }));
    });
  }
  lock(childId: string, until?: string) {
    return this.write(() => {
      this.child(childId);
      this.bump(childId, (p) => ({ ...p, paused: true, pausedUntil: until ?? null }));
    });
  }
  unlock(childId: string) {
    return this.write(() => {
      this.child(childId);
      this.bump(childId, (p) => ({ ...p, paused: false, pausedUntil: null }));
    });
  }
  createPairingCode(childId: string): Promise<PairingCode> {
    return this.write(() => {
      this.child(childId);
      const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I/L confusion
      let code = '';
      for (let i = 0; i < 8; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
      return { code, expiresAt: new Date(this.opts.now().getTime() + 15 * 60000).toISOString() };
    });
  }
  listDevices(childId: string) {
    return this.read(() => this.devices.filter((d) => d.childId === childId));
  }
  getActivity(childId: string, range: { from: string; to: string }) {
    return this.read(() => {
      const a = this.activity.get(childId) ?? { appUsage: [], webVisits: [], locations: [] };
      const from = range.from.slice(0, 10);
      const to = range.to.slice(0, 10);
      return {
        appUsage: a.appUsage.filter((r) => r.date >= from && r.date <= to),
        webVisits: a.webVisits.filter((v) => !v.occurredAt || (v.occurredAt >= range.from && v.occurredAt <= range.to)),
        locations: a.locations,
      };
    });
  }

  // ---------- alerts & requests ----------
  listAlerts(opts?: { unread?: boolean }) {
    return this.read(() =>
      this.alerts.filter((a) => !opts?.unread || !a.read).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    );
  }
  markAlertRead(alertId: string) {
    return this.write(() => {
      const a = this.alerts.find((x) => x.id === alertId);
      if (a) a.read = true;
      return true;
    });
  }
  listRequests(opts?: { status?: 'pending' | 'approved' | 'denied' }) {
    return this.read(() =>
      this.requests.filter((r) => !opts?.status || r.status === opts.status).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    );
  }
  answerRequest(requestId: string, answer: { approved: boolean; minutes?: number }) {
    return this.write(() => {
      const r = this.requests.find((x) => x.id === requestId);
      if (!r) throw new ApiError('Request not found', 404);
      if (r.status !== 'pending') throw new ApiError('Request already answered', 409);
      r.status = answer.approved ? 'approved' : 'denied';
      r.answeredAt = this.opts.now().toISOString();
      if (answer.approved && r.kind === 'more_time') r.answeredMinutes = answer.minutes ?? r.minutes ?? 15;
      if (answer.approved) {
        if (r.kind === 'more_time') {
          const mins = answer.minutes ?? r.minutes ?? 15;
          this.bump(r.childId, (p) => ({ ...p, bonusMinutesToday: p.bonusMinutesToday + mins }));
        } else if (r.kind === 'unblock_site' && r.target) {
          this.bump(r.childId, (p) => ({
            ...p,
            web: {
              ...p.web,
              allowDomains: [...new Set([...p.web.allowDomains, r.target!])],
              blockDomains: p.web.blockDomains.filter((d) => d !== r.target),
            },
          }));
        } else if (r.kind === 'unblock_app' && r.target) {
          const platform = this.devices.find((d) => d.id === r.deviceId)?.platform ?? 'android';
          this.bump(r.childId, (p) => ({
            ...p,
            appRules: [
              ...p.appRules.filter((a) => !(a.appId === r.target && a.platform === platform)),
              { appId: r.target!, platform, action: 'allow' },
            ],
          }));
        }
      }
      return r;
    });
  }

  // ---------- billing placeholder ----------
  getSubscription() {
    return this.read(() => this.subscription);
  }
  cancelSubscription() {
    return this.write(() => {
      this.subscription = { ...this.subscription, status: 'canceled' };
      return this.subscription;
    });
  }

  // ---------- realtime ----------
  subscribe(handlers: RealtimeHandlers): () => void {
    this.listeners.add(handlers);
    handlers.onStatus?.('connecting');
    setTimeout(() => this.listeners.has(handlers) && handlers.onStatus?.('open'), 50);
    if (this.opts.simulateRealtime && !this.simTimer) {
      let tick = 0;
      this.simTimer = setInterval(() => this.simulate(++tick), 15000);
    }
    return () => {
      this.listeners.delete(handlers);
      handlers.onStatus?.('closed');
      if (this.listeners.size === 0 && this.simTimer) {
        clearInterval(this.simTimer);
        this.simTimer = null;
      }
    };
  }

  /** Public for tests: run one step of the live simulation. */
  simulate(tick: number) {
    if (this.devices.length === 0 || this.children.length === 0) return;
    const now = this.opts.now().toISOString();
    if (tick % 2 === 1) {
      const d = this.devices[tick % this.devices.length];
      d.online = !d.online;
      d.lastSeenAt = now;
      this.emit({ kind: 'device_status', payload: d });
    } else {
      const c = this.children[tick % this.children.length];
      const req: ChildRequest = {
        id: newId(),
        childId: c.id,
        deviceId: this.devices.find((d) => d.childId === c.id)?.id ?? null,
        kind: 'more_time',
        minutes: 15,
        message: 'Can I finish my level please?',
        status: 'pending',
        createdAt: now,
      };
      this.requests.push(req);
      const alert: Alert = {
        id: newId(),
        childId: c.id,
        deviceId: req.deviceId,
        type: 'request',
        severity: 'info',
        message: `${c.displayName} asked for 15 more minutes`,
        createdAt: now,
        read: false,
      };
      this.alerts.push(alert);
      this.emit({ kind: 'request', payload: req });
      this.emit({ kind: 'alert', payload: alert });
    }
  }

  // ---------- seed data ----------
  private seed() {
    const now = this.opts.now();
    const year = now.getFullYear();
    const iso = (minsAgo: number) => new Date(now.getTime() - minsAgo * 60000).toISOString();
    const kids: Array<[string, number]> = [
      ['Maya', year - 10],
      ['Omar', year - 6],
      ['Sara', year - 15],
    ];
    for (const [name, birthYear] of kids) {
      const c: Child = { id: newId(), familyId: this.family.id, displayName: name, birthYear, ageBand: ageBandForBirthYear(birthYear, now), timeZone: DEFAULT_CHILD_TIME_ZONE };
      this.children.push(c);
      this.policies.set(c.id, { ...buildPresetPolicy(c.id, c.ageBand, { now }), version: 3 });
    }
    const [maya, leo, sam] = this.children; // Maya 8–12, Omar under 8, Sara 13–17
    const dev = (childId: string, platform: Device['platform'], model: string, osVersion: string, online: boolean, tamper: Device['tamperState'] = 'ok'): Device => ({
      id: newId(),
      childId,
      platform,
      model,
      osVersion,
      agentVersion: '0.1.0',
      lastSeenAt: iso(online ? 1 : 95),
      online,
      appliedPolicyVersion: 3,
      tamperState: tamper,
    });
    this.devices.push(
      dev(maya.id, 'android', 'Pixel 7a', '15', true),
      dev(maya.id, 'windows', 'Family PC', 'Windows 11 23H2', false),
      dev(leo.id, 'fire', 'Fire HD 10 Kids', 'Fire OS 8', true),
      dev(sam.id, 'ios', 'iPhone 13', '18.2', true, 'warning'),
    );

    const apps: Record<string, Array<[string, string, number]>> = {
      [maya.id]: [['com.mojang.minecraftpe', 'Minecraft', 40], ['com.google.android.youtube', 'YouTube', 30], ['org.khanacademy.android', 'Khan Academy', 20]],
      [leo.id]: [['com.pbskids.video', 'PBS KIDS Video', 30], ['com.duolingo', 'Duolingo ABC', 10]],
      [sam.id]: [['com.zhiliaoapp.musically', 'TikTok', 70], ['com.spotify.music', 'Spotify', 40], ['com.google.Classroom', 'Classroom', 35], ['com.discord', 'Discord', 25]],
    };
    for (const c of this.children) {
      const a: Activity = { appUsage: [], webVisits: [], locations: [] };
      for (let day = 6; day >= 0; day--) {
        const date = dateKeyInZone(new Date(now.getTime() - day * 86400000), DEFAULT_CHILD_TIME_ZONE);
        const factor = day === 0 ? 0.6 : 0.7 + ((day * 37) % 10) / 15;
        for (const [appId, appName, base] of apps[c.id]) {
          a.appUsage.push({ appId, appName, minutes: Math.round(base * factor), date, deviceId: this.devices.find((d) => d.childId === c.id)!.id });
        }
      }
      const blocked: Array<[string, string]> =
        c.id === sam.id
          ? [['bet365.com', 'gambling'], ['nordvpn.com', 'proxy_vpn'], ['bet365.com', 'gambling']]
          : c.id === maya.id
            ? [['instagram.com', 'social_media'], ['instagram.com', 'social_media'], ['roblox-free-robux.xyz', 'malware'], ['tiktok.com', 'social_media']]
            : [['youtube.com', 'streaming']];
      blocked.forEach(([domain, category], i) => a.webVisits.push({ domain, category, blocked: true, occurredAt: iso(30 + i * 47) }));
      a.webVisits.push({ domain: 'wikipedia.org', category: null, blocked: false, occurredAt: iso(20) });
      a.locations.push({ lat: 25.1972, lng: 55.2744, accuracyMeters: 25, occurredAt: iso(5) });
      this.activity.set(c.id, a);
    }

    const samPolicy = this.policies.get(sam.id)!;
    samPolicy.location.geofences.push({ id: newId(), name: 'School', lat: 25.1972, lng: 55.2744, radiusMeters: 200, notifyOn: ['enter', 'exit'] });

    this.alerts.push(
      { id: newId(), childId: sam.id, deviceId: this.devices[3].id, type: 'tamper', severity: 'critical', message: 'Sara’s iPhone: Screen Time permission was turned off', createdAt: iso(42), read: false },
      { id: newId(), childId: maya.id, deviceId: this.devices[1].id, type: 'device_offline', severity: 'warning', message: 'Family PC has been offline for over 30 minutes', createdAt: iso(60), read: false },
      { id: newId(), childId: leo.id, deviceId: this.devices[2].id, type: 'app_installed', severity: 'info', message: 'Omar installed "Toca Boca World" (waiting for your approval)', createdAt: iso(120), read: true },
    );
    this.requests.push(
      { id: newId(), childId: maya.id, deviceId: this.devices[0].id, kind: 'more_time', minutes: 30, message: 'Finishing a build with Ana!', status: 'pending', createdAt: iso(8) },
      { id: newId(), childId: leo.id, deviceId: this.devices[2].id, kind: 'unblock_app', target: 'com.tocaboca.tocalifeworld', message: 'Toca Boca please', status: 'pending', createdAt: iso(118) },
      { id: newId(), childId: sam.id, deviceId: this.devices[3].id, kind: 'unblock_site', target: 'reddit.com', message: 'Need it for a history project', status: 'pending', createdAt: iso(200) },
    );
  }
}
