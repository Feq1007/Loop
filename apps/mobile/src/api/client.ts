import * as FileSystem from 'expo-file-system';
import {
  enqueueOfflineMutation,
  listOfflineMutations,
  markMutationFailed,
  persistOfflineAttachment,
  removeOfflineMutation,
} from '../db/offlineQueue';
import {
  isRetryableHttpError,
  shouldAttemptNow,
} from '../db/offlineQueuePolicy';
import {
  clearAuthToken,
  getServerConfig,
  hasStoredAuthToken,
  saveServerConfig,
} from '../storage/secureConfig';
import type {
  ApprovalItem,
  KnowledgeSearchHit,
  MemoryItem,
  MobileHomePayload,
  ProposalItem,
  SessionDetail,
  SpokeWorkspacePayload,
} from '../types/api';

export { clearAuthToken, getServerConfig, hasStoredAuthToken, saveServerConfig };

export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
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
    const text = await res.text();
    let json: Record<string, unknown> = {};
    if (text) {
      try {
        json = JSON.parse(text) as Record<string, unknown>;
      } catch {
        json = {};
      }
    }
    if (!res.ok) {
      const errMsg = typeof json.error === 'string' && json.error ? json.error : `HTTP ${res.status}`;
      throw new HttpError(res.status, errMsg);
    }
    return (json.data !== undefined ? json.data : json) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkHostHealth(): Promise<{
  ok: boolean;
  latencyMs: number;
  version?: string;
}> {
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

export async function fetchProposals(status?: string): Promise<ProposalItem[]> {
  const q = status ? `?status=${encodeURIComponent(status)}` : '';
  return rawRequest<ProposalItem[]>(`/api/v1/proposals${q}`);
}

export async function approveProposal(
  proposalId: string,
  decisionNote?: string
): Promise<{ proposal: ProposalItem }> {
  return rawRequest<{ proposal: ProposalItem }>(
    `/api/v1/proposals/${encodeURIComponent(proposalId)}/approve`,
    {
      method: 'POST',
      body: { decisionNote: decisionNote || undefined },
      idempotencyKey: makeIdempotencyKey('prp_ok'),
    }
  );
}

export async function rejectProposal(
  proposalId: string,
  decisionNote?: string
): Promise<{ proposal: ProposalItem }> {
  return rawRequest<{ proposal: ProposalItem }>(
    `/api/v1/proposals/${encodeURIComponent(proposalId)}/reject`,
    {
      method: 'POST',
      body: { decisionNote: decisionNote || undefined },
      idempotencyKey: makeIdempotencyKey('prp_no'),
    }
  );
}

// Temporary compatibility shim for untouched approvals.tsx during Slice 5.2 (removed in Slice 5.3)
export async function fetchApprovals(status?: string): Promise<ApprovalItem[]> {
  const mappedStatus = status === 'pending' ? 'pending_approval' : status;
  const rows = await fetchProposals(mappedStatus);
  return rows.map((p) => {
    const payload = (p.payloadJson || {}) as Record<string, unknown>;
    const cardSchema = (payload.cardSchema || {}) as Record<string, unknown>;
    return {
      id: p.id,
      capability: typeof payload.capability === 'string' ? payload.capability : p.operation,
      riskLevel: p.riskLevel,
      targetType: p.targetType,
      targetId: p.targetId || '',
      title: typeof payload.title === 'string' ? payload.title : p.rationale,
      status:
        p.status === 'pending_approval'
          ? 'pending'
          : p.status === 'stale' || p.status === 'expired'
            ? 'failed'
            : (p.status as ApprovalItem['status']),
      cardSchemaJson: cardSchema as ApprovalItem['cardSchemaJson'],
      userDecisionJson: p.userDecisionJson,
      createdAt: p.createdAt,
    };
  });
}

export async function confirmMemory(
  memoryId: string,
  action: 'confirm' | 'reject'
): Promise<MemoryItem> {
  return rawRequest<MemoryItem>(`/api/v1/memories/${encodeURIComponent(memoryId)}/confirm`, {
    method: 'POST',
    body: { action },
    idempotencyKey: makeIdempotencyKey('mem'),
  });
}

export async function createSession(): Promise<{ id: string }> {
  return rawRequest<{ id: string }>('/api/v1/sessions', {
    method: 'POST',
    body: {},
    idempotencyKey: makeIdempotencyKey('ses'),
  });
}

export async function sendSessionMessage(
  sessionId: string,
  content: string,
  forceDeep = true
): Promise<{ mode: string; taskId?: string | null }> {
  return rawRequest<{ mode: string; taskId?: string | null }>(
    `/api/v1/sessions/${encodeURIComponent(sessionId)}/messages`,
    {
      method: 'POST',
      body: { content, forceDeep },
      idempotencyKey: makeIdempotencyKey('msg'),
    }
  );
}

export async function fetchSessionDetail(sessionId: string): Promise<SessionDetail> {
  return rawRequest<SessionDetail>(`/api/v1/sessions/${encodeURIComponent(sessionId)}`);
}

export async function confirmIdeaFromSession(
  sessionId: string,
  input: {
    title?: string;
    goalNote?: string;
    categoryDir?: string;
    createGoal?: boolean;
  }
): Promise<{ task: { id: string; displayCode: string }; goalId?: string | null }> {
  return rawRequest<{ task: { id: string; displayCode: string }; goalId?: string | null }>(
    `/api/v1/sessions/${encodeURIComponent(sessionId)}/confirm-idea`,
    {
      method: 'POST',
      body: input,
      idempotencyKey: makeIdempotencyKey('cidea'),
    }
  );
}

export async function promoteSession(
  sessionId: string,
  targetCategoryDir: string,
  title?: string
): Promise<{ promotedTask?: { id: string; displayCode: string } }> {
  return rawRequest<{ promotedTask?: { id: string; displayCode: string } }>(
    `/api/v1/sessions/${encodeURIComponent(sessionId)}/promote`,
    {
      method: 'POST',
      body: { targetCategoryDir, title },
      idempotencyKey: makeIdempotencyKey('prm'),
    }
  );
}

export async function fetchPluginWorkspace(pluginId: string): Promise<SpokeWorkspacePayload> {
  return rawRequest<SpokeWorkspacePayload>(
    `/api/v1/plugins/${encodeURIComponent(pluginId)}/workspace`
  );
}

export async function createPluginTask(
  pluginId: string,
  input: {
    title: string;
    goalNote?: string;
    estimatedMinutes?: number;
    priority?: number;
  }
): Promise<Record<string, unknown>> {
  return rawRequest<Record<string, unknown>>(
    `/api/v1/plugins/${encodeURIComponent(pluginId)}/tasks`,
    {
      method: 'POST',
      body: input,
      idempotencyKey: makeIdempotencyKey('spk_tsk'),
    }
  );
}

export async function pushPluginTaskSchedule(
  pluginId: string,
  taskId: string,
  durationMinutes = 45
): Promise<Record<string, unknown>> {
  return rawRequest<Record<string, unknown>>(
    `/api/v1/plugins/${encodeURIComponent(pluginId)}/tasks/${encodeURIComponent(taskId)}/push-schedule`,
    {
      method: 'POST',
      body: { durationMinutes },
      idempotencyKey: makeIdempotencyKey('spk_sch'),
    }
  );
}

export async function createWealthLedgerRecord(input: {
  rawText?: string;
  amount?: number;
  direction?: 'expense' | 'income';
  category?: string;
  note?: string;
}): Promise<Record<string, unknown>> {
  return rawRequest<Record<string, unknown>>('/api/v1/plugins/wealth-ledger/records', {
    method: 'POST',
    body: input,
    idempotencyKey: makeIdempotencyKey('wl'),
  });
}

export async function searchKnowledge(query: string, limit = 8): Promise<KnowledgeSearchHit[]> {
  return rawRequest<KnowledgeSearchHit[]>(
    `/api/v1/knowledge/search?q=${encodeURIComponent(query)}&limit=${limit}`
  );
}

/**
 * 离线优先写操作：网络通畅时直传；非重试性 4xx 直接抛出，断网/超时/5xx/408/429 自动落入 SQLite 队列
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
    if (err instanceof HttpError && !isRetryableHttpError(err.status)) {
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

/**
 * 附件离线优先上传：失败时复制本地文件到持久化目录，SQLite 仅存 attachment_uri，绝不存储大段 base64
 */
export async function uploadAttachmentWithOfflineFallback(input: {
  sourceUri: string;
  fileName: string;
  mimeType?: string;
  createIdeaTitle?: string;
  goalNote?: string;
  taskId?: string;
  triggerParse?: boolean;
}): Promise<{ synced: boolean; parseJobId?: string | null; queuedOffline?: boolean }> {
  const idempotencyKey = makeIdempotencyKey('att');
  const metadataPayload: Record<string, unknown> = {
    fileName: input.fileName,
    mimeType: input.mimeType || 'image/jpeg',
    createIdeaTitle: input.createIdeaTitle,
    goalNote: input.goalNote,
    taskId: input.taskId,
    triggerParse: input.triggerParse ?? true,
  };

  try {
    const base64Data = await FileSystem.readAsStringAsync(input.sourceUri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const data = await rawRequest<{ parseJobId?: string | null }>('/api/v1/mobile/attachments', {
      method: 'POST',
      body: { ...metadataPayload, base64Data },
      idempotencyKey,
      timeoutMs: 12000,
    });
    return { synced: true, parseJobId: data.parseJobId ?? null };
  } catch (err) {
    if (err instanceof HttpError && !isRetryableHttpError(err.status)) {
      throw err;
    }
    const storedUri = await persistOfflineAttachment(input.sourceUri, input.fileName);
    await enqueueOfflineMutation({
      endpoint: '/api/v1/mobile/attachments',
      method: 'POST',
      payload: metadataPayload,
      attachmentUri: storedUri,
      idempotencyKey,
    });
    return { synced: false, queuedOffline: true };
  }
}

export async function flushOfflineOutbox(options?: {
  ignoreBackoff?: boolean;
}): Promise<{ flushed: number; remaining: number; deadLettered: number }> {
  const items = await listOfflineMutations({ includeDeadLetter: false });
  const nowMs = Date.now();
  let flushed = 0;
  let deadLettered = 0;

  for (const item of items) {
    if (!options?.ignoreBackoff && !shouldAttemptNow(item, nowMs)) {
      continue;
    }
    try {
      const body = JSON.parse(item.payload_json) as Record<string, unknown>;
      if (item.attachment_uri) {
        const base64Data = await FileSystem.readAsStringAsync(item.attachment_uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        body.base64Data = base64Data;
      }
      await rawRequest(item.endpoint, {
        method: item.method,
        body,
        idempotencyKey: item.idempotency_key,
        timeoutMs: 10000,
      });
      await removeOfflineMutation(item.id);
      flushed += 1;
    } catch (err) {
      const retryable = err instanceof HttpError ? isRetryableHttpError(err.status) : true;
      const nextStatus = await markMutationFailed(item.id, (err as Error).message, { retryable });
      if (nextStatus === 'dead_letter') {
        deadLettered += 1;
      }
    }
  }

  const remainingItems = await listOfflineMutations({ includeDeadLetter: false });
  return { flushed, remaining: remainingItems.length, deadLettered };
}

export async function apiPost<T>(
  endpoint: string,
  body: Record<string, unknown>,
  prefix = 'act'
): Promise<T> {
  return rawRequest<T>(endpoint, {
    method: 'POST',
    body,
    idempotencyKey: makeIdempotencyKey(prefix),
  });
}

export async function apiGet<T>(endpoint: string): Promise<T> {
  return rawRequest<T>(endpoint, { method: 'GET' });
}
