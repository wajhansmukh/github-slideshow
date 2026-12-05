import React, { useState } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../state/auth';
import { I18nProvider, useI18n } from '../i18n';
import { ServerProvider } from '../state/server';
import { makeQueryClient } from '../state/queries';
import { RealtimeProvider } from '../state/realtime';
import { ToastHost } from '../state/toast';
import { Loading } from '../ui/components';
import { colors } from '../ui/theme';

function AppStack() {
  const { ready, session } = useAuth();
  const { t } = useI18n();
  if (!ready) return <Loading label={t('common.loading')} />;
  const signedIn = !!session;
  return (
    <RealtimeProvider enabled={signedIn}>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.primary,
          headerTitleStyle: { color: colors.text },
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="login" options={{ title: t('login.submit'), headerShown: false }} />
          <Stack.Screen name="signup" options={{ title: t('screen.signup') }} />
        </Stack.Protected>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="index" options={{ title: t('nav.family'), headerShown: false }} />
          <Stack.Screen name="alerts" options={{ title: t('nav.alerts'), headerShown: false }} />
          <Stack.Screen name="requests" options={{ title: t('nav.requests'), headerShown: false }} />
          <Stack.Screen name="settings" options={{ title: t('nav.settings'), headerShown: false }} />
          <Stack.Screen name="child/[id]" options={{ title: t('screen.child') }} />
          <Stack.Screen name="add-child" options={{ title: t('screen.addChild') }} />
          <Stack.Screen name="add-device/[childId]" options={{ title: t('screen.addDevice') }} />
        </Stack.Protected>
      </Stack>
    </RealtimeProvider>
  );
}

/** Applies LTR/RTL to the whole tree immediately (Yoga `direction`), without an app restart. */
function DirectionalRoot({ children }: { children: React.ReactNode }) {
  const { isRTL } = useI18n();
  return <View style={{ flex: 1, backgroundColor: colors.bg, direction: isRTL ? 'rtl' : 'ltr' }}>{children}</View>;
}

export default function RootLayout() {
  const [qc] = useState(makeQueryClient);
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={qc}>
        <I18nProvider>
          <ServerProvider>
            <AuthProvider>
              <DirectionalRoot>
                <StatusBar style="dark" />
                <AppStack />
                <ToastHost />
              </DirectionalRoot>
            </AuthProvider>
          </ServerProvider>
        </I18nProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
