import { eq } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { agentRuns } from '../../db/schema.js';
import { invokeMcpTool } from '../../mcp/server.js';
import { verifyCapabilityToken } from '../orchestrator/capability-token-service.js';
import { appendRunEvent } from '../orchestrator/run-state-machine.js';
import { createProposal, type ProposalOperation } from '../proposals/proposal-service.js';

/**
 * 外部 Harness 调用的高风险写入工具 -> 自动拦截转为 Proposal 防火墙
 */
const WRITE_TOOL_TO_PROPOSAL_OP: Record<
  string,
  { operation: ProposalOperation; targetType: string; riskLevel: 'R2' | 'R3' }
> = {
  'workbench.tasks.create': { operation: 'task.create', targetType: 'task', riskLevel: 'R2' },
  'workbench.tasks.create_idea': { operation: 'task.create', targetType: 'task', riskLevel: 'R2' },
  'workbench.tasks.update_fields': { operation: 'task.update_fields', targetType: 'task', riskLevel: 'R2' },
  'workbench.goals.create': { operation: 'goal.create', targetType: 'goal', riskLevel: 'R2' },
  'workbench.tasks.promote': { operation: 'task.promote', targetType: 'task', riskLevel: 'R2' },
};

export interface ToolGatewayInvokeInput {
  token: string;
  toolName: string;
  args: Record<string, unknown>;
}

export async function invokeViaToolGateway(input: ToolGatewayInvokeInput) {
  const check = verifyCapabilityToken(input.token, input.toolName);
  if (!check.valid || !check.runId) {
    if (check.runId) {
      const run = db.select().from(agentRuns).where(eq(agentRuns.id, check.runId)).get();
      if (run) {
        appendRunEvent({
          runId: run.id,
          rootRunId: run.rootRunId || run.id,
          type: 'tool.denied',
          payload: { toolName: input.toolName, reason: check.reason },
        });
      }
    }
    return {
      ok: false as const,
      httpStatus: 403,
      error: `CAPABILITY_TOKEN_DENIED: ${check.reason || 'UNAUTHORIZED'}`,
    };
  }

  const run = db.select().from(agentRuns).where(eq(agentRuns.id, check.runId)).get();
  const rootRunId = run?.rootRunId || check.runId;

  appendRunEvent({
    runId: check.runId,
    rootRunId,
    type: 'tool.requested',
    payload: {
      toolName: input.toolName,
      executorId: check.executorId,
      via: 'tool_gateway',
    },
  });

  // R2/R3 写入类工具：绝不允许外部 Harness 直接写业务表，强制转 Proposal 防火墙
  const mappedWrite = WRITE_TOOL_TO_PROPOSAL_OP[input.toolName];
  if (mappedWrite) {
    const { proposal } = createProposal({
      sourceRunId: check.runId,
      operation: mappedWrite.operation,
      targetType: mappedWrite.targetType,
      targetId: input.args.taskId ? String(input.args.taskId) : undefined,
      baseVersion:
        input.args.expectedVersion !== undefined ? Number(input.args.expectedVersion) : undefined,
      riskLevel: mappedWrite.riskLevel,
      rationale: `外部执行器 (${check.executorId}) 通过 Tool Gateway 请求执行 ${input.toolName}，已由写入防火墙拦截待审批。`,
      payload: input.args,
    });

    return {
      ok: true as const,
      httpStatus: 202,
      mode: 'proposal_intercepted' as const,
      proposalId: proposal.id,
      payloadHash: proposal.payloadHash,
      status: 'pending_approval',
    };
  }

  // R0/R1 允许的工具经 MCP 执行并记录审计事件
  try {
    const out = await invokeMcpTool(input.toolName, input.args || {});
    appendRunEvent({
      runId: check.runId,
      rootRunId,
      type: 'tool.completed',
      payload: {
        toolName: input.toolName,
        executorId: check.executorId,
        ok: true,
      },
    });
    return {
      ok: true as const,
      httpStatus: 200,
      mode: 'executed' as const,
      data: out.data,
    };
  } catch (err) {
    appendRunEvent({
      runId: check.runId,
      rootRunId,
      type: 'tool.failed',
      payload: {
        toolName: input.toolName,
        error: (err as Error).message,
      },
    });
    return {
      ok: false as const,
      httpStatus: 400,
      error: (err as Error).message,
    };
  }
}
