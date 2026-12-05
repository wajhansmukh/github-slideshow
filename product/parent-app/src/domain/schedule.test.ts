import { describe, expect, it } from 'vitest';
import type { Schedule } from '../api/schemas';
import {
  describeSchedule,
  durationMinutes,
  hasBlockingIssues,
  isOvernight,
  isScheduleActive,
  schedulesOverlap,
  validateSchedule,
  validateSchedules,
} from './schedule';

const s = (over: Partial<Schedule> = {}): Schedule => ({
  id: over.id ?? 'a',
  name: 'Bedtime',
  days: [0, 1, 2, 3, 4],
  start: '21:00',
  end: '07:00',
  mode: 'block_all',
  ...over,
});
// Local-time dates: 2026-12-06 is a Sunday.
const at = (day: number, hh: number, mm = 0) => new Date(2026, 11, 6 + day, hh, mm);

describe('validateSchedule', () => {
  it('accepts a normal and an overnight window', () => {
    expect(validateSchedule(s())).toEqual([]);
    expect(validateSchedule(s({ start: '08:30', end: '15:00' }))).toEqual([]);
  });
  it('rejects bad times', () => {
    expect(validateSchedule(s({ start: '24:00' })).map((i) => i.field)).toContain('start');
    expect(validateSchedule(s({ end: '7:00' })).map((i) => i.field)).toContain('end');
    expect(validateSchedule(s({ start: '12:60' })).map((i) => i.field)).toContain('start');
  });
  it('rejects zero-length windows', () => {
    expect(validateSchedule(s({ start: '10:00', end: '10:00' }))[0].field).toBe('end');
  });
  it('rejects empty, duplicate or out-of-range days and empty names', () => {
    expect(validateSchedule(s({ days: [] }))[0].field).toBe('days');
    expect(validateSchedule(s({ days: [1, 1] }))[0].field).toBe('days');
    expect(validateSchedule(s({ days: [7] }))[0].field).toBe('days');
    expect(validateSchedule(s({ name: '  ' }))[0].field).toBe('name');
  });
});

describe('overnight helpers', () => {
  it('detects overnight and computes duration', () => {
    expect(isOvernight(s())).toBe(true);
    expect(durationMinutes(s())).toBe(600);
    expect(isOvernight(s({ start: '08:00', end: '15:00' }))).toBe(false);
    expect(durationMinutes(s({ start: '08:00', end: '15:00' }))).toBe(420);
  });
  it('describes schedules', () => {
    expect(describeSchedule(s())).toBe('Sun, Mon, Tue, Wed, Thu · 21:00–07:00 (overnight)');
    expect(describeSchedule(s({ days: [0, 1, 2, 3, 4, 5, 6], start: '18:00', end: '19:00' }))).toBe('Every day · 18:00–19:00');
  });
});

describe('isScheduleActive', () => {
  const bed = s(); // Sun–Thu 21:00–07:00
  it('is active on a start day after start', () => {
    expect(isScheduleActive(bed, at(0, 22))).toBe(true); // Sun 22:00
  });
  it('carries over into the next morning', () => {
    expect(isScheduleActive(bed, at(1, 6, 59))).toBe(true); // Mon 06:59 (from Sun)
    expect(isScheduleActive(bed, at(1, 7, 0))).toBe(false); // end is exclusive
    expect(isScheduleActive(bed, at(5, 6))).toBe(true); // Fri 06:00 (from Thu)
  });
  it('does not carry over from a non-start day', () => {
    expect(isScheduleActive(bed, at(6, 6))).toBe(false); // Sat 06:00, Fri not a start day
    expect(isScheduleActive(bed, at(5, 22))).toBe(false); // Fri 22:00
  });
  it('Saturday-night window wraps to Sunday morning', () => {
    const sat = s({ days: [6], start: '23:00', end: '08:00' });
    expect(isScheduleActive(sat, at(7, 7))).toBe(true); // next Sun 07:00
    expect(isScheduleActive(sat, at(0, 7))).toBe(true); // Sun 07:00 (previous Sat)
  });
  it('handles same-day windows', () => {
    const school = s({ days: [1, 2, 3, 4, 5], start: '08:30', end: '15:00' });
    expect(isScheduleActive(school, at(1, 8, 30))).toBe(true);
    expect(isScheduleActive(school, at(1, 15, 0))).toBe(false);
    expect(isScheduleActive(school, at(0, 10))).toBe(false);
  });
});

describe('isScheduleActive in the child time zone', () => {
  const bed = s({ days: [0, 1, 2, 3, 4], start: '21:00', end: '06:30' });
  it('evaluates in Asia/Dubai (UTC+4) regardless of runtime zone', () => {
    // Sunday 2026-12-06 17:30Z = 21:30 in Dubai -> active.
    expect(isScheduleActive(bed, new Date('2026-12-06T17:30:00Z'), 'Asia/Dubai')).toBe(true);
    // Same instant in UTC is 17:30 -> not active.
    expect(isScheduleActive(bed, new Date('2026-12-06T17:30:00Z'), 'UTC')).toBe(false);
    // Monday 02:00Z = 06:00 Dubai, carried over from Sunday -> active; 02:30Z = 06:30 -> ended.
    expect(isScheduleActive(bed, new Date('2026-12-07T02:00:00Z'), 'Asia/Dubai')).toBe(true);
    expect(isScheduleActive(bed, new Date('2026-12-07T02:30:00Z'), 'Asia/Dubai')).toBe(false);
  });
  it('Friday night is not a school night in the UAE preset', () => {
    // Friday 2026-12-11 18:00Z = 22:00 Dubai.
    expect(isScheduleActive(bed, new Date('2026-12-11T18:00:00Z'), 'Asia/Dubai')).toBe(false);
  });
});

describe('issue codes', () => {
  it('every issue carries a translatable code', () => {
    const issues = [
      ...validateSchedule(s({ name: '', days: [], start: 'x', end: 'y' })),
      ...validateSchedule(s({ start: '10:00', end: '10:00', days: [1, 1] })),
    ];
    expect(issues.map((i) => i.code).sort()).toEqual(
      ['days_duplicate', 'days_required', 'end_format', 'name_required', 'same_time', 'start_format'].sort(),
    );
  });
});

describe('overlap detection', () => {
  it('detects overnight window overlapping a morning window the next day', () => {
    const bed = s({ id: 'bed', days: [0], start: '21:00', end: '07:00' });
    const morning = s({ id: 'm', name: 'Morning', days: [1], start: '06:30', end: '08:00' });
    expect(schedulesOverlap(bed, morning)).toBe(true);
    const later = s({ id: 'l', name: 'Later', days: [1], start: '07:00', end: '08:00' });
    expect(schedulesOverlap(bed, later)).toBe(false);
  });
  it('detects Saturday overnight wrapping into Sunday', () => {
    const sat = s({ id: 'sat', days: [6], start: '23:00', end: '08:00' });
    const sun = s({ id: 'sun', name: 'Sunday morning', days: [0], start: '07:00', end: '09:00' });
    expect(schedulesOverlap(sat, sun)).toBe(true);
  });
  it('overlaps are warnings, not blocking; invalid fields are blocking', () => {
    const a = s({ id: 'a', days: [1], start: '09:00', end: '12:00' });
    const b = s({ id: 'b', name: 'B', days: [1], start: '11:00', end: '13:00' });
    const res = validateSchedules([a, b]);
    expect(res.a[0].field).toBe('overlap');
    expect(res.a[0]).toMatchObject({ code: 'overlap', params: { other: 'B' } });
    expect(hasBlockingIssues(res)).toBe(false);
    expect(hasBlockingIssues(validateSchedules([s({ start: 'xx' })]))).toBe(true);
  });
});
