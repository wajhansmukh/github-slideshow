import React from 'react';
import { LOCALE_NAMES, LOCALES, useI18n } from '../i18n';
import { Body, Segmented } from '../ui/components';

/** English / العربية toggle. Each option is labelled in its own language. */
export function LanguageSwitch({ showRestartNote }: { showRestartNote?: boolean }) {
  const { locale, setLocale, t, needsRestart } = useI18n();
  return (
    <>
      <Segmented
        label={t('set.languageA11y')}
        value={locale}
        onChange={setLocale}
        options={LOCALES.map((l) => ({ value: l, label: LOCALE_NAMES[l] }))}
      />
      {showRestartNote && needsRestart ? <Body muted>{t('set.restartNote')}</Body> : null}
    </>
  );
}
