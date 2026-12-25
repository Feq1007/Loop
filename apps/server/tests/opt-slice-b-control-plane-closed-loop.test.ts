import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  ProposalApproveResponseSchema,
  ProposalMutationResponseSchema,
  ToolGatewayResponseSchema,
  UnifiedRunListResponseSchema,
  UnifiedRunTimelineResponseSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv('workplatform-opt-slice-b-');
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;
let schemaModule: typeof import('../src/db/schema.js') | undefined;
let capTokenModule: typeof import('../src/ai-control/orchestrator/capability-token-service.js') | undefined;
let runServiceModule: typeof import('../src/domain/runtime-run-service.js') | undefined;

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  schemaModule = await import('../src/db/schema.js');
  capTokenModule = await import('../src/ai-control/orchestrator/capability-token-service.js');
  runServiceModule = await import('../src/domain/runtime-run-service.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('Slice B: proposal resume/mcp_tool_call fixes & unified run monitor', () => {
  it('executes approved mcp_tool_call proposal and emits approval.approved outbox event for LangGraph thread', async () => {
    const { eq } = await import('drizzle-orm');

    // Create a legacy runtime run (registerOnly=true so zero HTTP call to Python worker)
    const legacyRun = await runServiceModule!.startAgentRun({
      agentId: 'general_executor_agent',
      prompt: 'legacy run for monitor & cancel test',
      registerOnly: true,
    });
    runServiceModule!.recordAgentRunStep({
      runId: legacyRun.id,
      stepType: 'thought',
      toolName: 'workbench.tasks.list',
      summary: '检查现有任务清单',
    });

    // 1. Intercept an unmapped MCP write tool via Tool Gateway -> creates mcp_tool_call proposal
    const token = capTokenModule!.issueCapabilityToken({
      runId: legacyRun.id,
      rootRunId: legacyRun.id,
      executorId: 'agy-cli-harness',
      allowedTools: ['workbench.memory.propose_candidate'],
      workspaceDir: 'runs/test',
      artifactWritePrefix: 'artifacts/test/',
      ttlSeconds: 120,
    });

    const gwRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/tool-gateway/invoke',
      headers: { 'x-capability-token': token.token },
      payload: {
        toolName: 'workbench.memory.propose_candidate',
        args: {
          scope: 'global',
          type: 'semantic',
          content: '通过审批后真实执行的 mcp_tool_call 记忆',
          sourceType: 'slice_b_test',
        },
      },
    });
    expect(gwRes.statusCode).toBe(202);
    const intercepted = ToolGatewayResponseSchema.parse(gwRes.json());
    expect(intercepted.ok && intercepted.mode === 'proposal_intercepted').toBe(true);
    if (!intercepted.ok || intercepted.mode !== 'proposal_intercepted') return;

    const approveMcpRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/proposals/${intercepted.proposalId}/approve`,
      payload: { decisionNote: '批准执行 MCP 工具' },
    });
    expect(approveMcpRes.statusCode).toBe(200);
    const approvedMcp = ProposalApproveResponseSchema.parse(approveMcpRes.json()).data;
    expect(approvedMcp.proposal.status).toBe('executed');
    expect(approvedMcp.result.toolName).toBe('workbench.memory.propose_candidate');

    // 2. Approve approval.request proposal carrying workerThreadId -> emits domain_events + outbox_events
    const createAprRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/proposals',
      payload: {
        operation: 'approval.request',
        targetType: 'agent_run',
        targetId: legacyRun.id,
        riskLevel: 'R2',
        rationale: '测试唤醒 LangGraph Checkpointer',
        payload: {
          capability: 'workbench.schedule.commit_plan',
          workerThreadId: 'rt_test_wake_123',
          title: '挂起线程唤醒审批',
        },
      },
    });
    expect(createAprRes.statusCode).toBe(200);
    const aprProposal = ProposalMutationResponseSchema.parse(createAprRes.json()).data.proposal;

    const approveAprRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/proposals/${aprProposal.id}/approve`,
      payload: { decisionNote: '恢复线程' },
    });
    expect(approveAprRes.statusCode).toBe(200);

    const events = dbModule!.db
      .select()
      .from(schemaModule!.domainEvents)
      .where(eq(schemaModule!.domainEvents.aggregateId, aprProposal.id))
      .all();
    const wakeEvt = events.find((e) => e.eventType === 'approval.approved');
    expect(wakeEvt).toBeTruthy();
    expect((wakeEvt!.payloadJson as Record<string, unknown>).workerThreadId).toBe(
      'rt_test_wake_123'
    );

    const outboxRows = dbModule!.db
      .select()
      .from(schemaModule!.outboxEvents)
      .where(eq(schemaModule!.outboxEvents.eventType, 'approval.approved'))
      .all();
    expect(
      outboxRows.some(
        (row) => (row.payloadJson as Record<string, unknown>).workerThreadId === 'rt_test_wake_123'
      )
    ).toBe(true);

    // 3. Unified run list, timeline, and cancel bridge across legacy startAgentRun
    const runsRes = await app!.inject({ method: 'GET', url: '/api/v1/orchestrator/runs' });
    expect(runsRes.statusCode).toBe(200);
    const runs = UnifiedRunListResponseSchema.parse(runsRes.json()).data;
    const found = runs.find((r) => r.id === legacyRun.id);
    expect(found).toBeTruthy();
    expect(found?.executorId).toBe('builtin-python-langgraph');
    expect(found?.steerable).toBe(true);

    const timelineRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/orchestrator/runs/${legacyRun.id}/timeline`,
    });
    expect(timelineRes.statusCode).toBe(200);
    const timeline = UnifiedRunTimelineResponseSchema.parse(timelineRes.json()).data;
    expect(timeline.some((item) => item.toolName === 'workbench.tasks.list')).toBe(true);

    const cancelRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/orchestrator/runs/${legacyRun.id}/cancel`,
      payload: { reason: '用户从监控台取消' },
    });
    expect(cancelRes.statusCode).toBe(200);
    const cancelledRow = dbModule!.db
      .select()
      .from(schemaModule!.agentRuns)
      .where(eq(schemaModule!.agentRuns.id, legacyRun.id))
      .get();
    expect(['cancelled', 'canceled']).toContain(cancelledRow?.status);
  });
});
