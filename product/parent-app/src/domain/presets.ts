import type { AgeBand, Policy, Schedule, WebCategory } from '../api/schemas';
import { WEB_CATEGORIES } from '../api/schemas';

/**
 * Age-band presets. Deliberately conservative for young kids and *light* for
 * teens: over-blocking (breaking homework) is a top complaint in the market
 * research, so teens keep social, chat, gaming and streaming by default.
 */
export interface Preset {
  label: string;
  summary: string;
  dailyBudgetMinutes: number;
  blockedCategories: WebCategory[];
  safeSearch: boolean;
  youtubeRestricted: boolean;
  blockVpnAndProxyApps: boolean;
  /** Proposed convention: wildcard AppRule meaning "new installs need approval" (CONTRACT-NOTES.md). */
  newAppsNeedApproval: boolean;
  locationEnabled: boolean;
  schedules: Array<Omit<Schedule, 'id'>>;
}

const ALWAYS_BLOCKED: WebCategory[] = ['adult', 'gambling', 'drugs', 'dating', 'proxy_vpn', 'malware'];
const SCHOOL_NIGHTS = [0, 1, 2, 3, 4]; // Sun–Thu
const WEEKEND_NIGHTS = [5, 6]; // Fri–Sat
const WEEKDAYS = [1, 2, 3, 4, 5];

export const PRESETS: Record<AgeBand, Preset> = {
  under8: {
    label: 'Under 8',
    summary: '1 h a day, bedtime 19:30, only kid-safe sites, new apps need your OK.',
    dailyBudgetMinutes: 60,
    blockedCategories: [...ALWAYS_BLOCKED, 'violence', 'weapons', 'social_media', 'chat'],
    safeSearch: true,
    youtubeRestricted: true,
    blockVpnAndProxyApps: true,
    newAppsNeedApproval: true,
    locationEnabled: false,
    schedules: [{ name: 'Bedtime', days: [0, 1, 2, 3, 4, 5, 6], start: '19:30', end: '07:00', mode: 'block_all' }],
  },
  '8to12': {
    label: '8–12',
    summary: '2 h a day, bedtime 21:00 on school nights, focus mode during school, no social media.',
    dailyBudgetMinutes: 120,
    blockedCategories: [...ALWAYS_BLOCKED, 'violence', 'weapons', 'social_media'],
    safeSearch: true,
    youtubeRestricted: true,
    blockVpnAndProxyApps: true,
    newAppsNeedApproval: true,
    locationEnabled: true,
    schedules: [
      { name: 'School-night bedtime', days: SCHOOL_NIGHTS, start: '21:00', end: '07:00', mode: 'block_all' },
      { name: 'Weekend bedtime', days: WEEKEND_NIGHTS, start: '22:00', end: '08:00', mode: 'block_all' },
      { name: 'School hours', days: WEEKDAYS, start: '08:30', end: '15:00', mode: 'allow_list_only' },
    ],
  },
  '13to17': {
    label: '13–17',
    summary: '3 h a day, late bedtime, only clearly harmful sites blocked. Built on trust.',
    dailyBudgetMinutes: 180,
    blockedCategories: [...ALWAYS_BLOCKED],
    safeSearch: true,
    youtubeRestricted: false,
    blockVpnAndProxyApps: true,
    newAppsNeedApproval: false,
    locationEnabled: true,
    schedules: [
      { name: 'School-night bedtime', days: SCHOOL_NIGHTS, start: '22:30', end: '06:30', mode: 'block_all' },
      { name: 'Weekend bedtime', days: WEEKEND_NIGHTS, start: '23:30', end: '08:00', mode: 'block_all' },
    ],
  },
};

/** Mirrors the backend's expected derivation of ageBand from birthYear (age reached this calendar year). */
export function ageBandForBirthYear(birthYear: number, now: Date = new Date()): AgeBand {
  const age = now.getFullYear() - birthYear;
  if (age < 8) return 'under8';
  if (age <= 12) return '8to12';
  return '13to17';
}

export const NEW_APPS_WILDCARD = '*';

function defaultId(): string {
  const c = (globalThis as any).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Build a full policy for a child from an age-band preset. `version` is 0 (server assigns real versions). */
export function buildPresetPolicy(
  childId: string,
  band: AgeBand,
  opts: { now?: Date; newId?: () => string } = {},
): Policy {
  const p = PRESETS[band];
  const newId = opts.newId ?? defaultId;
  return {
    childId,
    version: 0,
    updatedAt: (opts.now ?? new Date()).toISOString(),
    paused: false,
    pausedUntil: null,
    dailyBudgetMinutes: p.dailyBudgetMinutes,
    schedules: p.schedules.map((s) => ({ ...s, days: [...s.days], id: newId() })),
    appRules: p.newAppsNeedApproval
      ? (['android', 'fire', 'ios', 'windows'] as const).map((platform) => ({
          appId: NEW_APPS_WILDCARD,
          platform,
          action: 'block' as const,
          requiresApproval: true,
        }))
      : [],
    web: {
      blockedCategories: WEB_CATEGORIES.filter((c) => p.blockedCategories.includes(c)),
      allowDomains: [],
      blockDomains: [],
      safeSearch: p.safeSearch,
      youtubeRestricted: p.youtubeRestricted,
      blockVpnAndProxyApps: p.blockVpnAndProxyApps,
    },
    location: { enabled: p.locationEnabled, geofences: [] },
    bonusMinutesToday: 0,
  };
}

export function newId(): string {
  return defaultId();
}
