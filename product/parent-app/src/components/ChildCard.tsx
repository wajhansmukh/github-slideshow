import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { Child } from '../api';
import { effectiveBudget, minutesUsedOn } from '../domain/usage';
import { dateKeyInZone } from '../domain/timezone';
import { useI18n } from '../i18n';
import { useActivity, useAlerts, useChildTimeZone, useDevices, usePolicy } from '../state/queries';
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
  const { t, tp, minutes } = useI18n();
  const tz = useChildTimeZone(child.id);
  const used = minutesUsedOn(activity, dateKeyInZone(new Date(), tz));
  const band = t(`ageBand.${child.ageBand}` as const);
  const budget = effectiveBudget(policy);

  return (
    <Card>
      <Pressable
        onPress={() => router.push(`/child/${child.id}`)}
        accessibilityRole="button"
        accessibilityLabel={t('card.open', { name: child.displayName })}
        accessibilityHint={t('card.openHint')}
        style={{ gap: space.sm }}
      >
        <Row style={{ justifyContent: 'space-between' }}>
          <Row>
            <Text style={{ fontSize: 22, fontWeight: '700', color: colors.text }}>{child.displayName}</Text>
            <Badge label={band} tone="neutral" accessibilityLabel={t('ageBand.a11y', { band })} />
          </Row>
          {unread > 0 ? <Badge label={tp('card.alerts', unread)} tone="danger" /> : <Badge label={t('card.noAlerts')} tone="success" />}
        </Row>
        <Body>
          {devices.length === 0 ? t('card.noDevices') : tp('card.devicesOnline', devices.length, { online })}
          {tampered > 0 ? '  ·  ' : ''}
          {tampered > 0 ? <Text style={{ color: colors.danger, fontWeight: '700' }}>{t('card.needAttention', { n: tampered })}</Text> : null}
        </Body>
        <View style={{ gap: 4 }}>
          <Body>
            {t('card.today', { used: minutes(used) })}
            {budget != null ? t('card.ofBudget', { budget: minutes(budget) }) : t('card.noLimit')}
            {policy?.bonusMinutesToday ? t('card.bonusIncl', { n: policy.bonusMinutesToday }) : ''}
          </Body>
          {budget != null ? <Meter value={used} max={budget} label={t('card.meterA11y', { used, budget })} /> : null}
        </View>
      </Pressable>
      <PauseToggle childId={child.id} childName={child.displayName} />
      {devices.length === 0 ? (
        <Button label={t('card.addFirstDevice', { name: child.displayName })} variant="secondary" onPress={() => router.push(`/add-device/${child.id}`)} />
      ) : null}
    </Card>
  );
}
