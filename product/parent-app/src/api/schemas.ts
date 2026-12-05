/**
 * Zod schemas for every contract type the parent app touches.
 * Source of truth: product/CONTRACT.md. Where the contract leaves a shape
 * undefined (Request, activity rows, WS payloads) see CONTRACT-NOTES.md.
 *
 * Parsing is deliberately tolerant of *extra* fields (zod objects strip
 * unknown keys by default) so backend additions do not break the app, but
 * strict on the fields we rely on.
 */
import { z } from 'zod';

export const WEB_CATEGORIES = [
  'adult',
  'gambling',
  'violence',
  'drugs',
  'weapons',
  'social_media',
  'gaming',
  'streaming',
  'dating',
  'proxy_vpn',
  'malware',
  'chat',
] as const;
export const WebCategorySchema = z.enum(WEB_CATEGORIES);
export type WebCategory = z.infer<typeof WebCategorySchema>;

export const AGE_BANDS = ['under8', '8to12', '13to17'] as const;
export const AgeBandSchema = z.enum(AGE_BANDS);
export type AgeBand = z.infer<typeof AgeBandSchema>;

export const PLATFORMS = ['android', 'fire', 'ios', 'windows'] as const;
export const PlatformSchema = z.enum(PLATFORMS);
export type Platform = z.infer<typeof PlatformSchema>;

const id = z.string().min(1);
const isoTime = z.string().min(1);
export const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const FamilySchema = z.object({ id, name: z.string(), createdAt: isoTime });
export type Family = z.infer<typeof FamilySchema>;

export const ParentSchema = z.object({
  id,
  familyId: id,
  email: z.string(),
  displayName: z.string(),
});
export type Parent = z.infer<typeof ParentSchema>;

export const ChildSchema = z.object({
  id,
  familyId: id,
  displayName: z.string(),
  birthYear: z.number().int(),
  ageBand: AgeBandSchema,
  /** Contract v1.1: IANA zone; "today" and schedules are evaluated here. Missing = UTC. */
  timeZone: z.string().nullish(),
});
export type Child = z.infer<typeof ChildSchema>;

export const TamperStateSchema = z.enum(['ok', 'warning', 'compromised']);
export const DeviceSchema = z.object({
  id,
  childId: id,
  platform: PlatformSchema,
  model: z.string(),
  osVersion: z.string(),
  agentVersion: z.string(),
  lastSeenAt: isoTime.nullable(),
  online: z.boolean(),
  appliedPolicyVersion: z.number().int().nullable(),
  tamperState: TamperStateSchema,
});
export type Device = z.infer<typeof DeviceSchema>;

export const ScheduleSchema = z.object({
  id,
  name: z.string(),
  days: z.array(z.number().int().min(0).max(6)),
  start: z.string().regex(HHMM_RE),
  end: z.string().regex(HHMM_RE),
  mode: z.enum(['block_all', 'allow_list_only']),
});
export type Schedule = z.infer<typeof ScheduleSchema>;

export const AppRuleSchema = z.object({
  appId: z.string().min(1),
  platform: PlatformSchema,
  action: z.enum(['allow', 'block', 'limit']),
  dailyLimitMinutes: z.number().int().nonnegative().optional(),
  requiresApproval: z.boolean().optional(),
});
export type AppRule = z.infer<typeof AppRuleSchema>;

export const WebPolicySchema = z.object({
  // Unknown categories from a future backend are kept as strings.
  blockedCategories: z.array(z.string()),
  allowDomains: z.array(z.string()),
  blockDomains: z.array(z.string()),
  safeSearch: z.boolean(),
  youtubeRestricted: z.boolean(),
  blockVpnAndProxyApps: z.boolean(),
});
export type WebPolicy = z.infer<typeof WebPolicySchema>;

export const GeofenceSchema = z.object({
  id,
  name: z.string(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radiusMeters: z.number().positive(),
  notifyOn: z.array(z.enum(['enter', 'exit'])),
});
export type Geofence = z.infer<typeof GeofenceSchema>;

export const PolicySchema = z.object({
  childId: id,
  version: z.number().int().nonnegative(),
  updatedAt: isoTime,
  paused: z.boolean(),
  pausedUntil: isoTime.nullish(),
  dailyBudgetMinutes: z.number().int().nonnegative().nullish(),
  schedules: z.array(ScheduleSchema),
  appRules: z.array(AppRuleSchema),
  web: WebPolicySchema,
  location: z.object({ enabled: z.boolean(), geofences: z.array(GeofenceSchema) }),
  bonusMinutesToday: z.number().int().nonnegative(),
});
export type Policy = z.infer<typeof PolicySchema>;
/** Body of PUT /children/:id/policy: Policy without version (server bumps it). */
export type PolicyInput = Omit<Policy, 'version'>;

export const AlertSchema = z.object({
  id,
  childId: id,
  deviceId: id.nullable().optional(),
  type: z.string(),
  severity: z.enum(['info', 'warning', 'critical']),
  message: z.string(),
  createdAt: isoTime,
  read: z.boolean(),
});
export type Alert = z.infer<typeof AlertSchema>;

/** Contract v1.1 Request entity. */
export const RequestKindSchema = z.enum(['more_time', 'unblock_app', 'unblock_site']);
export const ChildRequestSchema = z.object({
  id,
  childId: id,
  deviceId: id.nullable().optional(),
  kind: RequestKindSchema,
  target: z.string().nullish(),
  minutes: z.number().int().nonnegative().nullish(),
  message: z.string().nullish(),
  status: z.enum(['pending', 'approved', 'denied']),
  answeredMinutes: z.number().int().nonnegative().nullish(),
  createdAt: isoTime,
  answeredAt: isoTime.nullish(),
});
export type ChildRequest = z.infer<typeof ChildRequestSchema>;

/** Activity row shapes mirror the device Event `data` payloads (CONTRACT-NOTES.md §Activity). */
export const AppUsageRowSchema = z.object({
  deviceId: id.optional(),
  appId: z.string(),
  appName: z.string().optional(),
  minutes: z.number().nonnegative(),
  date: z.string(),
});
export const WebVisitRowSchema = z.object({
  deviceId: id.optional(),
  domain: z.string(),
  category: z.string().nullish(),
  blocked: z.boolean(),
  occurredAt: isoTime.optional(),
});
export const LocationRowSchema = z.object({
  deviceId: id.optional(),
  lat: z.number(),
  lng: z.number(),
  accuracyMeters: z.number().optional(),
  occurredAt: isoTime.optional(),
});
export const ActivitySchema = z.object({
  appUsage: z.array(AppUsageRowSchema),
  webVisits: z.array(WebVisitRowSchema),
  locations: z.array(LocationRowSchema),
});
export type AppUsageRow = z.infer<typeof AppUsageRowSchema>;
export type WebVisitRow = z.infer<typeof WebVisitRowSchema>;
export type Activity = z.infer<typeof ActivitySchema>;

export const PairingCodeSchema = z.object({
  code: z.string().length(8),
  expiresAt: isoTime,
});
export type PairingCode = z.infer<typeof PairingCodeSchema>;

export const RegisterResponseSchema = z.object({
  token: z.string().min(1),
  parent: ParentSchema,
  family: FamilySchema,
});
export const LoginResponseSchema = z.object({ token: z.string().min(1), parent: ParentSchema });
export type RegisterResponse = z.infer<typeof RegisterResponseSchema>;
export type LoginResponse = z.infer<typeof LoginResponseSchema>;

/** device_status payload: a full or partial Device; `id` is required. */
export const DeviceStatusPayloadSchema = DeviceSchema.partial().extend({ id, childId: id.optional() });
export type DeviceStatusPayload = z.infer<typeof DeviceStatusPayloadSchema>;

export const ParentWsMessageSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('alert'), payload: AlertSchema }),
  z.object({ kind: z.literal('device_status'), payload: DeviceStatusPayloadSchema }),
  z.object({ kind: z.literal('request'), payload: ChildRequestSchema }),
]);
export type ParentWsMessage = z.infer<typeof ParentWsMessageSchema>;

/** Subscription placeholder (not in contract — CONTRACT-NOTES.md §Billing). */
export const SubscriptionSchema = z.object({
  plan: z.string(),
  status: z.enum(['active', 'canceled', 'none']),
  priceLabel: z.string(),
  renewsAt: isoTime.nullish(),
});
export type Subscription = z.infer<typeof SubscriptionSchema>;
