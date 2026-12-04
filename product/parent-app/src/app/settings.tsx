import React from 'react';
import { View } from 'react-native';
import { API_URL, IS_MOCK } from '../api';
import { MainNav } from '../components/MainNav';
import { useAuth } from '../state/auth';
import { useCancelSubscription, useSubscription } from '../state/queries';
import { Badge, Body, Button, Card, H1, H2, Loading, Row, Screen } from '../ui/components';

export default function Settings() {
  const { session, signOut } = useAuth();
  const sub = useSubscription();
  const cancel = useCancelSubscription();
  const s = sub.data;

  return (
    <View style={{ flex: 1 }}>
      <MainNav />
      <Screen>
        <H1>Settings</H1>
        <Card>
          <H2>Account</H2>
          <Body>{session?.parent.displayName}</Body>
          <Body muted>{session?.parent.email}</Body>
          {session?.family ? <Body muted>{session.family.name}</Body> : null}
          <Button label="Log out" variant="secondary" onPress={signOut} />
        </Card>

        <Card>
          <H2>Subscription</H2>
          {sub.isLoading ? <Loading /> : null}
          {sub.data === null ? <Body muted>Billing isn't connected yet. You won't be charged.</Body> : null}
          {s ? (
            <>
              <Row>
                <Body style={{ fontWeight: '700' }}>{s.plan}</Body>
                <Badge label={s.status === 'active' ? 'Active' : s.status === 'canceled' ? 'Canceled' : 'None'} tone={s.status === 'active' ? 'success' : 'neutral'} />
              </Row>
              <Body>{s.priceLabel}. No contracts, no hidden fees.</Body>
              {s.renewsAt ? (
                <Body muted>
                  {s.status === 'active' ? 'Renews' : 'Access until'} {new Date(s.renewsAt).toLocaleDateString()}
                </Body>
              ) : null}
              {s.status === 'active' ? (
                <>
                  <Button
                    label="Cancel subscription"
                    variant="danger"
                    onPress={() => cancel.mutate()}
                    loading={cancel.isPending}
                    accessibilityHint="Cancels immediately with one tap. No further charges."
                  />
                  <Body muted>One tap, no phone call, no survey. Protection keeps working until the end of the period you paid for.</Body>
                </>
              ) : (
                <Body muted>Canceled. You won't be charged again.</Body>
              )}
            </>
          ) : null}
        </Card>

        <Card>
          <H2>About</H2>
          <Body muted>{IS_MOCK ? 'Demo mode: using built-in sample data.' : `Server: ${API_URL}`}</Body>
          <Body muted>KinGuard never hides from your kids, never records keystrokes, and never reads messages.</Body>
        </Card>
      </Screen>
    </View>
  );
}
