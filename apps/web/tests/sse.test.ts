import { describe, expect, it } from 'vitest';
import {
  buildSseHeaders,
  buildSseUrl,
  invalidationKeysForEvent,
  parseSseFrames,
} from '../src/api/sse-bridge';

describe('SSE bridge protocol', () => {
  it('keeps authentication in request headers rather than the URL', () => {
    expect(buildSseUrl()).toBe('/api/v1/events/stream');
    expect(buildSseUrl()).not.toContain('token=');
    expect(buildSseHeaders('secret')).toEqual({
      Accept: 'text/event-stream',
      Authorization: 'Bearer secret',
    });
    expect(buildSseHeaders()).toEqual({ Accept: 'text/event-stream' });
  });

  it('parses event/data/id frames and ignores keepalive comments', () => {
    const input =
      ': ping\n\nid: evt-1\nevent: proposal.created\ndata: {"type":"proposal.created","data":{"proposal":{"id":"p1"}}}\n\n';
    const parsed = parseSseFrames(input);
    expect(parsed.rest).toBe('');
    expect(parsed.frames).toHaveLength(1);
    expect(parsed.frames[0]).toMatchObject({
      event: 'proposal.created',
      id: 'evt-1',
    });
    expect(JSON.parse(parsed.frames[0].data)).toMatchObject({
      type: 'proposal.created',
    });
  });

  it('joins multiline data and retains partial chunks', () => {
    const first = parseSseFrames('event: task.updated\ndata: {"type":"task.updated",\n');
    expect(first.frames).toHaveLength(0);
    expect(first.rest.length).toBeGreaterThan(0);

    const complete = parseSseFrames(
      `${first.rest}data: "data":{"task":{"id":"t1"}}}\n\nevent: done\ndata: ok\n\n`
    );
    expect(complete.frames).toHaveLength(2);
    expect(complete.frames[0].event).toBe('task.updated');
    expect(JSON.parse(complete.frames[0].data)).toEqual({
      type: 'task.updated',
      data: { task: { id: 't1' } },
    });
    expect(complete.frames[1].event).toBe('done');
    expect(complete.frames[1].data).toBe('ok');
  });

  it('handles CRLF frames across chunk boundaries', () => {
    const parsed = parseSseFrames(
      ': ping\r\n\r\nevent: connected\r\ndata: {"ok":true}\r\n\r\n'
    );
    expect(parsed.frames).toEqual([
      { event: 'connected', data: '{"ok":true}', id: undefined },
    ]);
  });
});

describe('SSE cache invalidation map', () => {
  it('maps proposal and task events to minimal query-key prefixes', () => {
    const proposalKeys = invalidationKeysForEvent('proposal.created', {
      proposal: { id: 'p1', operation: 'task.create' },
    });
    expect(proposalKeys).toContainEqual(['proposals']);

    const taskKeys = invalidationKeysForEvent('task.updated', {
      task: { id: 't1' },
    });
    expect(taskKeys).toContainEqual(['tasks']);
    expect(taskKeys).toContainEqual(['task', 't1']);
    expect(taskKeys).toContainEqual(['global-search']);
  });

  it('maps session and parse events to session-scoped queries', () => {
    const keys = invalidationKeysForEvent('session.message', { sessionId: 's1' });
    expect(keys).toContainEqual(['sessions']);
    expect(keys).toContainEqual(['session', 's1']);
    expect(keys).toContainEqual(['session-history']);

    const parseKeys = invalidationKeysForEvent('content.parse_failed', {
      jobId: 'j1',
      sessionId: 's1',
    });
    expect(parseKeys).toContainEqual(['parse-jobs']);
    expect(parseKeys).toContainEqual(['jobs']);
  });

  it('does not invent query keys for unrelated events', () => {
    expect(invalidationKeysForEvent('unknown.event', {})).toEqual([]);
  });

  it('skips cache invalidation for high-frequency run delta events', () => {
    expect(
      invalidationKeysForEvent('run.delta', { runId: 'r1', sessionId: 's1', text: 'chunk' })
    ).toEqual([]);
    expect(
      invalidationKeysForEvent('run.delta_reset', { runId: 'r1', sessionId: 's1' })
    ).toEqual([]);
  });
});
