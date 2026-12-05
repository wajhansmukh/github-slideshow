import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import type { ParentalConsentRecord } from '../api';
import { IS_MOCK } from '../api';
import { SHOW_BILLING } from '../config/features';
import { LanguageSwitch } from '../components/LanguageSwitch';
import { MainNav } from '../components/MainNav';
import { ServerSettings } from '../components/ServerSettings';
import { useI18n } from '../i18n';
import { useAuth } from '../state/auth';
import { loadConsent } from '../state/consent';
import { useCancelSubscription, useSubscription } from '../state/queries';
import { Badge, Body, Button, Card, H1, H2, Loading, Row, Screen } from '../ui/components';

export default function Settings() {
  const { session, signOut } = useAuth();
  const { t, date } = useI18n();
  const [consent, setConsent] = useState<ParentalConsentRecord | null>(null);
  useEffect(() => {
    loadConsent().then(setConsent);
  }, []);

  return (
    <View style={{ flex: 1 }}>
      <MainNav />
      <Screen>
        <H1>{t('set.title')}</H1>
        <Card>
          <H2>{t('set.account')}</H2>
          <Body>{session?.parent.displayName}</Body>
          <Body muted style={{ writingDirection: 'ltr' }}>{session?.parent.email}</Body>
          {session?.family ? <Body muted>{session.family.name}</Body> : null}
          <Button label={t('set.logout')} variant="secondary" onPress={signOut} />
        </Card>

        <Card>
          <H2>{t('set.language')}</H2>
          <LanguageSwitch showRestartNote />
        </Card>

        <Card>
          <H2>{t('srv.title')}</H2>
          {/* A token belongs to one server, so changing the address signs the parent out. */}
          <ServerSettings onSaved={signOut} />
        </Card>

        <Card>
          <H2>{t('set.privacy')}</H2>
          <Body muted>{consent ? t('set.consentGiven', { date: date(consent.acceptedAt) }) : t('set.consentNone')}</Body>
          <Body muted>{t('consent.rights')}</Body>
        </Card>

        {SHOW_BILLING ? <BillingCard /> : null}

        <Card>
          <H2>{t('set.about')}</H2>
          {IS_MOCK ? <Body muted>{t('set.demo')}</Body> : null}
          <Body muted>{t('set.principles')}</Body>
        </Card>
      </Screen>
    </View>
  );
}

/** Hidden for personal/family use (SHOW_BILLING). Kept for a future paid tier: one-tap cancel, no dark patterns. */
function BillingCard() {
  const { t, date } = useI18n();
  const sub = useSubscription();
  const cancel = useCancelSubscription();
  const s = sub.data;
  return (
    <Card>
      <H2>{t('set.sub')}</H2>
      {sub.isLoading ? <Loading /> : null}
      {sub.data === null ? <Body muted>{t('set.billingNotConnected')}</Body> : null}
      {s ? (
        <>
          <Row>
            <Body style={{ fontWeight: '700' }}>{s.plan}</Body>
            <Badge
              label={t(s.status === 'active' ? 'set.active' : s.status === 'canceled' ? 'set.canceled' : 'set.noneStatus')}
              tone={s.status === 'active' ? 'success' : 'neutral'}
            />
          </Row>
          <Body>{t('set.price', { price: s.priceLabel })}</Body>
          {s.renewsAt ? <Body muted>{t(s.status === 'active' ? 'set.renews' : 'set.accessUntil', { date: date(s.renewsAt) })}</Body> : null}
          {s.status === 'active' ? (
            <>
              <Button label={t('set.cancel')} variant="danger" onPress={() => cancel.mutate()} loading={cancel.isPending} accessibilityHint={t('set.cancelHint')} />
              <Body muted>{t('set.cancelNote')}</Body>
            </>
          ) : (
            <Body muted>{t('set.canceledNote')}</Body>
          )}
        </>
      ) : null}
    </Card>
  );
}
