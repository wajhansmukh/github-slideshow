import { describe, it, expect } from 'vitest';
import { inScheduleWindow, ageBandFor, newPairingCode } from '../src/services.js';

describe('helpers', () => {
  const bed = [{ id: 'b', name: 'Bed', days: [1], start: '21:00', end: '07:00', mode: 'block_all' as const }];
  it('handles overnight schedules (UTC)', () => {
    expect(inScheduleWindow(bed, new Date('2026-12-07T22:00:00Z'))).toBe(true); // Monday 22:00
    expect(inScheduleWindow(bed, new Date('2026-12-08T06:30:00Z'))).toBe(true); // Tuesday 06:30 (spill-over)
    expect(inScheduleWindow(bed, new Date('2026-12-08T22:00:00Z'))).toBe(false); // Tuesday 22:00
    expect(inScheduleWindow(bed, new Date('2026-12-07T12:00:00Z'))).toBe(false);
  });
  it('computes age bands', () => {
    const now = new Date('2026-06-01T00:00:00Z');
    expect(ageBandFor(2020, now)).toBe('under8');
    expect(ageBandFor(2016, now)).toBe('8to12');
    expect(ageBandFor(2012, now)).toBe('13to17');
  });
  it('generates unambiguous 8-char codes', () => {
    for (let i = 0; i < 50; i++) expect(newPairingCode()).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ2-9]{8}$/);
  });
});
