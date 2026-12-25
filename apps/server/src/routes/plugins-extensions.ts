import type { FastifyInstance } from 'fastify';
import { ulid } from 'ulid';
import {
  CreateSpokeTaskInputSchema,
  CreateSpokeTaskResponseSchema,
  CreateWealthLedgerRecordInputSchema,
  dateKeyInTimeZone,
  DevMergeInputSchema,
  DevMergeResponseSchema,
  DevPrepareInputSchema,
  DevPrepareResponseSchema,
  DevTestResponseSchema,
  ImportWealthBillsInputSchema,
  ImportWealthBillsResponseSchema,
  IndexKnowledgeSourceInputSchema,
  KnowledgeOverviewResponseSchema,
  KnowledgeSearchResponseSchema,
  KnowledgeSourceResponseSchema,
  MobileHomeResponseSchema,
  MobileHubCardResponseSchema,
  PluginByCategoryResponseSchema,
  PluginListResponseSchema,
  PluginRecordListResponseSchema,
  PluginRecordResponseSchema,
  PushDeviceInputSchema,
  PushDeviceListResponseSchema,
  PushDeviceResponseSchema,
  PushSpokeTaskScheduleInputSchema,
  PushSpokeTaskScheduleResponseSchema,
  RegisterSpokeArtifactInputSchema,
  RegisterSpokeArtifactResponseSchema,
  ReverseWealthLedgerRecordInputSchema,
  ReverseWealthLedgerRecordResponseSchema,
  SpokeWorkspaceResponseSchema,
  TriggerSpokeStageAiInputSchema,
  TriggerSpokeStageAiResponseSchema,
  UpdateSpokeStageInputSchema,
  UpdateSpokeStageResponseSchema,
  UploadMobileAttachmentInputSchema,
  UploadMobileAttachmentResponseSchema,
} from '@workplatform/shared';
import { config } from '../config.js';
import { importWealthBillFile } from '../domain/bill-import-service.js';
import { tagBillText } from '../domain/bill-tagging.js';
import {
  executeApprovedDevMerge,
  prepareDevSandbox,
  runDevSandboxTestsAndSubmitMergeGate,
} from '../domain/dev-sandbox-service.js';
import { broadcastSse } from '../domain/events.js';
import {
  getReadingOverview,
  indexKnowledgeSource,
  searchKnowledge,
} from '../domain/knowledge-service.js';
import { getMobileHomePayload, uploadMobileAttachment } from '../domain/mobile-service.js';
import {
  createPluginRecord,
  listPluginRecords,
  reverseWealthLedgerRecord,
} from '../domain/plugin-record-service.js';
import { listPushDevices, registerPushDevice } from '../domain/push-service.js';
import {
  createSpokeTask,
  getSpokeWorkspace,
  pushSpokeTaskToSchedule,
  registerSpokeArtifact,
  triggerSpokeStageAi,
  updateSpokeStage,
} from '../domain/spoke-pipeline-service.js';
import {
  buildMobileHubCard,
  discoverPlugins,
  findPluginByCategory,
  listPlugins,
} from '../plugins/plugin-host.js';

export function registerPluginExtensionRoutes(app: FastifyInstance) {
  // --- M2 05_开发计划 隔离沙箱 API ---
  app.post('/api/v1/dev-sandbox/:taskId/prepare', async (req, reply) => {
    const { taskId } = req.params as { taskId: string };
    const body = DevPrepareInputSchema.parse(req.body ?? {});
    try {
      return DevPrepareResponseSchema.parse({
        data: prepareDevSandbox({ taskId, baseBranch: body.baseBranch }),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/dev-sandbox/:taskId/run-tests', async (req, reply) => {
    const { taskId } = req.params as { taskId: string };
    try {
      return DevTestResponseSchema.parse({
        data: runDevSandboxTestsAndSubmitMergeGate({
          taskId,
          idempotencyKey: (req.headers['idempotency-key'] as string) || `devt_${ulid()}`,
        }),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/dev-sandbox/merge', async (req, reply) => {
    const body = DevMergeInputSchema.parse(req.body ?? {});
    try {
      return DevMergeResponseSchema.parse({
        data: executeApprovedDevMerge({ approvalId: body.approvalId }),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  // --- M1-C 移动端专属聚合、设备推送注册与附件上传接口 ---
  app.get('/api/v1/mobile/home', async () => {
    return MobileHomeResponseSchema.parse({ data: getMobileHomePayload() });
  });

  app.get('/api/v1/mobile/devices', async () => {
    return PushDeviceListResponseSchema.parse({ data: listPushDevices() });
  });

  app.post('/api/v1/mobile/devices', async (req) => {
    const body = PushDeviceInputSchema.parse(req.body ?? {});
    const device = registerPushDevice(body);
    return PushDeviceResponseSchema.parse({ data: device });
  });

  app.post('/api/v1/mobile/attachments', async (req, reply) => {
    const body = UploadMobileAttachmentInputSchema.parse(req.body ?? {});
    try {
      const out = uploadMobileAttachment({
        ...body,
        idempotencyKey: (req.headers['idempotency-key'] as string) || undefined,
      });
      return UploadMobileAttachmentResponseSchema.parse({ data: out });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  // --- v3 插件宿主与移动端 SDUI 卡片契约 ---
  app.get('/api/v1/plugins', async () => PluginListResponseSchema.parse({ data: listPlugins() }));

  app.post('/api/v1/plugins/refresh', async () => {
    const plugins = discoverPlugins();
    broadcastSse('plugins.refreshed', { count: plugins.length });
    return PluginListResponseSchema.parse({ data: listPlugins() });
  });

  app.get('/api/v1/plugins/resolve-category', async (req) => {
    const { categoryDir } = req.query as { categoryDir: string };
    return PluginByCategoryResponseSchema.parse({ data: findPluginByCategory(categoryDir) });
  });

  app.get('/api/v1/plugins/:id/mobile/hub-card', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return MobileHubCardResponseSchema.parse({ data: buildMobileHubCard(id) });
    } catch (err) {
      return reply.code(404).send({ error: (err as Error).message });
    }
  });

  app.get('/api/v1/plugins/:id/records', async (req) => {
    const { id } = req.params as { id: string };
    const q = req.query as { recordType?: string; limit?: string };
    return PluginRecordListResponseSchema.parse({
      data: listPluginRecords(id, q.recordType, q.limit ? Number(q.limit) : 100),
    });
  });

  // --- Phase 4 通用 Spoke 流水线 API ---
  app.get('/api/v1/plugins/:id/workspace', async (req) => {
    const { id } = req.params as { id: string };
    return SpokeWorkspaceResponseSchema.parse({ data: getSpokeWorkspace(id) });
  });

  app.post('/api/v1/plugins/:id/tasks', async (req) => {
    const { id } = req.params as { id: string };
    const body = CreateSpokeTaskInputSchema.parse(req.body ?? {});
    return CreateSpokeTaskResponseSchema.parse({ data: createSpokeTask(id, body) });
  });

  app.patch('/api/v1/plugins/:id/tasks/:taskId/stages/:stageId', async (req) => {
    const { id, taskId, stageId } = req.params as {
      id: string;
      taskId: string;
      stageId: string;
    };
    const body = UpdateSpokeStageInputSchema.parse(req.body ?? {});
    return UpdateSpokeStageResponseSchema.parse({
      data: updateSpokeStage(id, taskId, stageId, body),
    });
  });

  app.post('/api/v1/plugins/:id/tasks/:taskId/push-schedule', async (req) => {
    const { id, taskId } = req.params as { id: string; taskId: string };
    const body = PushSpokeTaskScheduleInputSchema.parse(req.body ?? {});
    return PushSpokeTaskScheduleResponseSchema.parse({
      data: pushSpokeTaskToSchedule(id, taskId, body),
    });
  });

  app.post('/api/v1/plugins/:id/tasks/:taskId/artifacts', async (req) => {
    const { id, taskId } = req.params as { id: string; taskId: string };
    const body = RegisterSpokeArtifactInputSchema.parse(req.body ?? {});
    return RegisterSpokeArtifactResponseSchema.parse({
      data: registerSpokeArtifact(id, taskId, body),
    });
  });

  app.post('/api/v1/plugins/:id/tasks/:taskId/ai-prep', async (req) => {
    const { id, taskId } = req.params as { id: string; taskId: string };
    const body = TriggerSpokeStageAiInputSchema.parse(req.body ?? {});
    return TriggerSpokeStageAiResponseSchema.parse({
      data: await triggerSpokeStageAi(id, taskId, body),
    });
  });

  app.post('/api/v1/plugins/wealth-ledger/records', async (req, reply) => {
    const body = CreateWealthLedgerRecordInputSchema.parse(req.body ?? {});
    try {
      const tagged = body.rawText ? tagBillText({ text: body.rawText }) : null;
      const amount = body.amount ?? tagged?.amount;
      if (amount === undefined || amount === null || Number.isNaN(Number(amount)) || Number(amount) <= 0) {
        return reply.code(400).send({ error: 'VALID_AMOUNT_REQUIRED' });
      }
      const rec = createPluginRecord({
        pluginId: 'wealth-ledger',
        recordType: 'ledger_entry',
        dataJson: {
          date: body.date || dateKeyInTimeZone(new Date(), config.appTimezone),
          direction: body.direction || tagged?.direction || 'expense',
          category: body.category || tagged?.category || '其他',
          amount: Number(amount),
          merchant: body.merchant || tagged?.merchant || null,
          note: body.note || tagged?.note || '',
          confidence: tagged?.confidence ?? 1.0,
          reversed: false,
        },
      });
      return PluginRecordResponseSchema.parse({ data: rec });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/plugins/wealth-ledger/records/:recordId/reverse', async (req, reply) => {
    const { recordId } = req.params as { recordId: string };
    const body = ReverseWealthLedgerRecordInputSchema.parse(req.body ?? {});
    try {
      return ReverseWealthLedgerRecordResponseSchema.parse({
        data: reverseWealthLedgerRecord(recordId, body.reason),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  // 支付宝 / 微信账单 CSV 文件上传解析 + 绑定任务闭环证据
  app.post('/api/v1/plugins/wealth-ledger/import-bills', async (req, reply) => {
    const body = ImportWealthBillsInputSchema.parse(req.body ?? {});
    if (!body.base64Data && !body.rawText) {
      return reply.code(400).send({ error: 'PROVIDER_FILENAME_AND_DATA_REQUIRED' });
    }
    try {
      return ImportWealthBillsResponseSchema.parse({ data: importWealthBillFile(body) });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  // --- 知识库 FTS5 检索与阅读概览 ---
  app.get('/api/v1/knowledge/overview', async () => {
    return KnowledgeOverviewResponseSchema.parse({ data: getReadingOverview() });
  });

  app.post('/api/v1/knowledge/sources', async (req, reply) => {
    const body = IndexKnowledgeSourceInputSchema.parse(req.body ?? {});
    if (!body.title || !Array.isArray(body.chunks) || body.chunks.length === 0) {
      return reply.code(400).send({ error: 'TITLE_AND_CHUNKS_REQUIRED' });
    }
    const src = indexKnowledgeSource({
      sourceType: body.sourceType || 'book',
      title: body.title,
      author: body.author,
      url: body.url,
      linkedTaskId: body.linkedTaskId,
      chunks: body.chunks,
    });
    return KnowledgeSourceResponseSchema.parse({ data: src });
  });

  app.get('/api/v1/knowledge/search', async (req) => {
    const q = req.query as { q?: string; sourceType?: string; limit?: string };
    return KnowledgeSearchResponseSchema.parse({
      data: searchKnowledge({
        query: q.q || '',
        sourceType: q.sourceType,
        limit: q.limit ? Number(q.limit) : 8,
      }),
    });
  });
}
