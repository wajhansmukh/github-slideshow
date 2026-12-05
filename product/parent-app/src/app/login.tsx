import React, { useState } from 'react';
import { Link } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { View } from 'react-native';
import { IS_MOCK } from '../api';
import { LanguageSwitch } from '../components/LanguageSwitch';
import { ServerSettings } from '../components/ServerSettings';
import { useI18n } from '../i18n';
import { useAuth } from '../state/auth';
import { Body, Button, Card, ErrorBox, Field, H1, Screen } from '../ui/components';
import { colors, space } from '../ui/theme';

export default function Login() {
  const { signIn } = useAuth();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState(IS_MOCK ? 'demo@kinguard.test' : '');
  const [password, setPassword] = useState(IS_MOCK ? 'demo-password' : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [showServer, setShowServer] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await signIn(email, password);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <View style={{ height: insets.top + space.md }} />
      <View style={{ maxWidth: 440, width: '100%', alignSelf: 'center', gap: space.md }}>
        <LanguageSwitch />
        <H1>{t('app.name')}</H1>
        <Body muted>{t('login.tagline')}</Body>
        <Card>
          <Field label={t('login.email')} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" inputMode="email" />
          <Field label={t('login.password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" onSubmitEditing={submit} />
          {error ? <ErrorBox error={error} /> : null}
          <Button label={t('login.submit')} onPress={submit} loading={busy} disabled={!email || !password} />
          {IS_MOCK ? <Body muted>{t('login.demoHint')}</Body> : null}
        </Card>
        <Link href="/signup" style={{ color: colors.primary, fontSize: 16, padding: space.sm, textAlign: 'center' }} accessibilityRole="link">
          {t('login.toSignup')}
        </Link>
        {!IS_MOCK ? (
          <>
            <Button label={t(showServer ? 'srv.hide' : 'srv.show')} variant="ghost" onPress={() => setShowServer((v) => !v)} />
            {showServer ? (
              <Card>
                <ServerSettings />
              </Card>
            ) : null}
          </>
        ) : null}
      </View>
    </Screen>
  );
}
