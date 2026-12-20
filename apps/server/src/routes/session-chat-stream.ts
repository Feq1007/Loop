import type { FastifyReply } from 'fastify';
import {
  SessionChatResultSchema,
  type SessionChatResult,
  type SessionChatStreamEvent,
} from '@workplatform/shared';
import { sseBus } from '../domain/events.js';

interface BusEvent {
  id: string;
  type: string;
  timestamp: string;
  data: Record<string, unknown>;
}

const STREAM_TIMEOUT_MS = 120_000;
const CHUNK_CHARS = 16;
const CHUNK_DELAY_MS = 12;

export function wantsEventStream(accept: string | string[] | undefined): boolean {
  const value = Array.isArray(accept) ? accept.join(',') : accept || '';
  return value.toLowerCase().includes('text/event-stream');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function chunkText(text: string): string[] {
  const characters = Array.from(text);
  const chunks: string[] = [];
  for (let index = 0; index < characters.length; index += CHUNK_CHARS) {
    chunks.push(characters.slice(index, index + CHUNK_CHARS).join(''));
  }
  return chunks;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 会话消息的 SSE 传输层：
 * - 同步模式（fast_lane / parse_task / parse_task_status）：先发 result，再按分片发 delta，最后 done；
 * - Runtime 模式（deep_worker，无同步 assistantMessage）：发 result 后转发 run.* 步骤事件，
 *   直到统一 Runtime 通过 MCP 写回的 assistant 消息（session.message）到达或运行失败/超时。
 * 监听在调用 turn 之前注册并缓冲，避免错过同步 worker 的早期事件。
 */
export async function streamSessionChatTurn(
  reply: FastifyReply,
  options: { sessionId: string; turn: () => Promise<unknown> }
): Promise<void> {
  const { sessionId, turn } = options;
  let deliver: ((event: BusEvent) => void) | null = null;
  const buffered: BusEvent[] = [];
  const listener = (event: BusEvent) => {
    if (deliver) deliver(event);
    else buffered.push(event);
  };
  sseBus.on('event', listener);

  let result: SessionChatResult;
  try {
    result = SessionChatResultSchema.parse(await turn());
  } catch (error) {
    sseBus.off('event', listener);
    reply.code(400).send({ error: (error as Error).message });
    return;
  }

  reply.hijack();
  const raw = reply.raw;
  raw.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  let finished = false;
  let heartbeat: NodeJS.Timeout | undefined;
  let timeout: NodeJS.Timeout | undefined;

  const finish = () => {
    if (finished) return;
    finished = true;
    if (heartbeat) clearInterval(heartbeat);
    if (timeout) clearTimeout(timeout);
    sseBus.off('event', listener);
    if (!raw.destroyed && !raw.writableEnded) raw.end();
  };

  const send = (event: SessionChatStreamEvent) => {
    if (finished || raw.destroyed || raw.writableEnded) return;
    raw.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  };

  heartbeat = setInterval(() => {
    if (!raw.destroyed && !raw.writableEnded) raw.write(': ping\n\n');
  }, 15_000);
  raw.on('close', finish);

  send({ type: 'result', result });

  const assistantMessage = result.assistantMessage;
  if (assistantMessage) {
    for (const chunk of chunkText(assistantMessage.content)) {
      send({ type: 'delta', text: chunk });
      await sleep(CHUNK_DELAY_MS);
    }
    send({ type: 'done' });
    finish();
    return;
  }

  // Runtime 模式：等待统一 Runtime 把 assistant 消息写回会话。
  const runId = result.runId;
  const isRelevant = (event: BusEvent): boolean => {
    const data = event.data;
    if (data.sessionId === sessionId) return true;
    if (runId && data.runId === runId) return true;
    if (isRecord(data.run)) {
      if (runId && data.run.id === runId) return true;
      if (data.run.sessionId === sessionId) return true;
    }
    if (isRecord(data.message) && data.message.sessionId === sessionId) return true;
    return false;
  };

  const handleEvent = (event: BusEvent) => {
    if (finished || !isRelevant(event)) return;
    if (!event.type.startsWith('run.') && event.type !== 'session.message') return;

    if (event.type === 'session.message') {
      const message = event.data.message as
        | { role?: string; sessionId?: string; metaJson?: Record<string, unknown> | null; content?: string }
        | undefined;
      if (!message || message.role !== 'assistant') return;
      const messageRunId =
        message.metaJson && typeof message.metaJson.runId === 'string'
          ? message.metaJson.runId
          : null;
      if (runId && messageRunId && messageRunId !== runId) return;
      send({ type: 'message', message: event.data.message as SessionChatResult['userMessage'] });
      send({ type: 'done' });
      finish();
      return;
    }

    if (event.type === 'run.delta' || event.type === 'run.delta_reset') {
      const eventRunId = typeof event.data.runId === 'string' ? event.data.runId : null;
      if (runId && eventRunId && eventRunId !== runId) return;
      if (event.type === 'run.delta') {
        const text = typeof event.data.text === 'string' ? event.data.text : '';
        if (text) send({ type: 'delta', text });
      } else {
        send({ type: 'delta_reset' });
      }
      return;
    }

    send({ type: 'step', event: event.data });
    const run = isRecord(event.data.run) ? event.data.run : null;
    if (runId && run && typeof run.id === 'string' && run.id !== runId) return;
    const status = run && typeof run.status === 'string' ? run.status : null;
    if (status === 'failed' || status === 'canceled') {
      const errorMessage = typeof run?.errorMessage === 'string' ? run.errorMessage : '';
      send({ type: 'error', error: errorMessage || `RUN_${status.toUpperCase()}` });
      send({ type: 'done' });
      finish();
    } else if (status === 'completed') {
      send({ type: 'done' });
      finish();
    }
  };

  timeout = setTimeout(() => {
    send({ type: 'error', error: 'RUNTIME_TIMEOUT' });
    send({ type: 'done' });
    finish();
  }, STREAM_TIMEOUT_MS);

  deliver = handleEvent;
  for (const event of buffered.splice(0)) handleEvent(event);
  if (finished) return;
}
