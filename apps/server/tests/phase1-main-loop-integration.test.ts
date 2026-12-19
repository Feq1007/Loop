import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  ConfirmIdeaResponseSchema,
  GoalDetailResponseSchema,
  LinkTaskToGoalResponseSchema,
  MemoryListResponseSchema,
  MemoryResponseSchema,
  ParseJobCreateResponseSchema,
  PromoteIdeaTaskResponseSchema,
  ProposalApproveResponseSchema,
  ProposalDetailResponseSchema,
  ProposalRejectResponseSchema,
  ReviewGenerateResponseSchema,
  ScheduleCommitResponseSchema,
  ScheduleProposalResponseSchema,
  SessionAttachmentResponseSchema,
  SessionResponseSchema,
  TaskResponseSchema,
  TimeEntryResponseSchema,
  TypedTaskClosureResponseSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('Phase 1 main loop integration', () => {
  it('runs capture → explore/parse → goal/task → schedule → time → closure → review → memory → MCP gate', async () => {
    // 1. Capture
    const captureRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/tasks/idea',
      payload: {
        title: 'integration flash idea',
        goalNote: 'captured from quick capture',
        tags: ['integration'],
      },
    });
    expect(captureRes.statusCode).toBe(200);
    const captured = TaskResponseSchema.parse(captureRes.json()).data;

    // 2. Explore with isolated session space and async parse job
    const sessionRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: { agentProfile: 'integration_test_agent' },
    });
    expect(sessionRes.statusCode).toBe(200);
    const session = SessionResponseSchema.parse(sessionRes.json()).data;

    const attachmentRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/sessions/${session.id}/attachments`,
      payload: {
        fileName: 'integration-input.txt',
        mimeType: 'text/plain',
        base64Data: Buffer.from('integration attachment content').toString('base64'),
      },
    });
    expect(attachmentRes.statusCode).toBe(200);
    const attachment = SessionAttachmentResponseSchema.parse(attachmentRes.json()).data;
    expect(attachment.vaultPath).toContain(session.id);

    const parseRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/parse-jobs',
      payload: {
        sessionId: session.id,
        source: {
          type: 'attachment',
          vaultPath: attachment.vaultPath,
          fileName: 'integration-input.txt',
          mimeType: 'text/plain',
        },
        instruction: 'analyze integration attachment',
      },
    });
    expect(parseRes.statusCode).toBe(200);
    const parse = ParseJobCreateResponseSchema.parse(parseRes.json()).data;
    expect(parse.workspace.workspaceKind).toBe('session_temp');

    // Worker side is simulated; the parser itself is covered by Python tests.
    dbModule!.sqlite
      .prepare("UPDATE jobs SET status = 'completed', updated_at = ? WHERE id = ?")
      .run(new Date().toISOString(), parse.job.id);

    const confirmRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/sessions/${session.id}/confirm-idea`,
      payload: { title: 'integration explored idea', goalNote: 'from explore session' },
    });
    expect(confirmRes.statusCode).toBe(200);
    const confirmed = ConfirmIdeaResponseSchema.parse(confirmRes.json()).data;
    expect(confirmed.alreadyMaterialized).toBe(false);
    expect(confirmed.movedFiles.length).toBeGreaterThan(0);

    // 3. Promote into a real task and attach it to a goal
    const promotedRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/tasks/${confirmed.task.id}/promote`,
      payload: { targetCategoryDir: '05_开发计划' },
    });
    expect(promotedRes.statusCode).toBe(200);
    const promoted = PromoteIdeaTaskResponseSchema.parse(promotedRes.json()).data;
    const task = promoted.promotedTask;

    const goalRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/goals',
      payload: {
        title: 'integration goal',
        description: 'main loop integration goal',
        priority: 2,
        stages: [
          {
            title: 'stage one',
            outcome: 'deliver the loop',
            milestones: [{ title: 'milestone one' }],
          },
        ],
      },
    });
    expect(goalRes.statusCode).toBe(200);
    const goal = GoalDetailResponseSchema.parse(goalRes.json()).data;
    const stageId = goal.stages[0].id;

    const linkRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/goals/${goal.goal.id}/tasks`,
      payload: { taskId: task.id, stageId },
    });
    expect(linkRes.statusCode).toBe(200);
    expect(LinkTaskToGoalResponseSchema.parse(linkRes.json()).data.taskId).toBe(task.id);

    // 4. Deterministic schedule
    const proposalRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/schedule/propose',
      payload: {
        goalId: goal.goal.id,
        taskIds: [task.id],
        windowStart: new Date().toISOString(),
        windowEnd: new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString(),
        dailyEnergyBudget: 8,
        dailyFocusMinutes: 180,
      },
    });
    expect(proposalRes.statusCode).toBe(200);
    const proposal = ScheduleProposalResponseSchema.parse(proposalRes.json()).data;
    expect(proposal.allocations.some((slot) => slot.taskId === task.id)).toBe(true);

    const commitRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/schedule/commit',
      payload: { planVersionId: proposal.planVersionId, lockAllocations: true },
    });
    expect(commitRes.statusCode).toBe(200);
    const committed = ScheduleCommitResponseSchema.parse(commitRes.json()).data;
    expect(committed.alreadyConfirmed).toBe(false);

    // 5. Time entry
    const timeRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/time-entries',
      payload: {
        taskId: task.id,
        durationSecs: 1800,
        startedAt: new Date(Date.now() - 1800 * 1000).toISOString(),
        endedAt: new Date().toISOString(),
        note: 'integration focus block',
      },
    });
    expect(timeRes.statusCode).toBe(200);
    expect(TimeEntryResponseSchema.parse(timeRes.json()).data.taskId).toBe(task.id);

    // 6. Graded closure proof
    const closureRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/tasks/${task.id}/closure-proof`,
      payload: {
        closureType: 'file',
        proofValue: 'vault/artifacts/integration-proof.pdf',
        note: 'integration proof accepted',
      },
    });
    expect(closureRes.statusCode).toBe(200);
    const closed = TypedTaskClosureResponseSchema.parse(closureRes.json()).data;
    expect(closed.task.status).toBe('done');
    expect(closed.task.closureType).toBe('file');
    expect(closed.task.closureStatus).toBe('verified');

    // 7. Deterministic review, memory confirmation and scope retrieval
    const reviewRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/review/generate',
      payload: {},
    });
    expect(reviewRes.statusCode).toBe(200);
    const review = ReviewGenerateResponseSchema.parse(reviewRes.json()).data;
    expect(review.metrics.summary.completedCount).toBeGreaterThanOrEqual(1);
    expect(review.proposedMemory.memory.sourceType).toBe('action_review');

    const confirmMemoryRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/memories/${review.proposedMemory.memory.id}/confirm`,
      payload: { action: 'confirm' },
    });
    expect(confirmMemoryRes.statusCode).toBe(200);
    const confirmedMemory = MemoryResponseSchema.parse(confirmMemoryRes.json()).data;
    expect(confirmedMemory.confirmationStatus).toBe('user_confirmed');

    const memoriesRes = await app!.inject({
      method: 'GET',
      url: '/api/v1/memories?scope=global&confirmedOnly=true',
    });
    expect(memoriesRes.statusCode).toBe(200);
    expect(
      MemoryListResponseSchema.parse(memoriesRes.json()).data.some(
        (memory) => memory.id === confirmedMemory.id
      )
    ).toBe(true);

    // 8. External MCP/ToolGateway: read executes; write is intercepted as R2 Proposal
    const runRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/runtime/runs',
      payload: {
        prompt: 'integration external run',
        agentId: 'general_executor_agent',
        registerOnly: true,
      },
    });
    expect(runRes.statusCode).toBe(200);
    const run = runRes.json().data;

    const { issueCapabilityToken } = await import(
      '../src/ai-control/orchestrator/capability-token-service.js'
    );
    const token = issueCapabilityToken({
      runId: run.id,
      rootRunId: run.id,
      executorId: 'integration_executor',
      allowedTools: [
        'workbench.tasks.list',
        'workbench.tasks.update_fields',
        'workbench.dev.merge_main',
      ],
      ttlSeconds: 300,
    });

    const readRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/tool-gateway/invoke',
      headers: { 'x-capability-token': token.token },
      payload: { toolName: 'workbench.tasks.list', args: {} },
    });
    expect(readRes.statusCode).toBe(200);
    expect(readRes.json().mode).toBe('executed');

    const writeRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/tool-gateway/invoke',
      headers: { 'x-capability-token': token.token },
      payload: {
        toolName: 'workbench.tasks.update_fields',
        args: { taskId: task.id, progress: 'agent-proposed-progress' },
      },
    });
    expect(writeRes.statusCode).toBe(202);
    const intercepted = writeRes.json();
    expect(intercepted.mode).toBe('proposal_intercepted');
    expect(intercepted.proposalId).toBeTruthy();

    const beforeApproval = await app!.inject({
      method: 'GET',
      url: `/api/v1/tasks/${task.id}`,
    });
    expect(beforeApproval.json().data.task.progress).not.toBe('agent-proposed-progress');

    const approveRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/proposals/${intercepted.proposalId}/approve`,
      payload: { decisionNote: 'integration approval' },
    });
    expect(approveRes.statusCode).toBe(200);
    const approved = ProposalApproveResponseSchema.parse(approveRes.json()).data;
    expect(approved.proposal.status).toBe('executed');
    expect(approved.executionRecord.status).toBe('succeeded');

    const afterApproval = await app!.inject({
      method: 'GET',
      url: `/api/v1/tasks/${task.id}`,
    });
    expect(afterApproval.json().data.task.progress).toBe('agent-proposed-progress');

    // High-risk write tools are also intercepted as R3 proposals, never auto-executed.
    const r3Res = await app!.inject({
      method: 'POST',
      url: '/api/v1/tool-gateway/invoke',
      headers: { 'x-capability-token': token.token },
      payload: {
        toolName: 'workbench.dev.merge_main',
        args: { approvalId: 'apr_integration_placeholder' },
      },
    });
    expect(r3Res.statusCode).toBe(202);
    const r3Intercepted = r3Res.json();
    expect(r3Intercepted.mode).toBe('proposal_intercepted');

    const r3DetailRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/proposals/${r3Intercepted.proposalId}`,
    });
    expect(r3DetailRes.statusCode).toBe(200);
    const r3Detail = ProposalDetailResponseSchema.parse(r3DetailRes.json()).data;
    expect(r3Detail.proposal.riskLevel).toBe('R3');
    expect(r3Detail.proposal.operation).toBe('mcp_tool_call');
    expect(r3Detail.proposal.status).toBe('pending_approval');

    const r3RejectRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/proposals/${r3Intercepted.proposalId}/reject`,
      payload: { decisionNote: 'integration R3 reject' },
    });
    expect(r3RejectRes.statusCode).toBe(200);
    expect(ProposalRejectResponseSchema.parse(r3RejectRes.json()).data.proposal.status).toBe('rejected');

    // Capture task remains an inbox item independent from the explored idea.
    expect(captured.status).toBe('inbox');
  });
});
