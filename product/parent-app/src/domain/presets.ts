import type { AgeBand, Policy, Schedule, WebCategory } from '../api/schemas';
import { WEB_CATEGORIES } from '../api/schemas';

/**
 * Age-band presets, tuned for the UAE launch market.
 *
 * UAE school week: Monday–Friday, weekend Saturday–Sunday (since 2022). Most
 * schools run full days Mon–Thu and a short day on Friday (Friday prayer), and
 * they start early (about 07:30). So:
 *   - "school nights" are Sun–Thu (the nights before Mon–Fri school days),
 *   - "weekend nights" are Fri–Sat,
 *   - school-hours focus windows are Mon–Thu 07:30–14:30 and Fri 07:30–11:30.
 * Schools vary; parents can edit every window. All times are evaluated in the
 * child's time zone (default Asia/Dubai, contract v1.1 Child.timeZone).
 *
 * Deliberately conservative for young kids and *light* for teens: over-blocking
 * (breaking homework) is a top complaint in the market research.
 */
export type PresetSchedule = Omit<Schedule, 'id'> & { nameKey: string };

export interface Preset {
  /** i18n keys: preset.<band>.label / preset.<band>.summary */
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
  schedules: PresetSchedule[];
}

const ALWAYS_BLOCKED: WebCategory[] = ['adult', 'gambling', 'drugs', 'dating', 'proxy_vpn', 'malware'];
/** UAE: nights before a school day (school Mon–Fri). */
export const UAE_SCHOOL_NIGHTS = [0, 1, 2, 3, 4]; // Sun–Thu
/** UAE: weekend nights (weekend Sat–Sun). */
export const UAE_WEEKEND_NIGHTS = [5, 6]; // Fri–Sat
export const UAE_FULL_SCHOOL_DAYS = [1, 2, 3, 4]; // Mon–Thu
export const UAE_SHORT_SCHOOL_DAY = [5]; // Fri
export const UAE_SCHOOL_DAYS = [1, 2, 3, 4, 5]; // Mon–Fri

/** Reusable schedule templates (also offered in the schedules editor). */
export const SCHEDULE_TEMPLATES: Record<string, PresetSchedule> = {
  uaeSchoolMonThu: { nameKey: 'tpl.schoolMonThu', name: 'School hours (Mon–Thu)', days: UAE_FULL_SCHOOL_DAYS, start: '07:30', end: '14:30', mode: 'allow_list_only' },
  uaeSchoolFri: { nameKey: 'tpl.schoolFri', name: 'Friday school (short day)', days: UAE_SHORT_SCHOOL_DAY, start: '07:30', end: '11:30', mode: 'allow_list_only' },
  bedtimeSchoolNights: { nameKey: 'tpl.bedtimeSchool', name: 'School-night bedtime', days: UAE_SCHOOL_NIGHTS, start: '21:00', end: '06:30', mode: 'block_all' },
  bedtimeWeekend: { nameKey: 'tpl.bedtimeWeekend', name: 'Weekend bedtime', days: UAE_WEEKEND_NIGHTS, start: '22:30', end: '08:00', mode: 'block_all' },
  homework: { nameKey: 'tpl.homework', name: 'Homework', days: UAE_FULL_SCHOOL_DAYS, start: '16:00', end: '17:30', mode: 'allow_list_only' },
  familyDinner: { nameKey: 'tpl.dinner', name: 'Family dinner', days: [0, 1, 2, 3, 4, 5, 6], start: '19:00', end: '20:00', mode: 'block_all' },
};

const T = SCHEDULE_TEMPLATES;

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
    schedules: [{ nameKey: 'tpl.bedtime', name: 'Bedtime', days: [0, 1, 2, 3, 4, 5, 6], start: '19:30', end: '06:30', mode: 'block_all' }],
  },
  '8to12': {
    label: '8–12',
    summary: '2 h a day, bedtime 21:00 on school nights, focus mode during UAE school hours, no social media.',
    dailyBudgetMinutes: 120,
    blockedCategories: [...ALWAYS_BLOCKED, 'violence', 'weapons', 'social_media'],
    safeSearch: true,
    youtubeRestricted: true,
    blockVpnAndProxyApps: true,
    newAppsNeedApproval: true,
    locationEnabled: true,
    schedules: [T.bedtimeSchoolNights, { ...T.bedtimeWeekend, start: '22:00' }, T.uaeSchoolMonThu, T.uaeSchoolFri],
  },
  '13to17': {
    label: '13–17',
    summary: '3 h a day, later bedtime, only clearly harmful sites blocked. Built on trust.',
    dailyBudgetMinutes: 180,
    blockedCategories: [...ALWAYS_BLOCKED],
    safeSearch: true,
    youtubeRestricted: false,
    blockVpnAndProxyApps: true,
    newAppsNeedApproval: false,
    locationEnabled: true,
    schedules: [
      { ...T.bedtimeSchoolNights, start: '22:30', end: '06:00' },
      { ...T.bedtimeWeekend, start: '23:30' },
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
  opts: { now?: Date; newId?: () => string; translate?: (key: string, fallback: string) => string } = {},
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
    schedules: p.schedules.map(({ nameKey, ...s }) => ({
      ...s,
      name: opts.translate ? opts.translate(nameKey, s.name) : s.name,
      days: [...s.days],
      id: newId(),
    })),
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
