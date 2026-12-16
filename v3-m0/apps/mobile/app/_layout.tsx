import React, { useEffect } from 'react';
import { AppState } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { Colors } from '../src/theme';
import { flushOfflineOutbox } from '../src/api/client';

export default function RootLayout() {
  const router = useRouter();

  useEffect(() => {
    // 启动与切回前台时自动尝试补传离线队列
    void flushOfflineOutbox().catch(() => {});
    const subState = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void flushOfflineOutbox().catch(() => {});
      }
    });

    // 点击推送通知深链跳转审批页
    const subNotif = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as Record<string, string> | undefined;
      if (data?.approvalId || data?.deepLink?.includes('approvals')) {
        router.push('/(tabs)/approvals');
      }
    });

    return () => {
      subState.remove();
      subNotif.remove();
    };
  }, [router]);

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: Colors.surface },
        headerTintColor: Colors.ink,
        contentStyle: { backgroundColor: Colors.bg },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen
        name="settings"
        options={{ title: '连接与推送设置', presentation: 'modal' }}
      />
    </Stack>
  );
}
