import React from 'react';
import { router } from 'expo-router';
import { View } from 'react-native';
import { PLATFORM_LABELS, timeAgo } from '../../domain/format';
import { describeSchedule, isScheduleActive } from '../../domain/schedule';
import { effectiveBudget, formatMinutes, localDateKey, minutesUsedOn } from '../../domain/usage';
import { useActivity, useAlerts, useDevices, usePolicy } from '../../state/queries';
import { Badge, Body, Button, Card, ErrorBox, H2, Loading, Meter, Row } from '../../ui/components';
import { colors } from '../../ui/theme';
import { PauseToggle } from '../PauseToggle';

export function OverviewTab({ childId, name }: { childId: string; name: string }) {
  const devicesQ = useDevices(childId);
  const policy = usePolicy(childId).data;
  const activity = useActivity(childId, 1).data;
  const alerts = (useAlerts().data ?? []).filter((a) => a.childId === childId && !a.read);
  const used = minutesUsedOn(activity, localDateKey());
  const budget = effectiveBudget(policy);
  const active = policy?.schedules.filter((s) => isScheduleActive(s, new Date())) ?? [];

  return (
    <View style={{ gap: 16 }}>
      <PauseToggle childId={childId} childName={name} />

      <Card>
        <H2>Today</H2>
        <Body>
          {formatMinutes(used)} used{budget != null ? ` of ${formatMinutes(budget)}` : ' (no daily limit)'}
        </Body>
        {budget != null ? <Meter value={used} max={budget} label={`Screen time today: ${used} of ${budget} minutes`} /> : null}
        {active.length > 0 ? (
          <Body>
            In effect now: <Body style={{ fontWeight: '700' }}>{active.map((s) => s.name).join(', ')}</Body>
          </Body>
        ) : (
          <Body muted>No schedule is in effect right now.</Body>
        )}
        {policy && policy.schedules.length > 0 ? (
          <Body muted>{policy.schedules.map((s) => `${s.name}: ${describeSchedule(s)}`).join('\n')}</Body>
        ) : null}
      </Card>

      {alerts.length > 0 ? (
        <Card style={{ borderColor: colors.danger }}>
          <H2>{`${alerts.length} unread alert${alerts.length === 1 ? '' : 's'}`}</H2>
          {alerts.slice(0, 3).map((a) => (
            <Body key={a.id}>• {a.message}</Body>
          ))}
          <Button label="Open alerts" variant="secondary" onPress={() => router.navigate('/alerts')} />
        </Card>
      ) : null}

      <Card>
        <H2>Devices</H2>
        {devicesQ.isLoading ? <Loading /> : null}
        {devicesQ.error ? <ErrorBox error={devicesQ.error} onRetry={() => devicesQ.refetch()} /> : null}
        {devicesQ.data?.length === 0 ? <Body muted>No devices yet.</Body> : null}
        {devicesQ.data?.map((d) => {
          const synced = policy && d.appliedPolicyVersion === policy.version;
          return (
            <View key={d.id} style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8, gap: 4 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Body style={{ fontWeight: '700' }}>{d.model}</Body>
                <Badge label={d.online ? 'Online' : 'Offline'} tone={d.online ? 'success' : 'neutral'} />
              </Row>
              <Body muted>
                {PLATFORM_LABELS[d.platform]} {d.osVersion} · last seen {timeAgo(d.lastSeenAt)}
              </Body>
              <Row>
                <Badge label={synced ? 'Settings up to date' : 'Syncing settings…'} tone={synced ? 'success' : 'warning'} />
                {d.tamperState !== 'ok' ? (
                  <Badge
                    label={d.tamperState === 'compromised' ? 'Protection removed' : 'Check device'}
                    tone={d.tamperState === 'compromised' ? 'danger' : 'warning'}
                  />
                ) : null}
              </Row>
            </View>
          );
        })}
        <Button label="Add a device" variant="secondary" onPress={() => router.push(`/add-device/${childId}`)} />
      </Card>
    </View>
  );
}
