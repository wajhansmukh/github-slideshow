import React from 'react';
import { router } from 'expo-router';
import { View } from 'react-native';
import { isScheduleActive } from '../../domain/schedule';
import { effectiveBudget, minutesUsedOn } from '../../domain/usage';
import { dateKeyInZone } from '../../domain/timezone';
import { useI18n } from '../../i18n';
import { useActivity, useAlerts, useChildTimeZone, useDevices, usePolicy } from '../../state/queries';
import { Badge, Body, Button, Card, ErrorBox, H2, Loading, Meter, Row } from '../../ui/components';
import { colors } from '../../ui/theme';
import { PauseToggle } from '../PauseToggle';
import { useDescribeSchedule } from './scheduleText';

export function OverviewTab({ childId, name }: { childId: string; name: string }) {
  const { t, tp, minutes, ago } = useI18n();
  const describe = useDescribeSchedule();
  const tz = useChildTimeZone(childId);
  const devicesQ = useDevices(childId);
  const policy = usePolicy(childId).data;
  const activity = useActivity(childId, 1).data;
  const alerts = (useAlerts().data ?? []).filter((a) => a.childId === childId && !a.read);
  const used = minutesUsedOn(activity, dateKeyInZone(new Date(), tz));
  const budget = effectiveBudget(policy);
  const active = policy?.schedules.filter((s) => isScheduleActive(s, new Date(), tz)) ?? [];

  return (
    <View style={{ gap: 16 }}>
      <PauseToggle childId={childId} childName={name} />

      <Card>
        <H2>{t('ov.today')}</H2>
        <Body>
          {t('ov.used', { used: minutes(used) })}
          {budget != null ? t('card.ofBudget', { budget: minutes(budget) }) : t('card.noLimit')}
        </Body>
        {budget != null ? <Meter value={used} max={budget} label={t('card.meterA11y', { used, budget })} /> : null}
        {active.length > 0 ? (
          <Body style={{ fontWeight: '700' }}>{t('ov.inEffect', { names: active.map((s) => s.name).join(t('day.listSep')) })}</Body>
        ) : (
          <Body muted>{t('ov.noneInEffect')}</Body>
        )}
        {policy?.schedules.map((s) => (
          <Body muted key={s.id}>
            {s.name}: {describe(s)}
          </Body>
        ))}
        <Body muted>{t('ov.timeZone', { tz })}</Body>
      </Card>

      {alerts.length > 0 ? (
        <Card style={{ borderColor: colors.danger }}>
          <H2>{tp('ov.unread', alerts.length)}</H2>
          {alerts.slice(0, 3).map((a) => (
            <Body key={a.id}>• {a.message}</Body>
          ))}
          <Button label={t('ov.openAlerts')} variant="secondary" onPress={() => router.navigate('/alerts')} />
        </Card>
      ) : null}

      <Card>
        <H2>{t('ov.devices')}</H2>
        {devicesQ.isLoading ? <Loading /> : null}
        {devicesQ.error ? <ErrorBox error={devicesQ.error} onRetry={() => devicesQ.refetch()} /> : null}
        {devicesQ.data?.length === 0 ? <Body muted>{t('ov.noDevices')}</Body> : null}
        {devicesQ.data?.map((d) => {
          const synced = policy && d.appliedPolicyVersion === policy.version;
          return (
            <View key={d.id} style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8, gap: 4 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Body style={{ fontWeight: '700' }}>{d.model}</Body>
                <Badge label={t(d.online ? 'ov.online' : 'ov.offline')} tone={d.online ? 'success' : 'neutral'} />
              </Row>
              <Body muted>
                {t(`platform.${d.platform}`)} {d.osVersion} · {t('ov.lastSeen', { ago: ago(d.lastSeenAt) })}
              </Body>
              <Row>
                <Badge label={t(synced ? 'ov.synced' : 'ov.syncing')} tone={synced ? 'success' : 'warning'} />
                {d.tamperState !== 'ok' ? (
                  <Badge
                    label={t(d.tamperState === 'compromised' ? 'ov.compromised' : 'ov.warning')}
                    tone={d.tamperState === 'compromised' ? 'danger' : 'warning'}
                  />
                ) : null}
              </Row>
            </View>
          );
        })}
        <Button label={t('ov.addDevice')} variant="secondary" onPress={() => router.push(`/add-device/${childId}`)} />
      </Card>
    </View>
  );
}
