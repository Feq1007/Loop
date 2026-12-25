import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  ConfirmIdeaResponseSchema,
  CreateSpokeTaskResponseSchema,
  JobSchema,
  KnowledgeSearchResponseSchema,
  KnowledgeSourceResponseSchema,
  MemoryResponseSchema,
  MobileHomeResponseSchema,
  PluginRecordResponseSchema,
  ProposalApproveResponseSchema,
  ProposeCandidateMemoryResponseSchema,
  PushDeviceResponseSchema,
  SentinelSweepResponseSchema,
  SessionResponseSchema,
  UploadMobileAttachmentResponseSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const AUTH_TOKEN = 'phase5-mobile-exit-gate-token';
const env = createIsolatedTestEnv('workplatform-phase5-exit-');
// Must set BEFORE importing config/app because config.authToken reads env at load time.
process.env.WORKPLATFORM_AUTH_TOKEN = AUTH_TOKEN;

let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;
let schemaModule: typeof import('../src/db/schema.js') | undefined;
let pushModule: typeof import('../src/domain/push-service.js') | undefined;
let taskModule: typeof import('../src/domain/task-service.js') | undefined;
let goalModule: typeof import('../src/domain/goal-service.js') | undefined;
const capturedPushes: Array<{ channel: string; url: string; body?: unknown }> = [];

const authHeaders = { Authorization: `Bearer ${AUTH_TOKEN}` };

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  schemaModule = await import('../src/db/schema.js');
  pushModule = await import('../src/domain/push-service.js');
  taskModule = await import('../src/domain/task-service.js');
  goalModule = await import('../src/domain/goal-service.js');

  pushModule.setPushTransportForTest((payload) => {
    capturedPushes.push(payload);
  });

  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  pushModule?.setPushTransportForTest(null);
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('Phase 5 Exit Gate: Mobile end-to-end closed loop', () => {
  it('completes auth -> capture/parse -> sentinel -> approve -> closure/memory -> SDUI actions', async () => {
    // 1. Auth enforcement: 401 without token, 200 with Bearer token
    const unauthRes = await app!.inject({ method: 'GET', url: '/api/v1/mobile/home' });
    expect(unauthRes.statusCode).toBe(401);

    const initHomeRes = await app!.inject({
      method: 'GET',
      url: '/api/v1/mobile/home',
      headers: authHeaders,
    });
    expect(initHomeRes.statusCode).toBe(200);
    MobileHomeResponseSchema.parse(initHomeRes.json());

    // 2. Register push device & upload attachment with triggerParse: true
    const devRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/mobile/devices',
      headers: authHeaders,
      payload: {
        deviceId: 'exit-gate-ios',
        platform: 'ios',
        pushToken: 'ExponentPushToken[exit-gate]',
        deviceName: 'Exit Gate iPhone',
      },
    });
    expect(devRes.statusCode).toBe(200);
    PushDeviceResponseSchema.parse(devRes.json());

    const uploadRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/mobile/attachments',
      headers: authHeaders,
      payload: {
        fileName: 'capture.txt',
        mimeType: 'text/plain',
        base64Data: Buffer.from('Exit Gate 移动端截图文本').toString('base64'),
        createIdeaTitle: 'Exit Gate 移动端捕获灵感',
        goalNote: '帮我提炼核心观点',
        triggerParse: true,
      },
    });
    expect(uploadRes.statusCode).toBe(200);
    const uploaded = UploadMobileAttachmentResponseSchema.parse(uploadRes.json()).data;
    expect(uploaded.createdIdea?.id).toBeTruthy();
    expect(uploaded.parseJobId).toBeTruthy();

    const jobRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/jobs?taskId=${encodeURIComponent(uploaded.createdIdea!.id)}`,
      headers: authHeaders,
    });
    expect(jobRes.statusCode).toBe(200);
    const parsedJobs = (jobRes.json() as { data: unknown[] }).data.map((j) => JobSchema.parse(j));
    expect(parsedJobs.some((j) => j.id === uploaded.parseJobId && j.jobType === 'content.parse')).toBe(
      true
    );

    // 3. Create session -> confirm Idea with createGoal: true -> create due-soon unscheduled task
    const sesRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      headers: authHeaders,
      payload: {},
    });
    expect(sesRes.statusCode).toBe(200);
    const session = SessionResponseSchema.parse(sesRes.json()).data;

    const confirmRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/sessions/${session.id}/confirm-idea`,
      headers: authHeaders,
      payload: {
        title: '完成移动端 Phase 5 验收目标',
        goalNote: '从手机会话直接立项',
        categoryDir: '01_idea记录',
        createGoal: true,
      },
    });
    expect(confirmRes.statusCode).toBe(200);
    const confirmedIdea = ConfirmIdeaResponseSchema.parse(confirmRes.json()).data;
    expect(confirmedIdea.goalId).toBeTruthy();

    const dueSoonTask = taskModule!.createCategoryTask({
      categoryDir: '05_开发计划',
      title: 'Exit Gate 临期未排期开发任务',
      dueAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      estimatedMinutes: 45,
      priority: 3,
      actorType: 'user',
    });
    goalModule!.linkTaskToGoal({
      goalId: confirmedIdea.goalId!,
      taskId: dueSoonTask.id,
      weight: 1,
    });

    // 4. Sentinel sweep detects DUE_SOON_UNSCHEDULED, generates schedule.lock proposal, pushes deepLink
    capturedPushes.length = 0;
    const sweepRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/sentinel/sweep',
      headers: authHeaders,
      payload: { force: true, notifyMobile: true, generateProposals: true },
    });
    expect(sweepRes.statusCode).toBe(200);
    const sweep = SentinelSweepResponseSchema.parse(sweepRes.json()).data;
    expect(sweep.alerts.some((a) => a.rule === 'DUE_SOON_UNSCHEDULED')).toBe(true);
    expect((sweep.createdProposalsCount ?? 0) >= 1).toBe(true);
    expect(capturedPushes.length).toBeGreaterThanOrEqual(1);
    const lastPushMsgs = capturedPushes[capturedPushes.length - 1].body as Array<{
      data: { deepLink: string };
    }>;
    expect(lastPushMsgs[0].data.deepLink).toBe('workplatform://approvals');

    // 5. Mobile home aggregates proposal + >= 5 plugin SDUI cards incl. wechat-writer -> approve locks schedule
    const homeRes = await app!.inject({
      method: 'GET',
      url: '/api/v1/mobile/home',
      headers: authHeaders,
    });
    expect(homeRes.statusCode).toBe(200);
    const home = MobileHomeResponseSchema.parse(homeRes.json()).data;
    expect(home.pluginCards.length).toBeGreaterThanOrEqual(5);
    expect(home.pluginCards.some((c) => c.pluginId === 'wechat-writer')).toBe(true);

    const lockProposal = (home.pendingProposals ?? []).find(
      (p) =>
        p.operation === 'approval.request' &&
        (p.payloadJson as Record<string, unknown>).capability === 'schedule.lock'
    );
    expect(lockProposal).toBeTruthy();

    const approveRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/proposals/${lockProposal!.id}/approve`,
      headers: authHeaders,
      payload: { decisionNote: 'Exit Gate 手机审批确认' },
    });
    expect(approveRes.statusCode).toBe(200);
    const approved = ProposalApproveResponseSchema.parse(approveRes.json()).data;
    expect(approved.proposal.status).toBe('executed');

    const allocRows = dbModule!.db.select().from(schemaModule!.scheduleAllocations).all();
    const targetPlanId = (lockProposal!.payloadJson as Record<string, unknown>).planVersionId;
    const lockedRows = allocRows.filter((a) => a.planVersionId === targetPlanId);
    expect(lockedRows.length).toBeGreaterThanOrEqual(1);
    expect(lockedRows.every((a) => a.locked)).toBe(true);

    // 6. Task closure proof + candidate review memory -> mobile home shows memory -> confirm memory
    const closureRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/tasks/${dueSoonTask.id}/closure-proof`,
      headers: authHeaders,
      payload: {
        closureType: 'check',
        note: 'Exit Gate 已验证闭环提交',
      },
    });
    expect(closureRes.statusCode).toBe(200);

    const memCandidateRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/memories/candidates',
      headers: authHeaders,
      payload: {
        scope: 'mobile_review',
        type: 'procedural',
        content: '临期未排期任务通过手机一键审批锁定时间块更不易拖延。',
        sourceType: 'exit_gate_review',
        confidence: 0.9,
      },
    });
    expect(memCandidateRes.statusCode).toBe(200);
    const candidate = ProposeCandidateMemoryResponseSchema.parse(memCandidateRes.json()).data;
    expect(candidate.memory.confirmationStatus).toBe('inferred');

    const homeAfterMemRes = await app!.inject({
      method: 'GET',
      url: '/api/v1/mobile/home',
      headers: authHeaders,
    });
    expect(homeAfterMemRes.statusCode).toBe(200);
    const homeAfterMem = MobileHomeResponseSchema.parse(homeAfterMemRes.json()).data;
    expect(homeAfterMem.pendingMemories.some((m) => m.id === candidate.memory.id)).toBe(true);

    const confirmMemRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/memories/${candidate.memory.id}/confirm`,
      headers: authHeaders,
      payload: { action: 'confirm' },
    });
    expect(confirmMemRes.statusCode).toBe(200);
    expect(MemoryResponseSchema.parse(confirmMemRes.json()).data.confirmationStatus).toBe(
      'user_confirmed'
    );

    // 7. SDUI quick actions: wechat-writer create task, wealth-ledger quick-add, reading FTS5 search
    const wechatTaskRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/plugins/wechat-writer/tasks',
      headers: authHeaders,
      payload: {
        title: 'Phase 5 重构复盘推文选题',
        estimatedMinutes: 60,
        priority: 2,
      },
    });
    expect(wechatTaskRes.statusCode).toBe(200);
    expect(CreateSpokeTaskResponseSchema.parse(wechatTaskRes.json()).data.task.ownerPluginId).toBe(
      'wechat-writer'
    );

    const ledgerRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/plugins/wealth-ledger/records',
      headers: authHeaders,
      payload: {
        direction: 'expense',
        category: '餐饮',
        amount: 32,
        note: '移动端速记午饭',
      },
    });
    expect(ledgerRes.statusCode).toBe(200);
    expect(PluginRecordResponseSchema.parse(ledgerRes.json()).data.pluginId).toBe('wealth-ledger');

    const srcRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/knowledge/sources',
      headers: authHeaders,
      payload: {
        sourceType: 'book',
        title: 'Exit Gate 系统思考笔记',
        chunks: [{ content: '主动反馈闭环能够显著降低移动端任务遗漏率。' }],
      },
    });
    expect(srcRes.statusCode).toBe(200);
    KnowledgeSourceResponseSchema.parse(srcRes.json());

    const searchRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/knowledge/search?q=${encodeURIComponent('反馈闭环')}`,
      headers: authHeaders,
    });
    expect(searchRes.statusCode).toBe(200);
    const hits = KnowledgeSearchResponseSchema.parse(searchRes.json()).data;
    expect(hits.length).toBeGreaterThanOrEqual(1);
  });
});
