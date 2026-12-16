import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  enqueueOfflineMutation,
  listOfflineMutations,
  removeOfflineMutation,
  markMutationFailed,
} from '../db/offlineQueue';
import type { MobileHomePayload, ApprovalItem } from '../types/api';

const STORAGE_HOST_KEY = 'wp_v3_host_url';
const STORAGE_TOKEN_KEY = 'wp_v3_auth_token';

// 默认局域网/Tailscale 占位地址，可在设置页随时修改
const DEFAULT_HOST_URL = 'http://127.0.0.1:3891';

export async function getServerConfig(): Promise<{ hostUrl: string; authToken: string }> {
  const [host, token] = await Promise.all([
    AsyncStorage.getItem(STORAGE_HOST_KEY),
    AsyncStorage.getItem(STORAGE_TOKEN_KEY),
  ]);
  return {
    hostUrl: (host || DEFAULT_HOST_URL).replace(/\/$/, ''),
    authToken: token || '',
  };
}

export async function saveServerConfig(hostUrl: string, authToken: string): Promise<void> {
  await Promise.all([
    AsyncStorage.setItem(STORAGE_HOST_KEY, hostUrl.trim().replace(/\/$/, '')),
    AsyncStorage.setItem(STORAGE_TOKEN_KEY, authToken.trim()),
  ]);
}

export function makeIdempotencyKey(prefix = 'mob'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

async function rawRequest<T>(
  endpoint: string,
  options: {
    method?: string;
    body?: Record<string, unknown>;
    idempotencyKey?: string;
    timeoutMs?: number;
  } = {}
): Promise<T> {
  const { hostUrl, authToken } = await getServerConfig();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }
  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 12000);

  try {
    const res = await fetch(`${hostUrl}${endpoint}`, {
      method: options.method || 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json.error || `HTTP ${res.status}`);
    }
    return (json.data !== undefined ? json.data : json) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkHostHealth(): Promise<{ ok: boolean; latencyMs: number; version?: string }> {
  const t0 = Date.now();
  try {
    const data = await rawRequest<{ ok: boolean; version?: string }>('/api/v1/health', {
      timeoutMs: 3500,
    });
    return { ok: Boolean(data.ok), latencyMs: Date.now() - t0, version: data.version };
  } catch {
    return { ok: false, latencyMs: Date.now() - t0 };
  }
}

export async function fetchMobileHome(): Promise<MobileHomePayload> {
  return rawRequest<MobileHomePayload>('/api/v1/mobile/home');
}

export async function fetchApprovals(status?: string): Promise<ApprovalItem[]> {
  const q = status ? `?status=${encodeURIComponent(status)}` : '';
  return rawRequest<ApprovalItem[]>(`/api/v1/approvals${q}`);
}

/**
 * 离线优先写操作：网络通畅时直传，断网或超时自动落入 SQLite Outbox 队列等待幂等补传
 */
export async function submitWithOfflineFallback<T>(
  endpoint: string,
  body: Record<string, unknown>,
  prefix = 'mob'
): Promise<{ synced: boolean; data?: T; queuedOffline?: boolean }> {
  const idempotencyKey = makeIdempotencyKey(prefix);
  try {
    const data = await rawRequest<T>(endpoint, {
      method: 'POST',
      body,
      idempotencyKey,
      timeoutMs: 8000,
    });
    return { synced: true, data };
  } catch (err) {
    const msg = (err as Error).message || '';
    // 业务校验错误（400/401/403）不入离线队列，直接抛出提示用户
    if (msg.includes('UNAUTHORIZED') || msg.includes('VERSION_CONFLICT') || msg.includes('CLOSURE_REJECTED')) {
      throw err;
    }
    await enqueueOfflineMutation({
      endpoint,
      method: 'POST',
      payload: body,
      idempotencyKey,
    });
    return { synced: false, queuedOffline: true };
  }
}

export async function flushOfflineOutbox(): Promise<{ flushed: number; remaining: number }> {
  const items = await listOfflineMutations();
  let flushed = 0;
  for (const item of items) {
    try {
      await rawRequest(item.endpoint, {
        method: item.method,
        body: JSON.parse(item.payload_json),
        idempotencyKey: item.idempotency_key,
        timeoutMs: 10000,
      });
      await removeOfflineMutation(item.id);
      flushed++;
    } catch (err) {
      await markMutationFailed(item.id, (err as Error).message);
    }
  }
  const left = await listOfflineMutations();
  return { flushed, remaining: left.length };
}

export async function apiPost<T>(endpoint: string, body: Record<string, unknown>, prefix = 'act'): Promise<T> {
  return rawRequest<T>(endpoint, {
    method: 'POST',
    body,
    idempotencyKey: makeIdempotencyKey(prefix),
  });
}

export async function apiGet<T>(endpoint: string): Promise<T> {
  return rawRequest<T>(endpoint, { method: 'GET' });
}
