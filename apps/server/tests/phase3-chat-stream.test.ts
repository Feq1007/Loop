import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { EventEmitter } from 'node:events';
import type { FastifyInstance, FastifyReply } from 'fastify';
import {
  SessionChatStreamEventSchema,
  SessionChatResponseSchema,
  SessionResponseSchema,
  TaskListResponseSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';
import { streamSessionChatTurn } from '../src/routes/session-chat-stream.js';

const env = createIsolatedTestEnv();
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;
let eventsModule: typeof import('../src/domain/events.js') | undefined;
let baseUrl = '';

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  eventsModule = await import('../src/domain/events.js');
  app = await buildApp({ logger: false });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const address = app.server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

function parseStreamEvents(text: string) {
  return text
    .replace(/\r\n/g, '\n')
    .split('\n\n')
    .filter((block) => block.trim() && !block.trim().startsWith(':'))
    .map((block) => {
      const dataLines: string[] = [];
      for (const line of block.split('\n')) {
        if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
      }
      const raw = dataLines.join('\n');
      return raw ? SessionChatStreamEventSchema.parse(JSON.parse(raw)) : null;
    })
    .filter((event): event is NonNullable<typeof event> => event !== null);
}

async function createSession(): Promise<string> {
  const res = await app!.inject({
    method: 'POST',
    url: '/api/v1/sessions',
    payload: { agentProfile: 'chat_contract_agent' },
  });
  expect(res.statusCode).toBe(200);
  return SessionResponseSchema.parse(res.json()).data.id;
}

describe('Phase 3 streaming session chat', () => {
  it('streams result, text deltas and done for a synchronous turn', async () => {
    const sessionId = await createSession();

    const response = await fetch(`${baseUrl}/api/v1/sessions/${sessionId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({ content: 'stream contract fast lane' }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');

    const events = parseStreamEvents(await response.text());
    expect(events[0]?.type).toBe('result');
    expect(events.at(-1)?.type).toBe('done');

    const resultEvent = events.find((event) => event.type === 'result');
    expect(resultEvent?.type === 'result' && resultEvent.result.mode).toBe('fast_lane');
    const assistantText =
      resultEvent?.type === 'result' ? resultEvent.result.assistantMessage?.content ?? '' : '';
    expect(assistantText.length).toBeGreaterThan(0);

    const deltas = events.filter((event) => event.type === 'delta');
    expect(deltas.length).toBeGreaterThan(0);
    expect(deltas.map((event) => (event.type === 'delta' ? event.text : '')).join('')).toBe(
      assistantText
    );
  });

  it('keeps the JSON response when SSE is not requested', async () => {
    const sessionId = await createSession();
    const res = await app!.inject({
      method: 'POST',
      url: `/api/v1/sessions/${sessionId}/messages`,
      payload: { content: 'json contract fast lane' },
    });
    expect(res.statusCode).toBe(200);
    const body = SessionChatResponseSchema.parse(res.json()).data;
    expect(body.mode).toBe('fast_lane');
    expect(body.assistantMessage?.content.length).toBeGreaterThan(0);
  });

  it('returns 400 JSON when the session does not exist for an SSE request', async () => {
    const response = await fetch(`${baseUrl}/api/v1/sessions/missing-session/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({ content: 'hello' }),
    });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error?: string };
    expect(body.error).toContain('Session not found');
  });

  it('does not auto-create an Idea when a runtime turn runs without a linked task', async () => {
    const sessionId = await createSession();
    const before = TaskListResponseSchema.parse(
      (await app!.inject({ method: 'GET', url: '/api/v1/tasks' })).json()
    ).data.length;

    const res = await app!.inject({
      method: 'POST',
      url: `/api/v1/sessions/${sessionId}/messages`,
      payload: { content: '请帮我拆解这个课题的执行步骤', forceDeep: true },
    });
    expect(res.statusCode).toBe(200);
    const body = SessionChatResponseSchema.parse(res.json()).data;
    expect(body.mode).toBe('deep_worker');
    expect(body.createdIdea ?? null).toBeNull();

    const after = TaskListResponseSchema.parse(
      (await app!.inject({ method: 'GET', url: '/api/v1/tasks' })).json()
    ).data.length;
    expect(after).toBe(before);

    // 等 Worker 派发失败的异步回写结算，避免测试结束关闭数据库后的未处理拒绝。
    await new Promise((resolve) => setTimeout(resolve, 250));
  });

  it('forwards run.delta and run.delta_reset as SSE delta events without wrapping as step', async () => {
    const sessionId = 'ses_delta_unit_test';
    const runId = 'run_delta_unit_test';
    const chunks: string[] = [];
    const raw = Object.assign(new EventEmitter(), {
      destroyed: false,
      writableEnded: false,
      writeHead: () => raw,
      write: (chunk: string) => {
        chunks.push(chunk);
        return true;
      },
      end: () => {
        raw.writableEnded = true;
        raw.emit('close');
        return raw;
      },
    });
    const fakeReply = {
      hijack: () => undefined,
      raw,
      code: (statusCode: number) => {
        throw new Error(`Unexpected HTTP error status ${statusCode}`);
      },
      send: (payload: unknown) => {
        throw new Error(`Unexpected non-SSE send: ${JSON.stringify(payload)}`);
      },
    } as unknown as FastifyReply;

    const now = new Date().toISOString();
    await streamSessionChatTurn(fakeReply, {
      sessionId,
      turn: async () => {
        // 模拟 Worker 在 result 返回前已经开始推送分片（验证缓冲 + 去重过滤）
        eventsModule!.broadcastSse('run.delta', { runId, sessionId, text: '先思考一下' });
        eventsModule!.broadcastSse('run.delta', {
          runId: 'run_other_unrelated',
          sessionId,
          text: '不应串流',
        });
        eventsModule!.broadcastSse('run.delta_reset', { runId, sessionId });
        eventsModule!.broadcastSse('run.delta', { runId, sessionId, text: '最终答案' });
        eventsModule!.broadcastSse('run.delta', { runId, sessionId, text: '内容。' });
        eventsModule!.broadcastSse('session.message', {
          sessionId,
          message: {
            id: 'msg_stream_test_final',
            sessionId,
            role: 'assistant',
            content: '最终答案内容。',
            metaJson: { runId },
            createdAt: now,
          },
        });
        return {
          mode: 'deep_worker' as const,
          sessionId,
          runId,
          userMessage: {
            id: 'msg_user_delta_test',
            sessionId,
            role: 'user' as const,
            content: '请深入分析',
            metaJson: null,
            createdAt: now,
          },
          assistantMessage: null,
        };
      },
    });

    const events = parseStreamEvents(chunks.join(''));
    expect(events.map((event) => event.type)).toEqual([
      'result',
      'delta',
      'delta_reset',
      'delta',
      'delta',
      'message',
      'done',
    ]);
    const deltaTexts = events
      .filter((event): event is Extract<typeof event, { type: 'delta' }> => event.type === 'delta')
      .map((event) => event.text);
    expect(deltaTexts).toEqual(['先思考一下', '最终答案', '内容。']);
    expect(deltaTexts.join('')).not.toContain('不应串流');
  });
});
