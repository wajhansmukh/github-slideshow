import React, { useState } from 'react';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useChild } from '../../state/queries';
import { useI18n } from '../../i18n';
import { Segmented, Screen } from '../../ui/components';
import { OverviewTab } from '../../components/child/OverviewTab';
import { ScreenTimeTab } from '../../components/child/ScreenTimeTab';
import { AppsTab } from '../../components/child/AppsTab';
import { WebTab } from '../../components/child/WebTab';
import { LocationTab } from '../../components/child/LocationTab';
import { ActivityTab } from '../../components/child/ActivityTab';

const TABS = ['overview', 'time', 'apps', 'web', 'location', 'activity'] as const;
type Tab = (typeof TABS)[number];

export default function ChildDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const child = useChild(id);
  const [tab, setTab] = useState<Tab>('overview');
  const { t } = useI18n();
  const name = child?.displayName ?? t('screen.child');

  return (
    <Screen>
      <Stack.Screen options={{ title: name }} />
      <Segmented label={t('tab.groupA11y', { name })} options={TABS.map((v) => ({ value: v, label: t(`tab.${v}`) }))} value={tab} onChange={setTab} />
      {tab === 'overview' && <OverviewTab childId={id} name={name} />}
      {tab === 'time' && <ScreenTimeTab childId={id} />}
      {tab === 'apps' && <AppsTab childId={id} />}
      {tab === 'web' && <WebTab childId={id} />}
      {tab === 'location' && <LocationTab childId={id} />}
      {tab === 'activity' && <ActivityTab childId={id} />}
    </Screen>
  );
}
