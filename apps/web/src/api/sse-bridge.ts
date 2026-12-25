import type { QueryClient } from '@tanstack/react-query';
import { useUiStore } from '../stores/ui-store';

export interface SseFrame {
  event: string;
  data: string;
  id?: string;
}

export function buildSseUrl(): string {
  return '/api/v1/events/stream';
}

/**
 * SSE 鉴权走 Authorization 头；不允许把 token 放进 URL。
 * EventSource 不能设置请求头，因此使用 fetch + ReadableStream。
 */
export function buildSseHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'text/event-stream' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export function parseSseFrames(input: string): { frames: SseFrame[]; rest: string } {
  const normalized = input.replace(/\r\n/g, '\n');
  const blocks = normalized.split('\n\n');
  const rest = blocks.pop() ?? '';
  const frames: SseFrame[] = [];

  for (const block of blocks) {
    if (!block.trim()) continue;
    let event = 'message';
    let id: string | undefined;
    const dataLines: string[] = [];

    for (const line of block.split('\n')) {
      if (!line || line.startsWith(':')) continue;
      const separator = line.indexOf(':');
      const field = separator === -1 ? line : line.slice(0, separator);
      let value = separator === -1 ? '' : line.slice(separator + 1);
      if (value.startsWith(' ')) value = value.slice(1);

      if (field === 'event') event = value;
      else if (field === 'data') dataLines.push(value);
      else if (field === 'id') id = value;
    }

    if (dataLines.length > 0) {
      frames.push({ event, data: dataLines.join('\n'), id });
    }
  }

  return { frames, rest };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

function addKey(keys: string[][], key: string[]): void {
  if (!keys.some((existing) => existing.join('\u0000') === key.join('\u0000'))) keys.push(key);
}

export function invalidationKeysForEvent(
  eventType: string,
  payload: Record<string, unknown>
): string[][] {
  if (eventType === 'run.delta' || eventType === 'run.delta_reset') return [];
  const keys: string[][] = [];
  const add = (key: string[]) => addKey(keys, key);
  const task = isRecord(payload.task) ? payload.task : null;
  const promoted = isRecord(payload.promotedTask) ? payload.promotedTask : null;
  const job = isRecord(payload.job) ? payload.job : null;
  const sessionId = stringValue(payload.sessionId) ?? stringValue(job?.sessionId);
  const taskId =
    stringValue(payload.taskId) ??
    stringValue(task?.id) ??
    stringValue(promoted?.id) ??
    stringValue(payload.ideaTaskId);
  const run = isRecord(payload.run) ? payload.run : null;
  const runId = stringValue(payload.runId) ?? stringValue(run?.id);

  if (
    eventType.startsWith('task.') ||
    eventType.startsWith('goal.') ||
    eventType.startsWith('schedule.') ||
    eventType.startsWith('memory.') ||
    eventType.startsWith('session.') ||
    eventType.startsWith('parse_job.') ||
    eventType.startsWith('content.parse_') ||
    eventType.startsWith('plugin.') ||
    eventType === 'plugins.refreshed' ||
    eventType === 'job.updated'
  ) {
    add(['global-search']);
  }

  if (eventType === 'task.created' || eventType === 'task.updated' || eventType === 'task.promoted' || eventType === 'task.completed' || eventType === 'task.deleted') {
    add(['tasks']);
    add(['calendar']);
    add(['review-metrics']);
    add(['goals']);
    add(['spoke-workspace']);
    if (taskId) add(['task', taskId]);
  } else if (eventType === 'artifact.registered' || eventType === 'evidence.added') {
    add(['tasks']);
    add(['spoke-workspace']);
    if (taskId) add(['task', taskId]);
  } else if (eventType === 'time_entry.created') {
    add(['time-entries']);
    add(['tasks']);
    add(['review-metrics']);
    if (taskId) add(['task', taskId]);
  } else if (eventType === 'goal.created' || eventType === 'goal.updated') {
    add(['goals']);
  } else if (eventType === 'plan.committed' || eventType.startsWith('schedule.')) {
    add(['plans']);
    add(['calendar']);
    add(['tasks']);
    add(['review-metrics']);
    add(['spoke-workspace']);
  } else if (eventType.startsWith('memory.')) {
    add(['memories']);
    add(['review-metrics']);
  } else if (eventType === 'proposal.created' || eventType === 'proposal.executed' || eventType === 'proposal.rejected') {
    add(['proposals']);
  } else if (eventType === 'approval.created' || eventType === 'approval.approved' || eventType === 'approval.rejected') {
    add(['proposals']);
    add(['approvals']);
  } else if (eventType === 'sentinel.alert') {
    add(['sentinel-alerts']);
  } else if (
    eventType === 'plugins.refreshed' ||
    eventType === 'plugin.record_created' ||
    eventType === 'plugin.pipeline_updated'
  ) {
    add(['plugins']);
    add(['plugin-records']);
    add(['spoke-workspace']);
    add(['knowledge-overview']);
    add(['tasks']);
    add(['goals']);
    add(['calendar']);
    add(['review-metrics']);
    if (taskId) add(['task', taskId]);
  } else if (eventType === 'runtime.registry_updated' || eventType.startsWith('runtime.')) {
    add(['runtime-overview']);
  } else if (
    eventType.startsWith('run.') ||
    eventType.startsWith('orchestrator.') ||
    eventType.startsWith('workflow.') ||
    eventType.startsWith('tool.')
  ) {
    add(['runtime-overview']);
    add(['runtime-runs']);
    add(['proposals']);
    if (runId) add(['runtime-run', runId]);
  } else if (
    eventType.startsWith('session.') ||
    eventType.startsWith('parse_job.') ||
    eventType.startsWith('content.parse_') ||
    eventType === 'job.updated'
  ) {
    add(['sessions']);
    add(['session-history']);
    add(['jobs']);
    add(['parse-jobs']);
    add(['tasks']);
    if (sessionId) {
      add(['session', sessionId]);
      if (eventType.startsWith('parse_job.') || eventType.startsWith('content.parse_')) {
        add(['session-space', sessionId]);
      }
    }
    if (taskId) add(['task', taskId]);
  }

  return keys;
}

function pushEventToast(eventType: string, payload: Record<string, unknown>): void {
  const store = useUiStore.getState();
  if (eventType === 'proposal.created') {
    const proposal = isRecord(payload.proposal) ? payload.proposal : null;
    if (!proposal || proposal.operation === 'schedule.plan') return;
    const rationale = typeof proposal.rationale === 'string' ? proposal.rationale : '';
    store.pushToast({
      title: '新的待决策提案',
      body: rationale ? rationale.slice(0, 88) : '请打开通知中心查看',
      tone: 'warn',
      actionLabel: '查看',
      onAction: () => store.navigateHub('today'),
    });
    return;
  }
  if (eventType === 'content.parse_ready') {
    const parsedTitle =
      typeof payload.parsedTitle === 'string' && payload.parsedTitle.trim()
        ? payload.parsedTitle.trim()
        : '';
    store.pushToast({
      title: parsedTitle ? `解析完成：${parsedTitle}` : '内容解析完成',
      body: '解析完成 · 正在结合对话上下文补充探讨',
      tone: 'ok',
    });
    return;
  }
  if (eventType === 'content.parse_failed') {
    const message =
      typeof payload.errorMessage === 'string' && payload.errorMessage
        ? payload.errorMessage
        : typeof payload.errorCode === 'string'
          ? payload.errorCode
          : '请打开会话查看失败原因';
    store.pushToast({
      title: '内容解析失败',
      body: message,
      tone: 'err',
    });
  }
}

function handleFrame(frame: SseFrame, queryClient: QueryClient): void {
  if (frame.event === 'connected') {
    useUiStore.getState().setSseConnected(true);
    return;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(frame.data) as unknown;
  } catch {
    return;
  }

  const payload =
    isRecord(parsed) && isRecord(parsed.data)
      ? parsed.data
      : isRecord(parsed)
        ? parsed
        : {};
  const eventType =
    frame.event !== 'message'
      ? frame.event
      : isRecord(parsed) && typeof parsed.type === 'string'
        ? parsed.type
        : frame.event;

  if (eventType === 'connected') {
    useUiStore.getState().setSseConnected(true);
    return;
  }

  if (eventType === 'run.delta' || eventType === 'run.delta_reset') {
    const store = useUiStore.getState();
    const sessionId = stringValue(payload.sessionId);
    const runId = stringValue(payload.runId);
    if (!sessionId) return;
    if (eventType === 'run.delta') {
      const text = typeof payload.text === 'string' ? payload.text : '';
      if (text && runId) store.appendLiveSessionDelta(sessionId, runId, text);
    } else {
      store.resetLiveSessionDelta(sessionId, runId);
    }
    return;
  }

  if (eventType === 'session.message') {
    const message = isRecord(payload.message) ? payload.message : null;
    if (message && message.role === 'assistant') {
      const sessionId = stringValue(payload.sessionId) ?? stringValue(message.sessionId);
      const meta = isRecord(message.metaJson) ? message.metaJson : null;
      const runId = stringValue(meta?.runId);
      if (sessionId) useUiStore.getState().clearLiveSessionDelta(sessionId, runId);
    }
  } else if (eventType.startsWith('run.')) {
    const run = isRecord(payload.run) ? payload.run : null;
    const status = stringValue(run?.status) ?? stringValue(payload.status);
    if (status === 'completed' || status === 'failed' || status === 'canceled') {
      const sessionId = stringValue(payload.sessionId) ?? stringValue(run?.sessionId);
      const runId = stringValue(payload.runId) ?? stringValue(run?.id);
      if (sessionId) useUiStore.getState().clearLiveSessionDelta(sessionId, runId);
    }
  }

  for (const queryKey of invalidationKeysForEvent(eventType, payload)) {
    void queryClient.invalidateQueries({ queryKey });
  }
  pushEventToast(eventType, payload);
}

let lastUnauthorizedToken: string | null = null;

/**
 * 全局唯一 SSE 桥接：fetch 流 + Authorization 头，断线指数退避重连。
 * 返回清理函数，组件卸载或 token 变化时应调用。
 */
export function startSseBridge(queryClient: QueryClient): () => void {
  let stopped = false;
  let controller: AbortController | null = null;
  let retryDelay = 1000;

  const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

  const run = async (): Promise<void> => {
    while (!stopped) {
      const token = useUiStore.getState().authToken;
      controller = new AbortController();
      try {
        const response = await fetch(buildSseUrl(), {
          method: 'GET',
          headers: buildSseHeaders(token),
          cache: 'no-store',
          signal: controller.signal,
        });

        if (response.status === 401 || response.status === 403) {
          useUiStore.getState().setSseConnected(false);
          if (lastUnauthorizedToken !== token) {
            lastUnauthorizedToken = token;
            useUiStore.getState().pushToast({
              title: '实时连接鉴权失败',
              body: '请检查远程访问令牌，或刷新页面后重试。',
              tone: 'err',
            });
          }
          return;
        }

        if (!response.ok || !response.body) {
          throw new Error(`SSE HTTP ${response.status}`);
        }

        lastUnauthorizedToken = null;
        retryDelay = 1000;
        useUiStore.getState().setSseConnected(true);
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!stopped) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const { frames, rest } = parseSseFrames(buffer);
          buffer = rest;
          for (const frame of frames) handleFrame(frame, queryClient);
        }

        if (!stopped) throw new Error('SSE stream ended');
      } catch (error) {
        if (stopped || (error instanceof DOMException && error.name === 'AbortError')) return;
        useUiStore.getState().setSseConnected(false);
        await wait(retryDelay);
        retryDelay = Math.min(retryDelay * 2, 15_000);
      }
    }
  };

  void run();

  return () => {
    stopped = true;
    controller?.abort();
    useUiStore.getState().setSseConnected(false);
  };
}
