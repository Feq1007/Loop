import { z } from 'zod';
import { ApiDataSchema } from './common.js';
import { CLOSURE_TYPES } from '../enums.js';
import { PluginManifestSchema } from '../plugin-manifest.js';

export const PluginRecordSchema = z
  .object({
    id: z.string(),
    pluginId: z.string(),
    taskId: z.string().nullable(),
    recordType: z.string(),
    dataJson: z.record(z.string(), z.unknown()),
    version: z.number().int(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const MobileHubCardSchema = z
  .object({
    schemaVersion: z.string(),
    pluginId: z.string(),
    title: z.string(),
    categoryDir: z.string().optional(),
    blocks: z.array(z.record(z.string(), z.unknown())),
  })
  .passthrough();

export const CreateWealthLedgerRecordInputSchema = z.object({
  date: z.string().optional(),
  direction: z.enum(['expense', 'income']).optional(),
  category: z.string().optional(),
  amount: z.number().optional(),
  merchant: z.string().optional(),
  note: z.string().optional(),
  rawText: z.string().optional(),
});
export type CreateWealthLedgerRecordInput = z.infer<typeof CreateWealthLedgerRecordInputSchema>;

export const ReverseWealthLedgerRecordInputSchema = z.object({
  reason: z.string().optional(),
});

export const ImportWealthBillsInputSchema = z.object({
  provider: z.enum(['alipay', 'wechat']),
  fileName: z.string().trim().min(1),
  base64Data: z.string().optional(),
  rawText: z.string().optional(),
  taskId: z.string().optional(),
});
export type ImportWealthBillsInput = z.infer<typeof ImportWealthBillsInputSchema>;

export const SpokeStageStateSchema = z
  .object({
    stageId: z.string(),
    done: z.boolean(),
    completedAt: z.string().nullable(),
    closureType: z.enum(CLOSURE_TYPES),
    summary: z.string().nullable(),
    evidenceRef: z.string().nullable(),
    artifactId: z.string().nullable(),
    updatedAt: z.string().nullable(),
  })
  .strict();
export type SpokeStageState = z.infer<typeof SpokeStageStateSchema>;

export const SpokeArtifactSummarySchema = z
  .object({
    id: z.string(),
    artifactType: z.string(),
    title: z.string(),
    vaultPath: z.string(),
    mimeType: z.string().nullable(),
    createdAt: z.string(),
  })
  .strict();
export type SpokeArtifactSummary = z.infer<typeof SpokeArtifactSummarySchema>;

export const SpokeAllocationSummarySchema = z
  .object({
    id: z.string(),
    startAt: z.string(),
    endAt: z.string(),
    locked: z.boolean(),
  })
  .strict();
export type SpokeAllocationSummary = z.infer<typeof SpokeAllocationSummarySchema>;

export const SpokeTaskSummarySchema = z
  .object({
    id: z.string(),
    displayCode: z.string(),
    title: z.string(),
    categoryDir: z.string(),
    ownerPluginId: z.string().nullable(),
    status: z.string(),
    closureStatus: z.string(),
    closureType: z.enum(CLOSURE_TYPES),
    progress: z.string().nullable(),
    goalNote: z.string().nullable(),
    vaultPath: z.string(),
    plannedStartAt: z.string().nullable(),
    dueAt: z.string().nullable(),
    estimatedMinutes: z.number().nullable(),
    actualMinutes: z.number().nullable(),
    priority: z.number().int(),
    updatedAt: z.string(),
  })
  .strict();
export type SpokeTaskSummary = z.infer<typeof SpokeTaskSummarySchema>;

export const SpokeTaskItemSchema = z
  .object({
    task: SpokeTaskSummarySchema,
    stages: z.array(SpokeStageStateSchema),
    completedStages: z.number().int(),
    totalStages: z.number().int(),
    progressPct: z.number().int(),
    currentStageId: z.string().nullable(),
    artifacts: z.array(SpokeArtifactSummarySchema),
    linkedGoalIds: z.array(z.string()),
    nextAllocation: SpokeAllocationSummarySchema.nullable(),
    recordVersion: z.number().int(),
  })
  .strict();
export type SpokeTaskItem = z.infer<typeof SpokeTaskItemSchema>;

export const SpokeWorkspaceMetricsSchema = z
  .object({
    totalTasks: z.number().int(),
    activeTasks: z.number().int(),
    doneTasks: z.number().int(),
    scheduledTasks: z.number().int(),
    totalArtifacts: z.number().int(),
  })
  .strict();
export type SpokeWorkspaceMetrics = z.infer<typeof SpokeWorkspaceMetricsSchema>;

export const SpokeWorkspaceSchema = z
  .object({
    plugin: PluginManifestSchema,
    metrics: SpokeWorkspaceMetricsSchema,
    tasks: z.array(SpokeTaskItemSchema),
    runtimeAgents: z.array(z.string()),
    runtimeSkills: z.array(z.string()),
  })
  .strict();
export type SpokeWorkspace = z.infer<typeof SpokeWorkspaceSchema>;

export const CreateSpokeTaskInputSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    goalNote: z.string().max(4000).optional(),
    priority: z.number().int().min(1).max(4).optional(),
    estimatedMinutes: z.number().int().min(5).max(960).optional(),
    dueAt: z.string().optional(),
    goalId: z.string().min(1).optional(),
    tags: z.array(z.string().trim().min(1)).max(20).optional(),
  })
  .strict();
export type CreateSpokeTaskInput = z.infer<typeof CreateSpokeTaskInputSchema>;

export const UpdateSpokeStageInputSchema = z
  .object({
    done: z.boolean(),
    closureType: z.enum(CLOSURE_TYPES).optional(),
    summary: z.string().max(2000).optional(),
    evidenceRef: z.string().max(2000).optional(),
    expectedVersion: z.number().int().optional(),
  })
  .strict();
export type UpdateSpokeStageInput = z.infer<typeof UpdateSpokeStageInputSchema>;

export const PushSpokeTaskScheduleInputSchema = z
  .object({
    stageId: z.string().min(1).optional(),
    startAt: z.string().min(1).optional(),
    durationMinutes: z.number().int().min(15).max(480).optional(),
    title: z.string().trim().min(1).max(200).optional(),
    note: z.string().max(1000).optional(),
  })
  .strict();
export type PushSpokeTaskScheduleInput = z.infer<typeof PushSpokeTaskScheduleInputSchema>;

export const RegisterSpokeArtifactInputSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    artifactType: z.string().trim().min(1).max(80).optional(),
    vaultPath: z.string().trim().min(1).max(500).optional(),
    fileName: z.string().trim().min(1).max(120).optional(),
    content: z.string().max(200_000).optional(),
    stageId: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    const hasVaultPath = Boolean(val.vaultPath);
    const hasFileAndContent = Boolean(val.fileName) && val.content !== undefined;
    if (!hasVaultPath && !hasFileAndContent) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Must provide either vaultPath or fileName with content',
      });
    }
  });
export type RegisterSpokeArtifactInput = z.infer<typeof RegisterSpokeArtifactInputSchema>;

export const TriggerSpokeStageAiInputSchema = z
  .object({
    stageId: z.string().min(1),
    prompt: z.string().max(4000).optional(),
    runTurn: z.boolean().optional(),
  })
  .strict();
export type TriggerSpokeStageAiInput = z.infer<typeof TriggerSpokeStageAiInputSchema>;

export const PluginListResponseSchema = ApiDataSchema(z.array(PluginManifestSchema));
export const PluginByCategoryResponseSchema = ApiDataSchema(PluginManifestSchema.nullable());
export const MobileHubCardResponseSchema = ApiDataSchema(MobileHubCardSchema);
export const PluginRecordListResponseSchema = ApiDataSchema(z.array(PluginRecordSchema));
export const PluginRecordResponseSchema = ApiDataSchema(PluginRecordSchema);
export const ReverseWealthLedgerRecordResponseSchema = ApiDataSchema(
  z
    .object({
      original: PluginRecordSchema,
      reversal: PluginRecordSchema,
    })
    .strict()
);
export const ImportWealthBillsResponseSchema = ApiDataSchema(
  z
    .object({
      batchId: z.string(),
      provider: z.string(),
      providerLabel: z.string(),
      fileName: z.string(),
      vaultPath: z.string(),
      parsedCount: z.number().int(),
      totalExpense: z.number(),
      totalIncome: z.number(),
      artifact: z.unknown(),
      evidence: z.unknown().nullable().optional(),
      sampleRecords: z.array(PluginRecordSchema),
    })
    .strict()
);

export const SpokeWorkspaceResponseSchema = ApiDataSchema(SpokeWorkspaceSchema);
export const CreateSpokeTaskResponseSchema = ApiDataSchema(SpokeTaskItemSchema);
export const UpdateSpokeStageResponseSchema = ApiDataSchema(SpokeTaskItemSchema);
export const PushSpokeTaskScheduleResponseSchema = ApiDataSchema(
  z
    .object({
      taskId: z.string(),
      stageId: z.string().nullable(),
      stageName: z.string().nullable(),
      allocation: z
        .object({
          id: z.string(),
          taskId: z.string(),
          startAt: z.string(),
          endAt: z.string(),
          locked: z.boolean(),
        })
        .strict(),
      conflicts: z.array(z.unknown()),
    })
    .strict()
);
export const RegisterSpokeArtifactResponseSchema = ApiDataSchema(
  z
    .object({
      artifact: SpokeArtifactSummarySchema,
      item: SpokeTaskItemSchema,
    })
    .strict()
);
export const TriggerSpokeStageAiResponseSchema = ApiDataSchema(
  z
    .object({
      sessionId: z.string(),
      taskId: z.string(),
      stageId: z.string(),
      agentId: z.string(),
      skillId: z.string().nullable(),
      prompt: z.string(),
      workerDispatched: z.boolean(),
      workerError: z.string().nullable(),
    })
    .strict()
);
