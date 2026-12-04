/**
 * Time-zone helpers (contract v1.1: Child.timeZone; "today", budgets, bonus
 * minutes and schedules are evaluated in the child's zone; missing = UTC).
 * Uses only Intl, so it works in Node, browsers and Hermes.
 */
export const DEFAULT_CHILD_TIME_ZONE = 'Asia/Dubai';
export const FALLBACK_TIME_ZONE = 'UTC';

/** Common zones offered in the picker (UAE launch first). Any valid IANA zone is accepted. */
export const COMMON_TIME_ZONES = [
  'Asia/Dubai',
  'Asia/Riyadh',
  'Asia/Qatar',
  'Asia/Bahrain',
  'Asia/Kuwait',
  'Asia/Muscat',
  'Europe/London',
  'UTC',
] as const;

export function isValidTimeZone(tz: string): boolean {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function resolveTimeZone(tz: string | null | undefined): string {
  return tz && isValidTimeZone(tz) ? tz : FALLBACK_TIME_ZONE;
}

export interface ZonedParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  weekday: number; // 0=Sun
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function formatter(tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
    });
    fmtCache.set(tz, f);
  }
  return f;
}
const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Wall-clock parts of `date` in `tz`. */
export function zonedParts(date: Date, tz: string): ZonedParts {
  const parts: Record<string, string> = {};
  for (const p of formatter(resolveTimeZone(tz)).formatToParts(date)) parts[p.type] = p.value;
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour) % 24,
    minute: Number(parts.minute),
    weekday: WEEKDAYS[parts.weekday],
  };
}

/** "YYYY-MM-DD" of `date` as seen in `tz`. */
export function dateKeyInZone(date: Date, tz: string): string {
  const p = zonedParts(date, tz);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** Offset of `tz` from UTC at `date`, in minutes (Dubai = +240). */
export function zoneOffsetMinutes(date: Date, tz: string): number {
  const p = zonedParts(date, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return Math.round((asUtc - Math.floor(date.getTime() / 60000) * 60000) / 60000);
}

/** UTC instant of local midnight (start of the calendar day) in `tz` for the day containing `date`. */
export function startOfDayInZone(date: Date, tz: string): Date {
  const p = zonedParts(date, tz);
  const guess = Date.UTC(p.year, p.month - 1, p.day);
  // Two passes handle DST transitions around midnight.
  let t = guess - zoneOffsetMinutes(new Date(guess), tz) * 60000;
  t = guess - zoneOffsetMinutes(new Date(t), tz) * 60000;
  return new Date(t);
}

/** Activity query range covering the last `days` calendar days (incl. today) in `tz`. */
export function rangeForDaysInZone(days: number, tz: string, now: Date = new Date()): { from: string; to: string } {
  const todayStart = startOfDayInZone(now, tz);
  // Step back day by day via noon to stay safe across DST changes.
  let start = todayStart;
  for (let i = 1; i < days; i++) start = startOfDayInZone(new Date(start.getTime() - 12 * 3600000), tz);
  return { from: start.toISOString(), to: now.toISOString() };
}

/** The last `days` date keys in `tz`, oldest first, with their weekday. */
export function lastDaysInZone(days: number, tz: string, now: Date = new Date()): Array<{ key: string; weekday: number }> {
  const out: Array<{ key: string; weekday: number }> = [];
  let cursor = now;
  for (let i = 0; i < days; i++) {
    const p = zonedParts(cursor, tz);
    out.unshift({ key: dateKeyInZone(cursor, tz), weekday: p.weekday });
    cursor = new Date(startOfDayInZone(cursor, tz).getTime() - 12 * 3600000);
  }
  return out;
}
