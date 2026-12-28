import { eq } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { agentRuns } from '../../db/schema.js';
import { invokeMcpTool, listMcpTools } from '../../mcp/server.js';
import { verifyCapabilityToken } from '../orchestrator/capability-token-service.js';
import { appendRunEvent } from '../orchestrator/run-state-machine.js';
import { createProposal, type ProposalOperation } from '../proposals/proposal-service.js';

/**
 * 外部 Harness 只能直接调用“真正的只读”工具。
 * 使用显式白名单：未列入此集合的所有工具都会进入 Proposal 防火墙。
 */
export const READ_ONLY_TOOL_NAMES: ReadonlySet<string> = new Set([
  'workbench.profile.get_brief',
  'workbench.explore.list_ideas',
  'workbench.schedule.check',
  'workbench.goals.get_workspace',
  'workbench.tasks.list',
  'workbench.memory.search',
  'workbench.knowledge.search',
  'workbench.assets.search',
  'workbench.resources.list_tools',
  'workbench.resources.list_skills',
  'workbench.resources.browse_assets',
  'workbench.metrics.aggregate_review',
  'workbench.fast_lane.classify',
  'workbench.fast_lane.bill_tag',
]);

interface WriteProposalMapping {
  operation: ProposalOperation;
  targetType: string;
  riskLevel: 'R2' | 'R3';
}

/**
 * 能映射到现有领域命令的写工具；其余写工具统一走 mcp_tool_call 提案等待人工审批。
 * 注意：Phase 0 安全优先，任何 R2/R3 写工具绝不直接执行。
 */
const WRITE_TOOL_TO_PROPOSAL_OP: Record<string, WriteProposalMapping> = {
  'workbench.tasks.create_idea': { operation: 'task.create', targetType: 'task', riskLevel: 'R2' },
  'workbench.tasks.create': { operation: 'task.create', targetType: 'task', riskLevel: 'R2' },
  'workbench.tasks.update_fields': { operation: 'task.update_fields', targetType: 'task', riskLevel: 'R2' },
  'workbench.tasks.promote': { operation: 'task.promote', targetType: 'task', riskLevel: 'R2' },
  'workbench.goals.create': { operation: 'goal.create', targetType: 'goal', riskLevel: 'R2' },
  'workbench.memory.confirm': { operation: 'memory.confirm', targetType: 'memory', riskLevel: 'R2' },
};

const HIGH_RISK_WRITE_TOOLS: ReadonlySet<string> = new Set([
  'workbench.dev.merge_main',
  'workbench.schedule.commit_plan',
  'workbench.tasks.complete_closure',
]);

export interface ToolGatewayInvokeInput {
  token: string;
  toolName: string;
  args: Record<string, unknown>;
}

function pickTargetId(args: Record<string, unknown>): string | undefined {
  for (const key of ['taskId', 'id', 'goalId', 'memoryId', 'approvalId', 'artifactId', 'runId']) {
    const value = args[key];
    if (typeof value === 'string' && value) return value;
  }
  return undefined;
}

function interceptorResult(
  runId: string,
  executorId: string,
  toolName: string,
  args: Record<string, unknown>,
  mapping: WriteProposalMapping | null
) {
  const operation: ProposalOperation = mapping?.operation ?? 'mcp_tool_call';
  const riskLevel = mapping?.riskLevel ?? (HIGH_RISK_WRITE_TOOLS.has(toolName) ? 'R3' : 'R2');
  const targetType = mapping?.targetType ?? 'mcp_tool_call';
  const payload =
    operation === 'mcp_tool_call'
      ? { toolName, args }
      : args;

  const { proposal } = createProposal({
    sourceRunId: runId,
    operation,
    targetType,
    targetId: pickTargetId(args),
    baseVersion:
      args.expectedVersion !== undefined ? Number(args.expectedVersion) : undefined,
    riskLevel,
    rationale: `外部执行器 (${executorId}) 通过 Tool Gateway 请求执行 ${toolName}，已由只读白名单防火墙拦截，等待人工审批。`,
    payload,
  });

  return {
    ok: true as const,
    httpStatus: 202,
    mode: 'proposal_intercepted' as const,
    proposalId: proposal.id,
    payloadHash: proposal.payloadHash,
    status: 'pending_approval',
  } as const;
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

  const runId: string = check.runId!;
  const run = db.select().from(agentRuns).where(eq(agentRuns.id, runId)).get();
  const rootRunId = run?.rootRunId || runId;

  appendRunEvent({
    runId,
    rootRunId,
    type: 'tool.requested',
    payload: {
      toolName: input.toolName,
      executorId: check.executorId,
      via: 'tool_gateway',
    },
  });

  // 只读白名单直接放行；其余所有已知工具全部进入 Proposal 防火墙。
  if (!READ_ONLY_TOOL_NAMES.has(input.toolName)) {
    const knownTool = listMcpTools().some((tool) => tool.name === input.toolName);
    if (!knownTool) {
      return {
        ok: false as const,
        httpStatus: 404,
        error: `MCP_TOOL_NOT_FOUND: ${input.toolName}`,
      };
    }
    const mapping = WRITE_TOOL_TO_PROPOSAL_OP[input.toolName] || null;
    return interceptorResult(runId, check.executorId || 'unknown', input.toolName, input.args || {}, mapping);
  }

  try {
    const out = await invokeMcpTool(input.toolName, input.args || {});
    appendRunEvent({
      runId,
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
      runId,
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
