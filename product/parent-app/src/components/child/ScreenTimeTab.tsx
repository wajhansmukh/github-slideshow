import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import type { Schedule } from '../../api';
import { newId } from '../../domain/presets';
import {
  DAY_LABELS,
  DAY_NAMES,
  describeSchedule,
  hasBlockingIssues,
  isOvernight,
  validateSchedules,
} from '../../domain/schedule';
import { effectiveBudget, formatMinutes, localDateKey, minutesUsedOn } from '../../domain/usage';
import { useActivity } from '../../state/queries';
import { Body, Button, Card, Chip, Field, H2, Loading, Meter, Row, Segmented } from '../../ui/components';
import { colors, space } from '../../ui/theme';
import { usePolicyEditor } from './usePolicyEditor';

const BUDGET_CHOICES = [60, 90, 120, 180, 240];

export function ScreenTimeTab({ childId }: { childId: string }) {
  const { policy, save, saving } = usePolicyEditor(childId);
  const activity = useActivity(childId, 1).data;
  const [budgetText, setBudgetText] = useState('');

  useEffect(() => {
    if (policy) setBudgetText(policy.dailyBudgetMinutes == null ? '' : String(policy.dailyBudgetMinutes));
  }, [policy?.dailyBudgetMinutes]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!policy) return <Loading />;
  const used = minutesUsedOn(activity, localDateKey());
  const budget = effectiveBudget(policy);
  const budgetNum = budgetText.trim() === '' ? null : Number(budgetText);
  const budgetError =
    budgetNum !== null && (!Number.isInteger(budgetNum) || budgetNum < 0 || budgetNum > 1440)
      ? 'Enter whole minutes between 0 and 1440.'
      : null;

  return (
    <View style={{ gap: space.md }}>
      <Card>
        <H2>Daily screen time</H2>
        <Body>
          Used today: {formatMinutes(used)}
          {budget != null ? ` of ${formatMinutes(budget)}` : ''}
        </Body>
        {budget != null ? <Meter value={used} max={budget} label={`Used ${used} of ${budget} minutes today`} /> : null}
        <Row>
          {BUDGET_CHOICES.map((m) => (
            <Chip
              key={m}
              label={formatMinutes(m)}
              selected={policy.dailyBudgetMinutes === m}
              onPress={() => save((p) => ({ ...p, dailyBudgetMinutes: m }))}
              accessibilityLabel={`Set daily limit to ${formatMinutes(m)}`}
            />
          ))}
          <Chip
            label="No limit"
            selected={policy.dailyBudgetMinutes == null}
            onPress={() => save((p) => ({ ...p, dailyBudgetMinutes: null }))}
          />
        </Row>
        <Field
          label="Custom daily limit (minutes)"
          value={budgetText}
          onChangeText={setBudgetText}
          keyboardType="number-pad"
          inputMode="numeric"
          error={budgetError}
          hint="Leave empty for no limit. Schedules below still apply."
        />
        <Button
          label="Save limit"
          variant="secondary"
          disabled={!!budgetError || budgetNum === (policy.dailyBudgetMinutes ?? null)}
          loading={saving}
          onPress={() => save((p) => ({ ...p, dailyBudgetMinutes: budgetNum }))}
        />
      </Card>

      <Card>
        <H2>Bonus time today</H2>
        <Body>
          {policy.bonusMinutesToday > 0 ? `${policy.bonusMinutesToday} extra minutes given today.` : 'No bonus time today.'}
          {' '}Bonus resets at midnight.
        </Body>
        <Row>
          {[15, 30, 60].map((m) => (
            <Button
              key={m}
              label={`+${m} min`}
              accessibilityLabel={`Give ${m} bonus minutes today`}
              variant="secondary"
              onPress={() => save((p) => ({ ...p, bonusMinutesToday: p.bonusMinutesToday + m }))}
            />
          ))}
          {policy.bonusMinutesToday > 0 ? (
            <Button label="Remove bonus" variant="ghost" onPress={() => save((p) => ({ ...p, bonusMinutesToday: 0 }))} />
          ) : null}
        </Row>
      </Card>

      <SchedulesEditor schedules={policy.schedules} onSave={(schedules) => save((p) => ({ ...p, schedules }))} saving={saving} />
    </View>
  );
}

const TEMPLATES: Array<Omit<Schedule, 'id'>> = [
  { name: 'Bedtime', days: [0, 1, 2, 3, 4], start: '21:00', end: '07:00', mode: 'block_all' },
  { name: 'School hours', days: [1, 2, 3, 4, 5], start: '08:30', end: '15:00', mode: 'allow_list_only' },
  { name: 'Homework', days: [1, 2, 3, 4], start: '16:00', end: '17:30', mode: 'allow_list_only' },
  { name: 'Dinner', days: [0, 1, 2, 3, 4, 5, 6], start: '18:00', end: '19:00', mode: 'block_all' },
];

export function SchedulesEditor({
  schedules,
  onSave,
  saving,
}: {
  schedules: Schedule[];
  onSave: (s: Schedule[]) => void;
  saving: boolean;
}) {
  const [draft, setDraft] = useState<Schedule[]>(schedules);
  useEffect(() => setDraft(schedules), [schedules]);
  const issues = useMemo(() => validateSchedules(draft), [draft]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(schedules);
  const blocking = hasBlockingIssues(issues);

  const update = (id: string, patch: Partial<Schedule>) => setDraft((d) => d.map((s) => (s.id === id ? { ...s, ...patch } : s)));

  return (
    <Card>
      <H2>Schedules</H2>
      <Body muted>
        Times when devices are locked ("Block everything") or only allowed apps work ("Allowed apps only"). A window that ends
        earlier than it starts, like 21:00–07:00, runs overnight into the next morning.
      </Body>
      {draft.length === 0 ? <Body muted>No schedules yet.</Body> : null}
      {draft.map((s) => {
        const list = issues[s.id] ?? [];
        const err = (f: string) => list.find((i) => i.field === f)?.message ?? null;
        return (
          <View key={s.id} style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.sm, gap: space.sm }}>
            <Field label="Schedule name" value={s.name} onChangeText={(name) => update(s.id, { name })} error={err('name')} />
            <Body style={{ fontWeight: '600' }}>Days</Body>
            <Row>
              {DAY_LABELS.map((lbl, d) => (
                <Chip
                  key={lbl}
                  label={lbl}
                  accessibilityLabel={DAY_NAMES[d]}
                  selected={s.days.includes(d)}
                  onPress={() =>
                    update(s.id, { days: s.days.includes(d) ? s.days.filter((x) => x !== d) : [...s.days, d].sort() })
                  }
                />
              ))}
            </Row>
            {err('days') ? <Body style={{ color: colors.danger }}>{err('days')}</Body> : null}
            <Row style={{ alignItems: 'flex-start' }}>
              <View style={{ flexGrow: 1, flexBasis: 140 }}>
                <Field label="Starts (HH:MM)" value={s.start} onChangeText={(start) => update(s.id, { start })} error={err('start')} maxLength={5} />
              </View>
              <View style={{ flexGrow: 1, flexBasis: 140 }}>
                <Field label="Ends (HH:MM)" value={s.end} onChangeText={(end) => update(s.id, { end })} error={err('end')} maxLength={5} />
              </View>
            </Row>
            {list.length === 0 && isOvernight(s) ? <Body muted>Overnight: ends the next morning at {s.end}.</Body> : null}
            <Segmented
              label="What happens during this schedule"
              value={s.mode}
              onChange={(mode) => update(s.id, { mode })}
              options={[
                { value: 'block_all', label: 'Block everything' },
                { value: 'allow_list_only', label: 'Allowed apps only' },
              ]}
            />
            {err('overlap') ? <Body style={{ color: colors.warning }}>Note: {err('overlap')} The stricter rule wins.</Body> : null}
            {list.length === 0 ? <Body muted>{describeSchedule(s)}</Body> : null}
            <Button label={`Delete "${s.name || 'schedule'}"`} variant="ghost" onPress={() => setDraft((d) => d.filter((x) => x.id !== s.id))} />
          </View>
        );
      })}
      <Body style={{ fontWeight: '600' }}>Add a schedule</Body>
      <Row>
        {TEMPLATES.map((t) => (
          <Button
            key={t.name}
            label={`+ ${t.name}`}
            accessibilityLabel={`Add ${t.name} schedule`}
            variant="secondary"
            onPress={() => setDraft((d) => [...d, { ...t, days: [...t.days], id: newId() }])}
          />
        ))}
      </Row>
      <Row>
        <Button label="Save schedules" onPress={() => onSave(draft)} disabled={!dirty || blocking} loading={saving} />
        {dirty ? <Button label="Discard changes" variant="ghost" onPress={() => setDraft(schedules)} /> : null}
      </Row>
      {blocking ? <Body style={{ color: colors.danger }}>Fix the highlighted fields to save.</Body> : null}
    </Card>
  );
}
