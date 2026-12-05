import type { Schedule } from '../api/schemas';
import { HHMM_RE } from '../api/schemas';
import { zonedParts } from './timezone';

export const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** A schedule whose end is earlier than its start runs past midnight (e.g. 21:00–07:00). */
export function isOvernight(s: Pick<Schedule, 'start' | 'end'>): boolean {
  return toMinutes(s.end) < toMinutes(s.start);
}

export function durationMinutes(s: Pick<Schedule, 'start' | 'end'>): number {
  const a = toMinutes(s.start);
  const b = toMinutes(s.end);
  return b > a ? b - a : 24 * 60 - a + b;
}

export type ScheduleIssueCode =
  | 'name_required'
  | 'days_required'
  | 'days_range'
  | 'days_duplicate'
  | 'start_format'
  | 'end_format'
  | 'same_time'
  | 'overlap';

export interface ScheduleIssue {
  field: 'name' | 'days' | 'start' | 'end' | 'overlap';
  /** Stable code for translation (i18n key `schedule.issue.<code>`). */
  code: ScheduleIssueCode;
  /** English fallback message. */
  message: string;
  params?: Record<string, string>;
}

/**
 * Validate a single schedule. Overnight windows are valid; `days` are the days
 * the window *starts* on (a Fri 22:00–07:00 window ends Saturday morning).
 */
export function validateSchedule(s: Schedule): ScheduleIssue[] {
  const issues: ScheduleIssue[] = [];
  if (!s.name.trim()) issues.push({ field: 'name', code: 'name_required', message: 'Give this schedule a name.' });
  if (s.days.length === 0) issues.push({ field: 'days', code: 'days_required', message: 'Pick at least one day.' });
  if (s.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6))
    issues.push({ field: 'days', code: 'days_range', message: 'Days must be Sunday (0) to Saturday (6).' });
  if (new Set(s.days).size !== s.days.length) issues.push({ field: 'days', code: 'days_duplicate', message: 'A day is listed twice.' });
  const startOk = HHMM_RE.test(s.start);
  const endOk = HHMM_RE.test(s.end);
  if (!startOk) issues.push({ field: 'start', code: 'start_format', message: 'Start time must be HH:MM (24-hour), e.g. 21:00.' });
  if (!endOk) issues.push({ field: 'end', code: 'end_format', message: 'End time must be HH:MM (24-hour), e.g. 07:00.' });
  if (startOk && endOk && s.start === s.end)
    issues.push({ field: 'end', code: 'same_time', message: 'Start and end are the same. Use different times.' });
  return issues;
}

/** Expand a schedule into minute ranges on a 7-day week clock [0, 10080). */
function weekRanges(s: Schedule): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const a = toMinutes(s.start);
  const len = durationMinutes(s);
  const WEEK = 7 * 24 * 60;
  for (const d of s.days) {
    const start = d * 1440 + a;
    const end = start + len;
    if (end <= WEEK) out.push([start, end]);
    else {
      out.push([start, WEEK]);
      out.push([0, end - WEEK]); // Saturday overnight wraps to Sunday morning
    }
  }
  return out;
}

export function schedulesOverlap(a: Schedule, b: Schedule): boolean {
  const ra = weekRanges(a);
  const rb = weekRanges(b);
  return ra.some(([s1, e1]) => rb.some(([s2, e2]) => s1 < e2 && s2 < e1));
}

/** Validate a whole list: per-schedule issues plus overlap warnings (keyed by schedule id). */
export function validateSchedules(list: Schedule[]): Record<string, ScheduleIssue[]> {
  const out: Record<string, ScheduleIssue[]> = {};
  for (const s of list) out[s.id] = validateSchedule(s);
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      if (out[a.id].length || out[b.id].length) continue;
      if (schedulesOverlap(a, b)) {
        out[a.id].push({ field: 'overlap', code: 'overlap', message: `Overlaps with "${b.name}".`, params: { other: b.name } });
        out[b.id].push({ field: 'overlap', code: 'overlap', message: `Overlaps with "${a.name}".`, params: { other: a.name } });
      }
    }
  }
  return out;
}

/** Hard errors block saving; overlaps are allowed (most restrictive wins on device) but shown. */
export function hasBlockingIssues(issues: Record<string, ScheduleIssue[]>): boolean {
  return Object.values(issues).some((l) => l.some((i) => i.field !== 'overlap'));
}

/**
 * Is the schedule in force at `when`? Evaluated in `timeZone` (the child's zone,
 * contract v1.1) when given, else in the runtime's local time. Handles overnight windows.
 */
export function isScheduleActive(s: Schedule, when: Date, timeZone?: string): boolean {
  let day: number;
  let mins: number;
  if (timeZone) {
    const p = zonedParts(when, timeZone);
    day = p.weekday;
    mins = p.hour * 60 + p.minute;
  } else {
    day = when.getDay();
    mins = when.getHours() * 60 + when.getMinutes();
  }
  const a = toMinutes(s.start);
  const b = toMinutes(s.end);
  if (!isOvernight(s)) return s.days.includes(day) && mins >= a && mins < b;
  if (s.days.includes(day) && mins >= a) return true;
  const prev = (day + 6) % 7;
  return s.days.includes(prev) && mins < b;
}

export function describeSchedule(s: Schedule): string {
  const days =
    s.days.length === 7
      ? 'Every day'
      : [...s.days]
          .sort()
          .map((d) => DAY_LABELS[d])
          .join(', ');
  const overnight = isOvernight(s) ? ' (overnight)' : '';
  return `${days} · ${s.start}–${s.end}${overnight}`;
}
