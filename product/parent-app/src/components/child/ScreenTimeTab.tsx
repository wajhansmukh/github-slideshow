import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import type { Schedule } from '../../api';
import { newId, SCHEDULE_TEMPLATES } from '../../domain/presets';
import { hasBlockingIssues, isOvernight, validateSchedules } from '../../domain/schedule';
import { dateKeyInZone } from '../../domain/timezone';
import { effectiveBudget, minutesUsedOn } from '../../domain/usage';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { useActivity, useChildTimeZone } from '../../state/queries';
import { Body, Button, Card, Chip, Field, H2, Loading, Meter, Row, Segmented } from '../../ui/components';
import { colors, space } from '../../ui/theme';
import { useDescribeSchedule, useIssueText } from './scheduleText';
import { usePolicyEditor } from './usePolicyEditor';

const BUDGET_CHOICES = [60, 90, 120, 180, 240];

export function ScreenTimeTab({ childId }: { childId: string }) {
  const { t, minutes } = useI18n();
  const { policy, save, saving } = usePolicyEditor(childId);
  const tz = useChildTimeZone(childId);
  const activity = useActivity(childId, 1).data;
  const [budgetText, setBudgetText] = useState('');

  useEffect(() => {
    if (policy) setBudgetText(policy.dailyBudgetMinutes == null ? '' : String(policy.dailyBudgetMinutes));
  }, [policy?.dailyBudgetMinutes]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!policy) return <Loading />;
  const used = minutesUsedOn(activity, dateKeyInZone(new Date(), tz));
  const budget = effectiveBudget(policy);
  const budgetNum = budgetText.trim() === '' ? null : Number(budgetText);
  const budgetError =
    budgetNum !== null && (!Number.isInteger(budgetNum) || budgetNum < 0 || budgetNum > 1440) ? t('st.customErr') : null;

  return (
    <View style={{ gap: space.md }}>
      <Card>
        <H2>{t('st.daily')}</H2>
        <Body>
          {t('st.usedToday', { used: minutes(used) })}
          {budget != null ? t('card.ofBudget', { budget: minutes(budget) }) : ''}
        </Body>
        {budget != null ? <Meter value={used} max={budget} label={t('st.usedA11y', { used, budget })} /> : null}
        <Row>
          {BUDGET_CHOICES.map((m) => (
            <Chip
              key={m}
              label={minutes(m)}
              selected={policy.dailyBudgetMinutes === m}
              onPress={() => save((p) => ({ ...p, dailyBudgetMinutes: m }))}
              accessibilityLabel={t('st.setLimitA11y', { d: minutes(m) })}
            />
          ))}
          <Chip
            label={t('st.noLimit')}
            selected={policy.dailyBudgetMinutes == null}
            onPress={() => save((p) => ({ ...p, dailyBudgetMinutes: null }))}
          />
        </Row>
        <Field
          label={t('st.custom')}
          value={budgetText}
          onChangeText={setBudgetText}
          keyboardType="number-pad"
          inputMode="numeric"
          error={budgetError}
          hint={t('st.customHint')}
        />
        <Button
          label={t('st.saveLimit')}
          variant="secondary"
          disabled={!!budgetError || budgetNum === (policy.dailyBudgetMinutes ?? null)}
          loading={saving}
          onPress={() => save((p) => ({ ...p, dailyBudgetMinutes: budgetNum }))}
        />
      </Card>

      <Card>
        <H2>{t('st.bonus')}</H2>
        <Body>
          {policy.bonusMinutesToday > 0 ? t('st.bonusGiven', { n: policy.bonusMinutesToday }) : t('st.noBonus')}{' '}
          {t('st.bonusResets', { tz })}
        </Body>
        <Row>
          {[15, 30, 60].map((m) => (
            <Button
              key={m}
              label={`+${minutes(m)}`}
              accessibilityLabel={t('st.bonusA11y', { n: m })}
              variant="secondary"
              onPress={() => save((p) => ({ ...p, bonusMinutesToday: p.bonusMinutesToday + m }))}
            />
          ))}
          {policy.bonusMinutesToday > 0 ? (
            <Button label={t('st.removeBonus')} variant="ghost" onPress={() => save((p) => ({ ...p, bonusMinutesToday: 0 }))} />
          ) : null}
        </Row>
      </Card>

      <SchedulesEditor
        schedules={policy.schedules}
        timeZone={tz}
        onSave={(schedules) => save((p) => ({ ...p, schedules }))}
        saving={saving}
      />
    </View>
  );
}

/** Templates offered in the editor: UAE school week (Mon–Thu + short Friday) and bedtimes. */
const TEMPLATE_ORDER = ['bedtimeSchoolNights', 'bedtimeWeekend', 'uaeSchoolMonThu', 'uaeSchoolFri', 'homework', 'familyDinner'] as const;

export function SchedulesEditor({
  schedules,
  timeZone,
  onSave,
  saving,
}: {
  schedules: Schedule[];
  timeZone: string;
  onSave: (s: Schedule[]) => void;
  saving: boolean;
}) {
  const { t } = useI18n();
  const describe = useDescribeSchedule();
  const issueText = useIssueText();
  const [draft, setDraft] = useState<Schedule[]>(schedules);
  useEffect(() => setDraft(schedules), [schedules]);
  const issues = useMemo(() => validateSchedules(draft), [draft]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(schedules);
  const blocking = hasBlockingIssues(issues);

  const update = (id: string, patch: Partial<Schedule>) => setDraft((d) => d.map((s) => (s.id === id ? { ...s, ...patch } : s)));

  return (
    <Card>
      <H2>{t('sch.title')}</H2>
      <Body muted>{t('sch.intro', { tz: timeZone })}</Body>
      <Body muted>{t('sch.uaeNote')}</Body>
      {draft.length === 0 ? <Body muted>{t('sch.none')}</Body> : null}
      {draft.map((s) => {
        const list = issues[s.id] ?? [];
        const err = (f: string) => {
          const i = list.find((x) => x.field === f);
          return i ? issueText(i) : null;
        };
        return (
          <View key={s.id} style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.sm, gap: space.sm }}>
            <Field label={t('sch.name')} value={s.name} onChangeText={(name) => update(s.id, { name })} error={err('name')} />
            <Body style={{ fontWeight: '600' }}>{t('sch.days')}</Body>
            <Row>
              {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                <Chip
                  key={d}
                  label={t(`day.short.${d}` as MessageKey)}
                  accessibilityLabel={t(`day.long.${d}` as MessageKey)}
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
                <Field label={t('sch.start')} value={s.start} onChangeText={(start) => update(s.id, { start })} error={err('start')} maxLength={5} />
              </View>
              <View style={{ flexGrow: 1, flexBasis: 140 }}>
                <Field label={t('sch.end')} value={s.end} onChangeText={(end) => update(s.id, { end })} error={err('end')} maxLength={5} />
              </View>
            </Row>
            {list.length === 0 && isOvernight(s) ? <Body muted>{t('sch.overnight', { end: s.end })}</Body> : null}
            <Segmented
              label={t('sch.modeA11y')}
              value={s.mode}
              onChange={(mode) => update(s.id, { mode })}
              options={[
                { value: 'block_all', label: t('sch.blockAll') },
                { value: 'allow_list_only', label: t('sch.allowList') },
              ]}
            />
            {err('overlap') ? <Body style={{ color: colors.warning }}>{t('sch.overlapNote', { msg: err('overlap')! })}</Body> : null}
            {list.length === 0 ? <Body muted>{describe(s)}</Body> : null}
            <Button
              label={t('sch.delete', { name: s.name || t('sch.deleteFallback') })}
              variant="ghost"
              onPress={() => setDraft((d) => d.filter((x) => x.id !== s.id))}
            />
          </View>
        );
      })}
      <Body style={{ fontWeight: '600' }}>{t('sch.add')}</Body>
      <Row>
        {TEMPLATE_ORDER.map((k) => {
          const { nameKey, ...tpl } = SCHEDULE_TEMPLATES[k];
          const name = t(nameKey as MessageKey);
          return (
            <Button
              key={k}
              label={`+ ${name}`}
              accessibilityLabel={t('sch.addA11y', { name })}
              variant="secondary"
              onPress={() => setDraft((d) => [...d, { ...tpl, name, days: [...tpl.days], id: newId() }])}
            />
          );
        })}
      </Row>
      <Row>
        <Button label={t('sch.save')} onPress={() => onSave(draft)} disabled={!dirty || blocking} loading={saving} />
        {dirty ? <Button label={t('common.discard')} variant="ghost" onPress={() => setDraft(schedules)} /> : null}
      </Row>
      {blocking ? <Body style={{ color: colors.danger }}>{t('sch.fix')}</Body> : null}
    </Card>
  );
}
