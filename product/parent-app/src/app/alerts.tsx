import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import type { Alert } from '../api';
import { useI18n } from '../i18n';
import type { MessageKey } from '../i18n';
import { MainNav } from '../components/MainNav';
import { useAlerts, useChildren, useMarkAlertRead } from '../state/queries';
import { Badge, Body, Button, Card, ErrorBox, H1, Loading, Row, Screen, Segmented } from '../ui/components';
import { colors, space } from '../ui/theme';

const SEVERITY = {
  critical: { label: 'al.urgent' as const, tone: 'danger' as const },
  warning: { label: 'al.warning' as const, tone: 'warning' as const },
  info: { label: 'al.info' as const, tone: 'info' as const },
};
/** Backend alert types (backend CONTRACT-NOTES §10) -> localized title keys. */
const TYPE_KEYS: Record<string, MessageKey> = {
  tamper: 'al.type.tamper',
  device_offline: 'al.type.device_offline',
  app_installed: 'al.type.app_installed',
  geofence: 'al.type.geofence',
  request: 'al.type.request',
  web_blocked_adult: 'al.type.web_blocked',
  web_blocked: 'al.type.web_blocked',
};
/** alert.message is server-generated (English today); the type title is localized here. */
const typeKey = (type: string): MessageKey => TYPE_KEYS[type] ?? 'al.type.other';

export default function Alerts() {
  const q = useAlerts();
  const children = useChildren().data ?? [];
  const markRead = useMarkAlertRead();
  const { t } = useI18n();
  const [filter, setFilter] = useState<'unread' | 'all'>('unread');
  const list = (q.data ?? []).filter((a) => filter === 'all' || !a.read);
  const unread = (q.data ?? []).filter((a) => !a.read);
  const nameOf = (id: string) => children.find((c) => c.id === id)?.displayName ?? t('al.unknownChild');

  return (
    <View style={{ flex: 1 }}>
      <MainNav />
      <Screen>
        <H1>{t('al.title')}</H1>
        <Row style={{ justifyContent: 'space-between' }}>
          <Segmented
            label={t('al.which')}
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'unread', label: t('al.unread', { n: unread.length }) },
              { value: 'all', label: t('al.all') },
            ]}
          />
          {unread.length > 0 ? <Button label={t('al.markAll')} variant="ghost" onPress={() => unread.forEach((a) => markRead.mutate(a.id))} /> : null}
        </Row>
        {q.isLoading ? <Loading /> : null}
        {q.error ? <ErrorBox error={q.error} onRetry={() => q.refetch()} /> : null}
        {q.data && list.length === 0 ? (
          <Card>
            <Body>{t(filter === 'unread' ? 'al.caughtUp' : 'al.none')}</Body>
          </Card>
        ) : null}
        {list.map((a) => (
          <AlertRow key={a.id} alert={a} childName={nameOf(a.childId)} onOpen={() => {
            if (!a.read) markRead.mutate(a.id);
            router.push(`/child/${a.childId}`);
          }} onRead={() => markRead.mutate(a.id)} />
        ))}
      </Screen>
    </View>
  );
}

function AlertRow({ alert, childName, onOpen, onRead }: { alert: Alert; childName: string; onOpen: () => void; onRead: () => void }) {
  const { t, ago } = useI18n();
  const s = SEVERITY[alert.severity];
  const sev = t(s.label);
  return (
    <Card style={alert.read ? undefined : { borderStartWidth: 5, borderStartColor: s.tone === 'danger' ? colors.danger : s.tone === 'warning' ? colors.warning : colors.primary }}>
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={t('al.rowA11y', { sev, name: childName, msg: alert.message, ago: ago(alert.createdAt) }) + (alert.read ? '' : t('al.unreadSuffix'))}
        accessibilityHint={t('al.openHint', { name: childName })}
        style={{ gap: space.xs }}
      >
        <Row>
          <Badge label={sev} tone={s.tone} />
          <Body style={{ fontWeight: '700' }}>{t(typeKey(alert.type))}</Body>
          <Body style={{ fontWeight: '700' }}>{childName}</Body>
          <Body muted>{ago(alert.createdAt)}</Body>
        </Row>
        <Body style={alert.read ? { color: colors.muted } : undefined}>{alert.message}</Body>
      </Pressable>
      {!alert.read ? <Button label={t('al.markRead')} variant="ghost" onPress={onRead} accessibilityLabel={t('al.markReadA11y', { msg: alert.message })} style={{ alignSelf: 'flex-start' }} /> : null}
    </Card>
  );
}
