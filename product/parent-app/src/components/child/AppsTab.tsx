import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import type { AppRule, Platform } from '../../api';
import { PLATFORMS } from '../../api';
import { PLATFORM_LABELS } from '../../domain/format';
import { NEW_APPS_WILDCARD } from '../../domain/presets';
import { formatMinutes, localDateKey } from '../../domain/usage';
import { useActivity, useAnswerRequest, useDevices, usePendingRequests } from '../../state/queries';
import { Body, Button, Card, Field, H2, Loading, Row, Segmented, ToggleRow } from '../../ui/components';
import { colors, space } from '../../ui/theme';
import { usePolicyEditor } from './usePolicyEditor';

type Action = AppRule['action'];

export function AppsTab({ childId }: { childId: string }) {
  const { policy, save } = usePolicyEditor(childId);
  const activity = useActivity(childId, 7).data;
  const devices = useDevices(childId).data ?? [];
  const pending = (usePendingRequests().data ?? []).filter((r) => r.childId === childId && r.kind === 'unblock_app');
  const answer = useAnswerRequest();
  const [newApp, setNewApp] = useState('');
  const [newPlatform, setNewPlatform] = useState<Platform>('android');

  const childPlatforms = useMemo(() => {
    const set = new Set(devices.map((d) => d.platform));
    return set.size ? [...set] : [...PLATFORMS];
  }, [devices]);

  const today = localDateKey();
  const apps = useMemo(() => {
    const map = new Map<string, { appId: string; name: string; platform: Platform; minutesToday: number; rule?: AppRule }>();
    const platformOf = (deviceId?: string) => devices.find((d) => d.id === deviceId)?.platform ?? childPlatforms[0];
    for (const r of activity?.appUsage ?? []) {
      const platform = platformOf(r.deviceId);
      const key = `${platform}:${r.appId}`;
      const cur = map.get(key) ?? { appId: r.appId, name: r.appName ?? r.appId, platform, minutesToday: 0 };
      if (r.date === today) cur.minutesToday += r.minutes;
      map.set(key, cur);
    }
    for (const rule of policy?.appRules ?? []) {
      if (rule.appId === NEW_APPS_WILDCARD) continue;
      const key = `${rule.platform}:${rule.appId}`;
      const cur = map.get(key) ?? { appId: rule.appId, name: rule.appId, platform: rule.platform, minutesToday: 0 };
      cur.rule = rule;
      map.set(key, cur);
    }
    return [...map.values()].sort((a, b) => b.minutesToday - a.minutesToday || a.name.localeCompare(b.name));
  }, [activity, policy?.appRules, devices, childPlatforms, today]);

  if (!policy) return <Loading />;

  const approvalOn = policy.appRules.some((r) => r.appId === NEW_APPS_WILDCARD && r.requiresApproval);

  const setRule = (appId: string, platform: Platform, patch: Partial<AppRule> | null) =>
    save((p) => {
      const others = p.appRules.filter((r) => !(r.appId === appId && r.platform === platform));
      if (patch === null) return { ...p, appRules: others };
      const existing = p.appRules.find((r) => r.appId === appId && r.platform === platform);
      const next: AppRule = { appId, platform, action: 'allow', ...existing, ...patch };
      if (next.action !== 'limit') delete next.dailyLimitMinutes;
      else if (next.dailyLimitMinutes == null) next.dailyLimitMinutes = 30;
      return { ...p, appRules: [...others, next] };
    });

  const setApproval = (on: boolean) =>
    save((p) => {
      const rest = p.appRules.filter((r) => r.appId !== NEW_APPS_WILDCARD);
      if (!on) return { ...p, appRules: rest };
      return {
        ...p,
        appRules: [
          ...rest,
          ...PLATFORMS.map((platform) => ({ appId: NEW_APPS_WILDCARD, platform, action: 'block' as const, requiresApproval: true })),
        ],
      };
    });

  return (
    <View style={{ gap: space.md }}>
      <Card>
        <H2>New apps</H2>
        <ToggleRow
          label="New apps need my approval"
          description="Newly installed apps stay blocked until you approve them here or in Requests."
          value={approvalOn}
          onValueChange={setApproval}
        />
        {pending.length === 0 ? <Body muted>No apps waiting for approval.</Body> : null}
        {pending.map((r) => (
          <View key={r.id} style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.sm, gap: space.xs }}>
            <Body style={{ fontWeight: '700' }}>{r.target ?? 'Unknown app'}</Body>
            {r.message ? <Body muted>“{r.message}”</Body> : null}
            <Row>
              <Button
                label="Approve"
                accessibilityLabel={`Approve ${r.target}`}
                onPress={() => answer.mutate({ request: r, approved: true })}
              />
              <Button
                label="Keep blocked"
                accessibilityLabel={`Keep ${r.target} blocked`}
                variant="secondary"
                onPress={() => answer.mutate({ request: r, approved: false })}
              />
            </Row>
          </View>
        ))}
      </Card>

      <Card>
        <H2>Apps</H2>
        <Body muted>Apps used in the last 7 days, plus any you've set a rule for. Apps without a rule are allowed.</Body>
        {apps.length === 0 ? <Body muted>No app activity yet.</Body> : null}
        {apps.map((a) => (
          <AppRow
            key={`${a.platform}:${a.appId}`}
            name={a.name}
            appId={a.appId}
            platform={a.platform}
            minutesToday={a.minutesToday}
            rule={a.rule}
            onChange={(patch) => setRule(a.appId, a.platform, patch)}
          />
        ))}
      </Card>

      <Card>
        <H2>Add a rule for an app</H2>
        <Field
          label="App ID"
          value={newApp}
          onChangeText={setNewApp}
          autoCapitalize="none"
          hint="Android/Fire package name (com.example.app), iOS bundle ID, or Windows .exe name."
        />
        <Segmented
          label="Platform"
          value={newPlatform}
          onChange={setNewPlatform}
          options={PLATFORMS.map((p) => ({ value: p, label: PLATFORM_LABELS[p] }))}
        />
        <Button
          label="Block this app"
          variant="secondary"
          disabled={!newApp.trim()}
          onPress={() => {
            setRule(newApp.trim(), newPlatform, { action: 'block' });
            setNewApp('');
          }}
        />
      </Card>
    </View>
  );
}

function AppRow({
  name,
  appId,
  platform,
  minutesToday,
  rule,
  onChange,
}: {
  name: string;
  appId: string;
  platform: Platform;
  minutesToday: number;
  rule?: AppRule;
  onChange: (patch: Partial<AppRule> | null) => void;
}) {
  const action: Action = rule?.action ?? 'allow';
  const [limitText, setLimitText] = useState(String(rule?.dailyLimitMinutes ?? 30));
  const limitNum = Number(limitText);
  const limitErr = !Number.isInteger(limitNum) || limitNum < 1 || limitNum > 1440 ? 'Enter 1–1440 minutes.' : null;
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.sm, gap: space.xs }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Body style={{ fontWeight: '700' }}>{name}</Body>
        <Body muted>
          {PLATFORM_LABELS[platform]} · {formatMinutes(Math.round(minutesToday))} today
        </Body>
      </Row>
      {name !== appId ? <Body muted>{appId}</Body> : null}
      <Segmented
        label={`Rule for ${name}`}
        value={action}
        onChange={(a) => onChange(a === 'allow' && !rule?.requiresApproval ? null : { action: a })}
        options={[
          { value: 'allow', label: 'Allow' },
          { value: 'limit', label: 'Time limit' },
          { value: 'block', label: 'Block' },
        ]}
      />
      {action === 'limit' ? (
        <Row style={{ alignItems: 'flex-end' }}>
          <View style={{ flexGrow: 1, flexBasis: 160 }}>
            <Field
              label={`Daily limit for ${name} (minutes)`}
              value={limitText}
              onChangeText={setLimitText}
              keyboardType="number-pad"
              inputMode="numeric"
              error={limitErr}
            />
          </View>
          <Button
            label="Save"
            variant="secondary"
            disabled={!!limitErr || limitNum === rule?.dailyLimitMinutes}
            onPress={() => onChange({ action: 'limit', dailyLimitMinutes: limitNum })}
            style={{ marginBottom: space.md }}
          />
        </Row>
      ) : null}
    </View>
  );
}
