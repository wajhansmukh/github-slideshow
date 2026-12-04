import React, { useState } from 'react';
import { View } from 'react-native';
import type { ChildRequest } from '../api';
import { timeAgo } from '../domain/format';
import { MainNav } from '../components/MainNav';
import { useAnswerRequest, useChildren, usePendingRequests } from '../state/queries';
import { Body, Button, Card, Chip, ErrorBox, H1, Loading, Row, Screen } from '../ui/components';
import { space } from '../ui/theme';

export default function Requests() {
  const q = usePendingRequests();
  const children = useChildren().data ?? [];
  const nameOf = (id: string) => children.find((c) => c.id === id)?.displayName ?? 'Your child';

  return (
    <View style={{ flex: 1 }}>
      <MainNav />
      <Screen>
        <H1>Requests</H1>
        <Body muted>When your kids ask for more time or to unblock something, it shows up here. Answers reach their device in seconds.</Body>
        {q.isLoading ? <Loading /> : null}
        {q.error ? <ErrorBox error={q.error} onRetry={() => q.refetch()} /> : null}
        {q.data?.length === 0 ? (
          <Card>
            <Body>No requests waiting.</Body>
          </Card>
        ) : null}
        {q.data?.map((r) => <RequestCard key={r.id} request={r} childName={nameOf(r.childId)} />)}
      </Screen>
    </View>
  );
}

function describe(r: ChildRequest, name: string) {
  switch (r.kind) {
    case 'more_time':
      return `${name} asked for ${r.minutes ? `${r.minutes} more minutes` : 'more time'}`;
    case 'unblock_app':
      return `${name} wants to use ${r.target ?? 'an app'}`;
    case 'unblock_site':
      return `${name} wants to visit ${r.target ?? 'a website'}`;
  }
}

function RequestCard({ request: r, childName }: { request: ChildRequest; childName: string }) {
  const answer = useAnswerRequest();
  const options = [...new Set([r.minutes ?? 15, 15, 30, 60])].sort((a, b) => a - b);
  const [minutes, setMinutes] = useState(r.minutes ?? 15);
  const isTime = r.kind === 'more_time';
  const title = describe(r, childName);

  return (
    <Card>
      <Body style={{ fontWeight: '700', fontSize: 18 }}>{title}</Body>
      {r.message ? <Body>“{r.message}”</Body> : null}
      <Body muted>{timeAgo(r.createdAt)}</Body>
      {isTime ? (
        <Row>
          {options.map((m) => (
            <Chip key={m} label={`${m} min`} accessibilityLabel={`Give ${m} minutes`} selected={minutes === m} onPress={() => setMinutes(m)} />
          ))}
        </Row>
      ) : null}
      <Row style={{ marginTop: space.xs }}>
        <Button
          label={isTime ? `Approve +${minutes} min` : 'Approve'}
          accessibilityLabel={isTime ? `Approve ${minutes} more minutes for ${childName}` : `Approve: ${title}`}
          onPress={() => answer.mutate({ request: r, approved: true, minutes: isTime ? minutes : undefined })}
          loading={answer.isPending && answer.variables?.approved === true}
        />
        <Button
          label="Deny"
          accessibilityLabel={`Deny: ${title}`}
          variant="secondary"
          onPress={() => answer.mutate({ request: r, approved: false })}
          loading={answer.isPending && answer.variables?.approved === false}
        />
      </Row>
    </Card>
  );
}
