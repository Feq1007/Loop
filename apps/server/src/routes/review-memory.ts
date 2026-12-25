import type { FastifyInstance } from 'fastify';
import {
  ConfirmMemoryInputSchema,
  CorrectMemoryInputSchema,
  CreateManualMemoryInputSchema,
  DailyPlanResponseSchema,
  DeleteMemoryResponseSchema,
  GenerateDailyPlanInputSchema,
  MemoryListResponseSchema,
  MemoryResponseSchema,
  ProposeCandidateMemoryInputSchema,
  ProposeCandidateMemoryResponseSchema,
  ReviewGenerateInputSchema,
  ReviewGenerateResponseSchema,
  ReviewMetricsResponseSchema,
  SentinelAlertsResponseSchema,
  SentinelSweepInputSchema,
  SentinelSweepResponseSchema,
  UserLiveBriefResponseSchema,
} from '@workplatform/shared';
import {
  confirmMemory,
  correctMemory,
  createManualMemory,
  deleteMemory,
  proposeCandidateMemory,
  searchMemories,
} from '../domain/memory-service.js';
import { aggregateActionReview, generateActionReview } from '../domain/review-service.js';
import { evaluateSentinelAlerts, runSentinelSweep } from '../domain/sentinel-service.js';
import { buildUserLiveBrief, generateDailyPinnedPlan } from '../domain/user-brief-service.js';

export function registerReviewMemoryRoutes(app: FastifyInstance) {
  // --- 个人全貌画像（Live Brief）与今日 Top-3 参谋长置顶排期 ---
  app.get('/api/v1/profile/live-brief', async () => {
    return UserLiveBriefResponseSchema.parse({ data: buildUserLiveBrief() });
  });

  app.post('/api/v1/profile/daily-plan', async (req) => {
    const body = GenerateDailyPlanInputSchema.parse(req.body ?? {});
    return DailyPlanResponseSchema.parse({ data: generateDailyPinnedPlan(body) });
  });

  // --- M2 主动阻塞哨兵与零幻觉 SQL 行动复盘 ---
  app.get('/api/v1/sentinel/alerts', async () => {
    return SentinelAlertsResponseSchema.parse({ data: evaluateSentinelAlerts() });
  });

  app.post('/api/v1/sentinel/sweep', async (req) => {
    const body = SentinelSweepInputSchema.parse(req.body ?? {});
    return SentinelSweepResponseSchema.parse({ data: await runSentinelSweep(body) });
  });

  app.get('/api/v1/review/metrics', async (req) => {
    const q = req.query as { startDate?: string; endDate?: string; categories?: string };
    return ReviewMetricsResponseSchema.parse({
      data: aggregateActionReview({
        ...ReviewGenerateInputSchema.parse(q),
        categories: q.categories ? q.categories.split(',') : undefined,
      }),
    });
  });

  app.post('/api/v1/review/generate', async (req, reply) => {
    const body = ReviewGenerateInputSchema.parse(req.body ?? {});
    try {
      return ReviewGenerateResponseSchema.parse({ data: generateActionReview(body) });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  // --- 记忆库 API ---
  app.get('/api/v1/memories', async (req) => {
    const q = req.query as {
      query?: string;
      scope?: string;
      confirmedOnly?: string;
      includeSuperseded?: string;
    };
    return MemoryListResponseSchema.parse({
      data: searchMemories({
        query: q.query,
        scope: q.scope,
        confirmedOnly: q.confirmedOnly === 'true',
        includeSuperseded: q.includeSuperseded === 'true',
        limit: 50,
      }),
    });
  });

  app.post('/api/v1/memories', async (req, reply) => {
    const body = CreateManualMemoryInputSchema.parse(req.body ?? {});
    try {
      return MemoryResponseSchema.parse({ data: createManualMemory(body) });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/memories/candidates', async (req, reply) => {
    const body = ProposeCandidateMemoryInputSchema.parse(req.body ?? {});
    try {
      return ProposeCandidateMemoryResponseSchema.parse({
        data: proposeCandidateMemory(body),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/memories/:id/confirm', async (req) => {
    const { id } = req.params as { id: string };
    const body = ConfirmMemoryInputSchema.parse(req.body ?? {});
    return MemoryResponseSchema.parse({ data: confirmMemory({ memoryId: id, ...body }) });
  });

  app.post('/api/v1/memories/:id/correct', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = CorrectMemoryInputSchema.parse(req.body ?? {});
    try {
      return MemoryResponseSchema.parse({
        data: correctMemory({ memoryId: id, newContent: body.newContent }),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.delete('/api/v1/memories/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return DeleteMemoryResponseSchema.parse({ data: deleteMemory(id) });
    } catch (err) {
      return reply.code(404).send({ error: (err as Error).message });
    }
  });
}
