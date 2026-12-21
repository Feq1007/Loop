import { z } from 'zod';
import { CLOSURE_STATUSES, CLOSURE_TYPES, TASK_STATUSES } from '../enums.js';
import { ApiDataSchema } from './common.js';
import { JobSchema } from './parse-jobs.js';

const TaskTypeSchema = z.enum(['one_off', 'recurring']);
const EditableTaskStatusSchema = z.enum(['inbox', 'todo', 'doing', 'canceled']);
const TodoItemSchema = z
  .object({
    id: z.string(),
    text: z.string(),
    done: z.boolean(),
  })
  .strict();
const ReferenceSchema = z
  .object({
    title: z.string().optional(),
    url: z.string(),
    note: z.string().optional(),
  })
  .strict();

export function isInboxFlash(task: { categoryDir: string; status: string; hasGoal?: boolean }): boolean {
  return task.categoryDir === '01_idea记录' && task.status === 'inbox' && !task.hasGoal;
}

export const TaskSchema = z
  .object({
    id: z.string(),
    workspaceId: z.string(),
    hasGoal: z.boolean().optional(),
    displayCode: z.string(),
    categoryDir: z.string(),
    parentDir: z.string().nullable(),
    vaultPath: z.string(),
    title: z.string(),
    goalNote: z.string().nullable(),
    progress: z.string().nullable(),
    tagsJson: z.array(z.string()),
    todosJson: z.array(TodoItemSchema),
    conclusionsJson: z.array(z.string()),
    referencesJson: z.array(ReferenceSchema),
    taskType: TaskTypeSchema,
    recurrenceRule: z.string().nullable(),
    plannedStartAt: z.string().nullable(),
    recommendedCategoryDir: z.string().nullable(),
    status: z.enum(TASK_STATUSES),
    closureStatus: z.enum(CLOSURE_STATUSES),
    closureType: z.enum(CLOSURE_TYPES),
    closureSummary: z.string().nullable(),
    priority: z.number().int(),
    energyCost: z.number().int(),
    sourceTaskId: z.string().nullable(),
    promotedToTaskId: z.string().nullable(),
    estimatedMinutes: z.number().int().nullable(),
    actualMinutes: z.number().int().nullable(),
    dueAt: z.string().nullable(),
    startedAt: z.string().nullable(),
    completedAt: z.string().nullable(),
    rescheduleCount: z.number().int(),
    ownerPluginId: z.string().nullable(),
    metaJson: z.record(z.string(), z.unknown()).nullable(),
    version: z.number().int(),
    createdBy: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
    deletedAt: z.string().nullable(),
  })
  .strict();

export const AcceptanceEvidenceSchema = z
  .object({
    id: z.string(),
    criteriaId: z.string(),
    criteriaVersion: z.number().int(),
    evidenceType: z.string(),
    evidenceRef: z.string().nullable(),
    summary: z.string().nullable(),
    source: z.string(),
    verificationStatus: z.string(),
    verifiedBy: z.string().nullable(),
    verifiedAt: z.string().nullable(),
    createdAt: z.string(),
  })
  .strict();

export const AcceptanceCriteriaSchema = z
  .object({
    id: z.string(),
    taskId: z.string(),
    criteriaVersion: z.number().int(),
    kind: z.string(),
    title: z.string(),
    definitionJson: z.record(z.string(), z.unknown()).nullable(),
    required: z.boolean(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const AcceptanceCriterionWithEvidenceSchema = AcceptanceCriteriaSchema.extend({
  evidence: z.array(AcceptanceEvidenceSchema),
}).strict();

export const TaskDependencySchema = z
  .object({
    id: z.string(),
    taskId: z.string(),
    dependsOnTaskId: z.string(),
    depType: z.string(),
    createdAt: z.string(),
  })
  .strict();

export const ArtifactSchema = z
  .object({
    id: z.string(),
    taskId: z.string(),
    artifactType: z.string(),
    title: z.string(),
    vaultPath: z.string(),
    previewPath: z.string().nullable(),
    mimeType: z.string().nullable(),
    metaJson: z.record(z.string(), z.unknown()).nullable(),
    archivedAssetId: z.string().nullable(),
    createdBy: z.string(),
    createdAt: z.string(),
  })
  .strict();

export const TaskDetailSchema = z
  .object({
    task: TaskSchema,
    criteria: z.array(AcceptanceCriterionWithEvidenceSchema),
    artifacts: z.array(ArtifactSchema),
    studioState: z.unknown().nullable(),
    devSandboxState: z.unknown().nullable(),
    jobs: z.array(JobSchema),
  })
  .strict();

export const CreateTaskInputSchema = z.object({
  categoryDir: z.string().min(1),
  title: z.string().trim().min(1),
  goalNote: z.string().optional(),
  tags: z.array(z.string()).optional(),
  taskType: TaskTypeSchema.optional(),
  recurrenceRule: z.string().optional(),
  plannedStartAt: z.string().optional(),
  recommendedCategoryDir: z.string().optional(),
  customCriteria: z.array(z.string()).optional(),
  closureType: z.enum(CLOSURE_TYPES).optional(),
  priority: z.number().int().min(1).max(5).optional(),
  estimatedMinutes: z.number().int().nonnegative().optional(),
  energyCost: z.number().int().min(1).max(5).optional(),
  dueAt: z.string().optional(),
  referenceUrl: z.string().min(1).optional(),
});

export const UpdateTaskInputSchema = z.object({
  title: z.string().trim().min(1).optional(),
  goalNote: z.string().optional(),
  progress: z.string().optional(),
  status: EditableTaskStatusSchema.optional(),
  priority: z.number().int().min(1).max(5).optional(),
  energyCost: z.number().int().min(1).max(5).optional(),
  estimatedMinutes: z.number().int().nonnegative().nullable().optional(),
  actualMinutes: z.number().int().nonnegative().nullable().optional(),
  dueAt: z.string().nullable().optional(),
  tags: z.array(z.string()).optional(),
  todos: z.array(TodoItemSchema).optional(),
  conclusions: z.array(z.string()).optional(),
  closureType: z.enum(CLOSURE_TYPES).optional(),
  expectedVersion: z.number().int().min(1).optional(),
});

export const CreateIdeaTaskInputSchema = z.object({
  title: z.string().trim().min(1),
  goalNote: z.string().optional(),
  tags: z.array(z.string()).optional(),
  referenceUrl: z.string().min(1).optional(),
  closureType: z.enum(CLOSURE_TYPES).optional(),
});

export type CreateIdeaTaskInput = z.infer<typeof CreateIdeaTaskInputSchema>;

export const PromoteIdeaTaskInputSchema = z.object({
  targetCategoryDir: z.string().min(1),
  title: z.string().trim().min(1).optional(),
  taskType: TaskTypeSchema.optional(),
  recurrenceRule: z.string().optional(),
  plannedStartAt: z.string().optional(),
  customCriteria: z.array(z.string()).optional(),
  closureType: z.enum(CLOSURE_TYPES).optional(),
  expectedVersion: z.number().int().min(1).optional(),
});

export const CompleteTaskClosureInputSchema = z.object({
  closureSummary: z.string().trim().min(2),
  autoAcceptPendingCriteria: z.boolean().optional(),
  expectedVersion: z.number().int().min(1).optional(),
});

export const AddAcceptanceEvidenceInputSchema = z.object({
  criteriaId: z.string().optional(),
  evidenceType: z.string().optional(),
  evidenceRef: z.string().optional(),
  summary: z.string().min(1),
});

export const AddTaskDependencyInputSchema = z.object({
  dependsOnTaskId: z.string().min(1),
  depType: z.enum(['finish_to_start', 'start_to_start', 'finish_to_finish']).optional(),
});

export const SaveTaskMarkdownArtifactInputSchema = z.object({
  relFileName: z.string().min(1),
  title: z.string().min(1),
  content: z.string(),
  artifactType: z.string().optional(),
});

export const TypedTaskClosureInputSchema = z.object({
  closureType: z.enum(CLOSURE_TYPES).default('check'),
  proofValue: z.string().optional(),
  note: z.string().optional(),
});

export const ClosureProofSchema = z
  .object({
    type: z.enum(CLOSURE_TYPES),
    value: z.string(),
    note: z.string(),
    time: z.string(),
  })
  .strict();

export const TypedTaskClosureResponseSchema = ApiDataSchema(
  z
    .object({
      task: TaskSchema,
      proof: ClosureProofSchema,
    })
    .strict()
);

export const DeleteTaskResponseSchema = ApiDataSchema(
  z
    .object({
      deleted: z.literal(true),
      taskId: z.string(),
    })
    .strict()
);

export const TaskResponseSchema = ApiDataSchema(TaskSchema);

export const PromoteIdeaTaskResponseSchema = ApiDataSchema(
  z
    .object({
      idea: TaskSchema,
      promotedTask: TaskSchema,
      alreadyPromoted: z.boolean(),
    })
    .strict()
);

export const AcceptanceEvidenceResponseSchema = ApiDataSchema(AcceptanceEvidenceSchema);
export const ArtifactResponseSchema = ApiDataSchema(ArtifactSchema);
export const TaskListResponseSchema = ApiDataSchema(z.array(TaskSchema));
export const TaskDetailResponseSchema = ApiDataSchema(TaskDetailSchema);
export const TaskDependencyListResponseSchema = ApiDataSchema(z.array(TaskDependencySchema));

export const TaskHandoffSchema = z
  .object({
    taskId: z.string(),
    displayCode: z.string(),
    title: z.string(),
    vaultPath: z.string(),
    contextPath: z.string(),
    mcpEndpoint: z.string(),
    handoffPrompt: z.string(),
    projectedAt: z.string(),
  })
  .strict();

export const TaskHandoffResponseSchema = ApiDataSchema(TaskHandoffSchema);

export type TaskHandoff = z.infer<typeof TaskHandoffSchema>;
export type CreateTaskInput = z.infer<typeof CreateTaskInputSchema>;
export type UpdateTaskInput = z.infer<typeof UpdateTaskInputSchema>;
export type CompleteTaskClosureInput = z.infer<typeof CompleteTaskClosureInputSchema>;
export type TypedTaskClosureInput = z.infer<typeof TypedTaskClosureInputSchema>;
export type AddTaskDependencyInput = z.infer<typeof AddTaskDependencyInputSchema>;
