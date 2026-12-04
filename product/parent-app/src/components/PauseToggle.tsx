import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { usePolicy, useSetPaused } from '../state/queries';
import { colors, radius, space } from '../ui/theme';

/** Big, unmistakable "Pause all devices" control. Optimistic with rollback (see useSetPaused). */
export function PauseToggle({ childId, childName }: { childId: string; childName: string }) {
  const policy = usePolicy(childId).data;
  const setPaused = useSetPaused(childId);
  const paused = !!policy?.paused;
  const disabled = !policy;
  const toggle = () => {
    if (!disabled) setPaused.mutate(!paused);
  };

  return (
    <Pressable
      onPress={toggle}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={`Pause all of ${childName}'s devices`}
      accessibilityHint={paused ? 'Devices are locked now. Turn off to unlock them.' : 'Locks every device right away.'}
      accessibilityState={{ checked: paused, disabled, busy: setPaused.isPending }}
      style={[styles.box, paused ? styles.paused : styles.running]}
    >
      <View style={{ flex: 1 }}>
        <Text style={[styles.title, paused && { color: '#FFFFFF' }]}>{paused ? 'Paused: devices locked' : 'Pause all devices'}</Text>
        <Text style={[styles.sub, paused && { color: '#FFFFFF' }]}>
          {paused ? 'Online devices lock within seconds. Tap to unlock.' : 'Locks every device right away, even offline ones when they reconnect.'}
        </Text>
      </View>
      <Switch
        value={paused}
        onValueChange={toggle}
        disabled={disabled}
        trackColor={{ true: '#7F1D1D', false: '#9CA3AF' }}
        thumbColor="#FFFFFF"
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        style={{ transform: [{ scale: 1.2 }] }}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, minHeight: 64, borderWidth: 2 },
  running: { backgroundColor: colors.surface, borderColor: colors.danger },
  paused: { backgroundColor: colors.danger, borderColor: colors.danger },
  title: { fontSize: 18, fontWeight: '700', color: colors.danger },
  sub: { fontSize: 14, color: colors.muted },
});
