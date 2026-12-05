/**
 * Typed API client, written by hand from product/CONTRACT.md.
 * Pure TypeScript (no React Native imports) so it is unit-testable in Node.
 */
import { z } from 'zod';
import {
  Activity,
  ActivitySchema,
  Alert,
  AlertSchema,
  Child,
  ChildRequest,
  ChildRequestSchema,
  ChildSchema,
  Device,
  DeviceSchema,
  LoginResponse,
  LoginResponseSchema,
  PairingCode,
  PairingCodeSchema,
  ParentWsMessage,
  ParentWsMessageSchema,
  Policy,
  PolicyInput,
  PolicySchema,
  RegisterResponse,
  RegisterResponseSchema,
  Subscription,
  SubscriptionSchema,
} from './schemas';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export type RealtimeStatus = 'connecting' | 'open' | 'closed';

export interface RealtimeHandlers {
  onMessage: (msg: ParentWsMessage) => void;
  onStatus?: (status: RealtimeStatus) => void;
}

/**
 * POST /children body. `timeZone` is contract v1.1 Child.timeZone; sending it on
 * create is our assumption (CONTRACT-NOTES.md). `parentalConsent` is not in the
 * contract (UAE consent record, CONTRACT-NOTES.md) — backends may ignore it.
 */
export interface NewChildInput {
  displayName: string;
  birthYear: number;
  timeZone?: string;
  parentalConsent?: ParentalConsentRecord;
}

/** Verifiable-parental-consent record captured in the app (CONTRACT-NOTES.md §Consent). */
export interface ParentalConsentRecord {
  version: string;
  acceptedAt: string;
  guardianAttested: boolean;
  locale: string;
}

export interface RegisterInput {
  email: string;
  password: string;
  displayName: string;
  familyName: string;
  /** Not in contract; additive field (CONTRACT-NOTES.md §Consent). */
  parentalConsent?: ParentalConsentRecord;
}

/** Everything the UI needs. Implemented by HttpApiClient and MockApiClient. */
export interface ApiClient {
  readonly mode: 'http' | 'mock';
  setToken(token: string | null): void;
  /** GET /health (contract v1.1, outside /v1). Resolves true if the server answers 2xx. */
  health(): Promise<boolean>;

  register(input: RegisterInput): Promise<RegisterResponse>;
  login(input: { email: string; password: string }): Promise<LoginResponse>;

  listChildren(): Promise<Child[]>;
  createChild(input: NewChildInput): Promise<Child>;
  getPolicy(childId: string): Promise<Policy>;
  putPolicy(childId: string, policy: PolicyInput | Policy): Promise<Policy>;
  lock(childId: string, until?: string): Promise<void>;
  unlock(childId: string): Promise<void>;
  createPairingCode(childId: string): Promise<PairingCode>;
  listDevices(childId: string): Promise<Device[]>;
  getActivity(childId: string, range: { from: string; to: string }): Promise<Activity>;

  listAlerts(opts?: { unread?: boolean }): Promise<Alert[]>;
  /** Contract v1.1: POST /alerts/:id/read -> 204. Resolves false if an older backend lacks it. */
  markAlertRead(alertId: string): Promise<boolean>;
  listRequests(opts?: { status?: 'pending' | 'approved' | 'denied' }): Promise<ChildRequest[]>;
  answerRequest(requestId: string, answer: { approved: boolean; minutes?: number }): Promise<ChildRequest>;

  /** Not in contract — see CONTRACT-NOTES.md §Billing. */
  getSubscription(): Promise<Subscription | null>;
  cancelSubscription(): Promise<Subscription | null>;

  /** Subscribe to WS /v1/parents/ws. Returns an unsubscribe function. */
  subscribe(handlers: RealtimeHandlers): () => void;
}

/** Strip `version` before PUT (contract: "Policy (without version)"). */
export function toPolicyInput(policy: PolicyInput | Policy): PolicyInput {
  const { version: _v, ...rest } = policy as Policy;
  return rest;
}

export interface HttpClientOptions {
  baseUrl: string;
  fetchImpl?: typeof fetch;
  WebSocketImpl?: typeof WebSocket;
  /** Reconnect backoff schedule in ms. */
  reconnectDelaysMs?: number[];
}

export class HttpApiClient implements ApiClient {
  readonly mode = 'http' as const;
  private token: string | null = null;
  private baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly WebSocketImpl?: typeof WebSocket;
  private readonly reconnectDelaysMs: number[];

  constructor(opts: HttpClientOptions) {
    this.baseUrl = normalizeBaseUrl(opts.baseUrl);
    this.fetchImpl = opts.fetchImpl ?? ((...args) => fetch(...args));
    this.WebSocketImpl = opts.WebSocketImpl ?? (typeof WebSocket !== 'undefined' ? WebSocket : undefined);
    this.reconnectDelaysMs = opts.reconnectDelaysMs ?? [1000, 2000, 5000, 10000, 30000];
  }

  setToken(token: string | null) {
    this.token = token;
  }

  /** Change the server at runtime (Settings / login "Server address"). */
  setBaseUrl(url: string) {
    this.baseUrl = normalizeBaseUrl(url);
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  async health(): Promise<boolean> {
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/health`, { method: 'GET' });
      return res.ok;
    } catch {
      return false;
    }
  }

  private async request<T>(
    method: string,
    path: string,
    schema: z.ZodType<T> | null,
    body?: unknown,
  ): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (this.token) headers.Authorization = `Bearer ${this.token}`;

    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}/v1${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) {
      throw new ApiError(`Network error: ${(e as Error).message}`, 0);
    }

    const text = res.status === 204 ? '' : await res.text();
    let json: unknown = undefined;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = text;
      }
    }
    if (!res.ok) {
      const msg =
        (json && typeof json === 'object' && 'message' in json && typeof (json as any).message === 'string'
          ? (json as any).message
          : null) ?? `Request failed (${res.status})`;
      throw new ApiError(msg, res.status, json);
    }
    if (schema === null) return undefined as T;
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      throw new ApiError(`Unexpected response from ${method} ${path}: ${parsed.error.message}`, res.status, json);
    }
    return parsed.data;
  }

  register(input: RegisterInput) {
    return this.request('POST', '/auth/register', RegisterResponseSchema, input);
  }
  login(input: { email: string; password: string }) {
    return this.request('POST', '/auth/login', LoginResponseSchema, input);
  }
  listChildren() {
    return this.request('GET', '/children', z.array(ChildSchema));
  }
  createChild(input: NewChildInput) {
    return this.request('POST', '/children', ChildSchema, input);
  }
  getPolicy(childId: string) {
    return this.request('GET', `/children/${enc(childId)}/policy`, PolicySchema);
  }
  putPolicy(childId: string, policy: PolicyInput | Policy) {
    return this.request('PUT', `/children/${enc(childId)}/policy`, PolicySchema, toPolicyInput(policy));
  }
  lock(childId: string, until?: string) {
    return this.request<void>('POST', `/children/${enc(childId)}/lock`, null, until ? { until } : {});
  }
  unlock(childId: string) {
    return this.request<void>('POST', `/children/${enc(childId)}/unlock`, null, {});
  }
  createPairingCode(childId: string) {
    return this.request('POST', `/children/${enc(childId)}/pairing-code`, PairingCodeSchema, {});
  }
  listDevices(childId: string) {
    return this.request('GET', `/children/${enc(childId)}/devices`, z.array(DeviceSchema));
  }
  getActivity(childId: string, range: { from: string; to: string }) {
    const qs = new URLSearchParams({ from: range.from, to: range.to }).toString();
    return this.request('GET', `/children/${enc(childId)}/activity?${qs}`, ActivitySchema);
  }
  listAlerts(opts?: { unread?: boolean }) {
    return this.request('GET', `/alerts${opts?.unread ? '?unread=true' : ''}`, z.array(AlertSchema));
  }
  async markAlertRead(alertId: string) {
    try {
      await this.request('POST', `/alerts/${enc(alertId)}/read`, null, {});
      return true;
    } catch (e) {
      if (e instanceof ApiError && (e.status === 404 || e.status === 405)) return false;
      throw e;
    }
  }
  listRequests(opts?: { status?: 'pending' | 'approved' | 'denied' }) {
    return this.request(
      'GET',
      `/requests${opts?.status ? `?status=${opts.status}` : ''}`,
      z.array(ChildRequestSchema),
    );
  }
  answerRequest(requestId: string, answer: { approved: boolean; minutes?: number }) {
    const body: { approved: boolean; minutes?: number } = { approved: answer.approved };
    if (answer.approved && answer.minutes !== undefined) body.minutes = answer.minutes;
    return this.request('POST', `/requests/${enc(requestId)}/answer`, ChildRequestSchema, body);
  }
  async getSubscription() {
    try {
      return await this.request('GET', '/billing/subscription', SubscriptionSchema);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  }
  async cancelSubscription() {
    try {
      return await this.request('POST', '/billing/cancel', SubscriptionSchema, {});
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  }

  /** WebSocket URL for the parent stream (token passed as query, per contract). */
  wsUrl(): string {
    const u = this.baseUrl.replace(/^http/, 'ws');
    return `${u}/v1/parents/ws?token=${encodeURIComponent(this.token ?? '')}`;
  }

  subscribe(handlers: RealtimeHandlers): () => void {
    const WS = this.WebSocketImpl;
    if (!WS) {
      handlers.onStatus?.('closed');
      return () => {};
    }
    let stopped = false;
    let attempt = 0;
    let socket: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (stopped) return;
      handlers.onStatus?.('connecting');
      socket = new WS(this.wsUrl());
      socket.onopen = () => {
        attempt = 0;
        handlers.onStatus?.('open');
      };
      socket.onmessage = (ev: MessageEvent) => {
        const msg = parseParentWsMessage(typeof ev.data === 'string' ? ev.data : String(ev.data));
        if (msg) handlers.onMessage(msg);
      };
      socket.onclose = () => {
        handlers.onStatus?.('closed');
        if (stopped) return;
        const delay = this.reconnectDelaysMs[Math.min(attempt, this.reconnectDelaysMs.length - 1)];
        attempt++;
        timer = setTimeout(connect, delay);
      };
      socket.onerror = () => {
        // onclose follows; reconnect handled there.
      };
    };
    connect();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      socket?.close();
    };
  }
}

/** Parse one WS frame; returns null for malformed/unknown frames (never throws). */
export function parseParentWsMessage(raw: string): ParentWsMessage | null {
  try {
    const r = ParentWsMessageSchema.safeParse(JSON.parse(raw));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

/**
 * Normalise a user-typed server address: trims, adds http:// when no scheme is
 * given (home-network servers are often plain http), strips trailing slashes and
 * a trailing /v1. Returns '' for input that is not a valid http(s) URL.
 */
export function normalizeBaseUrl(input: string): string {
  let s = input.trim();
  if (!s) return '';
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `http://${s}`;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return '';
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
  if (!u.hostname) return '';
  const path = u.pathname.replace(/\/+$/, '').replace(/\/v1$/, '');
  return `${u.protocol}//${u.host}${path}`;
}

function enc(s: string) {
  return encodeURIComponent(s);
}
