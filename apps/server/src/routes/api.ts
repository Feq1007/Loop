import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { ulid } from 'ulid';
import {
  AcceptanceEvidenceResponseSchema,
  AddAcceptanceEvidenceInputSchema,
  AddTaskDependencyInputSchema,
  AgentRunDetailResponseSchema,
  AgentRunListResponseSchema,
  AgentRunResponseSchema,
  AgentRunStepResponseSchema,
  ArchiveArtifactInputSchema,
  ArtifactResponseSchema,
  AssetListResponseSchema,
  AssetResponseSchema,
  CoreHealthResponseSchema,
  CrystallizeIdeaInputSchema,
  CrystallizeIdeaResponseSchema,
  CalendarWindowResponseSchema,
  CancelRunInputSchema,
  CancelRunResponseSchema,
  CommitScheduleInputSchema,
  CreateWealthLedgerRecordInputSchema,
  DevMergeInputSchema,
  DevMergeResponseSchema,
  DevPrepareInputSchema,
  DevPrepareResponseSchema,
  DevTestResponseSchema,
  CompleteTaskClosureInputSchema,
  ConfirmIdeaInputSchema,
  ConfirmIdeaResponseSchema,
  ConfirmMemoryInputSchema,
  CorrectMemoryInputSchema,
  CreateGoalInputSchema,
  CreateIdeaTaskInputSchema,
  CreateParseJobInputSchema,
  CreateProposalInputSchema,
  CreateRuntimeAgentInputSchema,
  CreateRuntimeSkillInputSchema,
  CreateRuntimeTeamInputSchema,
  CreateScheduleProposalInputSchema,
  CreateSessionInputSchema,
  CreateTaskInputSchema,
  DeleteMemoryResponseSchema,
  DeleteScheduleAllocationResponseSchema,
  DeleteTaskResponseSchema,
  ExecutorListResponseSchema,
  dateKeyInTimeZone,
  GoalDetailResponseSchema,
  GoalListResponseSchema,
  ImportWealthBillsInputSchema,
  ImportWealthBillsResponseSchema,
  IndexKnowledgeSourceInputSchema,
  InterruptRunInputSchema,
  JobListResponseSchema,
  JobResponseSchema,
  KnowledgeOverviewResponseSchema,
  KnowledgeSearchResponseSchema,
  KnowledgeSourceResponseSchema,
  LinkTaskToGoalInputSchema,
  UpdateGoalInputSchema,
  LinkTaskToGoalResponseSchema,
  MemoryListResponseSchema,
  McpResourceResponseSchema,
  McpRpcResponseSchema,
  McpToolEndpointResponseSchema,
  McpToolsResponseSchema,
  MemoryResponseSchema,
  MigrationScanInputSchema,
  MigrationScanResponseSchema,
  MobileHomeResponseSchema,
  MobileHubCardResponseSchema,
  OrchestratorEventsResponseSchema,
  OrchestratorRunTreeResponseSchema,
  OrchestratorStartResponseSchema,
  ParseJobCreateResponseSchema,
  ParseJobDetailResponseSchema,
  ParseJobListResponseSchema,
  PlanVersionListResponseSchema,
  PluginByCategoryResponseSchema,
  PluginListResponseSchema,
  PluginRecordListResponseSchema,
  PluginRecordResponseSchema,
  PromoteIdeaTaskInputSchema,
  PromoteIdeaTaskResponseSchema,
  ProposalApproveResponseSchema,
  ProposalDecisionInputSchema,
  ProposalDetailResponseSchema,
  ProposalListResponseSchema,
  ProposalMutationResponseSchema,
  ProposalRejectResponseSchema,
  PushDeviceInputSchema,
  PushDeviceListResponseSchema,
  PushDeviceResponseSchema,
  ReconcileRunInputSchema,
  ReconcileRunResponseSchema,
  ReconcileSweepInputSchema,
  ReconcileSweepResponseSchema,
  RecordRunStepInputSchema,
  PromoteSessionInputSchema,
  ProposeCandidateMemoryInputSchema,
  ProposeCandidateMemoryResponseSchema,
  ReviewGenerateInputSchema,
  ReviewGenerateResponseSchema,
  ResumeRunInputSchema,
  ReverseWealthLedgerRecordInputSchema,
  ReverseWealthLedgerRecordResponseSchema,
  ReviewMetricsResponseSchema,
  RuntimeAgentListResponseSchema,
  RuntimeAgentResponseSchema,
  RuntimeCustomToolResponseSchema,
  RuntimeDeleteResponseSchema,
  RuntimeOverviewResponseSchema,
  RuntimeRunControlResponseSchema,
  RuntimeSkillListResponseSchema,
  RuntimeSkillResponseSchema,
  RuntimeTeamListResponseSchema,
  RuntimeTeamResponseSchema,
  RuntimeToolDeleteResponseSchema,
  RuntimeToolListResponseSchema,
  SaveTaskMarkdownArtifactInputSchema,
  SentinelAlertsResponseSchema,
  SentinelSweepInputSchema,
  SendMessageInputSchema,
  SentinelSweepResponseSchema,
  SessionChatResponseSchema,
  StartAgentRunInputSchema,
  StartOrchestratedRunInputSchema,
  SteerRunInputSchema,
  SteerRunResponseSchema,
  TokenVerifyInputSchema,
  TokenVerifyResponseSchema,
  ToolGatewayInvokeInputSchema,
  ToolGatewayResponseSchema,
  ScheduleCommitResponseSchema,
  ScheduleProposalResponseSchema,
  SessionAttachmentResponseSchema,
  SessionDetailResponseSchema,
  SessionHistoryListResponseSchema,
  SessionListResponseSchema,
  SessionPromoteResponseSchema,
  SessionResponseSchema,
  SessionSpaceResponseSchema,
  TaskDependencyListResponseSchema,
  TaskDetailResponseSchema,
  TaskHandoffResponseSchema,
  TaskListResponseSchema,
  TaskResponseSchema,
  UploadSessionAttachmentInputSchema,
  TypedTaskClosureInputSchema,
  TypedTaskClosureResponseSchema,
  UpdateScheduleAllocationInputSchema,
  UpdateScheduleAllocationResponseSchema,
  UpdateRunStatusInputSchema,
  UpdateRuntimeAgentInputSchema,
  UpdateRuntimeSkillInputSchema,
  UpdateRuntimeTeamInputSchema,
  UpdateTaskInputSchema,
  UploadMobileAttachmentInputSchema,
  UploadMobileAttachmentResponseSchema,
  UpsertCustomToolInputSchema,
  VaultFileResponseSchema,
  WorkerEventInputSchema,
  WorkerEventResponseSchema,
} from '@workplatform/shared';
import {
  createIdeaTask,
  createCategoryTask,
  promoteIdeaTask,
  updateTaskFields,
  addAcceptanceEvidence,
  saveTaskMarkdownArtifact,
  completeTaskClosure,
  submitTypedTaskClosure,
  softDeleteTask,
  getTaskDetail,
  listTasks,
} from '../domain/task-service.js';
import {
  searchMemories,
  confirmMemory,
  proposeCandidateMemory,
  correctMemory,
  deleteMemory,
} from '../domain/memory-service.js';
import {
  listSessions,
  querySessionHistory,
  createSession,
  getSessionDetail,
  handleUserChatTurn,
  promoteSessionToCategory,
  uploadSessionAttachment,
  confirmIdeaFromSession,
  getSessionSpaceInfo,
} from '../domain/session-service.js';
import { listJobs, getJob } from '../domain/job-service.js';
import {
  createParseJobsFromRequest,
  getParseJob,
  listParseJobs,
  parseJobSummary,
} from '../domain/parse-job-service.js';
import {
  getPluginRecord,
  listPluginRecords,
  createPluginRecord,
  reverseWealthLedgerRecord,
} from '../domain/plugin-record-service.js';
import { searchKnowledge, getReadingOverview, indexKnowledgeSource } from '../domain/knowledge-service.js';
import { listAssets, archiveArtifactToAssets } from '../domain/asset-service.js';
import { registerPushDevice, listPushDevices } from '../domain/push-service.js';
import { getMobileHomePayload, uploadMobileAttachment } from '../domain/mobile-service.js';
import {
  listGoals,
  getGoalDetail,
  createGoal,
  linkTaskToGoal,
  updateGoal,
  addTaskDependency,
  listAllDependencies,
} from '../domain/goal-service.js';
import {
  proposeDeterministicSchedule,
  commitPlanVersion,
  listPlanVersions,
  getCalendarWindow,
  updateScheduleAllocation,
  deleteScheduleAllocation,
} from '../domain/scheduler-service.js';
import { buildExternalAgentHandoff } from '../domain/vault-projector.js';
import { evaluateSentinelAlerts, runSentinelSweep } from '../domain/sentinel-service.js';
import { aggregateActionReview, generateActionReview } from '../domain/review-service.js';
import {
  prepareDevSandbox,
  runDevSandboxTestsAndSubmitMergeGate,
  executeApprovedDevMerge,
} from '../domain/dev-sandbox-service.js';
import { tagBillText } from '../domain/bill-tagging.js';
import {
  importWealthBillFile,
  crystallizeIdeaFromSession,
} from '../domain/bill-import-service.js';
import {
  discoverPlugins,
  listPlugins,
  findPluginByCategory,
  buildMobileHubCard,
} from '../plugins/plugin-host.js';
import { runLegacyMigration } from '../scripts/migrate-legacy.js';
import { invokeMcpTool, listMcpTools, readMcpResource } from '../mcp/server.js';
import {
  listRuntimeSkills,
  upsertRuntimeSkill,
  deleteRuntimeSkill,
  listRuntimeAgents,
  upsertRuntimeAgent,
  deleteRuntimeAgent,
  listRuntimeTeams,
  upsertRuntimeTeam,
  deleteRuntimeTeam,
  listAllRuntimeTools,
  upsertCustomTool,
  deleteCustomTool,
} from '../domain/runtime-registry-service.js';
import {
  startAgentRun,
  listAgentRuns,
  getAgentRunDetail,
  recordAgentRunStep,
  updateAgentRunStatus,
  getRunControlState,
  interruptAgentRun,
  resumeAgentRun,
} from '../domain/runtime-run-service.js';
import { executorRegistry } from '../ai-runtime/adapters/executor-registry.js';
import {
  startOrchestratedRun,
  steerOrchestratedRun,
  cancelOrchestratedRun,
  reconcileOrchestratedRun,
  getOrchestratedRunTree,
  listRunEventsAfter,
} from '../ai-control/orchestrator/orchestrator-service.js';
import { verifyCapabilityToken } from '../ai-control/orchestrator/capability-token-service.js';
import { runReconcileSweep } from '../ai-control/orchestrator/reconciler-worker.js';
import { invokeViaToolGateway } from '../ai-control/gateway/tool-gateway-service.js';
import {
  createProposal,
  listProposals,
  getProposalDetail,
  approveProposal,
  rejectProposal,
} from '../ai-control/proposals/proposal-service.js';
import { sseBus, broadcastSse } from '../domain/events.js';
import { streamSessionChatTurn, wantsEventStream } from './session-chat-stream.js';
import { CATEGORY_MAP, config, isInsideDir, workerRequestHeaders } from '../config.js';
import { resolveMcpAuth } from '../http-auth.js';

const MIME_MAP: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function getWebDistIndex(): string | null {
  const idx = path.join(config.webDistDir, 'index.html');
  return fs.existsSync(idx) ? idx : null;
}

export async function registerRoutes(app: FastifyInstance) {
  const serveIndexHtml = () => {
    const distIdx = getWebDistIndex();
    return distIdx ? fs.readFileSync(distIdx, 'utf-8') : null;
  };

  app.get('/', async (_req, reply) => {
    const html = serveIndexHtml();
    if (!html) return reply.code(503).send({ error: 'WEB_UI_NOT_BUILT' });
    return reply
      .header('Cache-Control', 'no-store')
      .type('text/html; charset=utf-8')
      .send(html);
  });

  app.get('/assets/*', async (req, reply) => {
    const rel = (req.params as { '*': string })['*'];
    const target = path.resolve(config.webDistDir, 'assets', rel);
    if (!isInsideDir(config.webDistDir, target) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
      return reply.code(404).send({ error: 'ASSET_NOT_FOUND' });
    }
    const ext = path.extname(target).toLowerCase();
    return reply
      .header('Cache-Control', 'public, max-age=31536000, immutable')
      .type(MIME_MAP[ext] || 'application/octet-stream')
      .send(fs.createReadStream(target));
  });

  app.get('/api/v1/health', async () => {
    let workerOk = false;
    try {
      const r = await fetch(`${config.workerUrl}/health`, {
        headers: workerRequestHeaders(),
        signal: AbortSignal.timeout(1200),
      });
      workerOk = r.ok;
    } catch {
      workerOk = false;
    }
    const webSpaBuilt = Boolean(getWebDistIndex());
    return CoreHealthResponseSchema.parse({
      ok: true,
      service: 'workplatform-v3-core',
      version: '3.6.0-runtime',
      webUiMode: webSpaBuilt ? 'react-spa' : 'not-built',
      authRequired: Boolean(config.authToken),
      vaultRoot: config.vaultRoot,
      vaultProjectionMode: config.vaultProjectionMode,
      dbPath: config.dbPath,
      workerOnline: workerOk,
      categories: CATEGORY_MAP,
      pluginsCount: listPlugins().length,
    });
  });

  app.get('/api/v1/events/stream', async (req, reply) => {
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    reply.raw.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

    const onEvent = (evt: { id: string; type: string; timestamp: string; data: unknown }) => {
      reply.raw.write(`id: ${evt.id}\nevent: ${evt.type}\ndata: ${JSON.stringify(evt)}\n\n`);
    };
    const heartbeat = setInterval(() => reply.raw.write(': ping\n\n'), 15000);

    sseBus.on('event', onEvent);
    req.raw.on('close', () => {
      clearInterval(heartbeat);
      sseBus.off('event', onEvent);
    });
  });

  // --- M2 目标、依赖 DAG 与确定性排期 API ---
  app.get('/api/v1/goals', async () => GoalListResponseSchema.parse({ data: listGoals() }));

  app.get('/api/v1/goals/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const detail = getGoalDetail(id);
    if (!detail) return reply.code(404).send({ error: 'GOAL_NOT_FOUND' });
    return GoalDetailResponseSchema.parse({ data: detail });
  });

  app.post('/api/v1/goals', async (req) => {
    const body = CreateGoalInputSchema.parse(req.body ?? {});
    const detail = createGoal({
      ...body,
      idempotencyKey: (req.headers['idempotency-key'] as string) || `gol_${ulid()}`,
    });
    return GoalDetailResponseSchema.parse({ data: detail });
  });

  app.patch('/api/v1/goals/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = UpdateGoalInputSchema.parse(req.body ?? {});
    try {
      return GoalDetailResponseSchema.parse({
        data: updateGoal({
          goalId: id,
          title: body.title,
          description: body.description,
          priority: body.priority,
          startDate: body.startDate,
          targetDate: body.targetDate,
          expectedVersion: body.expectedVersion,
        }),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/goals/:id/tasks', async (req) => {
    const { id } = req.params as { id: string };
    const body = LinkTaskToGoalInputSchema.parse(req.body ?? {});
    return LinkTaskToGoalResponseSchema.parse({ data: linkTaskToGoal({ goalId: id, ...body }) });
  });

  app.get('/api/v1/dependencies', async () =>
    TaskDependencyListResponseSchema.parse({ data: listAllDependencies() })
  );

  app.post('/api/v1/tasks/:id/dependencies', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = AddTaskDependencyInputSchema.parse(req.body ?? {});
    try {
      return TaskDependencyListResponseSchema.parse({
        data: addTaskDependency({ taskId: id, ...body }),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/schedule/propose', async (req, reply) => {
    const body = CreateScheduleProposalInputSchema.parse(req.body ?? {});
    try {
      return ScheduleProposalResponseSchema.parse({ data: proposeDeterministicSchedule(body) });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/schedule/commit', async (req, reply) => {
    const body = CommitScheduleInputSchema.parse(req.body ?? {});
    try {
      return ScheduleCommitResponseSchema.parse({
        data: commitPlanVersion({
          ...body,
          idempotencyKey: (req.headers['idempotency-key'] as string) || `cmt_${ulid()}`,
        }),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.get('/api/v1/calendar/window', async (req) => {
    const q = req.query as { start?: string; end?: string };
    return CalendarWindowResponseSchema.parse({ data: getCalendarWindow(q.start, q.end) });
  });

  app.patch('/api/v1/schedule/allocations/:id', async (req) => {
    const { id } = req.params as { id: string };
    const body = UpdateScheduleAllocationInputSchema.parse(req.body ?? {});
    return UpdateScheduleAllocationResponseSchema.parse({
      data: updateScheduleAllocation(id, body),
    });
  });

  app.delete('/api/v1/schedule/allocations/:id', async (req) => {
    const { id } = req.params as { id: string };
    return DeleteScheduleAllocationResponseSchema.parse({
      data: deleteScheduleAllocation(id),
    });
  });

  app.get('/api/v1/plans/versions', async () => {
    return PlanVersionListResponseSchema.parse({ data: listPlanVersions(15) });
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
        startDate: q.startDate,
        endDate: q.endDate,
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

  // 灵感启迪对话总结落盘为文件 + 创建结构化 Idea 任务
  app.post('/api/v1/ideas/crystallize', async (req, reply) => {
    const body = CrystallizeIdeaInputSchema.parse(req.body ?? {});
    try {
      return CrystallizeIdeaResponseSchema.parse({ data: crystallizeIdeaFromSession(body) });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  // --- 存量目录无损扫描与导入接口 ---
  app.post('/api/v1/migration/scan', async (req, reply) => {
    const body = MigrationScanInputSchema.parse(req.body ?? {});
    if (typeof body.vaultRoot === 'string' && body.vaultRoot.trim()) {
      return reply.code(403).send({
        error: 'MIGRATION_SCAN_VAULT_ROOT_FORBIDDEN',
        message: 'REST migration/scan 不接收自定义 vaultRoot；如需迁移请使用受控 CLI（npm run migrate:legacy）。',
      });
    }
    const report = runLegacyMigration({
      dryRun: body.dryRun ?? true,
      only: body.only,
    });
    return MigrationScanResponseSchema.parse({ data: report });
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
          idempotencyKey:
            body.idempotencyKey || (req.headers['idempotency-key'] as string) || undefined,
        }),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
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

  app.post('/api/v1/internal/worker-event', async (req) =>
    WorkerEventResponseSchema.parse(
      (() => {
        const body = WorkerEventInputSchema.parse(req.body ?? {});
        broadcastSse(body.type || 'worker.progress', body.data || {});
        return { ok: true };
      })()
    )
  );

  // ==========================================
  // AI 运行时基础设施 API（Skills / Tools / Agents / Teams / Runs / Interrupts）
  // ==========================================

  app.get('/api/v1/runtime/overview', async () =>
    RuntimeOverviewResponseSchema.parse({
      data: {
        skills: listRuntimeSkills(),
        agents: listRuntimeAgents(),
        teams: listRuntimeTeams(),
        tools: listAllRuntimeTools(listMcpTools()),
        recentRuns: listAgentRuns({ limit: 20 }),
      },
    })
  );

  // Skills CRUD
  app.get('/api/v1/runtime/skills', async () => RuntimeSkillListResponseSchema.parse({ data: listRuntimeSkills() }));
  app.post('/api/v1/runtime/skills', async (req, reply) => {
    const body = CreateRuntimeSkillInputSchema.parse(req.body ?? {});
    try {
      return RuntimeSkillResponseSchema.parse({ data: upsertRuntimeSkill(body) });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });
  app.put('/api/v1/runtime/skills/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = UpdateRuntimeSkillInputSchema.parse(req.body ?? {});
    try {
      return RuntimeSkillResponseSchema.parse({ data: upsertRuntimeSkill({ ...body, id }) });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });
  app.delete('/api/v1/runtime/skills/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return RuntimeDeleteResponseSchema.parse({ data: deleteRuntimeSkill(id) });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  // Tools Registry & Custom Tools CRUD
  app.get('/api/v1/runtime/tools', async () =>
    RuntimeToolListResponseSchema.parse({ data: listAllRuntimeTools(listMcpTools()) })
  );
  app.post('/api/v1/runtime/tools', async (req, reply) => {
    const body = UpsertCustomToolInputSchema.parse(req.body ?? {});
    if (body.toolType === 'shell_template') {
      return reply.code(403).send({ error: 'SHELL_TEMPLATE_DISABLED' });
    }
    try {
      return RuntimeCustomToolResponseSchema.parse({ data: upsertCustomTool(body) });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });
  app.delete('/api/v1/runtime/tools/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return RuntimeToolDeleteResponseSchema.parse({ data: deleteCustomTool(id) });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  // Agents CRUD
  app.get('/api/v1/runtime/agents', async () => RuntimeAgentListResponseSchema.parse({ data: listRuntimeAgents() }));
  app.post('/api/v1/runtime/agents', async (req, reply) => {
    const body = CreateRuntimeAgentInputSchema.parse(req.body ?? {});
    try {
      return RuntimeAgentResponseSchema.parse({ data: upsertRuntimeAgent(body) });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });
  app.put('/api/v1/runtime/agents/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = UpdateRuntimeAgentInputSchema.parse(req.body ?? {});
    try {
      return RuntimeAgentResponseSchema.parse({ data: upsertRuntimeAgent({ ...body, id }) });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });
  app.delete('/api/v1/runtime/agents/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return RuntimeDeleteResponseSchema.parse({ data: deleteRuntimeAgent(id) });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  // Agent Teams CRUD
  app.get('/api/v1/runtime/teams', async () => RuntimeTeamListResponseSchema.parse({ data: listRuntimeTeams() }));
  app.post('/api/v1/runtime/teams', async (req, reply) => {
    const body = CreateRuntimeTeamInputSchema.parse(req.body ?? {});
    try {
      return RuntimeTeamResponseSchema.parse({ data: upsertRuntimeTeam(body) });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });
  app.put('/api/v1/runtime/teams/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = UpdateRuntimeTeamInputSchema.parse(req.body ?? {});
    try {
      return RuntimeTeamResponseSchema.parse({ data: upsertRuntimeTeam({ ...body, id }) });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });
  app.delete('/api/v1/runtime/teams/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return RuntimeDeleteResponseSchema.parse({ data: deleteRuntimeTeam(id) });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  // Agent Runs, Traces, Interrupt / Pause / Steer / Cancel / Resume
  app.get('/api/v1/runtime/runs', async (req) => {
    const q = req.query as { taskId?: string; sessionId?: string; status?: string; limit?: string };
    return AgentRunListResponseSchema.parse({
      data: listAgentRuns({
        taskId: q.taskId,
        sessionId: q.sessionId,
        status: q.status,
        limit: q.limit ? Number(q.limit) : 40,
      }),
    });
  });

  app.get('/api/v1/runtime/runs/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const detail = getAgentRunDetail(id);
    if (!detail) return reply.code(404).send({ error: 'RUN_NOT_FOUND' });
    return AgentRunDetailResponseSchema.parse({ data: detail });
  });

  app.post('/api/v1/runtime/runs', async (req, reply) => {
    const body = StartAgentRunInputSchema.parse(req.body ?? {});
    try {
      const run = await startAgentRun(body);
      return AgentRunResponseSchema.parse({ data: run });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/runtime/runs/:id/interrupt', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = InterruptRunInputSchema.parse(req.body ?? {});
    try {
      const updated = await interruptAgentRun({
        runId: id,
        signal: body.signal || 'pause',
        steeringNote: body.steeringNote,
      });
      return AgentRunResponseSchema.parse({ data: updated });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/runtime/runs/:id/resume', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = ResumeRunInputSchema.parse(req.body ?? {});
    try {
      const updated = await resumeAgentRun({
        runId: id,
        steeringNote: body.steeringNote,
        decision: body.decision,
        userDecision: body.userDecision,
      });
      return AgentRunResponseSchema.parse({ data: updated });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  // Internal Worker hooks for step logging, status transitions, and low-latency control signal polling
  app.post('/api/v1/internal/runtime/runs/:id/steps', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = RecordRunStepInputSchema.parse(req.body ?? {});
    try {
      return AgentRunStepResponseSchema.parse({
        data: recordAgentRunStep({ ...body, runId: id }),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/internal/runtime/runs/:id/status', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = UpdateRunStatusInputSchema.parse(req.body ?? {});
    try {
      return AgentRunResponseSchema.parse({
        data: updateAgentRunStatus({ ...body, runId: id }),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.get('/api/v1/internal/runtime/runs/:id/control', async (req, reply) => {
    const { id } = req.params as { id: string };
    const state = getRunControlState(id);
    if (!state) return reply.code(404).send({ error: 'RUN_NOT_FOUND' });
    return RuntimeRunControlResponseSchema.parse({ data: state });
  });

  // ==========================================
  // Agent OS v2.0 Control Plane / Orchestrator API
  // ==========================================

  app.get('/api/v1/orchestrator/executors', async (req) => {
    const q = req.query as { refresh?: string };
    const executors = await executorRegistry.inspectAll(q.refresh === 'true');
    return ExecutorListResponseSchema.parse({ data: executors });
  });

  app.post('/api/v1/orchestrator/runs', async (req, reply) => {
    const body = StartOrchestratedRunInputSchema.parse(req.body ?? {});
    try {
      const res = await startOrchestratedRun(body);
      return OrchestratorStartResponseSchema.parse({ data: res });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.get('/api/v1/orchestrator/runs/:runId', async (req, reply) => {
    const { runId } = req.params as { runId: string };
    const tree = getOrchestratedRunTree(runId);
    if (!tree) return reply.code(404).send({ error: 'RUN_NOT_FOUND' });
    return OrchestratorRunTreeResponseSchema.parse({ data: tree });
  });

  app.get('/api/v1/orchestrator/runs/:runId/events', async (req, reply) => {
    const { runId } = req.params as { runId: string };
    const q = req.query as { cursor?: string; stream?: string; limit?: string };
    const cursor = Number(q.cursor || 0) || 0;
    const limit = Math.min(Math.max(Number(q.limit || 200) || 200, 1), 500);
    const events = listRunEventsAfter(runId, cursor, limit);
    const nextCursor = events.length > 0 ? events[events.length - 1].seq : cursor;

    const wantsStream =
      q.stream === 'true' || String(req.headers.accept || '').includes('text/event-stream');
    if (wantsStream) {
      reply.raw.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });
      for (const ev of events) {
        reply.raw.write(
          `id: ${ev.seq}\nevent: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`
        );
      }
      const listener = (msg: { type: string; data: any }) => {
        if (msg.type === 'orchestrator.run_event' && msg.data?.runId === runId && msg.data?.seq > nextCursor) {
          reply.raw.write(
            `id: ${msg.data.seq}\nevent: ${msg.data.type}\ndata: ${JSON.stringify(msg.data)}\n\n`
          );
        }
      };
      sseBus.on('event', listener);
      req.raw.on('close', () => {
        sseBus.off('event', listener);
      });
      return reply;
    }

    return OrchestratorEventsResponseSchema.parse({ data: events, nextCursor });
  });

  app.post('/api/v1/orchestrator/runs/:runId/steer', async (req, reply) => {
    const { runId } = req.params as { runId: string };
    const body = SteerRunInputSchema.parse(req.body ?? {});
    try {
      const res = await steerOrchestratedRun(runId, body.message.trim());
      return SteerRunResponseSchema.parse({ data: res });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/orchestrator/runs/:runId/cancel', async (req, reply) => {
    const { runId } = req.params as { runId: string };
    const body = CancelRunInputSchema.parse(req.body ?? {});
    try {
      const res = await cancelOrchestratedRun(runId, body.reason || 'Cancelled via Orchestrator API');
      return CancelRunResponseSchema.parse({ data: res });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/orchestrator/runs/:runId/reconcile', async (req, reply) => {
    const { runId } = req.params as { runId: string };
    const body = ReconcileRunInputSchema.parse(req.body ?? {});
    try {
      const res = await reconcileOrchestratedRun(runId, Boolean(body.simulateLostFirst));
      return ReconcileRunResponseSchema.parse({ data: res });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/orchestrator/reconcile/sweep', async (req) => {
    const body = ReconcileSweepInputSchema.parse(req.body ?? {});
    return ReconcileSweepResponseSchema.parse({
      data: await runReconcileSweep({ heartbeatTimeoutMs: body.heartbeatTimeoutMs }),
    });
  });

  app.post('/api/v1/orchestrator/tokens/verify', async (req) => {
    const body = TokenVerifyInputSchema.parse(req.body ?? {});
    return TokenVerifyResponseSchema.parse({
      data: verifyCapabilityToken(body.token || '', body.requiredTool),
    });
  });

  // Agent OS v2.0 统一 Tool Gateway（强制 CapabilityToken 鉴权 + R2/R3 写入自动拦截转 Proposal）
  app.post('/api/v1/tool-gateway/invoke', async (req, reply) => {
    const body = ToolGatewayInvokeInputSchema.parse(req.body ?? {});
    const headerToken = String(req.headers['x-capability-token'] || '');
    const token = headerToken || body.token || '';
    if (!token) {
      return reply.code(401).send({ ok: false, error: 'CAPABILITY_TOKEN_REQUIRED' });
    }
    if (!body.toolName) {
      return reply.code(400).send({ ok: false, error: 'TOOL_NAME_REQUIRED' });
    }
    const res = await invokeViaToolGateway({
      token,
      toolName: body.toolName,
      args: body.args || {},
    });
    return reply.code(res.httpStatus).send(ToolGatewayResponseSchema.parse(res));
  });

  // ==========================================
  // Agent OS v2.0 Phase 1: Proposals API
  // ==========================================

  app.get('/api/v1/proposals', async (req) => {
    const q = req.query as { status?: string; workflowRunId?: string; sourceRunId?: string; limit?: string };
    return ProposalListResponseSchema.parse({
      data: listProposals({
        status: q.status,
        workflowRunId: q.workflowRunId,
        sourceRunId: q.sourceRunId,
        limit: q.limit ? Number(q.limit) : 50,
      }),
    });
  });

  app.post('/api/v1/proposals', async (req, reply) => {
    const body = CreateProposalInputSchema.parse(req.body ?? {});
    try {
      return ProposalMutationResponseSchema.parse({ data: createProposal(body) });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.get('/api/v1/proposals/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const detail = getProposalDetail(id);
    if (!detail) return reply.code(404).send({ error: 'PROPOSAL_NOT_FOUND' });
    return ProposalDetailResponseSchema.parse({ data: detail });
  });

  // 严格遵循 v2.0：审批接口只接收决策备注，不允许客户端篡改 payload
  app.post('/api/v1/proposals/:id/approve', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = ProposalDecisionInputSchema.parse(req.body ?? {});
    try {
      return ProposalApproveResponseSchema.parse({
        data: await approveProposal(id, body.decisionNote || 'Approved by user'),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.post('/api/v1/proposals/:id/reject', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = ProposalDecisionInputSchema.parse(req.body ?? {});
    try {
      return ProposalRejectResponseSchema.parse({
        data: await rejectProposal(id, body.decisionNote || 'Rejected by user'),
      });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  // --- Workbench MCP Server（必须携带内部密钥或合法 CapabilityToken） ---
  app.get('/mcp/tools', async (req, reply) => {
    if (!resolveMcpAuth(req.headers)) return reply.code(401).send({ error: 'UNAUTHORIZED' });
    return McpToolsResponseSchema.parse({ tools: listMcpTools() });
  });

  app.get('/mcp/resources', async (req, reply) => {
    if (!resolveMcpAuth(req.headers)) return reply.code(401).send({ error: 'UNAUTHORIZED' });
    const { uri } = req.query as { uri: string };
    return McpResourceResponseSchema.parse({ ok: true, uri, data: readMcpResource(uri) });
  });

  app.post('/mcp/tools/:name', async (req, reply) => {
    const { name } = req.params as { name: string };
    const auth = resolveMcpAuth(req.headers);
    if (!auth) {
      return reply.code(401).send({ ok: false, error: 'UNAUTHORIZED' });
    }
    if (auth.kind === 'capability') {
      // 带 CapabilityToken 的调用统一走 ToolGateway：只读白名单执行，写工具转 Proposal。
      const res = await invokeViaToolGateway({
        token: auth.token,
        toolName: name,
        args: (req.body || {}) as Record<string, unknown>,
      });
      return reply.code(res.httpStatus).send(McpToolEndpointResponseSchema.parse(res));
    }
    try {
      const out = await invokeMcpTool(name, (req.body || {}) as Record<string, unknown>);
      return McpToolEndpointResponseSchema.parse(out);
    } catch (err) {
      return reply.code(400).send(
        McpToolEndpointResponseSchema.parse({ ok: false, error: (err as Error).message })
      );
    }
  });

  app.post('/mcp', async (req, reply) => {
    const auth = resolveMcpAuth(req.headers);
    if (!auth) {
      return reply.code(401).send({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32001, message: 'UNAUTHORIZED' },
      });
    }
    const rpc = req.body as { id?: string | number; method: string; params?: any };
    const rpcOk = (id: string | number | undefined, result: unknown) =>
      McpRpcResponseSchema.parse({ jsonrpc: '2.0', id, result });
    const rpcErr = (id: string | number | undefined, code: number, message: string) =>
      McpRpcResponseSchema.parse({ jsonrpc: '2.0', id, error: { code, message } });
    try {
      if (rpc.method === 'tools/list') {
        return rpcOk(rpc.id, { tools: listMcpTools() });
      }
      if (rpc.method === 'tools/call') {
        if (auth.kind === 'capability') {
          const out = await invokeViaToolGateway({
            token: auth.token,
            toolName: rpc.params.name,
            args: rpc.params.arguments || {},
          });
          if (!out.ok) {
            return rpcErr(rpc.id, out.httpStatus, out.error);
          }
          return rpcOk(rpc.id, { content: [{ type: 'text', text: JSON.stringify(out) }] });
        }
        const res = await invokeMcpTool(rpc.params.name, rpc.params.arguments || {});
        return rpcOk(rpc.id, { content: [{ type: 'text', text: JSON.stringify(res.data) }] });
      }
      if (rpc.method === 'resources/read') {
        const data = readMcpResource(rpc.params.uri);
        return rpcOk(rpc.id, {
          contents: [{ uri: rpc.params.uri, text: JSON.stringify(data) }],
        });
      }
      return rpcErr(rpc.id, -32601, `Unknown method: ${rpc.method}`);
    } catch (err) {
      return rpcErr(rpc.id, -32000, (err as Error).message);
    }
  });

  // --- M3 SPA 静态回退（仅当 apps/web/dist/index.html 存在时，支持客户端路由直刷） ---
  app.setNotFoundHandler((req, reply) => {
    const urlPath = req.url.split('?')[0];
    if (urlPath.startsWith('/api/') || urlPath.startsWith('/mcp')) {
      return reply.code(404).send({ error: 'ROUTE_NOT_FOUND', path: urlPath });
    }
    const distIdx = getWebDistIndex();
    if (distIdx && req.method === 'GET') {
      const maybeStatic = path.resolve(config.webDistDir, urlPath.replace(/^\/+/, ''));
      if (isInsideDir(config.webDistDir, maybeStatic) && fs.existsSync(maybeStatic) && fs.statSync(maybeStatic).isFile()) {
        const ext = path.extname(maybeStatic).toLowerCase();
        return reply.type(MIME_MAP[ext] || 'application/octet-stream').send(fs.createReadStream(maybeStatic));
      }
      return reply
        .header('Cache-Control', 'no-store')
        .type('text/html; charset=utf-8')
        .send(fs.readFileSync(distIdx, 'utf-8'));
    }
    return reply.code(404).send({ error: 'NOT_FOUND', path: urlPath });
  });
}
