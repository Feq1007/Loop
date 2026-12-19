import { z } from 'zod';
import { ApiDataSchema } from './common.js';
import {
  RuntimeAgentSchema,
  RuntimeSkillSchema,
  RuntimeTeamSchema,
  RuntimeToolDescriptorSchema,
} from './runtime.js';

const BudgetLimitSchema = z
  .object({
    maxTokens: z.number().optional(),
    maxCost: z.number().optional(),
    maxSteps: z.number().optional(),
  })
  .strict();

const BudgetReservedSchema = z
  .object({
    tokens: z.number(),
    cost: z.number(),
  })
  .strict();

const BudgetUsedSchema = z
  .object({
    promptTokens: z.number(),
    completionTokens: z.number(),
    estimatedCost: z.number(),
    stepsUsed: z.number(),
  })
  .strict();

export const AgentRunSchema = z
  .object({
    id: z.string(),
    threadId: z.string(),
    rootRunId: z.string().nullable(),
    parentRunId: z.string().nullable(),
    workflowRunId: z.string().nullable(),
    snapshotId: z.string().nullable(),
    sessionId: z.string().nullable(),
    taskId: z.string().nullable(),
    agentId: z.string(),
    teamId: z.string().nullable(),
    mode: z.string(),
    prompt: z.string(),
    status: z.string(),
    executorSyncState: z.string(),
    executorId: z.string().nullable(),
    priority: z.number().int(),
    depth: z.number().int(),
    budgetLimitJson: BudgetLimitSchema.nullable(),
    budgetReservedJson: BudgetReservedSchema.nullable(),
    budgetUsedJson: BudgetUsedSchema.nullable(),
    deadlineAt: z.string().nullable(),
    version: z.number().int(),
    idempotencyKey: z.string().nullable(),
    traceId: z.string().nullable(),
    controlSignal: z.string(),
    steeringNote: z.string().nullable(),
    stepCount: z.number().int(),
    maxSteps: z.number().int(),
    summary: z.string().nullable(),
    errorMessage: z.string().nullable(),
    metaJson: z.record(z.string(), z.unknown()).nullable(),
    startedAt: z.string(),
    finishedAt: z.string().nullable(),
    updatedAt: z.string(),
  })
  .strict();

export const AgentRunStepSchema = z
  .object({
    id: z.string(),
    runId: z.string(),
    stepNo: z.number().int(),
    stepType: z.string(),
    toolName: z.string().nullable(),
    summary: z.string(),
    inputJson: z.record(z.string(), z.unknown()).nullable(),
    outputJson: z.record(z.string(), z.unknown()).nullable(),
    durationMs: z.number().int().nullable(),
    createdAt: z.string(),
  })
  .strict();

export const AgentRunDetailSchema = z
  .object({
    run: AgentRunSchema,
    steps: z.array(AgentRunStepSchema),
    childRuns: z.array(AgentRunSchema),
  })
  .strict();

export const RuntimeRunControlSchema = z
  .object({
    runId: z.string(),
    status: z.string(),
    controlSignal: z.string(),
    steeringNote: z.string().nullable(),
  })
  .strict();

export const RuntimeOverviewSchema = z
  .object({
    skills: z.array(RuntimeSkillSchema),
    agents: z.array(RuntimeAgentSchema),
    teams: z.array(RuntimeTeamSchema),
    tools: z.array(RuntimeToolDescriptorSchema),
    recentRuns: z.array(AgentRunSchema),
  })
  .strict();

export const StartAgentRunInputSchema = z.object({
  taskId: z.string().optional(),
  sessionId: z.string().optional(),
  agentId: z.string().optional(),
  teamId: z.string().optional(),
  prompt: z.string().trim().min(1),
  parentRunId: z.string().optional(),
  maxSteps: z.number().int().positive().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  workspacePath: z.string().optional(),
  registerOnly: z.boolean().optional(),
});

export const InterruptRunInputSchema = z.object({
  signal: z.enum(['pause', 'cancel', 'steer']).optional(),
  steeringNote: z.string().optional(),
});

export const ResumeRunInputSchema = z.object({
  steeringNote: z.string().optional(),
  decision: z.enum(['approved', 'rejected']).optional(),
  userDecision: z.record(z.string(), z.unknown()).optional(),
});

export const RecordRunStepInputSchema = z.object({
  stepNo: z.number().int().positive().optional(),
  stepType: z.string().min(1),
  toolName: z.string().optional(),
  summary: z.string().min(1),
  inputJson: z.record(z.string(), z.unknown()).optional(),
  outputJson: z.record(z.string(), z.unknown()).optional(),
  durationMs: z.number().int().nonnegative().optional(),
});

export const UpdateRunStatusInputSchema = z.object({
  status: z.enum([
    'queued',
    'running',
    'waiting_approval',
    'paused',
    'completed',
    'failed',
    'canceled',
  ]),
  summary: z.string().optional(),
  errorMessage: z.string().optional(),
  clearControlSignal: z.boolean().optional(),
  metaPatch: z.record(z.string(), z.unknown()).optional(),
});

export const RuntimeOverviewResponseSchema = ApiDataSchema(RuntimeOverviewSchema);
export const AgentRunResponseSchema = ApiDataSchema(AgentRunSchema);
export const AgentRunListResponseSchema = ApiDataSchema(z.array(AgentRunSchema));
export const AgentRunDetailResponseSchema = ApiDataSchema(AgentRunDetailSchema);
export const AgentRunStepResponseSchema = ApiDataSchema(AgentRunStepSchema);
export const RuntimeRunControlResponseSchema = ApiDataSchema(RuntimeRunControlSchema);
