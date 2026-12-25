import { z } from 'zod';
import { ApiDataSchema } from './common.js';

export const ParseSourceSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('url'),
      url: z.string().min(1),
      title: z.string().optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('attachment'),
      assetId: z.string().optional(),
      vaultPath: z.string().min(1),
      fileName: z.string().min(1),
      mimeType: z.string().optional(),
      sizeBytes: z.number().optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('vault_file'),
      assetId: z.string().optional(),
      artifactId: z.string().optional(),
      vaultPath: z.string().min(1),
      fileName: z.string().optional(),
      mimeType: z.string().optional(),
    })
    .strict(),
]);

export const JobSchema = z
  .object({
    id: z.string(),
    taskId: z.string().nullable(),
    sessionId: z.string().nullable(),
    jobType: z.string(),
    status: z.string(),
    progress: z.number().int(),
    paramsJson: z.record(z.string(), z.unknown()),
    resultJson: z.record(z.string(), z.unknown()).nullable(),
    errorMessage: z.string().nullable(),
    onCompleteEvent: z.string().nullable(),
    onFailedEvent: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const ParseJobSummarySchema = z
  .object({
    id: z.string(),
    status: z.string(),
    progress: z.number().int(),
    jobType: z.string(),
    sessionId: z.string().nullable(),
    taskId: z.string().nullable(),
    sourceType: z.string().nullable(),
    sourceLabel: z.string().nullable(),
    workspaceKind: z.string().nullable(),
    workspacePath: z.string().nullable(),
    resultDocumentPath: z.string().nullable(),
    errorMessage: z.string().nullable(),
    isGithubRepo: z.boolean().optional(),
    downloadRepo: z.boolean().optional(),
    repoArchivePath: z.string().nullable().optional(),
    repoArchiveBytes: z.number().int().nullable().optional(),
    repoArchiveFileCount: z.number().int().nullable().optional(),
    keywords: z.array(z.string()).optional(),
    ocrEngine: z.string().nullable().optional(),
    parsedSummary: z.string().nullable().optional(),
    sourceTitle: z.string().nullable().optional(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const ParseWorkspaceSchema = z
  .object({
    sessionId: z.string(),
    taskId: z.string().nullable(),
    taskVaultPath: z.string().nullable(),
    workspaceKind: z.enum(['session_temp', 'task']),
    workspacePath: z.string(),
  })
  .strict();

export const CreateParseJobInputSchema = z
  .object({
    sessionId: z.string().min(1).optional(),
    taskId: z.string().min(1).optional(),
    source: ParseSourceSchema,
    instruction: z.string().optional(),
    requestedAction: z.array(z.string()).optional(),
    downloadRepo: z.boolean().optional(),
    idempotencyKey: z.string().min(1).optional(),
  })
  .refine((value) => Boolean(value.sessionId || value.taskId), {
    message: 'sessionId or taskId is required',
    path: ['sessionId'],
  });
export type CreateParseJobInput = z.infer<typeof CreateParseJobInputSchema>;

export const RetryParseJobInputSchema = z
  .object({
    downloadRepo: z.boolean().optional(),
    instruction: z.string().trim().max(500).optional(),
  })
  .strict();
export type RetryParseJobInput = z.infer<typeof RetryParseJobInputSchema>;

export const ParseJobCreateResponseSchema = ApiDataSchema(
  z
    .object({
      job: JobSchema,
      reused: z.boolean(),
      workspace: ParseWorkspaceSchema,
      summary: ParseJobSummarySchema,
    })
    .strict()
);

export const ParseJobListResponseSchema = ApiDataSchema(z.array(JobSchema));
export const ParseJobDetailResponseSchema = ApiDataSchema(
  z
    .object({
      ...JobSchema.shape,
      summary: ParseJobSummarySchema,
    })
    .strict()
);

export const DeleteParseJobResponseSchema = ApiDataSchema(
  z
    .object({
      deleted: z.literal(true),
      jobId: z.string(),
      deletedFilesCount: z.number().int(),
      sessionId: z.string().nullable(),
    })
    .strict()
);
export type DeleteParseJobResponse = z.infer<typeof DeleteParseJobResponseSchema>;

export const JobListResponseSchema = ApiDataSchema(z.array(JobSchema));
export const JobResponseSchema = ApiDataSchema(JobSchema);
