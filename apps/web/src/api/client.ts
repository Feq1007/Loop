import {
  CalendarWindowResponseSchema,
  CoreHealthSchema,
  CreateIdeaTaskInputSchema,
  GoalListResponseSchema,
  KnowledgeSearchResponseSchema,
  MemoryListResponseSchema,
  PluginListResponseSchema,
  ProposalListResponseSchema,
  ReviewMetricsResponseSchema,
  SessionHistoryListResponseSchema,
  TaskListResponseSchema,
  TaskResponseSchema,
  TimeEntryListResponseSchema,
} from '@workplatform/shared';
import type { CreateIdeaTaskInput } from '@workplatform/shared';
import { useUiStore } from '../stores/ui-store';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface RequestOptions {
  method?: Method;
  body?: unknown;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

function createIdempotencyKey(prefix = 'web'): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${random}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(message: string, status: number, code: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request<T>(
  path: string,
  options: RequestOptions & { parse?: (raw: unknown) => T } = {}
): Promise<T> {
  const method = options.method ?? 'GET';
  const token = useUiStore.getState().authToken;
  const headers: Record<string, string> = { Accept: 'application/json' };

  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  if (method !== 'GET') {
    headers['Idempotency-Key'] = options.idempotencyKey ?? createIdempotencyKey();
  }

  const response = await fetch(path, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      throw new ApiClientError(
        `HTTP ${response.status}: ${text.slice(0, 180)}`,
        response.status,
        'INVALID_JSON'
      );
    }
  }

  if (!response.ok) {
    const code = isRecord(payload) && typeof payload.error === 'string' ? payload.error : 'HTTP_ERROR';
    const details = isRecord(payload) ? payload.details : undefined;
    throw new ApiClientError(code, response.status, code, details);
  }

  return options.parse ? options.parse(payload) : (payload as T);
}

async function requestData<T>(
  path: string,
  parser: (raw: unknown) => { data: T },
  options: RequestOptions = {}
): Promise<T> {
  const envelope = await request<{ data: T }>(path, {
    ...options,
    parse: (raw) => parser(raw),
  });
  return envelope.data;
}

export const api = {
  getHealth: () =>
    request('/api/v1/health', {
      parse: (raw) => CoreHealthSchema.parse(raw),
    }),

  listPlugins: () =>
    requestData('/api/v1/plugins', (raw) => PluginListResponseSchema.parse(raw)),

  listPendingProposals: (limit = 20) => {
    const query = new URLSearchParams({ status: 'pending_approval', limit: String(limit) });
    return requestData(`/api/v1/proposals?${query.toString()}`, (raw) =>
      ProposalListResponseSchema.parse(raw)
    );
  },

  listTasks: () =>
    requestData('/api/v1/tasks', (raw) => TaskListResponseSchema.parse(raw)),

  listGoals: () =>
    requestData('/api/v1/goals', (raw) => GoalListResponseSchema.parse(raw)),

  listMemories: (query: string) => {
    const params = new URLSearchParams({ query });
    return requestData(`/api/v1/memories?${params.toString()}`, (raw) =>
      MemoryListResponseSchema.parse(raw)
    );
  },

  searchSessions: (query: string, limit = 10) => {
    const params = new URLSearchParams({ q: query, limit: String(limit) });
    return requestData(`/api/v1/sessions/history?${params.toString()}`, (raw) =>
      SessionHistoryListResponseSchema.parse(raw)
    );
  },

  searchKnowledge: (query: string) => {
    const params = new URLSearchParams({ q: query });
    return requestData(`/api/v1/knowledge/search?${params.toString()}`, (raw) =>
      KnowledgeSearchResponseSchema.parse(raw)
    );
  },

  listTimeEntries: (limit = 500) => {
    const params = new URLSearchParams({ limit: String(limit) });
    return requestData(`/api/v1/time-entries?${params.toString()}`, (raw) =>
      TimeEntryListResponseSchema.parse(raw)
    );
  },

  getCalendarWindow: (start?: string, end?: string) => {
    const params = new URLSearchParams();
    if (start) params.set('start', start);
    if (end) params.set('end', end);
    const suffix = params.size > 0 ? `?${params.toString()}` : '';
    return requestData(`/api/v1/calendar/window${suffix}`, (raw) =>
      CalendarWindowResponseSchema.parse(raw)
    );
  },

  getReviewMetrics: (window: { startDate?: string; endDate?: string } = {}) => {
    const params = new URLSearchParams();
    if (window.startDate) params.set('startDate', window.startDate);
    if (window.endDate) params.set('endDate', window.endDate);
    const suffix = params.size > 0 ? `?${params.toString()}` : '';
    return requestData(`/api/v1/review/metrics${suffix}`, (raw) =>
      ReviewMetricsResponseSchema.parse(raw)
    );
  },

  createIdeaTask: (input: CreateIdeaTaskInput) => {
    const body = CreateIdeaTaskInputSchema.parse(input);
    return requestData('/api/v1/tasks/idea', (raw) => TaskResponseSchema.parse(raw), {
      method: 'POST',
      body,
    });
  },
};
