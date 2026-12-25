import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  JobSchema,
  MobileHomeResponseSchema,
  ProposalApproveResponseSchema,
  SentinelAlertsResponseSchema,
  SentinelSweepResponseSchema,
  UploadMobileAttachmentResponseSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv('workplatform-phase5-s1-');
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;
let schemaModule: typeof import('../src/db/schema.js') | undefined;
let pushModule: typeof import('../src/domain/push-service.js') | undefined;
let approvalModule: typeof import('../src/domain/approval-service.js') | undefined;
let taskModule: typeof import('../src/domain/task-service.js') | undefined;
let capturedPushes: Array<{ channel: string; url: string; body?: unknown }> = [];

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  schemaModule = await import('../src/db/schema.js');
  pushModule = await import('../src/domain/push-service.js');
  approvalModule = await import('../src/domain/approval-service.js');
  taskModule = await import('../src/domain/task-service.js');
  pushModule.setPushTransportForTest((payload) => {
    capturedPushes.push(payload);
  });
  app = await buildApp({ logger: false });
  await app.ready();
});

beforeEach(() => {
  capturedPushes = [];
});

afterAll(async () => {
  pushModule?.setPushTransportForTest(null);
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('Phase 5 Slice 5.1: proactive sentinel & mobile home sync', () => {
  it('detects all 6 sentinel rules, caps proposals at 3, stays idempotent, pushes approvals deepLink, and locks schedule on approve', async () => {
    const { eq } = await import('drizzle-orm');
    const now = Date.now();
    const isoInHours = (h: number) => new Date(now + h * 3600 * 1000).toISOString();

    // Register an active Expo push device to verify mock push routing
    const devRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/mobile/devices',
      payload: {
        deviceId: 'p5-test-phone',
        platform: 'ios',
        pushToken: 'ExponentPushToken[phase5-test]',
        deviceName: 'Phase 5 Test Phone',
      },
    });
    expect(devRes.statusCode).toBe(200);

    // Rule 1 + Rule 6: Due soon unscheduled (24h, active category, no allocation)
    const dueSoonTask = taskModule!.createCategoryTask({
      categoryDir: '05_开发计划',
      title: '临期未排期核心接口',
      dueAt: isoInHours(24),
      estimatedMinutes: 45,
      priority: 3,
      actorType: 'user',
    });

    // Extra due-soon tasks to verify MAX_PROPOSALS_PER_SWEEP = 3
    taskModule!.createCategoryTask({
      categoryDir: '05_开发计划',
      title: '临期未排期任务 B',
      dueAt: isoInHours(36),
      estimatedMinutes: 30,
      priority: 2,
      actorType: 'user',
    });
    taskModule!.createCategoryTask({
      categoryDir: '05_开发计划',
      title: '临期未排期任务 C',
      dueAt: isoInHours(40),
      estimatedMinutes: 30,
      priority: 2,
      actorType: 'user',
    });
    taskModule!.createCategoryTask({
      categoryDir: '05_开发计划',
      title: '临期未排期任务 D',
      dueAt: isoInHours(60),
      estimatedMinutes: 30,
      priority: 1,
      actorType: 'user',
    });

    // Rule 2: Chronic reschedule (>= 3)
    const chronicTask = taskModule!.createCategoryTask({
      categoryDir: '06_个人成长',
      title: '反复延期的阅读笔记',
      estimatedMinutes: 60,
      priority: 2,
      actorType: 'user',
    });
    dbModule!.db
      .update(schemaModule!.tasks)
      .set({ rescheduleCount: 4 })
      .where(eq(schemaModule!.tasks.id, chronicTask.id))
      .run();

    // Rule 3: Dependency blocked
    const upstream = taskModule!.createCategoryTask({
      categoryDir: '05_开发计划',
      title: '前置基础库',
      actorType: 'user',
    });
    const blocked = taskModule!.createCategoryTask({
      categoryDir: '05_开发计划',
      title: '被阻塞的下游任务',
      actorType: 'user',
    });
    dbModule!.db
      .update(schemaModule!.tasks)
      .set({ status: 'doing' })
      .where(eq(schemaModule!.tasks.id, blocked.id))
      .run();
    dbModule!.db
      .insert(schemaModule!.taskDependencies)
      .values({
        id: 'dep_p5_blocked_test',
        taskId: blocked.id,
        dependsOnTaskId: upstream.id,
        createdAt: new Date(now).toISOString(),
      })
      .run();

    // Rule 4: Approval stale (> 24h)
    const staleApproval = approvalModule!.createPendingApproval({
      capability: 'sentinel.manual_check',
      riskLevel: 'R2',
      targetType: 'task',
      targetId: blocked.id,
      title: '挂起超过一天的审批卡片',
      cardSchema: {},
      paramsSnapshot: {},
      idempotencyKey: 'p5_stale_approval_test',
    });
    dbModule!.db
      .update(schemaModule!.proposals)
      .set({ createdAt: isoInHours(-30) })
      .where(eq(schemaModule!.proposals.id, staleApproval.id))
      .run();
    capturedPushes = [];

    // Rule 5: Schedule conflict (two overlapping allocations within next 7 days)
    const confA = taskModule!.createCategoryTask({
      categoryDir: '03_视频制作',
      title: '冲突日程 A',
      estimatedMinutes: 60,
      actorType: 'user',
    });
    const confB = taskModule!.createCategoryTask({
      categoryDir: '03_视频制作',
      title: '冲突日程 B',
      estimatedMinutes: 60,
      actorType: 'user',
    });
    dbModule!.db
      .insert(schemaModule!.scheduleAllocations)
      .values([
        {
          id: 'alc_p5_conf_a',
          taskId: confA.id,
          startAt: isoInHours(10),
          endAt: isoInHours(12),
          energyCost: 2,
          locked: true,
          createdAt: new Date(now).toISOString(),
        },
        {
          id: 'alc_p5_conf_b',
          taskId: confB.id,
          startAt: isoInHours(11),
          endAt: isoInHours(13),
          energyCost: 2,
          locked: true,
          createdAt: new Date(now).toISOString(),
        },
      ])
      .run();

    // Verify GET /api/v1/sentinel/alerts covers all 6 rules
    const alertsRes = await app!.inject({ method: 'GET', url: '/api/v1/sentinel/alerts' });
    expect(alertsRes.statusCode).toBe(200);
    const alerts = SentinelAlertsResponseSchema.parse(alertsRes.json()).data;
    const rules = new Set(alerts.map((a) => a.rule));
    expect(rules.has('DEADLINE_AT_RISK')).toBe(true);
    expect(rules.has('CHRONIC_RESCHEDULE')).toBe(true);
    expect(rules.has('DEPENDENCY_BLOCKED')).toBe(true);
    expect(rules.has('APPROVAL_STALE')).toBe(true);
    expect(rules.has('SCHEDULE_CONFLICT')).toBe(true);
    expect(rules.has('DUE_SOON_UNSCHEDULED')).toBe(true);

    // First sweep: creates up to 3 restrained proposals and pushes approvals deepLink
    const sweep1Res = await app!.inject({
      method: 'POST',
      url: '/api/v1/sentinel/sweep',
      payload: { notifyMobile: true, force: true, generateProposals: true },
    });
    expect(sweep1Res.statusCode).toBe(200);
    const sweep1 = SentinelSweepResponseSchema.parse(sweep1Res.json()).data;
    expect(sweep1.createdProposalsCount).toBeGreaterThanOrEqual(1);
    expect(sweep1.createdProposalsCount).toBeLessThanOrEqual(3);
    expect(sweep1.createdProposalIds?.length).toBe(sweep1.createdProposalsCount);

    expect(capturedPushes.length).toBe(1);
    expect(capturedPushes[0].channel).toBe('expo');
    const messages = capturedPushes[0].body as Array<{ data: { deepLink: string; proposalIds: string[] } }>;
    expect(messages[0].data.deepLink).toBe('workplatform://approvals');
    expect(messages[0].data.proposalIds).toEqual(sweep1.createdProposalIds);

    // Second sweep on same day (even force: true): idempotent, 0 new proposals
    const sweep2Res = await app!.inject({
      method: 'POST',
      url: '/api/v1/sentinel/sweep',
      payload: { notifyMobile: false, force: true, generateProposals: true },
    });
    expect(sweep2Res.statusCode).toBe(200);
    const sweep2 = SentinelSweepResponseSchema.parse(sweep2Res.json()).data;
    expect(sweep2.createdProposalsCount).toBe(0);
    expect(sweep2.createdProposalIds).toEqual([]);

    // Mobile home returns pendingProposals, sentinelAlerts, and wechat-writer card
    const homeRes = await app!.inject({ method: 'GET', url: '/api/v1/mobile/home' });
    expect(homeRes.statusCode).toBe(200);
    const home = MobileHomeResponseSchema.parse(homeRes.json()).data;
    expect((home.pendingProposals ?? []).length).toBeGreaterThanOrEqual(sweep1.createdProposalsCount ?? 0);
    expect((home.sentinelAlerts ?? []).length).toBeGreaterThanOrEqual(6);
    expect(home.pluginCards.some((c) => c.pluginId === 'wechat-writer')).toBe(true);

    // Approve one schedule.lock proposal generated by sentinel -> writes locked schedule_allocations
    const scheduleLockProposal = (home.pendingProposals ?? []).find(
      (p) =>
        p.operation === 'approval.request' &&
        (p.payloadJson as Record<string, unknown>).capability === 'schedule.lock'
    );
    expect(scheduleLockProposal).toBeTruthy();

    const beforeAllocCount = dbModule!.db.select().from(schemaModule!.scheduleAllocations).all().length;
    const approveRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/proposals/${scheduleLockProposal!.id}/approve`,
      payload: { decisionNote: '手机一键确认排期' },
    });
    expect(approveRes.statusCode).toBe(200);
    const approved = ProposalApproveResponseSchema.parse(approveRes.json()).data;
    expect(approved.proposal.status).toBe('executed');
    expect(approved.result.allocatedCount).toBeGreaterThanOrEqual(1);

    const afterAllocs = dbModule!.db.select().from(schemaModule!.scheduleAllocations).all();
    expect(afterAllocs.length).toBeGreaterThan(beforeAllocCount);
    const lockedForPlan = afterAllocs.filter(
      (a) => a.planVersionId === (scheduleLockProposal!.payloadJson as Record<string, unknown>).planVersionId
    );
    expect(lockedForPlan.length).toBeGreaterThanOrEqual(1);
    expect(lockedForPlan.every((a) => a.locked)).toBe(true);
    expect(dueSoonTask.id).toBeTruthy();
  });

  it('creates a real content.parse job when mobile attachment requests triggerParse', async () => {
    const uploadRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/mobile/attachments',
      payload: {
        fileName: 'phase5-note.txt',
        mimeType: 'text/plain',
        base64Data: Buffer.from('移动端上传并触发异步解析').toString('base64'),
        createIdeaTitle: '移动端触发解析灵感',
        goalNote: '帮我提炼关键要点',
        triggerParse: true,
      },
    });
    expect(uploadRes.statusCode).toBe(200);
    const payload = UploadMobileAttachmentResponseSchema.parse(uploadRes.json()).data;
    expect(payload.createdIdea?.id).toBeTruthy();
    expect(payload.parseJobId).toBeTruthy();

    const jobsRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/jobs?taskId=${encodeURIComponent(payload.createdIdea!.id)}`,
    });
    expect(jobsRes.statusCode).toBe(200);
    const jobsBody = (jobsRes.json() as { data: unknown[] }).data.map((j) => JobSchema.parse(j));
    const parseJob = jobsBody.find((j) => j.id === payload.parseJobId);
    expect(parseJob).toBeTruthy();
    expect(parseJob?.jobType).toBe('content.parse');
  });
});
