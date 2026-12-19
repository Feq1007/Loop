import { describe, expect, it } from 'vitest';
import { SessionChatStreamEventSchema } from '@workplatform/shared';
import { parseSseFrames } from '../src/api/sse-bridge';

const resultEvent = {
  type: 'result',
  result: {
    mode: 'deep_worker',
    sessionId: 'ses_1',
    taskId: null,
    createdIdea: null,
    userMessage: {
      id: 'msg_1',
      sessionId: 'ses_1',
      role: 'user',
      content: 'hello',
      metaJson: null,
      createdAt: '2026-12-19T00:00:00.000Z',
    },
    assistantMessage: null,
    runId: 'run_1',
  },
};

const streamText = [
  `event: result\ndata: ${JSON.stringify(resultEvent)}`,
  'event: delta\ndata: {"type":"delta","text":"你好"}',
  'event: message\ndata: {"type":"message","message":{"id":"msg_2","sessionId":"ses_1","role":"assistant","content":"你好，这是统一 Runtime 的回复。","metaJson":{"runId":"run_1"},"createdAt":"2026-12-19T00:00:01.000Z"}}',
  'event: done\ndata: {"type":"done"}',
  '',
].join('\n\n');

describe('session chat SSE stream contract', () => {
  it('parses result/delta/message/done frames through the shared schema', () => {
    const { frames, rest } = parseSseFrames(streamText);
    expect(rest).toBe('');
    const events = frames.map((frame) => SessionChatStreamEventSchema.parse(JSON.parse(frame.data)));
    expect(events.map((event) => event.type)).toEqual(['result', 'delta', 'message', 'done']);

    const result = events[0];
    expect(result.type === 'result' && result.result.mode).toBe('deep_worker');
    const delta = events[1];
    expect(delta.type === 'delta' && delta.text).toBe('你好');
    const message = events[2];
    expect(message.type === 'message' && message.message.role).toBe('assistant');
  });

  it('rejects an unknown stream event type', () => {
    expect(SessionChatStreamEventSchema.safeParse({ type: 'delta' }).success).toBe(false);
    expect(SessionChatStreamEventSchema.safeParse({ type: 'nope' }).success).toBe(false);
    expect(SessionChatStreamEventSchema.safeParse({ type: 'done' }).success).toBe(true);
  });
});
