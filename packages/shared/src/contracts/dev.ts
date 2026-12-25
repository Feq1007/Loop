import { z } from 'zod';
import { ApiDataSchema } from './common.js';
import { ApprovalSchema } from './approvals.js';
import { ArtifactSchema, TaskSchema } from './tasks.js';

export const DevPrepareInputSchema = z.object({
  baseBranch: z.string().optional(),
});

export const DevPrepareResultSchema = z
  .object({
    taskId: z.string(),
    displayCode: z.string(),
    branchName: z.string(),
    baseBranch: z.string(),
    worktreeRelPath: z.string(),
    state: z.record(z.string(), z.unknown()),
  })
  .strict();

export const DevTestResultSchema = z
  .object({
    testPassed: z.boolean(),
    diffStat: z.string(),
    reportArtifact: ArtifactSchema,
    diffArtifact: ArtifactSchema,
    mergeApproval: ApprovalSchema,
  })
  .strict();

export const DevMergeInputSchema = z.object({
  approvalId: z.string().min(1),
});

export const DevMergeResultSchema = z
  .object({
    merged: z.literal(true),
    baseBranch: z.string(),
    mergeCommit: z.string(),
    task: TaskSchema,
  })
  .strict();

export const DevPrepareResponseSchema = ApiDataSchema(DevPrepareResultSchema);
export const DevTestResponseSchema = ApiDataSchema(DevTestResultSchema);
export const DevMergeResponseSchema = ApiDataSchema(DevMergeResultSchema);
export type DevPrepareInput = z.infer<typeof DevPrepareInputSchema>;
export type DevMergeInput = z.infer<typeof DevMergeInputSchema>;
