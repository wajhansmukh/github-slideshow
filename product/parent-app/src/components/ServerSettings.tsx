import React, { useState } from 'react';
import { DEFAULT_API_URL, IS_MOCK, api, normalizeBaseUrl, setApiBaseUrl } from '../api';
import { useI18n } from '../i18n';
import { useServer } from '../state/server';
import { notify } from '../state/toast';
import { Body, Button, Field, Row } from '../ui/components';
import { colors } from '../ui/theme';
import { Platform } from 'react-native';

/** Edit / test / save the self-hosted backend address. `onSaved` lets Settings log the user out. */
export function ServerSettings({ onSaved }: { onSaved?: () => void }) {
  const { t } = useI18n();
  const server = useServer();
  const [text, setText] = useState(server.url === 'mock' ? '' : server.url);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (IS_MOCK) return <Body muted>{t('srv.mock')}</Body>;

  const normalized = normalizeBaseUrl(text);
  const invalid = text.trim() !== '' && !normalized;

  const test = async () => {
    if (!normalized) return;
    setBusy(true);
    const previous = server.url;
    // Test against the typed address without saving it.
    setApiBaseUrl(normalized);
    const ok = await api.health();
    setApiBaseUrl(previous);
    setStatus({ ok, msg: t(ok ? 'srv.ok' : 'srv.fail', { url: normalized }) });
    setBusy(false);
  };

  const save = async () => {
    const saved = await server.setUrl(text);
    if (!saved) return;
    setText(saved);
    notify(t('srv.saved'));
    onSaved?.();
  };

  const isHttpsPage = Platform.OS === 'web' && (globalThis as any).location?.protocol === 'https:';

  return (
    <>
      <Body muted>{t('srv.intro')}</Body>
      <Field
        label={t('srv.label')}
        value={text}
        onChangeText={(v) => {
          setText(v);
          setStatus(null);
        }}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        inputMode="url"
        placeholder={DEFAULT_API_URL}
        error={invalid ? t('srv.invalid') : null}
        style={{ writingDirection: 'ltr' }}
      />
      {status ? <Body style={{ color: status.ok ? colors.success : colors.danger }}>{status.msg}</Body> : null}
      <Body muted>{t('srv.current', { url: server.url })}</Body>
      {isHttpsPage && normalized.startsWith('http:') ? <Body style={{ color: colors.warning }}>{t('srv.httpsNote')}</Body> : null}
      <Row>
        <Button label={t('srv.test')} variant="secondary" onPress={test} disabled={!normalized} loading={busy} />
        <Button label={t('srv.save')} onPress={save} disabled={!normalized || normalized === server.url} />
        {server.url !== DEFAULT_API_URL ? (
          <Button
            label={t('srv.reset')}
            variant="ghost"
            onPress={async () => {
              await server.reset();
              setText(DEFAULT_API_URL);
              onSaved?.();
            }}
          />
        ) : null}
      </Row>
    </>
  );
}
