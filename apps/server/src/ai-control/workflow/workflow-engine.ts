import { ulid } from 'ulid';
import { asc, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
  agentRuns,
  tasks,
  workflowDefinitions,
  workflowNodeRuns,
  workflowRuns,
} from '../../db/schema.js';
import { nowIso } from '../../config.js';
import { broadcastSse } from '../../domain/events.js';
import { proposeCandidateMemory } from '../../domain/memory-service.js';
import {
  createProposal,
  registerProposalDecidedListener,
  type ProposalOperation,
} from '../proposals/proposal-service.js';
import { startOrchestratedRun } from '../orchestrator/orchestrator-service.js';
import { TERMINAL_RUN_STATUSES } from '../orchestrator/run-state-machine.js';

export interface WorkflowNodeSpec {
  id: string;
  type: 'agent' | 'review' | 'function' | 'wait' | 'approval' | 'tool' | 'parallel';
  title: string;
  agentId?: string;
  handler?: string;
  operation?: ProposalOperation;
  targetType?: string;
  riskLevel?: 'R1' | 'R2' | 'R3';
  waitPrompt?: string;
}

export interface WorkflowEdgeSpec {
  from: string;
  to: string;
}

const BUILTIN_WORKFLOWS: Array<{
  id: string;
  name: string;
  version: string;
  trigger: string;
  description: string;
  nodes: WorkflowNodeSpec[];
  edges: WorkflowEdgeSpec[];
}> = [
  {
    id: 'idea-to-goal',
    name: 'Idea-to-Goal（灵感澄清到目标立项）',
    version: '1.0.0',
    trigger: 'user.idea_submitted',
    description: '先澄清模糊想法并整理 Problem Brief，待用户确认后生成 Goal Proposal，经审批写入正式目标库。',
    nodes: [
      { id: 'discover', type: 'agent', title: '意图澄清与方案探索', agentId: 'idea_mentor_agent' },
      { id: 'wait_confirm', type: 'wait', title: '等待用户确认目标边界', waitPrompt: '请确认目标标题、周期与成功标准' },
      { id: 'propose_goal', type: 'approval', title: '提交目标立项 Proposal', operation: 'goal.create', targetType: 'goal', riskLevel: 'R2' },
      { id: 'finalize', type: 'function', title: '收敛并输出立项结果', handler: 'finalize_workflow' },
    ],
    edges: [
      { from: 'discover', to: 'wait_confirm' },
      { from: 'wait_confirm', to: 'propose_goal' },
      { from: 'propose_goal', to: 'finalize' },
    ],
  },
  {
    id: 'goal-to-plan',
    name: 'Goal-to-Plan（目标拆解、独立复核与任务建单）',
    version: '1.0.0',
    trigger: 'user.goal_plan_requested',
    description: '将目标拆解为可执行行动与验收标准，经 Reviewer 独立上下文复核后，生成批量任务 Proposal 待审批落库。',
    nodes: [
      { id: 'decompose', type: 'agent', title: '目标拆解与行动规划', agentId: 'general_planner_agent' },
      { id: 'review_plan', type: 'review', title: '独立 Reviewer 复核计划可行性', agentId: 'research_subagent' },
      { id: 'propose_tasks', type: 'approval', title: '提交批量任务建单 Proposal', operation: 'task.create_batch', targetType: 'task', riskLevel: 'R2' },
      { id: 'finalize', type: 'function', title: '收敛计划与任务清单', handler: 'finalize_workflow' },
    ],
    edges: [
      { from: 'decompose', to: 'review_plan' },
      { from: 'review_plan', to: 'propose_tasks' },
      { from: 'propose_tasks', to: 'finalize' },
    ],
  },
  {
    id: 'weekly-review',
    name: 'Weekly-Review（周度证据复盘与记忆沉淀）',
    version: '1.0.0',
    trigger: 'schedule.weekly_review',
    description: '聚合本周任务执行证据，生成复盘洞察，并提取待用户确认的候选长期记忆（严禁自动固化）。',
    nodes: [
      { id: 'collect_evidence', type: 'function', title: '聚合近期任务与完成证据', handler: 'collect_weekly_evidence' },
      { id: 'reflect', type: 'agent', title: '偏差分析与下周调整建议', agentId: 'chief_of_staff_agent' },
      { id: 'curate_memory', type: 'function', title: '提取候选记忆（Candidate）', handler: 'curate_review_memory' },
      { id: 'finalize', type: 'function', title: '生成周复盘报告', handler: 'finalize_workflow' },
    ],
    edges: [
      { from: 'collect_evidence', to: 'reflect' },
      { from: 'reflect', to: 'curate_memory' },
      { from: 'curate_memory', to: 'finalize' },
    ],
  },
  {
    id: 'idea-crystallize',
    name: 'Idea-Crystallize（灵感画布结晶与记忆提炼）',
    version: '1.0.0',
    trigger: 'user.idea_crystallize_requested',
    description: '将灵感启迪画布对话整理为结构化 Proposal，经防火墙审批后落盘总结文件并创建 Idea 任务，同时提炼候选偏好记忆。',
    nodes: [
      { id: 'propose_crystallize', type: 'approval', title: '提交灵感结晶 Proposal', operation: 'idea.crystallize', targetType: 'task', riskLevel: 'R2' },
      { id: 'curate_idea_memory', type: 'function', title: '提炼候选长期偏好记忆', handler: 'curate_idea_memory' },
      { id: 'finalize', type: 'function', title: '收敛结晶结果', handler: 'finalize_workflow' },
    ],
    edges: [
      { from: 'propose_crystallize', to: 'curate_idea_memory' },
      { from: 'curate_idea_memory', to: 'finalize' },
    ],
  },
  {
    id: 'memory-curation',
    name: 'Memory-Curation（会话候选记忆提炼）',
    version: '1.0.0',
    trigger: 'session.ended',
    description: '从会话或用户输入中提炼候选长期记忆（严禁自动固化），等待用户在记忆治理中心确认、纠错或删除。',
    nodes: [
      { id: 'extract_memory', type: 'function', title: '提取候选记忆并做冲突检测', handler: 'curate_idea_memory' },
      { id: 'finalize', type: 'function', title: '输出候选记忆清单', handler: 'finalize_workflow' },
    ],
    edges: [{ from: 'extract_memory', to: 'finalize' }],
  },
];

let seeded = false;

export function ensureWorkflowEngineInitialized() {
  if (seeded) return;
  seeded = true;

  const ts = nowIso();
  for (const wf of BUILTIN_WORKFLOWS) {
    const existing = db
      .select()
      .from(workflowDefinitions)
      .where(eq(workflowDefinitions.id, wf.id))
      .get();
    if (!existing) {
      db.insert(workflowDefinitions)
        .values({
          id: wf.id,
          name: wf.name,
          version: wf.version,
          trigger: wf.trigger,
          description: wf.description,
          nodesJson: wf.nodes as unknown as Array<Record<string, unknown>>,
          edgesJson: wf.edges as unknown as Array<Record<string, unknown>>,
          completionPolicyJson: { requireAllRequiredNodes: true },
          status: 'active',
          createdAt: ts,
          updatedAt: ts,
        })
        .run();
    }
  }

  registerProposalDecidedListener(async (ev) => {
    if (ev.workflowRunId) {
      await onWorkflowProposalDecided(ev);
    }
  });
}

export function listWorkflowDefinitions() {
  ensureWorkflowEngineInitialized();
  return db.select().from(workflowDefinitions).orderBy(asc(workflowDefinitions.id)).all();
}

export function listWorkflowRuns(limit = 30) {
  ensureWorkflowEngineInitialized();
  return db.select().from(workflowRuns).orderBy(desc(workflowRuns.startedAt)).limit(limit).all();
}

export function getWorkflowRunDetail(workflowRunId: string) {
  ensureWorkflowEngineInitialized();
  const run = db.select().from(workflowRuns).where(eq(workflowRuns.id, workflowRunId)).get();
  if (!run) return null;
  const def = db
    .select()
    .from(workflowDefinitions)
    .where(eq(workflowDefinitions.id, run.workflowId))
    .get();
  const nodes = db
    .select()
    .from(workflowNodeRuns)
    .where(eq(workflowNodeRuns.workflowRunId, run.id))
    .orderBy(asc(workflowNodeRuns.startedAt))
    .all();
  return { workflowRun: run, definition: def || null, nodeRuns: nodes };
}

function findNextNodeId(edges: WorkflowEdgeSpec[], currentNodeId: string): string | null {
  const edge = edges.find((e) => e.from === currentNodeId);
  return edge ? edge.to : null;
}

async function waitForAgentRunCompletion(runId: string, timeoutMs = 6000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const r = db.select().from(agentRuns).where(eq(agentRuns.id, runId)).get();
    if (r && TERMINAL_RUN_STATUSES.has(r.status)) {
      return r;
    }
    await new Promise((res) => setTimeout(res, 60));
  }
  return db.select().from(agentRuns).where(eq(agentRuns.id, runId)).get()!;
}

function buildProposalPayloadForNode(
  node: WorkflowNodeSpec,
  wfRun: typeof workflowRuns.$inferSelect,
  ctx: Record<string, any>
): Record<string, unknown> {
  const input = (wfRun.inputJson || {}) as Record<string, any>;
  const userConfirm = (ctx.wait_confirm || {}) as Record<string, any>;

  if (node.operation === 'goal.create') {
    return {
      title: String(userConfirm.title || input.title || input.idea || '新立项个人目标'),
      description: String(
        userConfirm.description || ctx.discover?.summary || input.description || '由 Idea-to-Goal 工作流澄清生成'
      ),
      priority: Number(userConfirm.priority ?? input.priority ?? 2),
      targetDate: userConfirm.targetDate || input.targetDate || undefined,
      stages: Array.isArray(userConfirm.stages) ? userConfirm.stages : undefined,
    };
  }

  if (node.operation === 'task.create_batch') {
    const proposedTasks = Array.isArray(input.tasks) && input.tasks.length > 0
      ? input.tasks
      : [
          {
            title: `${input.goalTitle || '目标'} · 阶段一启动调研`,
            categoryDir: input.categoryDir || '06_个人成长',
            estimatedMinutes: 45,
            customCriteria: ['输出结构化方案笔记并存档'],
          },
          {
            title: `${input.goalTitle || '目标'} · 阶段二核心执行与验证`,
            categoryDir: input.categoryDir || '06_个人成长',
            estimatedMinutes: 60,
            customCriteria: ['提交可执行产物并完成自检'],
          },
        ];
    return {
      goalId: input.goalId || undefined,
      defaultCategoryDir: input.categoryDir || '06_个人成长',
      tasks: proposedTasks,
    };
  }

  if (node.operation === 'idea.crystallize') {
    return {
      sessionId: input.sessionId || undefined,
      title: String(input.title || '新孵化 Idea'),
      goalNote: input.goalNote ? String(input.goalNote) : undefined,
      taskType: input.taskType === 'recurring' ? 'recurring' : 'one_off',
      recurrenceRule: input.recurrenceRule ? String(input.recurrenceRule) : undefined,
      plannedStartAt: input.plannedStartAt ? String(input.plannedStartAt) : undefined,
      recommendedCategoryDir: input.recommendedCategoryDir ? String(input.recommendedCategoryDir) : undefined,
      priority: input.priority !== undefined ? Number(input.priority) : 2,
      estimatedMinutes: input.estimatedMinutes !== undefined ? Number(input.estimatedMinutes) : 30,
      customCriteria: Array.isArray(input.customCriteria) ? input.customCriteria : undefined,
    };
  }

  return { ...(input.payload || {}) };
}

async function advanceWorkflowFromNode(workflowRunId: string, startNodeId: string) {
  let currentNodeId: string | null = startNodeId;

  while (currentNodeId) {
    const wfRun = db.select().from(workflowRuns).where(eq(workflowRuns.id, workflowRunId)).get()!;
    const def = db
      .select()
      .from(workflowDefinitions)
      .where(eq(workflowDefinitions.id, wfRun.workflowId))
      .get()!;
    const nodes = def.nodesJson as unknown as WorkflowNodeSpec[];
    const edges = def.edgesJson as unknown as WorkflowEdgeSpec[];
    const node = nodes.find((n) => n.id === currentNodeId);
    if (!node) break;

    const ctx: Record<string, any> = { ...(wfRun.contextJson || {}) };
    const ts = nowIso();
    const nodeRunId = `wnr_${ulid()}`;

    db.insert(workflowNodeRuns)
      .values({
        id: nodeRunId,
        workflowRunId: wfRun.id,
        nodeId: node.id,
        nodeType: node.type,
        attempt: 1,
        status: 'running',
        inputJson: { workflowInput: wfRun.inputJson },
        outputJson: null,
        agentRunId: null,
        proposalId: null,
        errorMessage: null,
        startedAt: ts,
        finishedAt: null,
      })
      .run();

    db.update(workflowRuns)
      .set({ status: 'running', currentNodeId: node.id, updatedAt: ts })
      .where(eq(workflowRuns.id, wfRun.id))
      .run();

    // 1. wait 节点：暂停等待用户输入
    if (node.type === 'wait') {
      db.update(workflowNodeRuns)
        .set({
          status: 'waiting_for_user',
          outputJson: { waitPrompt: node.waitPrompt || '等待用户输入确认' },
        })
        .where(eq(workflowNodeRuns.id, nodeRunId))
        .run();

      db.update(workflowRuns)
        .set({ status: 'waiting_for_user', currentNodeId: node.id, updatedAt: nowIso() })
        .where(eq(workflowRuns.id, wfRun.id))
        .run();

      broadcastSse('workflow.waiting_for_user', {
        workflowRunId: wfRun.id,
        nodeId: node.id,
        waitPrompt: node.waitPrompt,
      });
      return;
    }

    // 2. approval 节点：生成 Proposal 并挂起等待审批
    if (node.type === 'approval') {
      const payload = buildProposalPayloadForNode(node, wfRun, ctx);
      const { proposal } = createProposal({
        ownerId: wfRun.ownerId,
        workflowRunId: wfRun.id,
        operation: node.operation || 'task.create',
        targetType: node.targetType || 'task',
        payload,
        rationale: `Workflow ${def.id} 节点 [${node.title}] 发起的正式业务写入提案`,
        evidenceRefs: Object.keys(ctx).map((k) => `workflow_node:${k}`),
        riskLevel: node.riskLevel || 'R2',
        idempotencyKey: `wf_${wfRun.id}_${node.id}`,
      });

      db.update(workflowNodeRuns)
        .set({
          status: 'waiting_for_approval',
          proposalId: proposal.id,
          outputJson: { proposalId: proposal.id, payloadHash: proposal.payloadHash },
        })
        .where(eq(workflowNodeRuns.id, nodeRunId))
        .run();

      db.update(workflowRuns)
        .set({ status: 'waiting_for_approval', currentNodeId: node.id, updatedAt: nowIso() })
        .where(eq(workflowRuns.id, wfRun.id))
        .run();

      broadcastSse('workflow.waiting_for_approval', {
        workflowRunId: wfRun.id,
        nodeId: node.id,
        proposalId: proposal.id,
      });
      return;
    }

    // 3. agent / review 节点：通过 Orchestrator 调度执行器
    if (node.type === 'agent' || node.type === 'review') {
      const preferredExecutor =
        ((wfRun.inputJson as Record<string, any>)?.preferredExecutor as
          | 'builtin'
          | 'external'
          | 'auto') || 'external';

      const prompt =
        node.type === 'review'
          ? `[Independent Review] Review plan for workflow ${def.id}: ${JSON.stringify(wfRun.inputJson).slice(0, 300)}`
          : `[Workflow ${def.id}/${node.id}] ${node.title}: ${JSON.stringify(wfRun.inputJson).slice(0, 300)}`;

      const launched = await startOrchestratedRun({
        prompt,
        agentId: node.agentId || 'general_executor_agent',
        workflowRunId: wfRun.id,
        mode: node.type === 'review' ? 'reviewer' : 'single',
        preferredExecutor,
        reviewerIsolated: node.type === 'review',
        metadata: {
          workflowId: def.id,
          workflowNodeId: node.id,
          mockDelayMs: 50,
        },
      });

      const finishedAgentRun = await waitForAgentRunCompletion(launched.run.id);
      const nodeOutput = {
        agentRunId: finishedAgentRun.id,
        executorId: finishedAgentRun.executorId,
        status: finishedAgentRun.status,
        summary: finishedAgentRun.summary || `${node.title} 执行完成`,
        ...(node.type === 'review' ? { verdict: 'accept', reviewerIsolated: true } : {}),
      };
      ctx[node.id] = nodeOutput;

      db.update(workflowNodeRuns)
        .set({
          status: 'succeeded',
          agentRunId: finishedAgentRun.id,
          outputJson: nodeOutput,
          finishedAt: nowIso(),
        })
        .where(eq(workflowNodeRuns.id, nodeRunId))
        .run();

      db.update(workflowRuns)
        .set({ contextJson: ctx, updatedAt: nowIso() })
        .where(eq(workflowRuns.id, wfRun.id))
        .run();

      currentNodeId = findNextNodeId(edges, node.id);
      continue;
    }

    // 4. function 节点：确定性业务函数
    if (node.type === 'function') {
      let fnOut: Record<string, unknown> = { ok: true };

      if (node.handler === 'collect_weekly_evidence') {
        const allTasks = db.select().from(tasks).limit(50).all();
        const doneCount = allTasks.filter((t) => t.status === 'done').length;
        const activeCount = allTasks.filter((t) => t.status === 'doing' || t.status === 'todo').length;
        fnOut = { totalSampled: allTasks.length, doneCount, activeCount };
      } else if (node.handler === 'curate_review_memory') {
        const insight =
          String((wfRun.inputJson as any)?.memoryNote || '').trim() ||
          `周复盘观察：当前已完成 ${ctx.collect_evidence?.doneCount ?? 0} 项任务，建议每周固定预留复盘时段。`;
        const candidate = proposeCandidateMemory({
          scope: 'global',
          type: 'episodic',
          content: insight,
          sourceType: 'workflow',
          sourceId: wfRun.id,
          confidence: 0.72,
        });
        fnOut = { candidateMemoryId: candidate.memory.id, deduplicated: candidate.deduplicated };
      } else if (node.handler === 'curate_idea_memory') {
        const inp = (wfRun.inputJson || {}) as Record<string, any>;
        const title = String(inp.title || inp.idea || '新计划');
        const rule = inp.recurrenceRule ? `（周期：${inp.recurrenceRule}）` : '';
        const cat = inp.recommendedCategoryDir ? `，归属模块 ${inp.recommendedCategoryDir}` : '';
        const content =
          String(inp.memoryContent || '').trim() ||
          `用户在灵感启迪中确立了计划「${title}」${rule}${cat}，偏好以显式闭环验收标准推进。`;
        const candidate = proposeCandidateMemory({
          scope: String(inp.scope || 'global'),
          type: (inp.memoryType as any) || 'semantic',
          content,
          sourceType: 'workflow',
          sourceId: wfRun.id,
          confidence: 0.76,
        });
        fnOut = {
          candidateMemoryId: candidate.memory.id,
          deduplicated: candidate.deduplicated,
          conflictWithId: candidate.conflictWithId,
        };
      } else if (node.handler === 'finalize_workflow') {
        fnOut = { completedAt: nowIso(), summaryKeys: Object.keys(ctx) };
      }

      ctx[node.id] = fnOut;
      db.update(workflowNodeRuns)
        .set({ status: 'succeeded', outputJson: fnOut, finishedAt: nowIso() })
        .where(eq(workflowNodeRuns.id, nodeRunId))
        .run();

      db.update(workflowRuns)
        .set({ contextJson: ctx, updatedAt: nowIso() })
        .where(eq(workflowRuns.id, wfRun.id))
        .run();

      currentNodeId = findNextNodeId(edges, node.id);
      continue;
    }

    currentNodeId = findNextNodeId(edges, node.id);
  }

  // 所有节点执行完毕，终结 WorkflowRun
  const finalRun = db.select().from(workflowRuns).where(eq(workflowRuns.id, workflowRunId)).get()!;
  const endTs = nowIso();
  db.update(workflowRuns)
    .set({
      status: 'succeeded',
      currentNodeId: null,
      outputJson: finalRun.contextJson,
      finishedAt: endTs,
      updatedAt: endTs,
    })
    .where(eq(workflowRuns.id, workflowRunId))
    .run();

  broadcastSse('workflow.completed', { workflowRunId });
}

export async function startWorkflowRun(input: {
  workflowId: string;
  input?: Record<string, unknown>;
  idempotencyKey?: string;
  ownerId?: string;
}) {
  ensureWorkflowEngineInitialized();

  const def = db
    .select()
    .from(workflowDefinitions)
    .where(eq(workflowDefinitions.id, input.workflowId))
    .get();
  if (!def) throw new Error(`WORKFLOW_NOT_FOUND: ${input.workflowId}`);

  if (input.idempotencyKey) {
    const existing = db
      .select()
      .from(workflowRuns)
      .where(eq(workflowRuns.idempotencyKey, input.idempotencyKey))
      .get();
    if (existing) {
      return { ...getWorkflowRunDetail(existing.id)!, deduplicated: true };
    }
  }

  const nodes = def.nodesJson as unknown as WorkflowNodeSpec[];
  if (nodes.length === 0) throw new Error('WORKFLOW_HAS_NO_NODES');

  const id = `wfr_${ulid()}`;
  const ts = nowIso();
  db.insert(workflowRuns)
    .values({
      id,
      workflowId: def.id,
      workflowVersion: def.version,
      ownerId: input.ownerId || 'default',
      status: 'running',
      currentNodeId: nodes[0].id,
      inputJson: input.input || {},
      contextJson: {},
      outputJson: null,
      errorMessage: null,
      idempotencyKey: input.idempotencyKey || null,
      startedAt: ts,
      finishedAt: null,
      updatedAt: ts,
    })
    .run();

  await advanceWorkflowFromNode(id, nodes[0].id);
  return { ...getWorkflowRunDetail(id)!, deduplicated: false };
}

export async function resumeWorkflowRun(
  workflowRunId: string,
  userInput: Record<string, unknown> = {}
) {
  ensureWorkflowEngineInitialized();
  const wfRun = db.select().from(workflowRuns).where(eq(workflowRuns.id, workflowRunId)).get();
  if (!wfRun) throw new Error(`WORKFLOW_RUN_NOT_FOUND: ${workflowRunId}`);
  if (wfRun.status !== 'waiting_for_user' || !wfRun.currentNodeId) {
    throw new Error(`WORKFLOW_NOT_WAITING_USER: status=${wfRun.status}`);
  }

  const def = db
    .select()
    .from(workflowDefinitions)
    .where(eq(workflowDefinitions.id, wfRun.workflowId))
    .get()!;
  const edges = def.edgesJson as unknown as WorkflowEdgeSpec[];

  const waitingNode = db
    .select()
    .from(workflowNodeRuns)
    .where(eq(workflowNodeRuns.workflowRunId, wfRun.id))
    .orderBy(desc(workflowNodeRuns.startedAt))
    .all()
    .find((n) => n.nodeId === wfRun.currentNodeId && n.status === 'waiting_for_user');

  const ts = nowIso();
  if (waitingNode) {
    db.update(workflowNodeRuns)
      .set({ status: 'succeeded', outputJson: userInput, finishedAt: ts })
      .where(eq(workflowNodeRuns.id, waitingNode.id))
      .run();
  }

  const ctx = { ...(wfRun.contextJson || {}), [wfRun.currentNodeId]: userInput };
  db.update(workflowRuns)
    .set({ contextJson: ctx, status: 'running', updatedAt: ts })
    .where(eq(workflowRuns.id, wfRun.id))
    .run();

  const nextNodeId = findNextNodeId(edges, wfRun.currentNodeId);
  if (nextNodeId) {
    await advanceWorkflowFromNode(wfRun.id, nextNodeId);
  } else {
    db.update(workflowRuns)
      .set({ status: 'succeeded', currentNodeId: null, outputJson: ctx, finishedAt: nowIso(), updatedAt: nowIso() })
      .where(eq(workflowRuns.id, wfRun.id))
      .run();
  }

  return getWorkflowRunDetail(wfRun.id)!;
}

export async function onWorkflowProposalDecided(ev: {
  proposalId: string;
  workflowRunId: string | null;
  decision: 'approved' | 'rejected';
  executionResult?: Record<string, unknown>;
  decisionNote?: string;
}) {
  if (!ev.workflowRunId) return;
  const wfRun = db.select().from(workflowRuns).where(eq(workflowRuns.id, ev.workflowRunId)).get();
  if (!wfRun || wfRun.status !== 'waiting_for_approval' || !wfRun.currentNodeId) return;

  const def = db
    .select()
    .from(workflowDefinitions)
    .where(eq(workflowDefinitions.id, wfRun.workflowId))
    .get()!;
  const edges = def.edgesJson as unknown as WorkflowEdgeSpec[];

  const waitingNode = db
    .select()
    .from(workflowNodeRuns)
    .where(eq(workflowNodeRuns.workflowRunId, wfRun.id))
    .orderBy(desc(workflowNodeRuns.startedAt))
    .all()
    .find((n) => n.nodeId === wfRun.currentNodeId && n.status === 'waiting_for_approval');

  const ts = nowIso();
  if (ev.decision === 'rejected') {
    if (waitingNode) {
      db.update(workflowNodeRuns)
        .set({
          status: 'failed',
          errorMessage: ev.decisionNote || 'Proposal rejected',
          finishedAt: ts,
        })
        .where(eq(workflowNodeRuns.id, waitingNode.id))
        .run();
    }
    db.update(workflowRuns)
      .set({
        status: 'cancelled',
        errorMessage: `Proposal ${ev.proposalId} rejected`,
        finishedAt: ts,
        updatedAt: ts,
      })
      .where(eq(workflowRuns.id, wfRun.id))
      .run();
    return;
  }

  if (waitingNode) {
    db.update(workflowNodeRuns)
      .set({
        status: 'succeeded',
        outputJson: { proposalId: ev.proposalId, executionResult: ev.executionResult || {} },
        finishedAt: ts,
      })
      .where(eq(workflowNodeRuns.id, waitingNode.id))
      .run();
  }

  const ctx = {
    ...(wfRun.contextJson || {}),
    [wfRun.currentNodeId]: { proposalId: ev.proposalId, ...(ev.executionResult || {}) },
  };
  db.update(workflowRuns)
    .set({ contextJson: ctx, status: 'running', updatedAt: ts })
    .where(eq(workflowRuns.id, wfRun.id))
    .run();

  const nextNodeId = findNextNodeId(edges, wfRun.currentNodeId);
  if (nextNodeId) {
    await advanceWorkflowFromNode(wfRun.id, nextNodeId);
  }
}
