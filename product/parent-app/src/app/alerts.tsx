import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import type { Alert } from '../api';
import { timeAgo } from '../domain/format';
import { MainNav } from '../components/MainNav';
import { useAlerts, useChildren, useMarkAlertRead } from '../state/queries';
import { Badge, Body, Button, Card, ErrorBox, H1, Loading, Row, Screen, Segmented } from '../ui/components';
import { colors, space } from '../ui/theme';

const SEVERITY = {
  critical: { label: 'Urgent', tone: 'danger' as const },
  warning: { label: 'Warning', tone: 'warning' as const },
  info: { label: 'Info', tone: 'info' as const },
};

export default function Alerts() {
  const q = useAlerts();
  const children = useChildren().data ?? [];
  const markRead = useMarkAlertRead();
  const [filter, setFilter] = useState<'unread' | 'all'>('unread');
  const list = (q.data ?? []).filter((a) => filter === 'all' || !a.read);
  const unread = (q.data ?? []).filter((a) => !a.read);
  const nameOf = (id: string) => children.find((c) => c.id === id)?.displayName ?? 'Unknown child';

  return (
    <View style={{ flex: 1 }}>
      <MainNav />
      <Screen>
        <H1>Alerts</H1>
        <Row style={{ justifyContent: 'space-between' }}>
          <Segmented
            label="Which alerts"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'unread', label: `Unread (${unread.length})` },
              { value: 'all', label: 'All' },
            ]}
          />
          {unread.length > 0 ? <Button label="Mark all read" variant="ghost" onPress={() => unread.forEach((a) => markRead.mutate(a.id))} /> : null}
        </Row>
        {q.isLoading ? <Loading /> : null}
        {q.error ? <ErrorBox error={q.error} onRetry={() => q.refetch()} /> : null}
        {q.data && list.length === 0 ? (
          <Card>
            <Body>{filter === 'unread' ? 'You’re all caught up.' : 'No alerts yet.'}</Body>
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
  const s = SEVERITY[alert.severity];
  return (
    <Card style={alert.read ? undefined : { borderLeftWidth: 5, borderLeftColor: s.tone === 'danger' ? colors.danger : s.tone === 'warning' ? colors.warning : colors.primary }}>
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`${s.label} alert for ${childName}: ${alert.message}. ${timeAgo(alert.createdAt)}.${alert.read ? '' : ' Unread.'}`}
        accessibilityHint={`Opens ${childName}'s details`}
        style={{ gap: space.xs }}
      >
        <Row>
          <Badge label={s.label} tone={s.tone} />
          <Body style={{ fontWeight: '700' }}>{childName}</Body>
          <Body muted>{timeAgo(alert.createdAt)}</Body>
        </Row>
        <Body style={alert.read ? { color: colors.muted } : undefined}>{alert.message}</Body>
      </Pressable>
      {!alert.read ? <Button label="Mark read" variant="ghost" onPress={onRead} accessibilityLabel={`Mark alert read: ${alert.message}`} style={{ alignSelf: 'flex-start' }} /> : null}
    </Card>
  );
}
