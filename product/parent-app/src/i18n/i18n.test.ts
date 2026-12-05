import { describe, expect, it } from 'vitest';
import { ar } from './ar';
import { en } from './en';
import { formatMinutesL, isRTL, localeFromTag, timeAgoL, translate, translatePlural } from './core';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('dictionaries', () => {
  it('Arabic defines every English key with a non-empty value', () => {
    for (const k of Object.keys(en)) {
      expect(ar[k as keyof typeof en], k).toBeTruthy();
    }
  });

  it('Arabic keeps the same placeholders as English', () => {
    for (const [k, v] of Object.entries(en)) {
      const base = k.replace(/_(zero|one|two|few|many|other)$/, '');
      if (base !== k) continue; // plural forms may legitimately drop {n} (e.g. "تنبيهان")
      expect(placeholders(ar[k as keyof typeof en]!), k).toEqual(placeholders(v));
    }
  });

  it('Arabic strings actually contain Arabic script (not untranslated English)', () => {
    const allowLatin = new Set(['app.name', 'ageBand.8to12', 'ageBand.13to17', 'preset.8to12.label', 'preset.13to17.label', 'sch.describe', 'act.dayRow']);
    for (const k of Object.keys(en)) {
      if (allowLatin.has(k)) continue;
      expect(/[؀-ۿ]/.test(ar[k as keyof typeof en]!), k).toBe(true);
    }
  });
});

describe('translate', () => {
  it('interpolates and falls back to English then key', () => {
    expect(translate('en', 'home.greeting', { name: 'Layla' })).toBe('Hi Layla');
    expect(translate('ar', 'home.greeting', { name: 'ليلى' })).toBe('مرحبًا ليلى');
    expect(translate('ar', 'no.such.key')).toBe('no.such.key');
  });

  it('uses Arabic plural categories', () => {
    expect(translatePlural('ar', 'card.alerts', 1)).toBe('تنبيه واحد');
    expect(translatePlural('ar', 'card.alerts', 2)).toBe('تنبيهان');
    expect(translatePlural('ar', 'card.alerts', 5)).toBe('5 تنبيهات');
    expect(translatePlural('ar', 'card.alerts', 11)).toBe('11 تنبيهًا');
    expect(translatePlural('en', 'card.alerts', 1)).toBe('1 alert');
    expect(translatePlural('en', 'card.alerts', 3)).toBe('3 alerts');
  });

  it('formats durations and relative times per locale', () => {
    expect(formatMinutesL('en', 90)).toBe('1 h 30 min');
    expect(formatMinutesL('ar', 90)).toBe('1 س 30 د');
    expect(formatMinutesL('ar', 45)).toBe('45 د');
    const now = new Date('2026-12-05T12:00:00Z');
    expect(timeAgoL('ar', '2026-12-03T12:00:00Z', now)).toBe('منذ يومين');
    expect(timeAgoL('en', '2026-12-05T11:50:00Z', now)).toBe('10 min ago');
  });

  it('detects RTL and device locale', () => {
    expect(isRTL('ar')).toBe(true);
    expect(isRTL('en')).toBe(false);
    expect(localeFromTag('ar-AE')).toBe('ar');
    expect(localeFromTag('en-US')).toBe('en');
    expect(localeFromTag(undefined)).toBe('en');
  });
});
