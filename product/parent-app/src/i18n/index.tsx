import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { I18nManager, Platform } from 'react-native';
import { storage } from '../state/storage';
import type { MessageKey } from './en';
import {
  formatDateL,
  formatMinutesL,
  isRTL as localeIsRTL,
  Locale,
  localeFromTag,
  Params,
  timeAgoL,
  translate,
  translatePlural,
} from './core';

export * from './core';
export type { MessageKey } from './en';

const KEY = 'kinguard.locale.v1';

export interface I18n {
  locale: Locale;
  isRTL: boolean;
  /** True on native when the OS-level direction (I18nManager) differs until restart. */
  needsRestart: boolean;
  t: (key: MessageKey, params?: Params) => string;
  tp: (base: string, count: number, params?: Params) => string;
  minutes: (min: number) => string;
  ago: (iso: string | null | undefined) => string;
  date: (iso: string, timeZone?: string) => string;
  setLocale: (l: Locale) => void;
}

const I18nContext = createContext<I18n | null>(null);

function deviceLocale(): Locale {
  try {
    return localeFromTag(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    return 'en';
  }
}

/**
 * Locale + direction. RTL is applied immediately by setting `direction` on the
 * root view (Yoga flips rows, start/end margins, etc. on native and web). On
 * native we also call I18nManager.forceRTL so system UI (navigation headers,
 * back gestures) follows on next launch; on web we set <html dir lang>.
 */
export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(deviceLocale);

  useEffect(() => {
    storage.get(KEY).then((v) => {
      if (v === 'en' || v === 'ar') setLocaleState(v);
    });
  }, []);

  const rtl = localeIsRTL(locale);

  useEffect(() => {
    setCurrentLocale(locale);
    if (Platform.OS === 'web') {
      const el = (globalThis as any).document?.documentElement;
      if (el) {
        el.dir = rtl ? 'rtl' : 'ltr';
        el.lang = locale;
      }
    } else {
      I18nManager.allowRTL(true);
      if (I18nManager.isRTL !== rtl) I18nManager.forceRTL(rtl);
    }
  }, [locale, rtl]);

  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    storage.set(KEY, l).catch(() => {});
  }, []);

  const value = useMemo<I18n>(
    () => ({
      locale,
      isRTL: rtl,
      needsRestart: Platform.OS !== 'web' && I18nManager.isRTL !== rtl,
      t: (key, params) => translate(locale, key, params),
      tp: (base, count, params) => translatePlural(locale, base, count, params),
      minutes: (m) => formatMinutesL(locale, m),
      ago: (iso) => timeAgoL(locale, iso),
      date: (iso, tz) => formatDateL(locale, iso, tz),
      setLocale,
    }),
    [locale, rtl, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(I18nContext);
  if (!v) throw new Error('useI18n must be used inside I18nProvider');
  return v;
}

/** Current locale for non-React code (toasts from mutation callbacks). */
let currentLocale: Locale = 'en';
export function setCurrentLocale(l: Locale) {
  currentLocale = l;
}
export function tNow(key: MessageKey, params?: Params): string {
  return translate(currentLocale, key, params);
}
