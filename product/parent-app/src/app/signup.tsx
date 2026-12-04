import React, { useState } from 'react';
import { View } from 'react-native';
import { useAuth } from '../state/auth';
import { Body, Button, Card, ErrorBox, Field, Screen } from '../ui/components';
import { space } from '../ui/theme';

export default function Signup() {
  const { signUp } = useAuth();
  const [displayName, setDisplayName] = useState('');
  const [familyName, setFamilyName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const emailOk = /^\S+@\S+\.\S+$/.test(email.trim());
  const pwOk = password.length >= 8;
  const canSubmit = displayName.trim() && familyName.trim() && emailOk && pwOk;

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      await signUp({ email, password, displayName: displayName.trim(), familyName: familyName.trim() });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <View style={{ maxWidth: 440, width: '100%', alignSelf: 'center', gap: space.md }}>
        <Body muted>Takes about a minute. You'll add your kids and their devices next.</Body>
        <Card>
          <Field label="Your name" value={displayName} onChangeText={setDisplayName} autoComplete="name" />
          <Field label="Family name" value={familyName} onChangeText={setFamilyName} hint="Shown only to you, e.g. “The Riveras”." />
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            error={email && !emailOk ? 'Enter a valid email address.' : null}
          />
          <Field
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
            error={password && !pwOk ? 'Use at least 8 characters.' : null}
            hint="At least 8 characters."
          />
          {error ? <ErrorBox error={error} /> : null}
          <Button label="Create account" onPress={submit} loading={busy} disabled={!canSubmit} />
        </Card>
      </View>
    </Screen>
  );
}
