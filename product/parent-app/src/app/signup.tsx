import React, { useState } from 'react';
import { View } from 'react-native';
import { useI18n } from '../i18n';
import { useAuth } from '../state/auth';
import { makeConsentRecord, saveConsent } from '../state/consent';
import { Body, Button, Card, CheckRow, ErrorBox, Field, H2, Row, Screen } from '../ui/components';
import { colors, space } from '../ui/theme';

/**
 * Two steps: (1) account details, (2) parental consent for children under 13
 * (UAE Child Digital Safety Law, Federal Decree-Law No. 26 of 2025). Wording is
 * a draft pending legal review — see CONTRACT-NOTES.md §Consent.
 */
export default function Signup() {
  const { signUp } = useAuth();
  const { t, locale } = useI18n();
  const [step, setStep] = useState<1 | 2>(1);
  const [displayName, setDisplayName] = useState('');
  const [familyName, setFamilyName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [guardian, setGuardian] = useState(false);
  const [under13, setUnder13] = useState(false);
  const [policy, setPolicy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const emailOk = /^\S+@\S+\.\S+$/.test(email.trim());
  const pwOk = password.length >= 8;
  const step1Ok = !!(displayName.trim() && familyName.trim() && emailOk && pwOk);
  const consentOk = guardian && under13 && policy;

  const submit = async () => {
    if (!step1Ok || !consentOk) return;
    setBusy(true);
    setError(null);
    try {
      const parentalConsent = makeConsentRecord(locale);
      await signUp({ email, password, displayName: displayName.trim(), familyName: familyName.trim(), parentalConsent });
      await saveConsent(parentalConsent);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <View style={{ maxWidth: 520, width: '100%', alignSelf: 'center', gap: space.md }}>
        <Body muted>{t('signup.step', { n: step, total: 2 })}</Body>
        {step === 1 ? (
          <>
            <Body muted>{t('signup.intro')}</Body>
            <Card>
              <Field label={t('signup.yourName')} value={displayName} onChangeText={setDisplayName} autoComplete="name" />
              <Field label={t('signup.familyName')} value={familyName} onChangeText={setFamilyName} hint={t('signup.familyHint')} />
              <Field
                label={t('login.email')}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                autoComplete="email"
                error={email && !emailOk ? t('signup.emailInvalid') : null}
              />
              <Field
                label={t('login.password')}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoComplete="new-password"
                error={password && !pwOk ? t('signup.passwordShort') : null}
                hint={t('signup.passwordHint')}
              />
              <Button label={t('signup.next')} onPress={() => setStep(2)} disabled={!step1Ok} />
            </Card>
          </>
        ) : (
          <Card>
            <H2>{t('consent.title')}</H2>
            <Body>{t('consent.intro')}</Body>
            <Body style={{ fontWeight: '700', marginTop: space.sm }}>{t('consent.whatWeCollect')}</Body>
            {(['consent.collect1', 'consent.collect2', 'consent.collect3', 'consent.collect4'] as const).map((k) => (
              <Body key={k}>• {t(k)}</Body>
            ))}
            <Body style={{ color: colors.success, fontWeight: '600' }}>{t('consent.never')}</Body>
            <Body muted>{t('consent.rights')}</Body>
            <View style={{ marginTop: space.sm }}>
              <CheckRow label={t('consent.guardian')} checked={guardian} onChange={setGuardian} />
              <CheckRow label={t('consent.under13')} checked={under13} onChange={setUnder13} />
              <CheckRow label={t('consent.policy')} checked={policy} onChange={setPolicy} />
            </View>
            {!consentOk ? <Body muted>{t('consent.required')}</Body> : null}
            <Body muted style={{ fontStyle: 'italic' }}>{t('consent.legalReview')}</Body>
            {error ? <ErrorBox error={error} /> : null}
            <Row>
              <Button label={t('signup.back')} variant="secondary" onPress={() => setStep(1)} />
              <Button label={t('signup.submit')} onPress={submit} loading={busy} disabled={!consentOk} />
            </Row>
          </Card>
        )}
      </View>
    </Screen>
  );
}
