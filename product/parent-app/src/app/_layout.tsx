import React, { useState } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../state/auth';
import { makeQueryClient } from '../state/queries';
import { RealtimeProvider } from '../state/realtime';
import { ToastHost } from '../state/toast';
import { Loading } from '../ui/components';
import { colors } from '../ui/theme';

function AppStack() {
  const { ready, session } = useAuth();
  if (!ready) return <Loading label="Starting KinGuard" />;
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
          <Stack.Screen name="login" options={{ title: 'Log in', headerShown: false }} />
          <Stack.Screen name="signup" options={{ title: 'Create account' }} />
        </Stack.Protected>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="index" options={{ title: 'Family', headerShown: false }} />
          <Stack.Screen name="alerts" options={{ title: 'Alerts', headerShown: false }} />
          <Stack.Screen name="requests" options={{ title: 'Requests', headerShown: false }} />
          <Stack.Screen name="settings" options={{ title: 'Settings', headerShown: false }} />
          <Stack.Screen name="child/[id]" options={{ title: 'Child' }} />
          <Stack.Screen name="add-child" options={{ title: 'Add a child' }} />
          <Stack.Screen name="add-device/[childId]" options={{ title: 'Add a device' }} />
        </Stack.Protected>
      </Stack>
    </RealtimeProvider>
  );
}

export default function RootLayout() {
  const [qc] = useState(makeQueryClient);
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <View style={{ flex: 1, backgroundColor: colors.bg }}>
            <StatusBar style="dark" />
            <AppStack />
            <ToastHost />
          </View>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
