import React, { useState } from 'react';
import { View } from 'react-native';
import type { Geofence } from '../../api';
import { GeofenceSchema } from '../../api';
import { timeAgo } from '../../domain/format';
import { newId } from '../../domain/presets';
import { useActivity } from '../../state/queries';
import { Body, Button, Card, Chip, Field, H2, Loading, Row, ToggleRow } from '../../ui/components';
import { colors, radius, space } from '../../ui/theme';
import { usePolicyEditor } from './usePolicyEditor';

export function LocationTab({ childId }: { childId: string }) {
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
          label="Share location"
          description="Your child sees a notice on their device whenever location sharing is on."
          value={loc.enabled}
          onValueChange={(enabled) => save((p) => ({ ...p, location: { ...p.location, enabled } }))}
        />
      </Card>

      <Card>
        <H2>Map</H2>
        <View
          accessible
          accessibilityLabel={
            last ? `Last known location: latitude ${last.lat.toFixed(4)}, longitude ${last.lng.toFixed(4)}` : 'No location yet'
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
          <Body style={{ fontWeight: '700' }}>Map coming soon</Body>
          {last ? (
            <Body muted style={{ textAlign: 'center' }}>
              Last seen at {last.lat.toFixed(4)}, {last.lng.toFixed(4)}
              {last.accuracyMeters ? ` (±${Math.round(last.accuracyMeters)} m)` : ''} · {timeAgo(last.occurredAt)}
            </Body>
          ) : (
            <Body muted>No location reported yet.</Body>
          )}
        </View>
      </Card>

      <Card>
        <H2>Places</H2>
        <Body muted>Get a notification when your child arrives at or leaves a place.</Body>
        {loc.geofences.length === 0 ? <Body muted>No places yet.</Body> : null}
        {loc.geofences.map((g) => (
          <View key={g.id} style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.sm }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flexShrink: 1 }}>
                <Body style={{ fontWeight: '700' }}>{g.name}</Body>
                <Body muted>
                  {g.lat.toFixed(4)}, {g.lng.toFixed(4)} · {g.radiusMeters} m · notify on {g.notifyOn.join(' & ') || 'nothing'}
                </Body>
              </View>
              <Button
                label="Remove"
                accessibilityLabel={`Remove place ${g.name}`}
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
    if (!candidate.name) return setError('Give the place a name.');
    if (!r.success || Number.isNaN(candidate.lat) || Number.isNaN(candidate.lng) || lat === '' || lng === '')
      return setError('Check the coordinates (latitude −90 to 90, longitude −180 to 180) and radius.');
    if (candidate.radiusMeters < 50 || candidate.radiusMeters > 5000) return setError('Radius must be 50–5000 metres.');
    if (notifyOn.length === 0) return setError('Choose arrive, leave, or both.');
    onAdd(r.data);
    setName('');
    setError(null);
  };

  return (
    <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.sm }}>
      <Body style={{ fontWeight: '700', marginBottom: space.sm }}>Add a place</Body>
      <Field label="Place name" value={name} onChangeText={setName} placeholder="School, Grandma's…" />
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flexGrow: 1, flexBasis: 140 }}>
          <Field label="Latitude" value={lat} onChangeText={setLat} keyboardType="numbers-and-punctuation" />
        </View>
        <View style={{ flexGrow: 1, flexBasis: 140 }}>
          <Field label="Longitude" value={lng} onChangeText={setLng} keyboardType="numbers-and-punctuation" />
        </View>
        <View style={{ flexGrow: 1, flexBasis: 120 }}>
          <Field label="Radius (m)" value={radius} onChangeText={setRadius} keyboardType="number-pad" />
        </View>
      </Row>
      <Row>
        <Chip label="Notify on arrive" selected={notifyOn.includes('enter')} onPress={() => toggle('enter')} />
        <Chip label="Notify on leave" selected={notifyOn.includes('exit')} onPress={() => toggle('exit')} />
      </Row>
      {error ? (
        <Body style={{ color: colors.danger, marginTop: space.sm }} >
          {error}
        </Body>
      ) : null}
      <Button label="Add place" variant="secondary" onPress={submit} style={{ marginTop: space.sm }} />
    </View>
  );
}
