import React, { useState } from 'react';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { api, AGE_BANDS } from '../api';
import type { AgeBand } from '../api';
import { ageBandForBirthYear, buildPresetPolicy, PRESETS } from '../domain/presets';
import { COMMON_TIME_ZONES, DEFAULT_CHILD_TIME_ZONE, isValidTimeZone } from '../domain/timezone';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n';
import { makeConsentRecord } from '../state/consent';
import { qk, useCreateChild } from '../state/queries';
import { Body, Button, Card, CheckRow, Chip, ErrorBox, Field, H2, Row, Screen, Segmented } from '../ui/components';
import { colors } from '../ui/theme';
import { useDescribeSchedule } from '../components/child/scheduleText';

export default function AddChild() {
  const qc = useQueryClient();
  const { t, locale, minutes } = useI18n();
  const describe = useDescribeSchedule();
  const create = useCreateChild();
  const [name, setName] = useState('');
  const [yearText, setYearText] = useState('');
  const [band, setBand] = useState<AgeBand | null>(null);
  const [timeZone, setTimeZone] = useState(DEFAULT_CHILD_TIME_ZONE);
  const [otherTz, setOtherTz] = useState(false);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const thisYear = new Date().getFullYear();
  const year = Number(yearText);
  const yearOk = /^\d{4}$/.test(yearText) && year >= thisYear - 18 && year <= thisYear;
  const suggested = yearOk ? ageBandForBirthYear(year) : null;
  const chosen = band ?? suggested;
  const preset = chosen ? PRESETS[chosen] : null;
  const tzOk = isValidTimeZone(timeZone);
  // Age reached this calendar year < 13 → treat as under 13 (conservative without a full birthday).
  const under13 = yearOk && thisYear - year < 13;
  const childName = name.trim() || t('ad.yourChild');
  const canSubmit = !!name.trim() && yearOk && !!chosen && tzOk && (!under13 || consent);

  const submit = async () => {
    if (!canSubmit || !chosen) return;
    setBusy(true);
    setError(null);
    try {
      const child = await create.mutateAsync({
        displayName: name.trim(),
        birthYear: year,
        timeZone,
        parentalConsent: under13 ? makeConsentRecord(locale) : undefined,
      });
      // Apply the chosen preset as the child's first policy, with schedule names in the parent's language.
      const policy = buildPresetPolicy(child.id, chosen, { translate: (key) => t(key as MessageKey) });
      const saved = await api.putPolicy(child.id, policy);
      qc.setQueryData(qk.policy(child.id), saved);
      router.replace(`/add-device/${child.id}`);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Card>
        <Field label={t('ac.name')} value={name} onChangeText={setName} autoCapitalize="words" />
        <Field
          label={t('ac.birthYear')}
          value={yearText}
          onChangeText={(v) => {
            setYearText(v.replace(/\D/g, '').slice(0, 4));
            setBand(null);
          }}
          keyboardType="number-pad"
          inputMode="numeric"
          placeholder={String(thisYear - 9)}
          error={yearText.length === 4 && !yearOk ? t('ac.birthYearErr', { min: thisYear - 18, max: thisYear }) : null}
          hint={t('ac.birthYearHint')}
        />
        <Body style={{ fontWeight: '600' }}>{t('ac.timeZone')}</Body>
        <Row accessibilityRole="radiogroup" accessibilityLabel={t('ac.timeZone')}>
          {COMMON_TIME_ZONES.map((z) => (
            <Chip
              key={z}
              role="radio"
              label={z}
              selected={!otherTz && timeZone === z}
              onPress={() => {
                setOtherTz(false);
                setTimeZone(z);
              }}
            />
          ))}
          <Chip role="radio" label={t('ac.timeZoneOther')} selected={otherTz} onPress={() => setOtherTz(true)} />
        </Row>
        {otherTz ? (
          <Field
            label={t('ac.timeZoneOther')}
            value={timeZone}
            onChangeText={(v) => setTimeZone(v.trim())}
            autoCapitalize="none"
            autoCorrect={false}
            error={!tzOk ? t('ac.timeZoneErr') : null}
            style={{ writingDirection: 'ltr' }}
          />
        ) : null}
        <Body muted>{t('ac.timeZoneHint')}</Body>
      </Card>

      {preset && chosen ? (
        <Card>
          <H2>{t('ac.starting')}</H2>
          <Segmented
            label={t('ac.presetA11y')}
            value={chosen}
            onChange={setBand}
            options={AGE_BANDS.map((b) => {
              const label = t(`preset.${b}.label`);
              return { value: b, label: b === suggested ? t('ac.suggested', { label }) : label };
            })}
          />
          <Body>{t(`preset.${chosen}.summary`)}</Body>
          <Body muted>{t('ac.dailyLimit', { d: minutes(preset.dailyBudgetMinutes) })}</Body>
          {preset.schedules.map((s) => (
            <Body muted key={s.nameKey + s.start}>
              {t(s.nameKey as MessageKey)}: {describe({ ...s, id: s.nameKey })}
            </Body>
          ))}
          <Body muted>{t('ac.blocked', { list: preset.blockedCategories.map((c) => t(`cat.${c}`)).join(t('day.listSep')) })}</Body>
          <Body muted>{t('ac.later')}</Body>
        </Card>
      ) : null}

      {under13 ? (
        <Card style={{ borderColor: colors.primary }}>
          <H2>{t('consent.childTitle', { name: childName })}</H2>
          <Body muted>{t('consent.childWhy', { name: childName })}</Body>
          <CheckRow label={t('consent.childCheck', { name: childName })} checked={consent} onChange={setConsent} />
        </Card>
      ) : null}

      {error ? <ErrorBox error={error} /> : null}
      <Button label={t('ac.submit')} onPress={submit} loading={busy} disabled={!canSubmit} />
    </Screen>
  );
}
