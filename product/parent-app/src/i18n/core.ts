/** Pure translation helpers (no React / RN imports) so they are unit-testable. */
import { ar } from './ar';
import { en } from './en';
import type { MessageKey } from './en';

export type Locale = 'en' | 'ar';
export const LOCALES: Locale[] = ['en', 'ar'];
export const RTL_LOCALES: ReadonlySet<Locale> = new Set(['ar']);
/** Intl locale used for dates/plurals. ar-AE keeps Latin digits, matching UAE app conventions. */
export const INTL_LOCALE: Record<Locale, string> = { en: 'en-AE', ar: 'ar-AE' };
export const LOCALE_NAMES: Record<Locale, string> = { en: 'English', ar: 'العربية' };

const DICTS: Record<Locale, Record<string, string | undefined>> = { en, ar };

export type Params = Record<string, string | number>;

function interpolate(s: string, params?: Params): string {
  if (!params) return s;
  return s.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m));
}

/** Translate `key`; falls back to English, then to the key itself. */
export function translate(locale: Locale, key: MessageKey | string, params?: Params): string {
  const s = DICTS[locale][key] ?? DICTS.en[key] ?? key;
  return interpolate(s, params);
}

const pluralRules = new Map<Locale, Intl.PluralRules>();
/** Plural-aware translate: picks `${base}_${category}` (Intl.PluralRules), falling back to `_other`. */
export function translatePlural(locale: Locale, base: string, count: number, params?: Params): string {
  let pr = pluralRules.get(locale);
  if (!pr) {
    pr = new Intl.PluralRules(INTL_LOCALE[locale]);
    pluralRules.set(locale, pr);
  }
  const cat = pr.select(count);
  const p = { n: count, ...params };
  const dict = DICTS[locale];
  const key = [`${base}_${cat}`, `${base}_other`].find((k) => dict[k] !== undefined);
  if (key) return interpolate(dict[key]!, p);
  return translate('en', `${base}_${count === 1 ? 'one' : 'other'}`, p);
}

export function isRTL(locale: Locale): boolean {
  return RTL_LOCALES.has(locale);
}

/** Pick an initial locale from a BCP-47 tag (e.g. the device/browser locale). */
export function localeFromTag(tag: string | undefined | null): Locale {
  return tag && tag.toLowerCase().startsWith('ar') ? 'ar' : 'en';
}

export function formatMinutesL(locale: Locale, min: number): string {
  const total = Math.round(min);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return translate(locale, 'time.min', { m });
  if (m === 0) return translate(locale, 'time.h', { h });
  return translate(locale, 'time.hmin', { h, m });
}

export function timeAgoL(locale: Locale, iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return translate(locale, 'common.never');
  const diff = Math.max(0, now.getTime() - new Date(iso).getTime());
  const m = Math.round(diff / 60000);
  if (m < 1) return translate(locale, 'common.justNow');
  if (m < 60) return translate(locale, 'common.minAgo', { n: m });
  const h = Math.round(m / 60);
  if (h < 24) return translate(locale, 'common.hAgo', { n: h });
  return translatePlural(locale, 'common.daysAgo', Math.round(h / 24));
}

export function formatDateL(locale: Locale, iso: string, timeZone?: string): string {
  try {
    return new Intl.DateTimeFormat(INTL_LOCALE[locale], { dateStyle: 'medium', timeZone }).format(new Date(iso));
  } catch {
    return new Date(iso).toDateString();
  }
}
