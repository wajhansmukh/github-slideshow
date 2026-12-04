import React, { useState } from 'react';
import { Link } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { View } from 'react-native';
import { IS_MOCK } from '../api';
import { useAuth } from '../state/auth';
import { Body, Button, Card, ErrorBox, Field, H1, Screen } from '../ui/components';
import { colors, space } from '../ui/theme';

export default function Login() {
  const { signIn } = useAuth();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState(IS_MOCK ? 'demo@kinguard.test' : '');
  const [password, setPassword] = useState(IS_MOCK ? 'demo-password' : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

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
      <View style={{ height: insets.top + space.lg }} />
      <View style={{ maxWidth: 440, width: '100%', alignSelf: 'center', gap: space.md }}>
        <H1>KinGuard</H1>
        <Body muted>Screen time, safe browsing and location for your family. Your kids always know it's on.</Body>
        <Card>
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" inputMode="email" />
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" onSubmitEditing={submit} />
          {error ? <ErrorBox error={error} /> : null}
          <Button label="Log in" onPress={submit} loading={busy} disabled={!email || !password} />
          {IS_MOCK ? <Body muted>Demo mode: any email and password work.</Body> : null}
        </Card>
        <Link href="/signup" style={{ color: colors.primary, fontSize: 16, padding: space.sm, textAlign: 'center' }} accessibilityRole="link">
          New here? Create a family account
        </Link>
      </View>
    </Screen>
  );
}
