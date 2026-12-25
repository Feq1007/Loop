import { z } from 'zod';
import { ApiDataSchema } from './common.js';
import { TaskSchema } from './tasks.js';

const GoalMetricSchema = z
  .object({
    name: z.string(),
    baseline: z.number(),
    target: z.number(),
    current: z.number(),
    unit: z.string(),
  })
  .strict();

export const GoalSchema = z
  .object({
    id: z.string(),
    workspaceId: z.string(),
    title: z.string(),
    description: z.string().nullable(),
    status: z.string(),
    priority: z.number().int(),
    startDate: z.string().nullable(),
    targetDate: z.string().nullable(),
    metricsJson: z.array(GoalMetricSchema),
    metaJson: z.record(z.string(), z.unknown()).nullable(),
    version: z.number().int(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const MilestoneSchema = z
  .object({
    id: z.string(),
    stageId: z.string(),
    title: z.string(),
    status: z.string(),
    targetDate: z.string().nullable(),
    achievedAt: z.string().nullable(),
  })
  .strict();

export const GoalStageSchema = z
  .object({
    id: z.string(),
    goalId: z.string(),
    title: z.string(),
    outcome: z.string(),
    sortOrder: z.number().int(),
    targetDate: z.string().nullable(),
    createdAt: z.string(),
  })
  .strict();

export const GoalStageWithMilestonesSchema = GoalStageSchema.extend({
  milestones: z.array(MilestoneSchema),
}).strict();

export const GoalLinkedTaskSchema = TaskSchema.extend({
  weight: z.number(),
  stageId: z.string().nullable(),
  isPrimary: z.boolean(),
}).strict();

export const GoalMaterialSchema = z
  .object({
    id: z.string(),
    taskId: z.string(),
    taskDisplayCode: z.string(),
    taskTitle: z.string(),
    artifactType: z.string(),
    title: z.string(),
    vaultPath: z.string(),
    mimeType: z.string().nullable(),
    metaJson: z.record(z.string(), z.unknown()).nullable(),
    createdAt: z.string(),
  })
  .strict();
export type GoalMaterial = z.infer<typeof GoalMaterialSchema>;

export const GoalDetailSchema = z
  .object({
    goal: GoalSchema,
    stages: z.array(GoalStageWithMilestonesSchema),
    tasks: z.array(GoalLinkedTaskSchema),
    materials: z.array(GoalMaterialSchema),
    sourceSessionId: z.string().nullable().optional(),
    workspacePath: z.string().nullable().optional(),
  })
  .strict();

export const GoalListItemSchema = GoalSchema.extend({
  linkedTaskCount: z.number().int(),
  linkedTaskIds: z.array(z.string()),
  progressPct: z.number().int(),
  workspacePath: z.string().nullable().optional(),
}).strict();

export const GoalDetailResponseSchema = ApiDataSchema(GoalDetailSchema);
export const GoalListResponseSchema = ApiDataSchema(z.array(GoalListItemSchema));

const GoalStageInputSchema = z.object({
  id: z.string().min(1).optional(),
  title: z.string().trim().min(1),
  outcome: z.string().trim().min(1),
  targetDate: z.string().optional(),
  milestones: z
    .array(
      z.object({
        id: z.string().min(1).optional(),
        title: z.string().trim().min(1),
        targetDate: z.string().optional(),
        status: z.string().optional(),
      })
    )
    .optional(),
});

export const CreateGoalInputSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().optional(),
  priority: z.number().int().min(1).max(5).optional(),
  startDate: z.string().optional(),
  targetDate: z.string().optional(),
  stages: z.array(GoalStageInputSchema).optional(),
});

export const LinkTaskToGoalInputSchema = z.object({
  taskId: z.string().min(1),
  stageId: z.string().min(1).optional(),
  weight: z.number().positive().optional(),
  isPrimary: z.boolean().optional(),
});

export const LinkTaskToGoalResponseSchema = ApiDataSchema(
  z
    .object({
      ok: z.literal(true),
      goalId: z.string(),
      taskId: z.string(),
    })
    .strict()
);

export const UpdateGoalInputSchema = z.object({
  title: z.string().trim().min(1).optional(),
  description: z.string().nullable().optional(),
  priority: z.number().int().min(1).max(5).optional(),
  startDate: z.string().nullable().optional(),
  targetDate: z.string().nullable().optional(),
  stages: z.array(GoalStageInputSchema).optional(),
  expectedVersion: z.number().int().min(1).optional(),
});

export type UpdateGoalInput = z.infer<typeof UpdateGoalInputSchema>;
export type CreateGoalInput = z.infer<typeof CreateGoalInputSchema>;
export type LinkTaskToGoalInput = z.infer<typeof LinkTaskToGoalInputSchema>;
