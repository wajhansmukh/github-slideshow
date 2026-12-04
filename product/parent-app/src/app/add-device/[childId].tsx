import React, { useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, PLATFORMS } from '../../api';
import type { Platform } from '../../api';
import { formatCode, PLATFORM_LABELS, spellCode } from '../../domain/format';
import { useChild } from '../../state/queries';
import { qk } from '../../state/queries';
import { Body, Button, Card, ErrorBox, H2, Loading, Screen, Segmented } from '../../ui/components';
import { colors, radius, space } from '../../ui/theme';

/** Setup is the #1 complaint in the market research: one app per device, one code, no certificates/VPN profiles. */
const STEPS: Record<Platform, string[]> = {
  android: [
    'On your child’s phone or tablet, open Google Play and install “KinGuard Kids”.',
    'Open it and enter the code below.',
    'Tap “Allow” on each permission screen. The app explains why it needs each one.',
    'Done. Settings arrive within a few seconds.',
  ],
  fire: [
    'On the Fire tablet, open the Amazon Appstore and install “KinGuard Kids”.',
    'If the tablet uses an Amazon Kids profile, switch to the adult profile first.',
    'Open the app, enter the code below, and allow the permissions it asks for.',
    'Done. Settings arrive within a few seconds.',
  ],
  ios: [
    'On your child’s iPhone or iPad, open the App Store and install “KinGuard Kids”.',
    'Open it and enter the code below.',
    'When iOS asks, approve Screen Time access. If the device is in your Family Sharing group, iOS asks for your (parent) Apple ID.',
    'Done. Apple limits what any app can see on iPhone: we never read messages.',
  ],
  windows: [
    'On the PC, sign in with an administrator account and download the KinGuard for Windows installer from our website (link in Settings once released).',
    'Run the installer and enter the code below when asked.',
    'Make sure your child uses a standard (non-administrator) Windows account.',
    'Done. A KinGuard icon appears in the taskbar on your child’s account.',
  ],
};

export default function AddDevice() {
  const { childId } = useLocalSearchParams<{ childId: string }>();
  const child = useChild(childId);
  const name = child?.displayName ?? 'your child';
  const [platform, setPlatform] = useState<Platform>('android');
  const gen = useMutation({ mutationFn: () => api.createPairingCode(childId) });
  const devices = useQuery({ queryKey: qk.devices(childId), queryFn: () => api.listDevices(childId), refetchInterval: 5000 });
  const initialCount = useRef<number | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    gen.mutate();
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (devices.data && initialCount.current === null) initialCount.current = devices.data.length;
  const newDevice = devices.data && initialCount.current !== null && devices.data.length > initialCount.current
    ? devices.data[devices.data.length - 1]
    : null;

  const code = gen.data;
  const secondsLeft = code ? Math.max(0, Math.round((new Date(code.expiresAt).getTime() - now) / 1000)) : 0;
  const expired = !!code && secondsLeft === 0;

  return (
    <Screen>
      <Card style={{ backgroundColor: colors.primarySoft, borderColor: colors.primary }}>
        <H2>Monitoring is always visible</H2>
        <Body>
          {name} will see that this device is monitored. The KinGuard Kids app stays visible, shows what it manages, and
          lets {name} ask you for more time or to unblock something. We recommend telling them before you set it up.
        </Body>
      </Card>

      {newDevice ? (
        <Card style={{ borderColor: colors.success, backgroundColor: colors.successSoft }}>
          <H2>{`Connected: ${newDevice.model}`}</H2>
          <Body>{name}'s settings are on their way to this device.</Body>
          <Button label={`Go to ${name}'s settings`} onPress={() => router.replace(`/child/${childId}`)} />
        </Card>
      ) : null}

      <Card>
        <H2>Which device?</H2>
        <Segmented label="Device type" value={platform} onChange={setPlatform} options={PLATFORMS.map((p) => ({ value: p, label: PLATFORM_LABELS[p] }))} />
      </Card>

      <Card>
        <H2>Pairing code</H2>
        {gen.isPending ? <Loading label="Creating code" /> : null}
        {gen.error ? <ErrorBox error={gen.error} onRetry={() => gen.mutate()} /> : null}
        {code ? (
          <View
            accessible
            accessibilityLabel={`Pairing code: ${spellCode(code.code)}`}
            style={{ alignItems: 'center', padding: space.md, borderRadius: radius.md, backgroundColor: colors.bg }}
          >
            <Text
              selectable
              style={{ fontSize: 40, fontWeight: '800', letterSpacing: 6, color: expired ? colors.muted : colors.text, fontFamily: 'monospace' }}
            >
              {formatCode(code.code)}
            </Text>
            <Text style={{ fontSize: 15, color: expired ? colors.danger : colors.muted }} accessibilityLiveRegion="polite">
              {expired ? 'This code has expired.' : `Expires in ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`}
            </Text>
          </View>
        ) : null}
        <Button label={expired ? 'Get a new code' : 'Get a different code'} variant="secondary" onPress={() => gen.mutate()} loading={gen.isPending} />
      </Card>

      <Card>
        <H2>{`Set up ${PLATFORM_LABELS[platform]}`}</H2>
        {STEPS[platform].map((s, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: space.sm }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: colors.primary, minWidth: 22 }}>{i + 1}.</Text>
            <Body style={{ flex: 1 }}>{s}</Body>
          </View>
        ))}
        <Body muted>Waiting for the device to connect… this page updates by itself.</Body>
      </Card>

      <Button label="I'll do this later" variant="ghost" onPress={() => router.replace('/')} />
    </Screen>
  );
}
