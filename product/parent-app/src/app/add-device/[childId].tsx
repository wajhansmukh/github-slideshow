import React, { useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from '../../api';
import type { Platform } from '../../api';
import { formatCode, spellCode } from '../../domain/format';
import { ENABLED_CHILD_PLATFORMS } from '../../config/features';
import { useI18n } from '../../i18n';
import type { MessageKey } from '../../i18n';
import { useChild } from '../../state/queries';
import { qk } from '../../state/queries';
import { Body, Button, Card, ErrorBox, H2, Loading, Screen, Segmented } from '../../ui/components';
import { colors, radius, space } from '../../ui/theme';

/** Setup is the #1 complaint in the market research: one app per device, one code, no certificates/VPN profiles. */
const STEP_KEYS = (p: Platform) => [1, 2, 3, 4].map((n) => `ad.${p}.${n}` as MessageKey);

export default function AddDevice() {
  const { childId } = useLocalSearchParams<{ childId: string }>();
  const child = useChild(childId);
  const { t } = useI18n();
  const name = child?.displayName ?? t('ad.yourChild');
  const [platform, setPlatform] = useState<Platform>(ENABLED_CHILD_PLATFORMS[0]);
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
        <H2>{t('ad.visibleTitle')}</H2>
        <Body>{t('ad.visibleBody', { name })}</Body>
      </Card>

      {newDevice ? (
        <Card style={{ borderColor: colors.success, backgroundColor: colors.successSoft }}>
          <H2>{t('ad.connected', { model: newDevice.model })}</H2>
          <Body>{t('ad.connectedBody', { name })}</Body>
          <Button label={t('ad.goToSettings', { name })} onPress={() => router.replace(`/child/${childId}`)} />
        </Card>
      ) : null}

      <Card>
        <H2>{t('ad.whichDevice')}</H2>
        <Segmented
          label={t('ad.deviceType')}
          value={platform}
          onChange={setPlatform}
          options={ENABLED_CHILD_PLATFORMS.map((p) => ({ value: p, label: t(`platform.${p}`) }))}
        />
      </Card>

      <Card>
        <H2>{t('ad.code')}</H2>
        {gen.isPending ? <Loading label={t('ad.creatingCode')} /> : null}
        {gen.error ? <ErrorBox error={gen.error} onRetry={() => gen.mutate()} /> : null}
        {code ? (
          <View
            accessible
            accessibilityLabel={t('ad.codeA11y', { code: spellCode(code.code) })}
            style={{ alignItems: 'center', padding: space.md, borderRadius: radius.md, backgroundColor: colors.bg }}
          >
            <Text
              selectable
              style={{ fontSize: 40, fontWeight: '800', letterSpacing: 6, color: expired ? colors.muted : colors.text, fontFamily: 'monospace', writingDirection: 'ltr' }}
            >
              {formatCode(code.code)}
            </Text>
            <Text style={{ fontSize: 15, color: expired ? colors.danger : colors.muted }} accessibilityLiveRegion="polite">
              {expired ? t('ad.expired') : t('ad.expiresIn', { mm: Math.floor(secondsLeft / 60), ss: String(secondsLeft % 60).padStart(2, '0') })}
            </Text>
          </View>
        ) : null}
        <Button label={t(expired ? 'ad.newCode' : 'ad.differentCode')} variant="secondary" onPress={() => gen.mutate()} loading={gen.isPending} />
      </Card>

      <Card>
        <H2>{t('ad.setUp', { platform: t(`platform.${platform}`) })}</H2>
        {STEP_KEYS(platform).map((k, i) => (
          <View key={k} style={{ flexDirection: 'row', gap: space.sm }}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: colors.primary, minWidth: 22 }}>{i + 1}.</Text>
            <Body style={{ flex: 1 }}>{t(k)}</Body>
          </View>
        ))}
        <Body muted>{t('ad.waiting')}</Body>
      </Card>

      <Button label={t('ad.later')} variant="ghost" onPress={() => router.replace('/')} />
    </Screen>
  );
}
