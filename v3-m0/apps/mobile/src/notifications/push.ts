import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { apiPost } from '../api/client';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export async function registerDeviceForPushNotifications(): Promise<{
  ok: boolean;
  pushToken?: string;
  reason?: string;
}> {
  if (!Device.isDevice) {
    return { ok: false, reason: '模拟器不支持原生 Push，真机 Expo Go 可直接注册' };
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') {
    return { ok: false, reason: '未授予系统通知权限' };
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'WorkPlatform Approvals',
      importance: Notifications.AndroidImportance.MAX,
    });
  }

  const projectId = Constants?.expoConfig?.extra?.eas?.projectId;
  const tokenRes = await Notifications.getExpoPushTokenAsync(
    projectId ? { projectId } : undefined
  );
  const pushToken = tokenRes.data;
  const deviceId = `${Platform.OS}_${Device.modelName || 'mobile'}`.replace(/\s+/g, '_');

  await apiPost('/api/v1/mobile/devices', {
    deviceId,
    platform: Platform.OS,
    pushToken,
    deviceName: Device.deviceName || Device.modelName || 'Mobile Device',
  });

  return { ok: true, pushToken };
}
