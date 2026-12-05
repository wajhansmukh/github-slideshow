import React from 'react';
import { router } from 'expo-router';
import { View } from 'react-native';
import { ChildCard } from '../components/ChildCard';
import { MainNav } from '../components/MainNav';
import { useAuth } from '../state/auth';
import { useChildren } from '../state/queries';
import { useI18n } from '../i18n';
import { Body, Button, Card, ErrorBox, H1, H2, Loading, Screen } from '../ui/components';

export default function FamilyHome() {
  const { session } = useAuth();
  const children = useChildren();
  const { t } = useI18n();

  return (
    <View style={{ flex: 1 }}>
      <MainNav />
      <Screen>
        <H1>{t('home.greeting', { name: session?.parent.displayName ?? t('home.greetingFallback') })}</H1>
        {children.isLoading ? <Loading /> : null}
        {children.error ? <ErrorBox error={children.error} onRetry={() => children.refetch()} /> : null}
        {children.data?.length === 0 ? (
          <Card>
            <H2>{t('home.firstChildTitle')}</H2>
            <Body muted>{t('home.firstChildBody')}</Body>
            <Button label={t('home.addChild')} onPress={() => router.push('/add-child')} />
          </Card>
        ) : null}
        {children.data?.map((c) => <ChildCard key={c.id} child={c} />)}
        {children.data && children.data.length > 0 ? (
          <Button label={t('home.addAnother')} variant="secondary" onPress={() => router.push('/add-child')} />
        ) : null}
      </Screen>
    </View>
  );
}
