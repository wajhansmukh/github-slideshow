import { z } from 'zod';
import { isValidTimeZone } from './tz.js';

export const WEB_CATEGORIES = [
  'adult', 'gambling', 'violence', 'drugs', 'weapons', 'social_media',
  'gaming', 'streaming', 'dating', 'proxy_vpn', 'malware', 'chat',
] as const;
export const PLATFORMS = ['android', 'fire', 'ios', 'windows'] as const;

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:MM');
const isoDate = z.iso.datetime({ offset: true });
const uuid = z.uuid();

export const ScheduleSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(100),
  days: z.array(z.number().int().min(0).max(6)).max(7),
  start: hhmm,
  end: hhmm,
  mode: z.enum(['block_all', 'allow_list_only']),
});

export const AppRuleSchema = z.object({
  // v1.4: "*" = catch-all for apps not covered by a specific rule (must be action "block").
  appId: z.string().min(1).max(255).refine((id) => id === '*' || !id.includes('*'), 'wildcards other than a bare "*" are not supported'),
  platform: z.enum(PLATFORMS),
  action: z.enum(['allow', 'block', 'limit']),
  dailyLimitMinutes: z.number().int().min(0).max(1440).optional(),
  requiresApproval: z.boolean().optional(),
}).refine((r) => r.appId !== '*' || r.action === 'block', { message: 'appId "*" is only valid with action "block"', path: ['action'] });

const domain = z.string().min(1).max(253).regex(/^[a-z0-9.*-]+$/i, 'invalid domain');

export const WebPolicySchema = z.object({
  blockedCategories: z.array(z.enum(WEB_CATEGORIES)).default([]),
  allowDomains: z.array(domain).default([]),
  blockDomains: z.array(domain).default([]),
  safeSearch: z.boolean().default(true),
  youtubeRestricted: z.boolean().default(false),
  blockVpnAndProxyApps: z.boolean().default(false),
});

export const GeofenceSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(100),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radiusMeters: z.number().positive().max(100_000),
  notifyOn: z.array(z.enum(['enter', 'exit'])),
});

/** Body of PUT /v1/children/:id/policy. childId/version/updatedAt are server-controlled and ignored if sent. */
export const PolicyInputSchema = z.object({
  paused: z.boolean().default(false),
  pausedUntil: isoDate.nullish(),
  dailyBudgetMinutes: z.number().int().min(0).max(1440).nullish(),
  schedules: z.array(ScheduleSchema).max(50).default([]),
  appRules: z
    .array(AppRuleSchema)
    .max(1000)
    .default([])
    .refine((rules) => {
      const wild = rules.filter((r) => r.appId === '*').map((r) => r.platform);
      return new Set(wild).size === wild.length;
    }, 'at most one "*" rule per platform'),
  web: WebPolicySchema.default({
    blockedCategories: [], allowDomains: [], blockDomains: [],
    safeSearch: true, youtubeRestricted: false, blockVpnAndProxyApps: false,
  }),
  location: z
    .object({ enabled: z.boolean(), geofences: z.array(GeofenceSchema).max(50).default([]) })
    .default({ enabled: false, geofences: [] }),
  bonusMinutesToday: z.number().int().min(0).max(1440).optional(),
});
export type PolicyInput = z.infer<typeof PolicyInputSchema>;
export type PolicyBody = Omit<PolicyInput, 'bonusMinutesToday'>;

export interface Policy extends PolicyBody {
  childId: string;
  version: number;
  updatedAt: string;
  bonusMinutesToday: number;
  timeZone: string; // v1.3: copied from Child.timeZone
}

export const ParentalConsentSchema = z.object({
  given: z.literal(true),
  method: z.string().trim().min(1).max(100),
  version: z.string().trim().min(1).max(50),
  at: isoDate,
});
export type ParentalConsent = z.infer<typeof ParentalConsentSchema>;

export const RegisterSchema = z.object({
  email: z.email().max(254),
  password: z.string().min(8).max(200),
  displayName: z.string().trim().min(1).max(100),
  familyName: z.string().trim().min(1).max(100),
  parentalConsent: ParentalConsentSchema.optional(),
});
export const LoginSchema = z.object({ email: z.string().max(254), password: z.string().max(200) });

const thisYear = () => new Date().getUTCFullYear();
export const CreateChildSchema = z.object({
  displayName: z.string().trim().min(1).max(100),
  birthYear: z
    .number()
    .int()
    .refine((y) => y <= thisYear() && y >= thisYear() - 18, 'child must be 0-17 years old'),
  timeZone: z.string().min(1).max(64).refine((tz) => isValidTimeZone(tz), 'unknown IANA time zone').optional(),
  parentalConsent: ParentalConsentSchema.optional(),
});

const timeZone = z.string().min(1).max(64).refine((tz) => isValidTimeZone(tz), 'unknown IANA time zone');
export const PatchChildSchema = z
  .object({
    displayName: CreateChildSchema.shape.displayName.optional(),
    birthYear: CreateChildSchema.shape.birthYear.optional(),
    timeZone: timeZone.optional(),
  })
  .refine((o) => Object.keys(o).length > 0, 'at least one field is required');
export const PushTokenSchema = z.object({ provider: z.enum(['fcm', 'apns']), token: z.string().min(1).max(4096) });

export const LockSchema = z.object({ until: isoDate.optional() }).default({});
export const AnswerSchema = z.object({
  approved: z.boolean(),
  minutes: z.number().int().min(1).max(1440).optional(),
});
export const ActivityQuerySchema = z.object({ from: isoDate.optional(), to: isoDate.optional() });

export const PairSchema = z.object({
  code: z.string().trim().min(8).max(16),
  platform: z.enum(PLATFORMS),
  model: z.string().min(1).max(200),
  osVersion: z.string().min(1).max(100),
  agentVersion: z.string().min(1).max(100),
});

// ---- Events (device -> server) ----
const base = {
  id: uuid,
  deviceId: uuid.optional(), // ignored: the authenticated device is authoritative
  occurredAt: isoDate,
};
export const EventSchema = z.discriminatedUnion('type', [
  z.object({ ...base, type: z.literal('heartbeat'), data: z.object({ batteryPct: z.number().min(0).max(100), appliedPolicyVersion: z.number().int().min(0) }) }),
  z.object({ ...base, type: z.literal('app_usage'), data: z.object({ appId: z.string().min(1).max(255), minutes: z.number().min(0).max(1440), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }) }),
  z.object({ ...base, type: z.literal('app_installed'), data: z.object({ appId: z.string().min(1).max(255), appName: z.string().max(255) }) }),
  z.object({
    ...base,
    type: z.literal('web_visit'),
    // Domain only - never a full URL or query string (privacy principle).
    data: z.object({ domain: z.string().min(1).max(253).regex(/^[a-z0-9.-]+$/i, 'domain only, no URL/path'), category: z.string().max(50).optional(), blocked: z.boolean() }),
  }),
  z.object({ ...base, type: z.literal('location'), data: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracyMeters: z.number().min(0) }) }),
  z.object({ ...base, type: z.literal('geofence'), data: z.object({ geofenceId: z.string().min(1).max(64), transition: z.enum(['enter', 'exit']) }) }),
  z.object({
    ...base,
    type: z.literal('tamper'),
    data: z.object({
      kind: z.enum(['uninstall_attempt', 'permission_revoked', 'vpn_detected', 'clock_changed', 'safe_mode', 'admin_removed', 'agent_stopped']),
      detail: z.string().max(1000).optional(),
    }),
  }),
  z.object({ ...base, type: z.literal('policy_applied'), data: z.object({ version: z.number().int().min(0) }) }),
  z.object({
    ...base,
    type: z.literal('request'),
    data: z.object({
      kind: z.enum(['more_time', 'unblock_app', 'unblock_site']),
      target: z.string().max(255).optional(),
      minutes: z.number().int().min(1).max(1440).optional(),
      message: z.string().max(500).optional(),
    }),
  }),
]);
export type DeviceEvent = z.infer<typeof EventSchema>;
export const EventBatchSchema = z.object({ events: z.array(z.unknown()).max(500) });
