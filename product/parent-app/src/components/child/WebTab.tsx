import React, { useState } from 'react';
import { View } from 'react-native';
import { WEB_CATEGORIES } from '../../api';
import type { WebPolicy } from '../../api';
import { normalizeDomain } from '../../domain/usage';
import { useI18n } from '../../i18n';
import { Body, Button, Card, Field, H2, Loading, Row, ToggleRow } from '../../ui/components';
import { colors, space } from '../../ui/theme';
import { usePolicyEditor } from './usePolicyEditor';

export function WebTab({ childId }: { childId: string }) {
  const { t } = useI18n();
  const { policy, save } = usePolicyEditor(childId);
  if (!policy) return <Loading />;
  const web = policy.web;
  const setWeb = (patch: Partial<WebPolicy>) => save((p) => ({ ...p, web: { ...p.web, ...patch } }));

  return (
    <View style={{ gap: space.md }}>
      <Card>
        <H2>{t('web.categories')}</H2>
        <Body muted>{t('web.categoriesIntro')}</Body>
        {WEB_CATEGORIES.map((c) => (
          <ToggleRow
            key={c}
            label={t('web.blockCat', { cat: t(`cat.${c}`) })}
            description={t(`catHint.${c}`)}
            value={web.blockedCategories.includes(c)}
            onValueChange={(on) =>
              setWeb({
                blockedCategories: on
                  ? [...new Set([...web.blockedCategories, c])]
                  : web.blockedCategories.filter((x) => x !== c),
              })
            }
          />
        ))}
      </Card>

      <Card>
        <H2>{t('web.safety')}</H2>
        <ToggleRow label={t('web.safeSearch')} description={t('web.safeSearchHint')} value={web.safeSearch} onValueChange={(v) => setWeb({ safeSearch: v })} />
        <ToggleRow label={t('web.youtube')} description={t('web.youtubeHint')} value={web.youtubeRestricted} onValueChange={(v) => setWeb({ youtubeRestricted: v })} />
        <ToggleRow label={t('web.vpn')} description={t('web.vpnHint')} value={web.blockVpnAndProxyApps} onValueChange={(v) => setWeb({ blockVpnAndProxyApps: v })} />
      </Card>

      <DomainList
        title={t('web.allowTitle')}
        description={t('web.allowIntro')}
        domains={web.allowDomains}
        onChange={(allowDomains) => setWeb({ allowDomains, blockDomains: web.blockDomains.filter((d) => !allowDomains.includes(d)) })}
      />
      <DomainList
        title={t('web.blockTitle')}
        description={t('web.blockIntro')}
        domains={web.blockDomains}
        onChange={(blockDomains) => setWeb({ blockDomains, allowDomains: web.allowDomains.filter((d) => !blockDomains.includes(d)) })}
      />
    </View>
  );
}

function DomainList({
  title,
  description,
  domains,
  onChange,
}: {
  title: string;
  description: string;
  domains: string[];
  onChange: (d: string[]) => void;
}) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const add = () => {
    const d = normalizeDomain(text);
    if (!d) return setError(t('web.invalid'));
    if (domains.includes(d)) return setError(t('web.dup', { d }));
    onChange([...domains, d]);
    setText('');
    setError(null);
  };
  return (
    <Card>
      <H2>{title}</H2>
      <Body muted>{description}</Body>
      {domains.length === 0 ? <Body muted>{t('common.none')}</Body> : null}
      {domains.map((d) => (
        <Row key={d} style={{ justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border }}>
          {/* Domains are always LTR text, even in Arabic UI. */}
          <Body style={{ writingDirection: 'ltr' }}>{d}</Body>
          <Button label={t('common.remove')} accessibilityLabel={t('web.removeA11y', { d, list: title })} variant="ghost" onPress={() => onChange(domains.filter((x) => x !== d))} />
        </Row>
      ))}
      <Field
        label={t('web.addTo', { list: title })}
        value={text}
        onChangeText={(v) => {
          setText(v);
          setError(null);
        }}
        autoCapitalize="none"
        keyboardType="url"
        inputMode="url"
        placeholder="example.com"
        onSubmitEditing={add}
        error={error}
      />
      <Button label={t('web.addBtn')} variant="secondary" onPress={add} disabled={!text.trim()} />
    </Card>
  );
}
