import React, { useState } from 'react';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useChild } from '../../state/queries';
import { Segmented, Screen } from '../../ui/components';
import { OverviewTab } from '../../components/child/OverviewTab';
import { ScreenTimeTab } from '../../components/child/ScreenTimeTab';
import { AppsTab } from '../../components/child/AppsTab';
import { WebTab } from '../../components/child/WebTab';
import { LocationTab } from '../../components/child/LocationTab';
import { ActivityTab } from '../../components/child/ActivityTab';

const TABS = [
  { value: 'overview', label: 'Overview' },
  { value: 'time', label: 'Screen time' },
  { value: 'apps', label: 'Apps' },
  { value: 'web', label: 'Web' },
  { value: 'location', label: 'Location' },
  { value: 'activity', label: 'Activity' },
] as const;
type Tab = (typeof TABS)[number]['value'];

export default function ChildDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const child = useChild(id);
  const [tab, setTab] = useState<Tab>('overview');
  const name = child?.displayName ?? 'Child';

  return (
    <Screen>
      <Stack.Screen options={{ title: name }} />
      <Segmented label={`Sections for ${name}`} options={[...TABS]} value={tab} onChange={setTab} />
      {tab === 'overview' && <OverviewTab childId={id} name={name} />}
      {tab === 'time' && <ScreenTimeTab childId={id} />}
      {tab === 'apps' && <AppsTab childId={id} />}
      {tab === 'web' && <WebTab childId={id} />}
      {tab === 'location' && <LocationTab childId={id} />}
      {tab === 'activity' && <ActivityTab childId={id} />}
    </Screen>
  );
}
