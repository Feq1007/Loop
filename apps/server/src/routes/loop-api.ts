import type { FastifyInstance } from 'fastify';
import {
  getLoopBootstrap,
  listTimeEntries,
  createTimeEntry,
  softDeleteTask,
  patchLoopTask,
  submitTypedTaskClosure,
  updateGoalFields,
  addGoalAction,
  fixGoalMissingCriteria,
  createScheduleAllocation,
  updateScheduleAllocation,
  deleteScheduleAllocation,
  resetUnlockedAllocations,
  autoScheduleBacklog,
  createExploreTopicRecord,
  updateExploreTopicRecord,
  postExploreTopicMessage,
  uploadExploreMaterial,
  adoptExploreTopicPlan,
  saveStudioPipeline,
  pushStudioStepToHub,
  adoptReviewSuggestion,
  handleLoopCopilotChat,
  decideLoopProposal,
  createFlashIdea,
  setFlashDismissed,
  promoteFlashIdeaToTopic,
  createDirectConfirmedMemory,
  confirmMemoriesBatch,
  createQuickTaskWithOptionalSlot,
} from '../domain/loop-workbench-service.js';
import {
  getExploreSuggestions,
  runExploreChat,
  confirmExploreIntent,
  generateExploreOptions,
  saveExploreMaterial,
} from '../domain/explore-flow-service.js';
import {
  listWorkspaceUsers,
  loginWorkspaceUser,
  getActiveWorkspaceUser,
} from '../domain/workspace-auth-service.js';

export function registerLoopRoutes(app: FastifyInstance) {
  // 0. Simple Username Login & Per-User Workspace (data/workspace/{uid})
  app.get('/api/v1/auth/users', async () => {
    return { data: listWorkspaceUsers() };
  });

  app.get('/api/v1/auth/me', async () => {
    return { data: { user: getActiveWorkspaceUser() } };
  });

  app.post('/api/v1/auth/login', async (req, reply) => {
    try {
      const body = (req.body || {}) as { username?: string };
      if (!body.username || !body.username.trim()) {
        return reply.code(400).send({ error: 'USERNAME_REQUIRED' });
      }
      const res = loginWorkspaceUser(body.username);
      return { data: res };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/auth/logout', async () => {
    return { data: { ok: true } };
  });
  // 1. Unified real-DB bootstrap for Loop formal UI
  app.get('/api/v1/loop/bootstrap', async (req) => {
    const q = req.query as { weekOffset?: string };
    const weekOffset = q.weekOffset ? Number(q.weekOffset) || 0 : 0;
    return { data: getLoopBootstrap(weekOffset) };
  });

  // 2. Time Entries (append-only focus / manual / import facts)
  app.get('/api/v1/time-entries', async (req) => {
    const q = req.query as { limit?: string };
    return { data: listTimeEntries(q.limit ? Number(q.limit) : 120) };
  });

  app.post('/api/v1/time-entries', async (req, reply) => {
    try {
      const body = req.body as any;
      return { data: createTimeEntry(body || {}) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  // 3. Flashes (01_idea记录 inbox)
  app.post('/api/v1/flashes', async (req, reply) => {
    try {
      const body = req.body as { text: string; tags?: string[]; notes?: string };
      if (!body?.text?.trim()) return reply.code(400).send({ error: 'TEXT_REQUIRED' });
      return { data: createFlashIdea(body) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/flashes/:id/dismiss', async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      const body = (req.body || {}) as { dismissed?: boolean };
      return { data: setFlashDismissed(id, body.dismissed !== false) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/flashes/:id/promote', async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      return { data: promoteFlashIdeaToTopic(id) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  // 4. Tasks extended actions (quick task, patch, delete, typed closure proof)
  app.post('/api/v1/loop/quick-task', async (req, reply) => {
    try {
      const body = req.body as any;
      if (!body?.title?.trim()) return reply.code(400).send({ error: 'TITLE_REQUIRED' });
      return { data: createQuickTaskWithOptionalSlot(body) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.patch('/api/v1/loop/tasks/:id', async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      return { data: patchLoopTask(id, (req.body || {}) as any) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.delete('/api/v1/tasks/:id', async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      return { data: softDeleteTask(id) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/tasks/:id/closure-proof', async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      const body = (req.body || {}) as {
        closureType?: 'check' | 'file' | 'link' | 'note';
        proofValue?: string;
        note?: string;
      };
      return {
        data: submitTypedTaskClosure({
          taskId: id,
          closureType: body.closureType || 'check',
          proofValue: body.proofValue || '直接勾选闭环',
          note: body.note,
        }),
      };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  // 5. Goals editing, actions, criteria fix
  app.patch('/api/v1/goals/:id', async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      return { data: updateGoalFields(id, (req.body || {}) as any) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/goals/:id/actions', async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      const body = (req.body || {}) as any;
      if (!body?.title?.trim()) return reply.code(400).send({ error: 'TITLE_REQUIRED' });
      return { data: addGoalAction({ goalId: id, ...body }) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/goals/:id/fix-criteria', async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      return { data: fixGoalMissingCriteria(id) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  // 6. Schedule allocations CRUD + auto-schedule
  app.post('/api/v1/schedule/allocations', async (req, reply) => {
    try {
      return { data: createScheduleAllocation((req.body || {}) as any) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.patch('/api/v1/schedule/allocations/:id', async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      return { data: updateScheduleAllocation(id, (req.body || {}) as any) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.delete('/api/v1/schedule/allocations/:id', async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      return { data: deleteScheduleAllocation(id) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/schedule/auto', async (req, reply) => {
    try {
      const body = (req.body || {}) as { weekOffset?: number };
      return { data: autoScheduleBacklog(Number(body.weekOffset) || 0) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/schedule/reset-unlocked', async () => ({
    data: resetUnlockedAllocations(),
  }));

  // 7. Explore & Design Topics (01 探索与设计)
  app.post('/api/v1/explore/topics', async (req, reply) => {
    try {
      return { data: createExploreTopicRecord((req.body || {}) as any) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.patch('/api/v1/explore/topics/:id', async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      return { data: updateExploreTopicRecord(id, (req.body || {}) as any) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/explore/topics/:id/messages', async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      return { data: await postExploreTopicMessage(id, (req.body || {}) as any) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/explore/topics/:id/materials', async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      return { data: uploadExploreMaterial(id, (req.body || {}) as any) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/explore/topics/:id/adopt', async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      return { data: adoptExploreTopicPlan(id, (req.body || {}) as any) };
    } catch (err) {
      const msg = (err as Error).message;
      const code = msg.startsWith('INTENT_NOT_CONFIRMED') || msg.startsWith('PLAN_STALE') ? 409 : 400;
      return reply.code(code).send({ error: msg });
    }
  });

  // 8. Studios (专业工坊)
  app.put('/api/v1/studios/:studioId', async (req, reply) => {
    try {
      const { studioId } = req.params as { studioId: string };
      return { data: saveStudioPipeline(studioId, (req.body || {}) as any) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/studios/:studioId/push-task', async (req, reply) => {
    try {
      const { studioId } = req.params as { studioId: string };
      return { data: pushStudioStepToHub({ studioId, ...((req.body || {}) as any) }) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  // 9. Review suggestions adoption
  app.post('/api/v1/review/suggestions/:id/adopt', async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      return { data: adoptReviewSuggestion(id) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  // 10. Memories direct create & batch confirm
  app.post('/api/v1/memories/direct', async (req, reply) => {
    try {
      const body = req.body as { kind: 'pref' | 'decision' | 'lesson' | 'fact'; text: string; source?: string };
      if (!body?.text?.trim()) return reply.code(400).send({ error: 'TEXT_REQUIRED' });
      return { data: createDirectConfirmedMemory(body) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/memories/confirm-batch', async (req) => {
    const body = (req.body || {}) as { ids?: string[] };
    return { data: confirmMemoriesBatch(Array.isArray(body.ids) ? body.ids : []) };
  });

  // 11. Copilot chat & proposal decision
  app.post('/api/v1/copilot/chat', async (req, reply) => {
    try {
      const body = (req.body || {}) as { text: string; route?: string; space?: string };
      if (!body?.text?.trim()) return reply.code(400).send({ error: 'TEXT_REQUIRED' });
      return { data: handleLoopCopilotChat(body) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/copilot/proposals/:id/decide', async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      const body = (req.body || {}) as { action?: 'approve' | 'reject'; note?: string };
      return { data: decideLoopProposal(id, body.action === 'reject' ? 'reject' : 'approve', body.note) };
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  /* ===== 12. 探索与设计主流程（真实会话 + SSE 流式 + 工具 + 意图 + 方案 + 素材） ===== */

  app.get('/api/v1/explore/suggestions', async () => getExploreSuggestions());

  app.post('/api/v1/explore/topics/:id/chat/stream', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = (req.body || {}) as { content?: string };
    const content = (body.content || '').trim();
    const origin = String(req.headers.origin || '*');
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
      'X-Accel-Buffering': 'no',
    });
    const write = (event: string, data: Record<string, unknown>) => {
      if (reply.raw.writableEnded) return;
      reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    if (!content) {
      write('error', { message: 'TEXT_REQUIRED' });
      reply.raw.end();
      return reply;
    }
    const heartbeat = setInterval(() => {
      if (!reply.raw.writableEnded) reply.raw.write(': ping\n\n');
    }, 15000);
    req.raw.on('close', () => clearInterval(heartbeat));
    try {
      for await (const ev of runExploreChat(id, content)) write(ev.event, ev.data);
    } catch (err) {
      write('error', { message: (err as Error).message });
    } finally {
      clearInterval(heartbeat);
      if (!reply.raw.writableEnded) reply.raw.end();
    }
    return reply;
  });

  app.post('/api/v1/explore/topics/:id/intent/confirm', async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      return confirmExploreIntent(id, (req.body || {}) as any);
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/explore/topics/:id/options/generate', async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      const body = (req.body || {}) as { requirements?: string };
      return generateExploreOptions(id, body.requirements || '');
    } catch (err) {
      const msg = (err as Error).message;
      return reply.code(msg.startsWith('INTENT_NOT_CONFIRMED') ? 409 : 400).send({ error: msg });
    }
  });

  app.post('/api/v1/explore/topics/:id/materials/save', async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      const body = (req.body || {}) as { title: string; content?: string; url?: string };
      if (!body?.title?.trim()) return reply.code(400).send({ error: 'TITLE_REQUIRED' });
      return saveExploreMaterial(id, body);
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });
}
