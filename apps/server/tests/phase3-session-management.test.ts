import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  DeleteSessionResponseSchema,
  SessionHistoryListResponseSchema,
  SessionResponseSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;
let schemaModule: typeof import('../src/db/schema.js') | undefined;

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  schemaModule = await import('../src/db/schema.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('Slice 1: session topic management (pin / rename / group / archive / delete)', () => {
  it('supports creating titled/grouped topics, pinning to top, archiving, and restoring', async () => {
    const resA = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: { agentProfile: 'explore', title: '课题 A', topicGroup: '产品研究' },
    });
    expect(resA.statusCode).toBe(200);
    const sesA = SessionResponseSchema.parse(resA.json()).data;
    expect(sesA.title).toBe('课题 A');
    expect(sesA.topicGroup).toBe('产品研究');
    expect(sesA.pinned).toBe(false);

    // Ensure distinct updatedAt
    await new Promise((resolve) => setTimeout(resolve, 15));

    const resB = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: { agentProfile: 'explore', title: '课题 B' },
    });
    expect(resB.statusCode).toBe(200);
    const sesB = SessionResponseSchema.parse(resB.json()).data;

    // Pin A so it sorts ahead of newer B
    const pinRes = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/sessions/${sesA.id}`,
      payload: { pinned: true, title: '课题 A（已置顶）', topicGroup: '核心专题' },
    });
    expect(pinRes.statusCode).toBe(200);
    const updatedA = SessionResponseSchema.parse(pinRes.json()).data;
    expect(updatedA.pinned).toBe(true);
    expect(updatedA.title).toBe('课题 A（已置顶）');
    expect(updatedA.topicGroup).toBe('核心专题');

    const histRes = await app!.inject({ method: 'GET', url: '/api/v1/sessions/history' });
    expect(histRes.statusCode).toBe(200);
    const history = SessionHistoryListResponseSchema.parse(histRes.json()).data;
    expect(history[0].id).toBe(sesA.id);

    // Filter by group keyword
    const searchRes = await app!.inject({
      method: 'GET',
      url: '/api/v1/sessions/history?q=' + encodeURIComponent('核心专题'),
    });
    expect(searchRes.statusCode).toBe(200);
    const filtered = SessionHistoryListResponseSchema.parse(searchRes.json()).data;
    expect(filtered.map((item) => item.id)).toEqual([sesA.id]);

    // Archive B, clear A group
    const archRes = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/sessions/${sesB.id}`,
      payload: { status: 'archived' },
    });
    expect(archRes.statusCode).toBe(200);
    expect(SessionResponseSchema.parse(archRes.json()).data.status).toBe('archived');

    const clearGroupRes = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/sessions/${sesA.id}`,
      payload: { topicGroup: '' },
    });
    expect(clearGroupRes.statusCode).toBe(200);
    expect(SessionResponseSchema.parse(clearGroupRes.json()).data.topicGroup).toBeNull();

    // Restore B
    const restoreRes = await app!.inject({
      method: 'PATCH',
      url: `/api/v1/sessions/${sesB.id}`,
      payload: { status: 'active' },
    });
    expect(restoreRes.statusCode).toBe(200);
    expect(SessionResponseSchema.parse(restoreRes.json()).data.status).toBe('active');
  });

  it('permanently deletes a session and its messages, and returns 404 for missing sessions', async () => {
    const createRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: { agentProfile: 'explore', title: '待永久删除课题' },
    });
    const ses = SessionResponseSchema.parse(createRes.json()).data;

    // Insert a message row directly to verify cascade deletion
    dbModule!.db
      .insert(schemaModule!.aiMessages)
      .values({
        id: 'msg_del_test_1',
        sessionId: ses.id,
        role: 'user',
        content: '随课题一并删除的消息',
        metaJson: null,
        createdAt: new Date().toISOString(),
      })
      .run();

    const delRes = await app!.inject({
      method: 'DELETE',
      url: `/api/v1/sessions/${ses.id}`,
    });
    expect(delRes.statusCode).toBe(200);
    const delParsed = DeleteSessionResponseSchema.parse(delRes.json()).data;
    expect(delParsed).toEqual({ deleted: true, sessionId: ses.id });

    const getRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/sessions/${ses.id}`,
    });
    expect(getRes.statusCode).toBe(404);

    const remainingMsgs = dbModule!.sqlite
      .prepare('SELECT COUNT(*) AS c FROM ai_messages WHERE session_id = ?')
      .get(ses.id) as { c: number };
    expect(remainingMsgs.c).toBe(0);

    const missingPatch = await app!.inject({
      method: 'PATCH',
      url: '/api/v1/sessions/ses_missing_999',
      payload: { pinned: true },
    });
    expect(missingPatch.statusCode).toBe(404);

    const missingDelete = await app!.inject({
      method: 'DELETE',
      url: '/api/v1/sessions/ses_missing_999',
    });
    expect(missingDelete.statusCode).toBe(404);
  });
});
