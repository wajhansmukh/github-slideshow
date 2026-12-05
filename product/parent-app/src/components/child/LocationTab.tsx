import React, { useState } from 'react';
import { View } from 'react-native';
import type { Geofence } from '../../api';
import { GeofenceSchema } from '../../api';
import { useI18n } from '../../i18n';
import { newId } from '../../domain/presets';
import { useActivity } from '../../state/queries';
import { Body, Button, Card, Chip, Field, H2, Loading, Row, ToggleRow } from '../../ui/components';
import { colors, radius, space } from '../../ui/theme';
import { usePolicyEditor } from './usePolicyEditor';

export function LocationTab({ childId }: { childId: string }) {
  const { t, ago } = useI18n();
  const { policy, save } = usePolicyEditor(childId);
  const activity = useActivity(childId, 1).data;
  if (!policy) return <Loading />;
  const last = activity?.locations.slice().sort((a, b) => (b.occurredAt ?? '').localeCompare(a.occurredAt ?? ''))[0];
  const loc = policy.location;
  const setGeofences = (geofences: Geofence[]) => save((p) => ({ ...p, location: { ...p.location, geofences } }));

  return (
    <View style={{ gap: space.md }}>
      <Card>
        <ToggleRow
          label={t('loc.share')}
          description={t('loc.shareHint')}
          value={loc.enabled}
          onValueChange={(enabled) => save((p) => ({ ...p, location: { ...p.location, enabled } }))}
        />
      </Card>

      <Card>
        <H2>{t('loc.map')}</H2>
        <View
          accessible
          accessibilityLabel={
            last ? t('loc.lastA11y', { lat: last.lat.toFixed(4), lng: last.lng.toFixed(4) }) : t('loc.noLocA11y')
          }
          style={{
            height: 200,
            borderRadius: radius.md,
            backgroundColor: '#E0E7FF',
            alignItems: 'center',
            justifyContent: 'center',
            padding: space.md,
          }}
        >
          <Body style={{ fontWeight: '700' }}>{t('loc.mapSoon')}</Body>
          {last ? (
            <Body muted style={{ textAlign: 'center' }}>
              {t('loc.lastSeen', {
                lat: last.lat.toFixed(4),
                lng: last.lng.toFixed(4),
                acc: last.accuracyMeters ? t('loc.acc', { m: Math.round(last.accuracyMeters) }) : '',
                ago: ago(last.occurredAt),
              })}
            </Body>
          ) : (
            <Body muted>{t('loc.noLoc')}</Body>
          )}
        </View>
      </Card>

      <Card>
        <H2>{t('loc.places')}</H2>
        <Body muted>{t('loc.placesIntro')}</Body>
        {loc.geofences.length === 0 ? <Body muted>{t('loc.noPlaces')}</Body> : null}
        {loc.geofences.map((g) => (
          <View key={g.id} style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.sm }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flexShrink: 1 }}>
                <Body style={{ fontWeight: '700' }}>{g.name}</Body>
                <Body muted>
                  {t('loc.placeLine', {
                    lat: g.lat.toFixed(4),
                    lng: g.lng.toFixed(4),
                    r: g.radiusMeters,
                    notify: t(
                      g.notifyOn.length === 2 ? 'loc.notifyBoth' : g.notifyOn[0] === 'enter' ? 'loc.notifyEnter' : g.notifyOn[0] === 'exit' ? 'loc.notifyExit' : 'loc.notifyNone',
                    ),
                  })}
                </Body>
              </View>
              <Button
                label={t('common.remove')}
                accessibilityLabel={t('loc.removeA11y', { name: g.name })}
                variant="ghost"
                onPress={() => setGeofences(loc.geofences.filter((x) => x.id !== g.id))}
              />
            </Row>
          </View>
        ))}
        <GeofenceForm
          defaultLat={last?.lat}
          defaultLng={last?.lng}
          onAdd={(g) => setGeofences([...loc.geofences, g])}
        />
      </Card>
    </View>
  );
}

function GeofenceForm({ onAdd, defaultLat, defaultLng }: { onAdd: (g: Geofence) => void; defaultLat?: number; defaultLng?: number }) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [lat, setLat] = useState(defaultLat != null ? defaultLat.toFixed(5) : '');
  const [lng, setLng] = useState(defaultLng != null ? defaultLng.toFixed(5) : '');
  const [radius, setRadius] = useState('150');
  const [notifyOn, setNotifyOn] = useState<Array<'enter' | 'exit'>>(['enter', 'exit']);
  const [error, setError] = useState<string | null>(null);

  const toggle = (k: 'enter' | 'exit') => setNotifyOn((n) => (n.includes(k) ? n.filter((x) => x !== k) : [...n, k]));
  const submit = () => {
    const candidate = { id: newId(), name: name.trim(), lat: Number(lat), lng: Number(lng), radiusMeters: Number(radius), notifyOn };
    const r = GeofenceSchema.safeParse(candidate);
    if (!candidate.name) return setError(t('loc.errName'));
    if (!r.success || Number.isNaN(candidate.lat) || Number.isNaN(candidate.lng) || lat === '' || lng === '')
      return setError(t('loc.errCoords'));
    if (candidate.radiusMeters < 50 || candidate.radiusMeters > 5000) return setError(t('loc.errRadius'));
    if (notifyOn.length === 0) return setError(t('loc.errNotify'));
    onAdd(r.data);
    setName('');
    setError(null);
  };

  return (
    <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.sm }}>
      <Body style={{ fontWeight: '700', marginBottom: space.sm }}>{t('loc.add')}</Body>
      <Field label={t('loc.name')} value={name} onChangeText={setName} placeholder={t('loc.namePh')} />
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flexGrow: 1, flexBasis: 140 }}>
          <Field label={t('loc.lat')} value={lat} onChangeText={setLat} keyboardType="numbers-and-punctuation" />
        </View>
        <View style={{ flexGrow: 1, flexBasis: 140 }}>
          <Field label={t('loc.lng')} value={lng} onChangeText={setLng} keyboardType="numbers-and-punctuation" />
        </View>
        <View style={{ flexGrow: 1, flexBasis: 120 }}>
          <Field label={t('loc.radius')} value={radius} onChangeText={setRadius} keyboardType="number-pad" />
        </View>
      </Row>
      <Row>
        <Chip label={t('loc.onArrive')} selected={notifyOn.includes('enter')} onPress={() => toggle('enter')} />
        <Chip label={t('loc.onLeave')} selected={notifyOn.includes('exit')} onPress={() => toggle('exit')} />
      </Row>
      {error ? (
        <Body style={{ color: colors.danger, marginTop: space.sm }} >
          {error}
        </Body>
      ) : null}
      <Button label={t('loc.addBtn')} variant="secondary" onPress={submit} style={{ marginTop: space.sm }} />
    </View>
  );
}
