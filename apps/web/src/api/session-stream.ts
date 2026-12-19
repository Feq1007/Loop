import {
  SendMessageInputSchema,
  SessionChatStreamEventSchema,
  type SendMessageInput,
  type SessionChatStreamEvent,
} from '@workplatform/shared';
import { useUiStore } from '../stores/ui-store';
import { ApiClientError, createIdempotencyKey } from './client';
import { parseSseFrames } from './sse-bridge';

export interface SessionStreamHandlers {
  onEvent: (event: SessionChatStreamEvent) => void;
  onFinish?: () => void;
}

function errorFromPayload(text: string, status: number): ApiClientError {
  let message = `HTTP ${status}`;
  try {
    const parsed = JSON.parse(text) as { error?: unknown };
    if (typeof parsed.error === 'string' && parsed.error) message = parsed.error;
  } catch {
    if (text) message = text.slice(0, 180);
  }
  return new ApiClientError(message, status, message);
}

/**
 * 以 SSE 方式发送会话消息：POST /api/v1/sessions/:id/messages（Accept: text/event-stream）。
 * 鉴权走 Authorization: Bearer；流事件经 shared 的 SessionChatStreamEventSchema 校验。
 */
export async function streamSessionMessage(
  sessionId: string,
  input: SendMessageInput,
  handlers: SessionStreamHandlers,
  signal?: AbortSignal
): Promise<void> {
  const body = SendMessageInputSchema.parse(input);
  const token = useUiStore.getState().authToken;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
    'Idempotency-Key': createIdempotencyKey('chat'),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`/api/v1/sessions/${encodeURIComponent(sessionId)}/messages`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      cache: 'no-store',
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiClientError(
      `会话消息发送失败：${error instanceof Error ? error.message : String(error)}`,
      0,
      'NETWORK_ERROR'
    );
  }

  if (!response.ok) {
    throw errorFromPayload(await response.text(), response.status);
  }
  if (!response.body) {
    throw new ApiClientError('会话流没有可读响应体', response.status, 'EMPTY_STREAM');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const { frames, rest } = parseSseFrames(buffer);
      buffer = rest;
      for (const frame of frames) {
        if (!frame.data) continue;
        let parsed: unknown;
        try {
          parsed = JSON.parse(frame.data) as unknown;
        } catch {
          continue;
        }
        const event = SessionChatStreamEventSchema.safeParse(parsed);
        if (event.success) handlers.onEvent(event.data);
      }
    }
  } finally {
    reader.releaseLock();
    handlers.onFinish?.();
  }
}
