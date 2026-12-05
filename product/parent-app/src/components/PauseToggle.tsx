import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { usePolicy, useSetPaused } from '../state/queries';
import { colors, radius, space } from '../ui/theme';
import { useI18n } from '../i18n';

/** Big, unmistakable "Pause all devices" control. Optimistic with rollback (see useSetPaused). */
export function PauseToggle({ childId, childName }: { childId: string; childName: string }) {
  const policy = usePolicy(childId).data;
  const setPaused = useSetPaused(childId);
  const { t } = useI18n();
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
      accessibilityLabel={t('pause.a11y', { name: childName })}
      accessibilityHint={t(paused ? 'pause.hintOn' : 'pause.hint')}
      accessibilityState={{ checked: paused, disabled, busy: setPaused.isPending }}
      style={[styles.box, paused ? styles.paused : styles.running]}
    >
      <View style={{ flex: 1 }}>
        <Text style={[styles.title, paused && { color: '#FFFFFF' }]}>{t(paused ? 'pause.titleOn' : 'pause.title')}</Text>
        <Text style={[styles.sub, paused && { color: '#FFFFFF' }]}>
          {t(paused ? 'pause.subOn' : 'pause.sub')}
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
