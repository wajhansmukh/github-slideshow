import React from 'react';
import { router } from 'expo-router';
import { View } from 'react-native';
import { ChildCard } from '../components/ChildCard';
import { MainNav } from '../components/MainNav';
import { useAuth } from '../state/auth';
import { useChildren } from '../state/queries';
import { Body, Button, Card, ErrorBox, H1, H2, Loading, Screen } from '../ui/components';

export default function FamilyHome() {
  const { session } = useAuth();
  const children = useChildren();

  return (
    <View style={{ flex: 1 }}>
      <MainNav />
      <Screen>
        <H1>Hi {session?.parent.displayName ?? 'there'}</H1>
        {children.isLoading ? <Loading /> : null}
        {children.error ? <ErrorBox error={children.error} onRetry={() => children.refetch()} /> : null}
        {children.data?.length === 0 ? (
          <Card>
            <H2>Let's add your first child</H2>
            <Body muted>We'll suggest age-appropriate settings. You can change anything later.</Body>
            <Button label="Add a child" onPress={() => router.push('/add-child')} />
          </Card>
        ) : null}
        {children.data?.map((c) => <ChildCard key={c.id} child={c} />)}
        {children.data && children.data.length > 0 ? (
          <Button label="Add another child" variant="secondary" onPress={() => router.push('/add-child')} />
        ) : null}
      </Screen>
    </View>
  );
}
