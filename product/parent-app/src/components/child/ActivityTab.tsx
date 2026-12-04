import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { CATEGORY_LABELS, blockedByDomain, formatMinutes, localDateKey, usageByApp, usageByDay } from '../../domain/usage';
import { DAY_LABELS } from '../../domain/schedule';
import type { WebCategory } from '../../api';
import { useActivity } from '../../state/queries';
import { Body, Card, ErrorBox, H2, Loading, Segmented } from '../../ui/components';
import { colors, space } from '../../ui/theme';

/** Single-series charts: one hue, thin rounded bars, recessive axes, value shown on press/hover + text table. */
export function ActivityTab({ childId }: { childId: string }) {
  const q = useActivity(childId, 7);
  const [view, setView] = useState<'chart' | 'table'>('chart');
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />;
  const activity = q.data;

  // Fill the last 7 days so missing days show as zero.
  const byDay = new Map(usageByDay(activity).map((d) => [d.date, d.minutes]));
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const key = localDateKey(d);
    return { key, label: i === 6 ? 'Today' : DAY_LABELS[d.getDay()], minutes: byDay.get(key) ?? 0 };
  });
  const apps = usageByApp(activity, localDateKey()).slice(0, 8);
  const blocked = blockedByDomain(activity);

  return (
    <View style={{ gap: space.md }}>
      <Segmented
        label="Show activity as"
        value={view}
        onChange={setView}
        options={[
          { value: 'chart', label: 'Charts' },
          { value: 'table', label: 'Table' },
        ]}
      />
      <Card>
        <H2>Screen time, last 7 days</H2>
        {view === 'chart' ? (
          <DayBars days={days} />
        ) : (
          days.map((d) => <Body key={d.key}>{`${d.label} (${d.key}): ${formatMinutes(d.minutes)}`}</Body>)
        )}
      </Card>

      <Card>
        <H2>Top apps today</H2>
        {apps.length === 0 ? <Body muted>No app use recorded today.</Body> : null}
        {apps.map((a) => (
          <HBar key={a.appId} label={a.appName} value={Math.round(a.minutes)} max={apps[0].minutes} valueLabel={formatMinutes(Math.round(a.minutes))} showBar={view === 'chart'} />
        ))}
      </Card>

      <Card>
        <H2>Blocked sites (last 7 days)</H2>
        <Body muted>Only the website name is recorded, never full addresses or searches.</Body>
        {blocked.length === 0 ? <Body muted>Nothing was blocked.</Body> : null}
        {blocked.map((b) => (
          <HBar
            key={b.domain}
            label={b.domain}
            sub={b.category ? CATEGORY_LABELS[b.category as WebCategory]?.label ?? b.category : undefined}
            value={b.count}
            max={blocked[0].count}
            valueLabel={`${b.count} time${b.count === 1 ? '' : 's'}`}
            showBar={view === 'chart'}
          />
        ))}
      </Card>
    </View>
  );
}

function DayBars({ days }: { days: Array<{ key: string; label: string; minutes: number }> }) {
  const [selected, setSelected] = useState<string | null>(days[days.length - 1]?.key ?? null);
  const max = Math.max(60, ...days.map((d) => d.minutes));
  const H = 140;
  const sel = days.find((d) => d.key === selected);
  return (
    <View>
      <Text style={{ fontSize: 15, color: colors.text, minHeight: 22 }} accessibilityLiveRegion="polite">
        {sel ? `${sel.label}: ${formatMinutes(sel.minutes)}` : ' '}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: H, gap: 2, borderBottomWidth: 1, borderBottomColor: colors.border }}>
        {days.map((d) => {
          const h = d.minutes === 0 ? 2 : Math.max(4, (d.minutes / max) * (H - 8));
          const isSel = d.key === selected;
          return (
            <Pressable
              key={d.key}
              onPress={() => setSelected(d.key)}
              onHoverIn={() => setSelected(d.key)}
              accessibilityRole="button"
              accessibilityLabel={`${d.label}: ${formatMinutes(d.minutes)}`}
              style={{ flex: 1, height: H, justifyContent: 'flex-end', alignItems: 'center' }}
            >
              <View
                style={{
                  width: '60%',
                  maxWidth: 36,
                  height: h,
                  backgroundColor: isSel ? colors.primary : '#93C5FD',
                  borderTopLeftRadius: 4,
                  borderTopRightRadius: 4,
                }}
              />
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: 2 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {days.map((d) => (
          <Text key={d.key} style={{ flex: 1, textAlign: 'center', fontSize: 13, color: colors.muted }}>
            {d.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

function HBar({
  label,
  sub,
  value,
  max,
  valueLabel,
  showBar,
}: {
  label: string;
  sub?: string;
  value: number;
  max: number;
  valueLabel: string;
  showBar: boolean;
}) {
  return (
    <View accessible accessibilityLabel={`${label}${sub ? `, ${sub}` : ''}: ${valueLabel}`} style={{ gap: 2, paddingVertical: 2 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <Text style={{ fontSize: 15, color: colors.text, flexShrink: 1 }}>
          {label}
          {sub ? <Text style={{ color: colors.muted }}>{`  ·  ${sub}`}</Text> : null}
        </Text>
        <Text style={{ fontSize: 15, color: colors.text, fontWeight: '600' }}>{valueLabel}</Text>
      </View>
      {showBar ? (
        <View style={{ height: 8 }}>
          <View
            style={{
              height: 8,
              width: `${max > 0 ? Math.max(2, (value / max) * 100) : 0}%`,
              backgroundColor: colors.primary,
              borderTopRightRadius: 4,
              borderBottomRightRadius: 4,
            }}
          />
        </View>
      ) : null}
    </View>
  );
}
