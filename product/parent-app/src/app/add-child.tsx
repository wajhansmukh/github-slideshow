import React, { useState } from 'react';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { api, AGE_BANDS } from '../api';
import type { AgeBand } from '../api';
import { ageBandForBirthYear, buildPresetPolicy, PRESETS } from '../domain/presets';
import { describeSchedule } from '../domain/schedule';
import { CATEGORY_LABELS, formatMinutes } from '../domain/usage';
import { qk, useCreateChild } from '../state/queries';
import { Body, Button, Card, ErrorBox, Field, H2, Screen, Segmented } from '../ui/components';

export default function AddChild() {
  const qc = useQueryClient();
  const create = useCreateChild();
  const [name, setName] = useState('');
  const [yearText, setYearText] = useState('');
  const [band, setBand] = useState<AgeBand | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const thisYear = new Date().getFullYear();
  const year = Number(yearText);
  const yearOk = /^\d{4}$/.test(yearText) && year >= thisYear - 18 && year <= thisYear;
  const suggested = yearOk ? ageBandForBirthYear(year) : null;
  const chosen = band ?? suggested;
  const preset = chosen ? PRESETS[chosen] : null;

  const submit = async () => {
    if (!chosen || !yearOk || !name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const child = await create.mutateAsync({ displayName: name.trim(), birthYear: year });
      // Apply the chosen preset as the child's first policy.
      const saved = await api.putPolicy(child.id, buildPresetPolicy(child.id, chosen));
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
        <Field label="Child's name or nickname" value={name} onChangeText={setName} autoCapitalize="words" />
        <Field
          label="Birth year"
          value={yearText}
          onChangeText={(t) => {
            setYearText(t.replace(/\D/g, '').slice(0, 4));
            setBand(null);
          }}
          keyboardType="number-pad"
          inputMode="numeric"
          placeholder={String(thisYear - 9)}
          error={yearText.length === 4 && !yearOk ? `Enter a year between ${thisYear - 18} and ${thisYear}.` : null}
          hint="Used to suggest age-appropriate settings. We don't ask for a full birthday."
        />
      </Card>
      {preset && chosen ? (
        <Card>
          <H2>Starting settings</H2>
          <Segmented
            label="Age group preset"
            value={chosen}
            onChange={setBand}
            options={AGE_BANDS.map((b) => ({ value: b, label: PRESETS[b].label + (b === suggested ? ' (suggested)' : '') }))}
          />
          <Body>{preset.summary}</Body>
          <Body muted>Daily limit: {formatMinutes(preset.dailyBudgetMinutes)}</Body>
          {preset.schedules.map((s) => (
            <Body muted key={s.name}>
              {s.name}: {describeSchedule({ ...s, id: s.name })}
            </Body>
          ))}
          <Body muted>Blocked: {preset.blockedCategories.map((c) => CATEGORY_LABELS[c].label).join(', ')}</Body>
          <Body muted>You can change any of this later.</Body>
        </Card>
      ) : null}
      {error ? <ErrorBox error={error} /> : null}
      <Button label="Add child and continue" onPress={submit} loading={busy} disabled={!name.trim() || !yearOk || !chosen} />
    </Screen>
  );
}
