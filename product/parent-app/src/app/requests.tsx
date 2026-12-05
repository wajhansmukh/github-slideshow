import React, { useState } from 'react';
import { View } from 'react-native';
import type { ChildRequest } from '../api';
import { MainNav } from '../components/MainNav';
import { useI18n } from '../i18n';
import type { I18n } from '../i18n';
import { useAnswerRequest, useChildren, usePendingRequests } from '../state/queries';
import { Body, Button, Card, Chip, ErrorBox, H1, Loading, Row, Screen } from '../ui/components';
import { space } from '../ui/theme';

export default function Requests() {
  const { t } = useI18n();
  const q = usePendingRequests();
  const children = useChildren().data ?? [];
  const nameOf = (id: string) => children.find((c) => c.id === id)?.displayName ?? t('rq.yourChild');

  return (
    <View style={{ flex: 1 }}>
      <MainNav />
      <Screen>
        <H1>{t('rq.title')}</H1>
        <Body muted>{t('rq.intro')}</Body>
        {q.isLoading ? <Loading /> : null}
        {q.error ? <ErrorBox error={q.error} onRetry={() => q.refetch()} /> : null}
        {q.data?.length === 0 ? (
          <Card>
            <Body>{t('rq.none')}</Body>
          </Card>
        ) : null}
        {q.data?.map((r) => <RequestCard key={r.id} request={r} childName={nameOf(r.childId)} />)}
      </Screen>
    </View>
  );
}

function describe(t: I18n['t'], r: ChildRequest, name: string) {
  switch (r.kind) {
    case 'more_time':
      return r.minutes ? t('rq.moreTime', { name, n: r.minutes }) : t('rq.moreTimeAny', { name });
    case 'unblock_app':
      return t('rq.app', { name, target: r.target ?? t('rq.appAny') });
    case 'unblock_site':
      return t('rq.site', { name, target: r.target ?? t('rq.siteAny') });
  }
}

function RequestCard({ request: r, childName }: { request: ChildRequest; childName: string }) {
  const { t, ago } = useI18n();
  const answer = useAnswerRequest();
  const options = [...new Set([r.minutes ?? 15, 15, 30, 60])].sort((a, b) => a - b);
  const [minutes, setMinutes] = useState(r.minutes ?? 15);
  const isTime = r.kind === 'more_time';
  const title = describe(t, r, childName);

  return (
    <Card>
      <Body style={{ fontWeight: '700', fontSize: 18 }}>{title}</Body>
      {r.message ? <Body>“{r.message}”</Body> : null}
      <Body muted>{ago(r.createdAt)}</Body>
      {isTime ? (
        <Row>
          {options.map((m) => (
            <Chip key={m} label={t('time.min', { m })} accessibilityLabel={t('rq.giveA11y', { n: m })} selected={minutes === m} onPress={() => setMinutes(m)} />
          ))}
        </Row>
      ) : null}
      <Row style={{ marginTop: space.xs }}>
        <Button
          label={isTime ? t('rq.approvePlus', { n: minutes }) : t('common.approve')}
          accessibilityLabel={isTime ? t('rq.approveTimeA11y', { n: minutes, name: childName }) : t('rq.approveA11y', { title })}
          onPress={() => answer.mutate({ request: r, approved: true, minutes: isTime ? minutes : undefined })}
          loading={answer.isPending && answer.variables?.approved === true}
        />
        <Button
          label={t('common.deny')}
          accessibilityLabel={t('rq.denyA11y', { title })}
          variant="secondary"
          onPress={() => answer.mutate({ request: r, approved: false })}
          loading={answer.isPending && answer.variables?.approved === false}
        />
      </Row>
    </Card>
  );
}
