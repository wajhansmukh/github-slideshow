import { describe, expect, it } from 'vitest';
import { PolicySchema, WEB_CATEGORIES } from '../api/schemas';
import {
  ageBandForBirthYear,
  buildPresetPolicy,
  NEW_APPS_WILDCARD,
  PRESETS,
  SCHEDULE_TEMPLATES,
  UAE_SCHOOL_DAYS,
  UAE_SCHOOL_NIGHTS,
  UAE_WEEKEND_NIGHTS,
} from './presets';
import { validateSchedules, hasBlockingIssues } from './schedule';

const CHILD = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2026-12-04T12:00:00Z');

describe('ageBandForBirthYear', () => {
  it.each([
    [2022, 'under8'],
    [2019, 'under8'],
    [2018, '8to12'],
    [2014, '8to12'],
    [2013, '13to17'],
    [2009, '13to17'],
  ])('%i -> %s', (year, band) => {
    expect(ageBandForBirthYear(year, NOW)).toBe(band);
  });
});

describe('buildPresetPolicy', () => {
  for (const band of ['under8', '8to12', '13to17'] as const) {
    it(`${band}: produces a contract-valid policy with valid schedules`, () => {
      const p = buildPresetPolicy(CHILD, band, { now: NOW });
      expect(PolicySchema.safeParse(p).success).toBe(true);
      expect(p.childId).toBe(CHILD);
      expect(p.paused).toBe(false);
      expect(p.bonusMinutesToday).toBe(0);
      expect(p.dailyBudgetMinutes).toBe(PRESETS[band].dailyBudgetMinutes);
      expect(hasBlockingIssues(validateSchedules(p.schedules))).toBe(false);
      for (const c of p.web.blockedCategories) expect(WEB_CATEGORIES).toContain(c);
      // Never-negotiable blocks
      for (const c of ['adult', 'gambling', 'malware']) expect(p.web.blockedCategories).toContain(c);
      expect(p.web.safeSearch).toBe(true);
      expect(new Set(p.schedules.map((s) => s.id)).size).toBe(p.schedules.length);
    });
  }

  it('gets less restrictive with age (avoids over-blocking teens)', () => {
    const [a, b, c] = (['under8', '8to12', '13to17'] as const).map((band) => buildPresetPolicy(CHILD, band, { now: NOW }));
    expect(a.dailyBudgetMinutes!).toBeLessThan(b.dailyBudgetMinutes!);
    expect(b.dailyBudgetMinutes!).toBeLessThan(c.dailyBudgetMinutes!);
    expect(a.web.blockedCategories.length).toBeGreaterThan(b.web.blockedCategories.length);
    expect(b.web.blockedCategories.length).toBeGreaterThan(c.web.blockedCategories.length);
    expect(c.web.blockedCategories).not.toContain('social_media');
    expect(c.web.blockedCategories).not.toContain('gaming');
    expect(c.web.youtubeRestricted).toBe(false);
  });

  it('under-8 and 8-12 require approval for new apps on every platform; teens do not', () => {
    const young = buildPresetPolicy(CHILD, 'under8', { now: NOW });
    const wild = young.appRules.filter((r) => r.appId === NEW_APPS_WILDCARD);
    expect(wild.map((r) => r.platform).sort()).toEqual(['android', 'fire', 'ios', 'windows']);
    expect(wild.every((r) => r.requiresApproval && r.action === 'block')).toBe(true);
    expect(buildPresetPolicy(CHILD, '8to12', { now: NOW }).appRules.length).toBe(4);
    expect(buildPresetPolicy(CHILD, '13to17', { now: NOW }).appRules).toEqual([]);
  });

  it('bedtime presets are overnight windows', () => {
    const p = buildPresetPolicy(CHILD, 'under8', { now: NOW });
    expect(p.schedules[0]).toMatchObject({ start: '19:30', end: '06:30', mode: 'block_all' });
  });

  it('follows the UAE school week (school Mon–Fri, weekend Sat–Sun, short Friday)', () => {
    const p = buildPresetPolicy(CHILD, '8to12', { now: NOW });
    const byName = Object.fromEntries(p.schedules.map((s) => [s.name, s]));
    expect(byName['School-night bedtime'].days).toEqual(UAE_SCHOOL_NIGHTS); // Sun–Thu nights
    expect(byName['Weekend bedtime'].days).toEqual(UAE_WEEKEND_NIGHTS); // Fri–Sat nights
    expect(byName['School hours (Mon–Thu)']).toMatchObject({ days: [1, 2, 3, 4], start: '07:30', end: '14:30', mode: 'allow_list_only' });
    expect(byName['Friday school (short day)']).toMatchObject({ days: [5], start: '07:30', end: '11:30' });
    // No school window on the weekend.
    for (const s of p.schedules.filter((x) => x.mode === 'allow_list_only')) {
      expect(s.days).not.toContain(0);
      expect(s.days).not.toContain(6);
    }
    // Bedtime on school nights ends before school starts.
    expect(byName['School-night bedtime'].end < byName['School hours (Mon–Thu)'].start).toBe(true);
  });

  it('every template is valid and the school templates cover exactly Mon–Fri', () => {
    const list = Object.values(SCHEDULE_TEMPLATES).map(({ nameKey: _k, ...s }, i) => ({ ...s, id: String(i) }));
    for (const s of list) expect(validateSchedules([s])[s.id]).toEqual([]);
    const schoolDays = [...SCHEDULE_TEMPLATES.uaeSchoolMonThu.days, ...SCHEDULE_TEMPLATES.uaeSchoolFri.days].sort();
    expect(schoolDays).toEqual(UAE_SCHOOL_DAYS);
  });

  it('translates schedule names when a translator is given', () => {
    const p = buildPresetPolicy(CHILD, 'under8', { now: NOW, translate: (k) => `T:${k}` });
    expect(p.schedules[0].name).toBe('T:tpl.bedtime');
  });

  it('does not share array references with the preset table', () => {
    const p = buildPresetPolicy(CHILD, '8to12', { now: NOW });
    p.schedules[0].days.push(6);
    expect(PRESETS['8to12'].schedules[0].days).not.toContain(6);
  });

  it('uses injected id generator', () => {
    let n = 0;
    const p = buildPresetPolicy(CHILD, '8to12', { now: NOW, newId: () => `id-${++n}` });
    expect(p.schedules.map((s) => s.id)).toEqual(['id-1', 'id-2', 'id-3', 'id-4']);
  });
});
