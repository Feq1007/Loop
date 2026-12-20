import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { ulid } from 'ulid';
import {
  AcceptanceEvidenceResponseSchema,
  AddAcceptanceEvidenceInputSchema,
  ArchiveArtifactInputSchema,
  ArtifactResponseSchema,
  AssetListResponseSchema,
  AssetResponseSchema,
  CompleteTaskClosureInputSchema,
  CreateIdeaTaskInputSchema,
  CreateTaskInputSchema,
  CrystallizeIdeaInputSchema,
  CrystallizeIdeaResponseSchema,
  DeleteTaskResponseSchema,
  PromoteIdeaTaskInputSchema,
  PromoteIdeaTaskResponseSchema,
  SaveTaskMarkdownArtifactInputSchema,
  TaskDetailResponseSchema,
  TaskHandoffResponseSchema,
  TaskListResponseSchema,
  TaskResponseSchema,
  TypedTaskClosureInputSchema,
  TypedTaskClosureResponseSchema,
  UpdateTaskInputSchema,
  VaultFileResponseSchema,
} from '@workplatform/shared';
import { config, isInsideDir } from '../config.js';
import { archiveArtifactToAssets, listAssets } from '../domain/asset-service.js';
import { crystallizeIdeaFromSession } from '../domain/bill-import-service.js';
import { listJobs } from '../domain/job-service.js';
import { getPluginRecord } from '../domain/plugin-record-service.js';
import {
  addAcceptanceEvidence,
  completeTaskClosure,
  createCategoryTask,
  createIdeaTask,
  getTaskDetail,
  listTasks,
  promoteIdeaTask,
  saveTaskMarkdownArtifact,
  softDeleteTask,
  submitTypedTaskClosure,
  updateTaskFields,
} from '../domain/task-service.js';
import { buildExternalAgentHandoff } from '../domain/vault-projector.js';
import { MIME_MAP } from './web-hosting.js';

export function registerTaskRoutes(app: FastifyInstance) {
  // 灵感启迪对话总结落盘为文件 + 创建结构化 Idea 任务
  app.post('/api/v1/ideas/crystallize', async (req, reply) => {
    const body = CrystallizeIdeaInputSchema.parse(req.body ?? {});
    try {
      return CrystallizeIdeaResponseSchema.parse({ data: crystallizeIdeaFromSession(body) });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  // --- 11_素材中心 查询与归档 ---
  app.get('/api/v1/assets', async (req) => {
    const q = req.query as { category?: string; query?: string };
    return AssetListResponseSchema.parse({
      data: listAssets({ assetCategory: q.category, query: q.query }),
    });
  });

  app.post('/api/v1/assets/archive', async (req) => {
    const body = ArchiveArtifactInputSchema.parse(req.body ?? {});
    const asset = archiveArtifactToAssets({
      ...body,
      idempotencyKey: (req.headers['idempotency-key'] as string) || `arc_${ulid()}`,
    });
    return AssetResponseSchema.parse({ data: asset });
  });

  // --- HTTP Range 206 媒体流式播放接口 ---
  app.get('/api/v1/vault/stream', async (req, reply) => {
    const { relPath } = req.query as { relPath?: string };
    if (!relPath) return reply.code(400).send({ error: 'MISSING_PATH' });
    const full = path.resolve(config.vaultRoot, relPath);
    if (!isInsideDir(config.vaultRoot, full) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
      return reply.code(404).send({ error: 'FILE_NOT_FOUND' });
    }

    const stat = fs.statSync(full);
    const total = stat.size;
    const ext = path.extname(full).toLowerCase();
    const mime = MIME_MAP[ext] || 'application/octet-stream';
    const range = req.headers.range;

    if (range) {
      const m = range.match(/bytes=(\d*)-(\d*)/);
      if (!m) {
        return reply.code(416).header('Content-Range', `bytes */${total}`).send();
      }
      const start = m[1] ? Number(m[1]) : 0;
      const end = m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
      if (start >= total || start > end) {
        return reply.code(416).header('Content-Range', `bytes */${total}`).send();
      }
      const chunkSize = end - start + 1;
      reply.code(206).headers({
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(chunkSize),
        'Content-Type': mime,
      });
      return reply.send(fs.createReadStream(full, { start, end }));
    }

    reply.headers({
      'Accept-Ranges': 'bytes',
      'Content-Length': String(total),
      'Content-Type': mime,
    });
    return reply.send(fs.createReadStream(full));
  });

  // --- 任务与闭环 API ---
  app.get('/api/v1/tasks', async (req) => {
    const q = req.query as { categoryDir?: string; status?: string };
    return TaskListResponseSchema.parse({ data: listTasks(q) });
  });

  app.get('/api/v1/tasks/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const detail = getTaskDetail(id);
    if (!detail) return reply.code(404).send({ error: 'TASK_NOT_FOUND' });
    const studioRecord = getPluginRecord('video-studio', 'studio_state', id);
    const devRecord = getPluginRecord('dev-studio', 'sandbox_state', id);
    const taskJobs = listJobs(id);
    return TaskDetailResponseSchema.parse({
      data: {
        ...detail,
        studioState: studioRecord?.dataJson || null,
        devSandboxState: devRecord?.dataJson || null,
        jobs: taskJobs,
      },
    });
  });

  app.post('/api/v1/tasks', async (req, reply) => {
    const body = CreateTaskInputSchema.parse(req.body);
    try {
      const refs = body.referenceUrl ? [{ url: body.referenceUrl, title: '参考链接' }] : [];
      const task = createCategoryTask({
        categoryDir: body.categoryDir,
        title: body.title,
        goalNote: body.goalNote,
        tags: body.tags,
        taskType: body.taskType,
        recurrenceRule: body.recurrenceRule,
        plannedStartAt: body.plannedStartAt,
        recommendedCategoryDir: body.recommendedCategoryDir,
        customCriteria: body.customCriteria,
        closureType: body.closureType,
        priority: body.priority,
        estimatedMinutes: body.estimatedMinutes,
        energyCost: body.energyCost,
        dueAt: body.dueAt,
        references: refs,
        actorType: 'user',
        idempotencyKey: (req.headers['idempotency-key'] as string) || `tsk_${ulid()}`,
      });
      return TaskResponseSchema.parse({ data: task });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.patch('/api/v1/tasks/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = UpdateTaskInputSchema.parse(req.body);
    try {
      const updated = updateTaskFields({
        taskId: id,
        ...body,
        actorType: 'user',
        idempotencyKey: (req.headers['idempotency-key'] as string) || `upd_${ulid()}`,
      });
      return TaskResponseSchema.parse({ data: updated });
    } catch (err) {
      const msg = (err as Error).message;
      return reply.code(msg.includes('VERSION_CONFLICT') ? 409 : 400).send({ error: msg });
    }
  });

  app.post('/api/v1/tasks/:id/evidence', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = AddAcceptanceEvidenceInputSchema.parse(req.body);
    try {
      const ev = addAcceptanceEvidence({
        taskId: id,
        criteriaId: body.criteriaId,
        evidenceType: body.evidenceType || 'user_note',
        evidenceRef: body.evidenceRef,
        summary: body.summary,
        source: 'user',
        idempotencyKey: (req.headers['idempotency-key'] as string) || `evd_${ulid()}`,
      });
      return AcceptanceEvidenceResponseSchema.parse({ data: ev });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/tasks/:id/artifacts/markdown', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = SaveTaskMarkdownArtifactInputSchema.parse(req.body);
    try {
      const art = saveTaskMarkdownArtifact({
        taskId: id,
        relFileName: body.relFileName,
        title: body.title,
        content: body.content,
        artifactType: body.artifactType,
      });
      return ArtifactResponseSchema.parse({ data: art });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/tasks/idea', async (req) => {
    const body = CreateIdeaTaskInputSchema.parse(req.body);
    const refs = body.referenceUrl ? [{ url: body.referenceUrl, title: '参考链接' }] : [];
    const task = createIdeaTask({
      title: body.title,
      goalNote: body.goalNote,
      tags: body.tags,
      references: refs,
      closureType: body.closureType,
      actorType: 'user',
      idempotencyKey: (req.headers['idempotency-key'] as string) || `ui_${ulid()}`,
    });
    return TaskResponseSchema.parse({ data: task });
  });

  app.post('/api/v1/tasks/:id/promote', async (req) => {
    const { id } = req.params as { id: string };
    const body = PromoteIdeaTaskInputSchema.parse(req.body);
    const result = promoteIdeaTask({
      ideaTaskId: id,
      targetCategoryDir: body.targetCategoryDir,
      title: body.title,
      taskType: body.taskType,
      recurrenceRule: body.recurrenceRule,
      plannedStartAt: body.plannedStartAt,
      customCriteria: body.customCriteria,
      closureType: body.closureType,
      expectedVersion: body.expectedVersion,
      actorType: 'user',
      idempotencyKey: (req.headers['idempotency-key'] as string) || `prm_${ulid()}`,
    });
    return PromoteIdeaTaskResponseSchema.parse({ data: result });
  });

  app.post('/api/v1/tasks/:id/closure', async (req) => {
    const { id } = req.params as { id: string };
    const body = CompleteTaskClosureInputSchema.parse(req.body);
    const task = completeTaskClosure({
      taskId: id,
      closureSummary: body.closureSummary,
      autoAcceptPendingCriteria: body.autoAcceptPendingCriteria ?? true,
      expectedVersion: body.expectedVersion,
      actorType: 'user',
      idempotencyKey: (req.headers['idempotency-key'] as string) || `cls_${ulid()}`,
    });
    return TaskResponseSchema.parse({ data: task });
  });

  app.post('/api/v1/tasks/:id/closure-proof', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = TypedTaskClosureInputSchema.parse(req.body ?? {});
    try {
      const result = submitTypedTaskClosure({
        taskId: id,
        closureType: body.closureType,
        proofValue: body.proofValue,
        note: body.note,
        idempotencyKey: (req.headers['idempotency-key'] as string) || `clp_${ulid()}`,
      });
      return TypedTaskClosureResponseSchema.parse({ data: result });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/tasks/:id/handoff', async (req) => {
    const { id } = req.params as { id: string };
    return TaskHandoffResponseSchema.parse({
      data: buildExternalAgentHandoff(id),
    });
  });

  app.delete('/api/v1/tasks/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return DeleteTaskResponseSchema.parse({ data: softDeleteTask(id) });
    } catch (err) {
      return reply.code(404).send({ error: (err as Error).message });
    }
  });

  app.get('/api/v1/vault/file', async (req, reply) => {
    const { relPath } = req.query as { relPath?: string };
    if (!relPath) return reply.code(400).send({ error: 'MISSING_PATH' });
    const full = path.resolve(config.vaultRoot, relPath);
    if (!isInsideDir(config.vaultRoot, full) || !fs.existsSync(full)) {
      return reply.code(404).send({ error: 'FILE_NOT_FOUND' });
    }
    const stat = fs.statSync(full);
    if (!stat.isFile()) return reply.code(404).send({ error: 'FILE_NOT_FOUND' });
    if (stat.size > 5 * 1024 * 1024) {
      return reply.code(413).send({ error: 'FILE_TOO_LARGE', maxBytes: 5 * 1024 * 1024 });
    }
    return VaultFileResponseSchema.parse({
      data: { relPath, content: fs.readFileSync(full, 'utf-8') },
    });
  });
}
