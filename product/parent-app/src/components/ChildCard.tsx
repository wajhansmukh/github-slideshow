import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { Child } from '../api';
import { AGE_BAND_LABELS } from '../domain/format';
import { effectiveBudget, formatMinutes, localDateKey, minutesUsedOn } from '../domain/usage';
import { useActivity, useAlerts, useDevices, usePolicy } from '../state/queries';
import { Badge, Body, Button, Card, Meter, Row } from '../ui/components';
import { colors, space } from '../ui/theme';
import { PauseToggle } from './PauseToggle';

export function ChildCard({ child }: { child: Child }) {
  const devices = useDevices(child.id).data ?? [];
  const policy = usePolicy(child.id).data;
  const activity = useActivity(child.id, 1).data;
  const alerts = useAlerts().data ?? [];
  const unread = alerts.filter((a) => a.childId === child.id && !a.read).length;
  const online = devices.filter((d) => d.online).length;
  const tampered = devices.filter((d) => d.tamperState !== 'ok').length;
  const used = minutesUsedOn(activity, localDateKey());
  const budget = effectiveBudget(policy);

  return (
    <Card>
      <Pressable
        onPress={() => router.push(`/child/${child.id}`)}
        accessibilityRole="button"
        accessibilityLabel={`Open ${child.displayName}`}
        accessibilityHint="Shows screen time, apps, web, location and activity"
        style={{ gap: space.sm }}
      >
        <Row style={{ justifyContent: 'space-between' }}>
          <Row>
            <Text style={{ fontSize: 22, fontWeight: '700', color: colors.text }}>{child.displayName}</Text>
            <Badge label={AGE_BAND_LABELS[child.ageBand]} tone="neutral" accessibilityLabel={`Age group ${AGE_BAND_LABELS[child.ageBand]}`} />
          </Row>
          {unread > 0 ? <Badge label={`${unread} alert${unread === 1 ? '' : 's'}`} tone="danger" /> : <Badge label="No new alerts" tone="success" />}
        </Row>
        <Body>
          {devices.length === 0
            ? 'No devices yet'
            : `${online} of ${devices.length} device${devices.length === 1 ? '' : 's'} online`}
          {tampered > 0 ? '  ·  ' : ''}
          {tampered > 0 ? <Text style={{ color: colors.danger, fontWeight: '700' }}>{tampered} need attention</Text> : null}
        </Body>
        <View style={{ gap: 4 }}>
          <Body>
            Today: {formatMinutes(used)}
            {budget != null ? ` of ${formatMinutes(budget)}` : ' (no daily limit)'}
            {policy?.bonusMinutesToday ? ` (incl. ${policy.bonusMinutesToday} min bonus)` : ''}
          </Body>
          {budget != null ? <Meter value={used} max={budget} label={`Screen time today: ${used} of ${budget} minutes`} /> : null}
        </View>
      </Pressable>
      <PauseToggle childId={child.id} childName={child.displayName} />
      {devices.length === 0 ? (
        <Button label={`Add ${child.displayName}'s first device`} variant="secondary" onPress={() => router.push(`/add-device/${child.id}`)} />
      ) : null}
    </Card>
  );
}
