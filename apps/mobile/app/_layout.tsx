import React, { useEffect } from 'react';
import { AppState } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { LoopThemeProvider, useLoopTheme } from '../src/theme';
import { flushOfflineOutbox } from '../src/api/client';

function RootNavigator() {
  const router = useRouter();
  const { theme, resolvedScheme } = useLoopTheme();

  useEffect(() => {
    void flushOfflineOutbox().catch(() => {});
    const subState = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void flushOfflineOutbox().catch(() => {});
      }
    });

    const subNotif = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as Record<string, string> | undefined;
      const deepLink = typeof data?.deepLink === 'string' ? data.deepLink : '';
      if (data?.approvalId || data?.proposalIds || deepLink.includes('approvals')) {
        router.push('/(tabs)/approvals');
      } else if (deepLink.includes('capture')) {
        router.push('/(tabs)/capture');
      } else if (deepLink.includes('plugins')) {
        router.push('/(tabs)/plugins');
      } else if (deepLink.includes('today')) {
        router.push('/(tabs)');
      }
    });

    return () => {
      subState.remove();
      subNotif.remove();
    };
  }, [router]);

  return (
    <>
      <StatusBar style={resolvedScheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.surface },
          headerTintColor: theme.ink,
          contentStyle: { backgroundColor: theme.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="settings"
          options={{ title: '连接与推送设置', presentation: 'modal' }}
        />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <LoopThemeProvider>
      <RootNavigator />
    </LoopThemeProvider>
  );
}
