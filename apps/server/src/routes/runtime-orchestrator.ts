import type { FastifyInstance } from 'fastify';
import {
  AgentRunDetailResponseSchema,
  AgentRunListResponseSchema,
  AgentRunResponseSchema,
  AgentRunStepResponseSchema,
  CancelRunInputSchema,
  CancelRunResponseSchema,
  CreateProposalInputSchema,
  CreateRuntimeAgentInputSchema,
  CreateRuntimeSkillInputSchema,
  CreateRuntimeTeamInputSchema,
  ExecutorListResponseSchema,
  HarnessPrefsResponseSchema,
  InterruptRunInputSchema,
  OrchestratorEventsResponseSchema,
  OrchestratorRunTreeResponseSchema,
  OrchestratorStartResponseSchema,
  ProposalApproveResponseSchema,
  ProposalDecisionInputSchema,
  ProposalDetailResponseSchema,
  ProposalListResponseSchema,
  ProposalMutationResponseSchema,
  ProposalRejectResponseSchema,
  ReconcileRunInputSchema,
  ReconcileRunResponseSchema,
  ReconcileSweepInputSchema,
  ReconcileSweepResponseSchema,
  RecordRunStepInputSchema,
  ResumeRunInputSchema,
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
  StartAgentRunInputSchema,
  StartOrchestratedRunInputSchema,
  SteerRunInputSchema,
  SteerRunResponseSchema,
  TokenVerifyInputSchema,
  TokenVerifyResponseSchema,
  ToolGatewayInvokeInputSchema,
  ToolGatewayResponseSchema,
  UnifiedRunListResponseSchema,
  UnifiedRunTimelineResponseSchema,
  UpdateRunStatusInputSchema,
  UpdateHarnessPrefsInputSchema,
  UpdateRuntimeAgentInputSchema,
  UpdateRuntimeSkillInputSchema,
  UpdateRuntimeTeamInputSchema,
  UpsertCustomToolInputSchema,
} from '@workplatform/shared';
import { invokeViaToolGateway } from '../ai-control/gateway/tool-gateway-service.js';
import { verifyCapabilityToken } from '../ai-control/orchestrator/capability-token-service.js';
import {
  cancelOrchestratedRun,
  getHarnessPrefs,
  getOrchestratedRunTree,
  getUnifiedRunTimeline,
  listRunEventsAfter,
  listUnifiedRuns,
  reconcileOrchestratedRun,
  startOrchestratedRun,
  steerOrchestratedRun,
  updateHarnessPrefs,
} from '../ai-control/orchestrator/orchestrator-service.js';
import { runReconcileSweep } from '../ai-control/orchestrator/reconciler-worker.js';
import {
  approveProposal,
  createProposal,
  getProposalDetail,
  listProposals,
  rejectProposal,
} from '../ai-control/proposals/proposal-service.js';
import { executorRegistry } from '../ai-runtime/adapters/executor-registry.js';
import { sseBus } from '../domain/events.js';
import {
  deleteCustomTool,
  deleteRuntimeAgent,
  deleteRuntimeSkill,
  deleteRuntimeTeam,
  listAllRuntimeTools,
  listRuntimeAgents,
  listRuntimeSkills,
  listRuntimeTeams,
  upsertCustomTool,
  upsertRuntimeAgent,
  upsertRuntimeSkill,
  upsertRuntimeTeam,
} from '../domain/runtime-registry-service.js';
import {
  getAgentRunDetail,
  getRunControlState,
  interruptAgentRun,
  listAgentRuns,
  recordAgentRunStep,
  resumeAgentRun,
  startAgentRun,
  updateAgentRunStatus,
} from '../domain/runtime-run-service.js';
import { listMcpTools } from '../mcp/server.js';

export function registerRuntimeOrchestratorRoutes(app: FastifyInstance) {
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

  app.get('/api/v1/orchestrator/harness-prefs', async () => {
    return HarnessPrefsResponseSchema.parse({ data: getHarnessPrefs() });
  });

  app.put('/api/v1/orchestrator/harness-prefs', async (req, reply) => {
    const body = UpdateHarnessPrefsInputSchema.parse(req.body ?? {});
    try {
      return HarnessPrefsResponseSchema.parse({ data: updateHarnessPrefs(body) });
    } catch (err) {
      return reply.code(400).send({ error: (err as Error).message });
    }
  });

  app.get('/api/v1/orchestrator/runs', async (req) => {
    const q = req.query as {
      limit?: string;
      status?: string;
      taskId?: string;
      executorId?: string;
    };
    return UnifiedRunListResponseSchema.parse({
      data: listUnifiedRuns({
        limit: q.limit ? Number(q.limit) : 30,
        status: q.status,
        taskId: q.taskId,
        executorId: q.executorId,
      }),
    });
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

  app.get('/api/v1/orchestrator/runs/:runId/timeline', async (req, reply) => {
    const { runId } = req.params as { runId: string };
    const timeline = getUnifiedRunTimeline(runId);
    if (!timeline) return reply.code(404).send({ error: 'RUN_NOT_FOUND' });
    return UnifiedRunTimelineResponseSchema.parse({ data: timeline });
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
}
