import { describe, expect, it } from 'vitest';
import {
  dateKeyInZone,
  DEFAULT_CHILD_TIME_ZONE,
  isValidTimeZone,
  lastDaysInZone,
  rangeForDaysInZone,
  resolveTimeZone,
  startOfDayInZone,
  zoneOffsetMinutes,
  zonedParts,
} from './timezone';

describe('timezone helpers', () => {
  it('defaults children to Asia/Dubai and falls back to UTC when missing/invalid', () => {
    expect(DEFAULT_CHILD_TIME_ZONE).toBe('Asia/Dubai');
    expect(resolveTimeZone(undefined)).toBe('UTC');
    expect(resolveTimeZone('Not/AZone')).toBe('UTC');
    expect(resolveTimeZone('Asia/Dubai')).toBe('Asia/Dubai');
    expect(isValidTimeZone('Europe/London')).toBe(true);
    expect(isValidTimeZone('')).toBe(false);
  });

  it('computes wall-clock parts and date keys in Dubai (UTC+4, no DST)', () => {
    const d = new Date('2026-12-05T21:30:00Z'); // Sat 21:30Z = Sun 01:30 Dubai
    expect(zonedParts(d, 'Asia/Dubai')).toMatchObject({ year: 2026, month: 12, day: 6, hour: 1, minute: 30, weekday: 0 });
    expect(dateKeyInZone(d, 'Asia/Dubai')).toBe('2026-12-06');
    expect(dateKeyInZone(d, 'UTC')).toBe('2026-12-05');
    expect(zoneOffsetMinutes(d, 'Asia/Dubai')).toBe(240);
  });

  it('start of day in Dubai is 20:00Z the previous day', () => {
    expect(startOfDayInZone(new Date('2026-12-06T10:00:00Z'), 'Asia/Dubai').toISOString()).toBe('2026-12-05T20:00:00.000Z');
  });

  it('handles DST zones (London, last Sunday of March)', () => {
    expect(startOfDayInZone(new Date('2026-03-29T12:00:00Z'), 'Europe/London').toISOString()).toBe('2026-03-29T00:00:00.000Z');
    expect(startOfDayInZone(new Date('2026-03-30T12:00:00Z'), 'Europe/London').toISOString()).toBe('2026-03-29T23:00:00.000Z');
  });

  it('builds activity ranges and day lists in the zone', () => {
    const now = new Date('2026-12-06T10:00:00Z');
    expect(rangeForDaysInZone(1, 'Asia/Dubai', now)).toEqual({ from: '2026-12-05T20:00:00.000Z', to: now.toISOString() });
    expect(rangeForDaysInZone(7, 'Asia/Dubai', now).from).toBe('2026-11-29T20:00:00.000Z');
    const days = lastDaysInZone(7, 'Asia/Dubai', now);
    expect(days).toHaveLength(7);
    expect(days[6]).toEqual({ key: '2026-12-06', weekday: 0 });
    expect(days[0].key).toBe('2026-11-30');
  });
});
