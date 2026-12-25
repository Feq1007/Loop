import { z } from 'zod';
import { ApiDataSchema } from './common.js';
import { AgentRunSchema } from './runs.js';

const ExecutorIsolationSchema = z.enum(['none', 'process', 'container', 'remote']);

export const ExecutorCapabilitiesSchema = z
  .object({
    streaming: z.boolean(),
    resumable: z.boolean(),
    steerable: z.boolean(),
    supportsSubagents: z.boolean(),
    supportsMcp: z.boolean(),
    supportsArtifacts: z.boolean(),
    supportsHumanApprovalPause: z.boolean(),
    supportsCancel: z.boolean(),
    supportsEventCursor: z.boolean(),
    isolation: ExecutorIsolationSchema,
    maxConcurrency: z.number().int(),
    estimatedStartupLatencyMs: z.number(),
    unitOverheadCost: z.number(),
    automationEligible: z.boolean(),
  })
  .strict();

export const ExecutorDescriptorSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    kind: z.enum(['builtin', 'external']),
    capabilities: ExecutorCapabilitiesSchema,
    healthy: z.boolean(),
    latencyMs: z.number(),
    activeRuns: z.number().int(),
    reliabilityScore: z.number(),
    detail: z.string().optional(),
    binaryPath: z.string().nullable().optional(),
  })
  .strict();

const CapabilityTokenSchema = z
  .object({
    jti: z.string(),
    token: z.string(),
    expiresAt: z.string(),
    allowedTools: z.array(z.string()),
  })
  .strict();

export const RunEventSchema = z
  .object({
    seq: z.number().int(),
    eventId: z.string(),
    runId: z.string(),
    rootRunId: z.string(),
    type: z.string(),
    payloadJson: z.record(z.string(), z.unknown()),
    createdAt: z.string(),
  })
  .strict();

export const OrchestratorRunTreeSchema = z
  .object({
    run: AgentRunSchema,
    snapshot: z.unknown().nullable(),
    executorHandle: z.unknown().nullable(),
    childRuns: z.array(AgentRunSchema),
    eventsCount: z.number().int(),
    lastSeq: z.number().int(),
  })
  .strict();

export const StartOrchestratedRunInputSchema = z.object({
  prompt: z.string().trim().min(1),
  agentId: z.string().optional(),
  teamId: z.string().optional(),
  taskId: z.string().optional(),
  sessionId: z.string().optional(),
  workflowRunId: z.string().optional(),
  parentRunId: z.string().optional(),
  rootRunId: z.string().optional(),
  depth: z.number().int().nonnegative().optional(),
  mode: z.string().optional(),
  priority: z.number().int().optional(),
  preferredExecutor: z.enum(['builtin', 'external', 'auto']).optional(),
  preferredExecutorId: z.string().optional(),
  requiredIsolation: ExecutorIsolationSchema.optional(),
  heavyTask: z.boolean().optional(),
  allowedToolsOverride: z.array(z.string()).optional(),
  skillRefsOverride: z.array(z.string()).optional(),
  memoryScope: z.array(z.string()).optional(),
  artifactRefs: z.array(z.string()).optional(),
  reviewerIsolated: z.boolean().optional(),
  budget: z
    .object({
      maxTokens: z.number().optional(),
      maxCost: z.number().optional(),
      maxSteps: z.number().int().positive().optional(),
    })
    .optional(),
  deadlineAt: z.string().optional(),
  idempotencyKey: z.string().optional(),
  workspaceDir: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const OrchestratorStartResultSchema = z
  .object({
    run: AgentRunSchema,
    snapshot: z.unknown().nullable().optional(),
    routing: z.unknown().optional(),
    handle: z.unknown().optional(),
    capabilityToken: CapabilityTokenSchema.optional(),
    deduplicated: z.boolean(),
  })
  .strict();

export const OrchestratorEventsResponseSchema = z
  .object({
    data: z.array(RunEventSchema),
    nextCursor: z.number().int(),
  })
  .strict();

export const SteerRunInputSchema = z.object({
  message: z.string().trim().min(1),
});

export const SteerRunResultSchema = z
  .object({
    ok: z.literal(true),
    runId: z.string(),
    event: RunEventSchema,
  })
  .strict();

export const CancelRunInputSchema = z.object({
  reason: z.string().optional(),
});

export const CancelRunResultSchema = z
  .object({
    ok: z.literal(true),
    rootTargetId: z.string(),
    cancelledRunIds: z.array(z.string()),
    revokedTokensCount: z.number().int(),
    staleApprovalsCount: z.number().int(),
    staleProposalsCount: z.number().int(),
  })
  .strict();

export const ReconcileRunInputSchema = z.object({
  simulateLostFirst: z.boolean().optional(),
});

export const ReconcileRunResultSchema = z.object({
  outcome: z.string(),
  replayedEvents: z.number().int(),
  lastCursor: z.unknown().nullable().optional(),
  run: AgentRunSchema.nullable().optional(),
});

export const ReconcileSweepInputSchema = z.object({
  heartbeatTimeoutMs: z.number().int().positive().optional(),
});

export const ReconcileSweepResultSchema = z
  .object({
    sweptAt: z.string(),
    checkedStaleHandles: z.number().int(),
    reconciledRuns: z.array(
      z
        .object({
          runId: z.string(),
          outcome: z.string(),
        })
        .strict()
    ),
    expiredProposalsCount: z.number().int(),
    orphansCleaned: z.number().int(),
    pendingOrphans: z.number().int(),
  })
  .strict();

export const TokenVerifyInputSchema = z.object({
  token: z.string().optional(),
  requiredTool: z.string().optional(),
});

export const TokenVerifyResultSchema = z
  .object({
    valid: z.boolean(),
    reason: z.string().optional(),
    jti: z.string().optional(),
    runId: z.string().optional(),
    executorId: z.string().optional(),
    allowedTools: z.array(z.string()).optional(),
  })
  .strict();

export const HarnessExecutorIdSchema = z.enum([
  'agy-cli-harness',
  'codex-cli-harness',
  'builtin-python-langgraph',
  'deepseek-coding-harness',
]);

export const HarnessPrefsSchema = z
  .object({
    defaultExternalExecutorId: HarnessExecutorIdSchema,
    autoDispatchToCli: z.boolean(),
    customAgyPath: z.string().nullable().optional(),
    customCodexPath: z.string().nullable().optional(),
  })
  .strict();

export const UpdateHarnessPrefsInputSchema = HarnessPrefsSchema.partial();

export type HarnessExecutorId = z.infer<typeof HarnessExecutorIdSchema>;
export type HarnessPrefs = z.infer<typeof HarnessPrefsSchema>;
export type UpdateHarnessPrefsInput = z.infer<typeof UpdateHarnessPrefsInputSchema>;

export const UnifiedRunSummarySchema = z
  .object({
    id: z.string(),
    threadId: z.string(),
    agentId: z.string(),
    taskId: z.string().nullable(),
    sessionId: z.string().nullable(),
    executorId: z.string(),
    status: z.string(),
    mode: z.string(),
    prompt: z.string(),
    summary: z.string().nullable(),
    errorMessage: z.string().nullable(),
    stepCount: z.number().int(),
    eventsCount: z.number().int(),
    steerable: z.boolean(),
    startedAt: z.string(),
    finishedAt: z.string().nullable(),
    updatedAt: z.string(),
  })
  .strict();

export const UnifiedRunTimelineItemSchema = z
  .object({
    id: z.string(),
    source: z.enum(['step', 'event']),
    type: z.string(),
    summary: z.string(),
    toolName: z.string().nullable().optional(),
    payload: z.record(z.string(), z.unknown()).nullable().optional(),
    timestamp: z.string(),
  })
  .strict();

export type UnifiedRunSummary = z.infer<typeof UnifiedRunSummarySchema>;
export type UnifiedRunTimelineItem = z.infer<typeof UnifiedRunTimelineItemSchema>;

export const ExecutorListResponseSchema = ApiDataSchema(z.array(ExecutorDescriptorSchema));
export const HarnessPrefsResponseSchema = ApiDataSchema(HarnessPrefsSchema);
export const UnifiedRunListResponseSchema = ApiDataSchema(z.array(UnifiedRunSummarySchema));
export const UnifiedRunTimelineResponseSchema = ApiDataSchema(
  z.array(UnifiedRunTimelineItemSchema)
);
export const OrchestratorStartResponseSchema = ApiDataSchema(OrchestratorStartResultSchema);
export const OrchestratorRunTreeResponseSchema = ApiDataSchema(OrchestratorRunTreeSchema);
export const SteerRunResponseSchema = ApiDataSchema(SteerRunResultSchema);
export const CancelRunResponseSchema = ApiDataSchema(CancelRunResultSchema);
export const ReconcileRunResponseSchema = ApiDataSchema(ReconcileRunResultSchema);
export const ReconcileSweepResponseSchema = ApiDataSchema(ReconcileSweepResultSchema);
export const TokenVerifyResponseSchema = ApiDataSchema(TokenVerifyResultSchema);
