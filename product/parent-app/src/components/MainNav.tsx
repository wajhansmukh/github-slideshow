import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IS_MOCK } from '../api';
import { useAlerts, usePendingRequests } from '../state/queries';
import { useRealtimeStatus } from '../state/realtime';
import { colors, MIN_TOUCH, space } from '../ui/theme';
import { useI18n } from '../i18n';

const ITEMS = [
  { href: '/', label: 'nav.family' },
  { href: '/alerts', label: 'nav.alerts' },
  { href: '/requests', label: 'nav.requests' },
  { href: '/settings', label: 'nav.settings' },
] as const;

/** Top navigation for the four main sections (works the same on phone and web). */
export function MainNav() {
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const unread = useAlerts().data?.filter((a) => !a.read).length ?? 0;
  const pending = usePendingRequests().data?.length ?? 0;
  const live = useRealtimeStatus();
  const { t } = useI18n();
  const counts: Record<string, number> = { '/alerts': unread, '/requests': pending };

  return (
    <View style={[styles.bar, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.inner}>
        <View style={styles.brandRow}>
          <Text style={styles.brand} accessibilityRole="header">
            {t('app.name')}
          </Text>
          <View
            style={styles.live}
            accessible
            accessibilityLabel={t(live === 'open' ? 'nav.liveA11y' : live === 'connecting' ? 'nav.connectingA11y' : 'nav.offlineA11y')}
          >
            <View style={[styles.dot, { backgroundColor: live === 'open' ? colors.success : live === 'connecting' ? colors.warning : colors.danger }]} />
            <Text style={styles.liveText}>{t(live === 'open' ? 'nav.live' : live === 'connecting' ? 'nav.connecting' : 'nav.offline')}</Text>
            {IS_MOCK ? <Text style={styles.demo}>{t('nav.demo')}</Text> : null}
          </View>
        </View>
        <View style={styles.tabs} accessibilityRole="tablist">
          {ITEMS.map((it) => {
            const selected = it.href === '/' ? path === '/' : path.startsWith(it.href);
            const n = counts[it.href] ?? 0;
            return (
              <Pressable
                key={it.href}
                onPress={() => router.navigate(it.href)}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={n > 0 ? t('nav.newCount', { label: t(it.label), n }) : t(it.label)}
                style={[styles.tab, selected && styles.tabSelected]}
              >
                <Text style={[styles.tabText, selected && styles.tabTextSelected]}>{t(it.label)}</Text>
                {n > 0 ? (
                  <View style={styles.count}>
                    <Text style={styles.countText}>{n > 99 ? '99+' : n}</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  inner: { width: '100%', maxWidth: 960, alignSelf: 'center', paddingHorizontal: space.md, paddingBottom: space.xs },
  brandRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm },
  brand: { fontSize: 22, fontWeight: '800', color: colors.primary },
  live: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  liveText: { fontSize: 14, color: colors.muted },
  demo: { fontSize: 13, color: colors.warning, backgroundColor: colors.warningSoft, paddingHorizontal: 6, borderRadius: 6, overflow: 'hidden' },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', marginTop: space.xs },
  tab: { minHeight: MIN_TOUCH, paddingHorizontal: space.md, flexDirection: 'row', alignItems: 'center', gap: 6, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  tabSelected: { borderBottomColor: colors.primary },
  tabText: { fontSize: 16, color: colors.muted, fontWeight: '600' },
  tabTextSelected: { color: colors.primary },
  count: { backgroundColor: colors.danger, borderRadius: 999, minWidth: 22, paddingHorizontal: 6, alignItems: 'center' },
  countText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
