import React, { useState } from 'react';
import { View } from 'react-native';
import { WEB_CATEGORIES } from '../../api';
import type { WebPolicy } from '../../api';
import { CATEGORY_LABELS, normalizeDomain } from '../../domain/usage';
import { Body, Button, Card, Field, H2, Loading, Row, ToggleRow } from '../../ui/components';
import { colors, space } from '../../ui/theme';
import { usePolicyEditor } from './usePolicyEditor';

export function WebTab({ childId }: { childId: string }) {
  const { policy, save } = usePolicyEditor(childId);
  if (!policy) return <Loading />;
  const web = policy.web;
  const setWeb = (patch: Partial<WebPolicy>) => save((p) => ({ ...p, web: { ...p.web, ...patch } }));

  return (
    <View style={{ gap: space.md }}>
      <Card>
        <H2>Blocked categories</H2>
        <Body muted>
          Turn on a category to block it. If something your child needs gets blocked, they can tap “Ask to unblock” and it
          shows up in your Requests.
        </Body>
        {WEB_CATEGORIES.map((c) => (
          <ToggleRow
            key={c}
            label={`Block ${CATEGORY_LABELS[c].label.toLowerCase()}`}
            description={CATEGORY_LABELS[c].hint}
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
        <H2>Safety settings</H2>
        <ToggleRow
          label="SafeSearch"
          description="Forces safe results on Google, Bing and DuckDuckGo."
          value={web.safeSearch}
          onValueChange={(v) => setWeb({ safeSearch: v })}
        />
        <ToggleRow
          label="YouTube Restricted Mode"
          description="Hides mature videos and comments on YouTube."
          value={web.youtubeRestricted}
          onValueChange={(v) => setWeb({ youtubeRestricted: v })}
        />
        <ToggleRow
          label="Block VPN and proxy apps"
          description="Stops apps that are commonly used to get around filters. You'll get an alert if one is detected."
          value={web.blockVpnAndProxyApps}
          onValueChange={(v) => setWeb({ blockVpnAndProxyApps: v })}
        />
      </Card>

      <DomainList
        title="Always allow"
        description="These sites work even if their category is blocked (e.g. a school site)."
        domains={web.allowDomains}
        onChange={(allowDomains) =>
          setWeb({ allowDomains, blockDomains: web.blockDomains.filter((d) => !allowDomains.includes(d)) })
        }
      />
      <DomainList
        title="Always block"
        description="These sites are blocked no matter what."
        domains={web.blockDomains}
        onChange={(blockDomains) =>
          setWeb({ blockDomains, allowDomains: web.allowDomains.filter((d) => !blockDomains.includes(d)) })
        }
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
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const add = () => {
    const d = normalizeDomain(text);
    if (!d) return setError('Enter a website like example.com');
    if (domains.includes(d)) return setError(`${d} is already on the list`);
    onChange([...domains, d]);
    setText('');
    setError(null);
  };
  return (
    <Card>
      <H2>{title}</H2>
      <Body muted>{description}</Body>
      {domains.length === 0 ? <Body muted>None yet.</Body> : null}
      {domains.map((d) => (
        <Row key={d} style={{ justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border }}>
          <Body>{d}</Body>
          <Button label="Remove" accessibilityLabel={`Remove ${d} from ${title}`} variant="ghost" onPress={() => onChange(domains.filter((x) => x !== d))} />
        </Row>
      ))}
      <Field
        label={`Add a website to "${title}"`}
        value={text}
        onChangeText={(t) => {
          setText(t);
          setError(null);
        }}
        autoCapitalize="none"
        keyboardType="url"
        inputMode="url"
        placeholder="example.com"
        onSubmitEditing={add}
        error={error}
      />
      <Button label="Add website" variant="secondary" onPress={add} disabled={!text.trim()} />
    </Card>
  );
}
