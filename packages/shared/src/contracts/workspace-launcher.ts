import { z } from 'zod';
import { ApiDataSchema } from './common.js';

export const LauncherAppIdSchema = z.enum([
  'agy_terminal',
  'antigravity_desktop',
  'codex_terminal',
  'vscode',
  'orca',
  'claude_terminal',
  'explorer',
]);

export const McpWriteModeSchema = z.enum(['interactive_direct', 'proposal_gate']);

export const WorkspaceLauncherPrefsSchema = z
  .object({
    workspaceRoot: z.string().nullable(),
    resourceHubRoot: z.string().nullable().optional(),
    defaultLauncher: LauncherAppIdSchema,
    mcpWriteMode: McpWriteModeSchema,
  })
  .strict();

export const UpdateWorkspaceLauncherPrefsInputSchema = WorkspaceLauncherPrefsSchema.partial();

export const DetectedLauncherSchema = z
  .object({
    id: LauncherAppIdSchema,
    name: z.string(),
    description: z.string(),
    available: z.boolean(),
    executablePath: z.string().nullable(),
    supportsContinue: z.boolean(),
  })
  .strict();

export const ExploreWorkspaceItemSchema = z
  .object({
    ideaTaskId: z.string(),
    displayCode: z.string(),
    title: z.string(),
    goalNote: z.string().nullable(),
    tags: z.array(z.string()),
    referenceUrls: z.array(z.string()),
    exploreDir: z.string().nullable(),
    relativeExploreDir: z.string().nullable(),
    fileCount: z.number().int(),
    files: z.array(z.string()),
    linkedGoalId: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const PrepareExploreWorkspaceInputSchema = z.object({
  ideaTaskId: z.string().min(1).optional(),
  title: z.string().trim().min(1).optional(),
  note: z.string().optional(),
  referenceUrl: z.string().optional(),
  tags: z.array(z.string()).optional(),
  launcher: LauncherAppIdSchema.optional(),
  autoLaunch: z.boolean().optional(),
});

export const LaunchWorkspaceInputSchema = z.object({
  targetType: z.enum(['explore', 'goal', 'task']),
  targetId: z.string().min(1),
  launcher: LauncherAppIdSchema.optional(),
  focusTaskId: z.string().optional(),
  newSession: z.boolean().optional(),
});

export const LaunchWorkspaceResultSchema = z
  .object({
    launched: z.boolean(),
    launcher: LauncherAppIdSchema,
    dirPath: z.string(),
    relativePath: z.string(),
    commandPreview: z.string(),
    promptFilePath: z.string(),
    skillPath: z.string(),
    launchPrompt: z.string(),
    ideaTaskId: z.string().nullable().optional(),
    goalId: z.string().nullable().optional(),
    message: z.string(),
  })
  .strict();

export const CrystallizeGoalTaskInputSchema = z.object({
  title: z.string().trim().min(1),
  categoryDir: z.string().optional(),
  stageIndex: z.number().int().nonnegative().optional(),
  priority: z.number().int().min(1).max(5).optional(),
  estimatedMinutes: z.number().int().positive().optional(),
  energyCost: z.number().int().min(1).max(5).optional(),
  dueAt: z.string().optional(),
  closureType: z.enum(['check', 'file', 'link', 'note']).optional(),
  goalNote: z.string().optional(),
  tags: z.array(z.string()).optional(),
  dependsOnIndices: z.array(z.number().int().nonnegative()).optional(),
});

export const CrystallizeGoalFromExploreInputSchema = z.object({
  ideaTaskId: z.string().min(1).optional(),
  exploreDir: z.string().optional(),
  title: z.string().trim().min(1),
  description: z.string().optional(),
  priority: z.number().int().min(1).max(5).optional(),
  startDate: z.string().optional(),
  targetDate: z.string().optional(),
  stages: z
    .array(
      z.object({
        title: z.string().trim().min(1),
        outcome: z.string().trim().min(1),
        targetDate: z.string().optional(),
        milestones: z
          .array(
            z.object({
              title: z.string().trim().min(1),
              targetDate: z.string().optional(),
            })
          )
          .optional(),
      })
    )
    .optional(),
  tasks: z.array(CrystallizeGoalTaskInputSchema).optional(),
  autoSchedule: z.boolean().optional(),
  lockSchedule: z.boolean().optional(),
  memoriesToPropose: z
    .array(
      z.object({
        scope: z.string().optional(),
        type: z.enum(['episodic', 'semantic', 'procedural']).optional(),
        content: z.string().min(3),
      })
    )
    .optional(),
});

export const CrystallizeGoalResultSchema = z
  .object({
    goalId: z.string(),
    title: z.string(),
    workspacePath: z.string(),
    relativeWorkspacePath: z.string(),
    migratedFiles: z.array(z.string()),
    createdTaskIds: z.array(z.string()),
    scheduledSlotCount: z.number().int(),
    planVersionId: z.string().nullable(),
    warnings: z.array(z.string()),
  })
  .strict();

export type LauncherAppId = z.infer<typeof LauncherAppIdSchema>;
export type McpWriteMode = z.infer<typeof McpWriteModeSchema>;
export type WorkspaceLauncherPrefs = z.infer<typeof WorkspaceLauncherPrefsSchema>;
export type UpdateWorkspaceLauncherPrefsInput = z.infer<
  typeof UpdateWorkspaceLauncherPrefsInputSchema
>;
export type DetectedLauncher = z.infer<typeof DetectedLauncherSchema>;
export type ExploreWorkspaceItem = z.infer<typeof ExploreWorkspaceItemSchema>;
export type PrepareExploreWorkspaceInput = z.infer<typeof PrepareExploreWorkspaceInputSchema>;
export type LaunchWorkspaceInput = z.infer<typeof LaunchWorkspaceInputSchema>;
export type LaunchWorkspaceResult = z.infer<typeof LaunchWorkspaceResultSchema>;
export type CrystallizeGoalTaskInput = z.infer<typeof CrystallizeGoalTaskInputSchema>;
export type CrystallizeGoalFromExploreInput = z.infer<typeof CrystallizeGoalFromExploreInputSchema>;
export type CrystallizeGoalResult = z.infer<typeof CrystallizeGoalResultSchema>;

export const WorkspaceLauncherPrefsResponseSchema = ApiDataSchema(
  WorkspaceLauncherPrefsSchema.extend({
    effectiveWorkspaceRoot: z.string(),
    effectiveResourceHubRoot: z.string(),
  }).strict()
);
export const DetectedLauncherListResponseSchema = ApiDataSchema(z.array(DetectedLauncherSchema));
export const ExploreWorkspaceListResponseSchema = ApiDataSchema(
  z.array(ExploreWorkspaceItemSchema)
);
export const LaunchWorkspaceResponseSchema = ApiDataSchema(LaunchWorkspaceResultSchema);
export const CrystallizeGoalResponseSchema = ApiDataSchema(CrystallizeGoalResultSchema);
