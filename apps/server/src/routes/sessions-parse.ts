import type { FastifyInstance } from 'fastify';
import {
  AdoptExploreOptionInputSchema,
  AdoptExploreOptionResponseSchema,
  ConfirmIdeaInputSchema,
  ConfirmIdeaResponseSchema,
  CreateParseJobInputSchema,
  CreateSessionInputSchema,
  DeleteParseJobResponseSchema,
  DeleteSessionResponseSchema,
  ExploreStateResponseSchema,
  JobListResponseSchema,
  JobResponseSchema,
  ParseJobCreateResponseSchema,
  ParseJobDetailResponseSchema,
  ParseJobListResponseSchema,
  PatchExploreStateInputSchema,
  PromoteSessionInputSchema,
  RetryParseJobInputSchema,
  SendMessageInputSchema,
  SessionAttachmentResponseSchema,
  SessionChatResponseSchema,
  SessionDetailResponseSchema,
  SessionExportResponseSchema,
  SessionHistoryListResponseSchema,
  SessionListResponseSchema,
  SessionPromoteResponseSchema,
  SessionResponseSchema,
  SessionSpaceResponseSchema,
  SynthesizeExploreInputSchema,
  UpdateSessionInputSchema,
  UploadSessionAttachmentInputSchema,
  WorkPlatformError,
} from '@workplatform/shared';
import {
  adoptExploreOption,
  patchExploreState,
  synthesizeExploreWorkspace,
} from '../domain/explore-state-service.js';
import { getJob, listJobs } from '../domain/job-service.js';
import {
  createParseJobsFromRequest,
  deleteParseJob,
  getParseJob,
  listParseJobs,
  parseJobSummary,
  retryParseJob,
} from '../domain/parse-job-service.js';
import {
  confirmIdeaFromSession,
  createSession,
  deleteSessionPermanently,
  getSessionDetail,
  getSessionSpaceInfo,
  handleUserChatTurn,
  listSessions,
  promoteSessionToCategory,
  querySessionHistory,
  readSessionSpaceFile,
  updateSession,
  uploadSessionAttachment,
} from '../domain/session-service.js';
import { buildSessionExport } from '../domain/session-export-service.js';
import { streamSessionChatTurn, wantsEventStream } from './session-chat-stream.js';

export function registerSessionParseRoutes(app: FastifyInstance) {
  // --- 弹性会话 API ---
  app.get('/api/v1/sessions', async () => SessionListResponseSchema.parse({ data: listSessions(20) }));

  app.get('/api/v1/sessions/history', async (req) => {
    const q = req.query as {
      q?: string;
      status?: string;
      channel?: string;
      binding?: string;
      limit?: string;
    };
    return SessionHistoryListResponseSchema.parse({
      data: querySessionHistory({
        q: q.q,
        status: q.status,
        channel: q.channel,
        binding: q.binding,
        limit: q.limit ? Number(q.limit) : 60,
      }),
    });
  });

  app.post('/api/v1/sessions', async (req) => {
    const body = CreateSessionInputSchema.parse(req.body ?? {});
    return SessionResponseSchema.parse({ data: createSession(body) });
  });

  app.get('/api/v1/sessions/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const detail = getSessionDetail(id);
    if (!detail) return reply.code(404).send({ error: 'SESSION_NOT_FOUND' });
    return SessionDetailResponseSchema.parse({ data: detail });
  });

  app.get('/api/v1/sessions/:id/export', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return SessionExportResponseSchema.parse({ data: buildSessionExport(id) });
    } catch (err) {
      if (err instanceof WorkPlatformError && err.httpStatus === 404) {
        return reply.code(404).send({ error: 'SESSION_NOT_FOUND' });
      }
      throw err;
    }
  });

  app.patch('/api/v1/sessions/:id', async (req) => {
    const { id } = req.params as { id: string };
    const body = UpdateSessionInputSchema.parse(req.body ?? {});
    return SessionResponseSchema.parse({ data: updateSession(id, body) });
  });

  app.delete('/api/v1/sessions/:id', async (req) => {
    const { id } = req.params as { id: string };
    return DeleteSessionResponseSchema.parse({ data: deleteSessionPermanently(id) });
  });

  app.post('/api/v1/sessions/:id/messages', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = SendMessageInputSchema.parse(req.body ?? {});
    const turn = () =>
      handleUserChatTurn({
        sessionId: id,
        content: body.content,
        forceDeep: body.forceDeep,
        agentId: body.agentId,
        teamId: body.teamId,
        attachments: body.attachments,
      });
    if (wantsEventStream(req.headers.accept)) {
      await streamSessionChatTurn(reply, { sessionId: id, turn });
      return;
    }
    try {
      const out = await turn();
      return SessionChatResponseSchema.parse({ data: out });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  // --- 会话临时空间 / 附件 / 确认生成 Idea ---
  app.post('/api/v1/sessions/:id/attachments', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = UploadSessionAttachmentInputSchema.parse(req.body ?? {});
    try {
      return SessionAttachmentResponseSchema.parse({
        data: uploadSessionAttachment({
          sessionId: id,
          fileName: body.fileName,
          mimeType: body.mimeType,
          base64Data: body.base64Data,
        }),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.get('/api/v1/sessions/:id/space', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return SessionSpaceResponseSchema.parse({ data: getSessionSpaceInfo(id) });
    } catch (err) {
      return reply.code(404).send({ error: (err as Error).message });
    }
  });

  app.get('/api/v1/sessions/:id/space/file', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { path: relPath } = req.query as { path?: string };
    try {
      const file = readSessionSpaceFile(id, relPath || '');
      if (file.kind === 'binary' && file.buffer) {
        return reply
          .code(200)
          .header('Content-Type', file.mimeType)
          .header('Cache-Control', 'private, max-age=300')
          .send(file.buffer);
      }
      return {
        data: {
          path: file.path,
          mimeType: file.mimeType,
          content: file.content ?? '',
          truncated: Boolean(file.truncated),
        },
      };
    } catch (err) {
      if (err instanceof WorkPlatformError) {
        return reply.code(err.httpStatus).send({ error: err.message });
      }
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/sessions/:id/confirm-idea', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = ConfirmIdeaInputSchema.parse(req.body ?? {});
    try {
      return ConfirmIdeaResponseSchema.parse({
        data: confirmIdeaFromSession({
          sessionId: id,
          title: body.title,
          goalNote: body.goalNote,
          categoryDir: body.categoryDir,
          goalId: body.goalId,
          createGoal: body.createGoal,
          idempotencyKey:
            body.idempotencyKey || (req.headers['idempotency-key'] as string) || undefined,
        }),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.patch('/api/v1/sessions/:id/explore-state', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = PatchExploreStateInputSchema.parse(req.body ?? {});
    try {
      return ExploreStateResponseSchema.parse({ data: patchExploreState(id, body) });
    } catch (err) {
      if (err instanceof WorkPlatformError) {
        return reply.code(err.httpStatus).send({ error: err.message });
      }
      throw err;
    }
  });

  app.post('/api/v1/sessions/:id/explore/synthesize', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = SynthesizeExploreInputSchema.parse(req.body ?? {});
    try {
      return ExploreStateResponseSchema.parse({ data: synthesizeExploreWorkspace(id, body) });
    } catch (err) {
      if (err instanceof WorkPlatformError) {
        return reply.code(err.httpStatus).send({ error: err.message });
      }
      throw err;
    }
  });

  app.post('/api/v1/sessions/:id/explore/adopt', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = AdoptExploreOptionInputSchema.parse(req.body ?? {});
    try {
      return AdoptExploreOptionResponseSchema.parse({ data: adoptExploreOption(id, body) });
    } catch (err) {
      if (err instanceof WorkPlatformError) {
        return reply.code(err.httpStatus).send({ error: err.message });
      }
      throw err;
    }
  });

  app.post('/api/v1/sessions/:id/promote', async (req) => {
    const { id } = req.params as { id: string };
    const body = PromoteSessionInputSchema.parse(req.body ?? {});
    const out = promoteSessionToCategory({
      sessionId: id,
      targetCategoryDir: body.targetCategoryDir,
      title: body.title,
    });
    return SessionPromoteResponseSchema.parse({ data: out });
  });

  // --- 解析任务门面（底层为 jobs，jobType=content.parse） ---
  app.post('/api/v1/parse-jobs', async (req, reply) => {
    const body = CreateParseJobInputSchema.parse(req.body ?? {});
    try {
      const out = createParseJobsFromRequest({
        sessionId: body.sessionId,
        taskId: body.taskId,
        source: body.source,
        instruction: body.instruction,
        requestedAction: body.requestedAction,
        downloadRepo: body.downloadRepo,
        idempotencyKey:
          body.idempotencyKey || (req.headers['idempotency-key'] as string) || undefined,
      });
      return ParseJobCreateResponseSchema.parse({
        data: { ...out, summary: parseJobSummary(out.job) },
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.get('/api/v1/parse-jobs', async (req) => {
    const q = req.query as {
      sessionId?: string;
      taskId?: string;
      status?: string;
      limit?: string;
    };
    return ParseJobListResponseSchema.parse({
      data: listParseJobs({
        sessionId: q.sessionId,
        taskId: q.taskId,
        status: q.status,
        limit: q.limit ? Number(q.limit) : 50,
      }),
    });
  });

  app.get('/api/v1/parse-jobs/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const job = getParseJob(id);
    if (!job) return reply.code(404).send({ error: 'PARSE_JOB_NOT_FOUND' });
    return ParseJobDetailResponseSchema.parse({ data: { ...job, summary: parseJobSummary(job) } });
  });

  app.post('/api/v1/parse-jobs/:id/retry', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = RetryParseJobInputSchema.parse(req.body ?? {});
    try {
      return ParseJobCreateResponseSchema.parse({
        data: retryParseJob(id, body.instruction, { downloadRepo: body.downloadRepo }),
      });
    } catch (err) {
      if (err instanceof WorkPlatformError && err.httpStatus === 404) {
        return reply.code(404).send({ error: 'PARSE_JOB_NOT_FOUND' });
      }
      throw err;
    }
  });

  app.delete('/api/v1/parse-jobs/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return DeleteParseJobResponseSchema.parse({ data: deleteParseJob(id) });
    } catch (err) {
      if (err instanceof WorkPlatformError && err.httpStatus === 404) {
        return reply.code(404).send({ error: 'PARSE_JOB_NOT_FOUND' });
      }
      throw err;
    }
  });

  // --- 异步 Jobs 查询 ---
  app.get('/api/v1/jobs', async (req) => {
    const { taskId, sessionId } = req.query as { taskId?: string; sessionId?: string };
    return JobListResponseSchema.parse({ data: listJobs(taskId, sessionId) });
  });

  app.get('/api/v1/jobs/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const j = getJob(id);
    if (!j) return reply.code(404).send({ error: 'JOB_NOT_FOUND' });
    return JobResponseSchema.parse({ data: j });
  });
}
