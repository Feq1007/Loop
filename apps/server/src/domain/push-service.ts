import { ulid } from 'ulid';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { pushDevices } from '../db/schema.js';
import { config, nowIso } from '../config.js';

export interface PushTransportPayload {
  channel: 'expo' | 'bark';
  url: string;
  body?: unknown;
}

export type PushTransportFn = (payload: PushTransportPayload) => Promise<void> | void;

let pushTransportForTest: PushTransportFn | null = null;

export function setPushTransportForTest(fn: PushTransportFn | null) {
  pushTransportForTest = fn;
}

export function registerPushDevice(input: {
  deviceId: string;
  platform: 'ios' | 'android' | string;
  pushToken: string;
  deviceName?: string;
}) {
  const ts = nowIso();
  const id = `dev_${ulid()}`;

  db.insert(pushDevices)
    .values({
      id,
      deviceId: input.deviceId,
      platform: input.platform || 'ios',
      pushToken: input.pushToken,
      deviceName: input.deviceName || null,
      active: true,
      createdAt: ts,
      updatedAt: ts,
    })
    .onConflictDoUpdate({
      target: pushDevices.deviceId,
      set: {
        platform: input.platform || 'ios',
        pushToken: input.pushToken,
        deviceName: input.deviceName || null,
        active: true,
        updatedAt: ts,
      },
    })
    .run();

  return db.select().from(pushDevices).where(eq(pushDevices.deviceId, input.deviceId)).get()!;
}

export function listPushDevices() {
  return db.select().from(pushDevices).orderBy(desc(pushDevices.updatedAt)).all();
}

/**
 * 单向出站推送（无需家里暴露公网 IP）：
 * 1) 向所有已注册的 Expo Push Token 发送标准推送（附带 Deep Link 参数）；
 * 2) 若配置了 BARK_PUSH_URL，同时推送到 Bark 兜底。
 */
export async function sendMobilePushNotification(input: {
  title: string;
  body: string;
  deepLink?: string;
  data?: Record<string, unknown>;
}) {
  const devices = listPushDevices().filter((d) => d.active);
  const expoMessages = devices
    .filter((d) => d.pushToken.startsWith('ExponentPushToken[') || d.pushToken.startsWith('ExpoPushToken['))
    .map((d) => ({
      to: d.pushToken,
      sound: 'default',
      title: input.title,
      body: input.body,
      data: {
        deepLink: input.deepLink || 'workplatform://approvals',
        ...(input.data || {}),
      },
    }));

  if (expoMessages.length > 0) {
    const expoUrl = 'https://exp.host/--/api/v2/push/send';
    try {
      if (pushTransportForTest) {
        await pushTransportForTest({ channel: 'expo', url: expoUrl, body: expoMessages });
      } else if (process.env.NODE_ENV !== 'test') {
        await fetch(expoUrl, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(expoMessages),
        });
      }
    } catch (err) {
      console.warn('[Push] Expo Push dispatch failed:', (err as Error).message);
    }
  }

  if (config.barkPushUrl) {
    try {
      const url = `${config.barkPushUrl}/${encodeURIComponent(input.title)}/${encodeURIComponent(input.body)}`;
      if (pushTransportForTest) {
        await pushTransportForTest({ channel: 'bark', url });
      } else if (process.env.NODE_ENV !== 'test') {
        await fetch(url);
      }
    } catch (err) {
      console.warn('[Push] Bark notification failed:', (err as Error).message);
    }
  }
}
