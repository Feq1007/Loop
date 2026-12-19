import { z } from 'zod';
import { ApiDataSchema } from './common.js';
import { ParseJobSummarySchema } from './parse-jobs.js';
import { PromoteIdeaTaskResponseSchema, TaskSchema } from './tasks.js';

export const SessionSchema = z
  .object({
    id: z.string(),
    taskId: z.string().nullable(),
    channel: z.string(),
    agentProfile: z.string().nullable(),
    workerThreadId: z.string().nullable(),
    status: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const MessageSchema = z
  .object({
    id: z.string(),
    sessionId: z.string(),
    role: z.string(),
    content: z.string(),
    metaJson: z.record(z.string(), z.unknown()).nullable(),
    createdAt: z.string(),
  })
  .strict();

export const SessionDetailSchema = z
  .object({
    session: SessionSchema,
    messages: z.array(MessageSchema),
    parseJobs: z.array(ParseJobSummarySchema),
    sessionSpacePath: z.string(),
  })
  .strict();

export const SessionHistoryItemSchema = SessionSchema.extend({
  messageCount: z.number().int(),
  firstUserMessage: z.string().nullable(),
  lastMessagePreview: z.string().nullable(),
  lastMessageRole: z.string().nullable(),
  linkedTask: z
    .object({
      id: z.string(),
      displayCode: z.string(),
      title: z.string(),
      categoryDir: z.string(),
      status: z.string(),
    })
    .strict()
    .nullable(),
  parseJobCount: z.number().int(),
  parseJobsCompleted: z.number().int(),
  parseJobsRunning: z.number().int(),
  parseJobsFailed: z.number().int(),
}).strict();

export const SessionSpaceInfoSchema = z
  .object({
    sessionId: z.string(),
    sessionSpacePath: z.string(),
    exists: z.boolean(),
    files: z.array(z.string()),
  })
  .strict();

export const AttachmentResultSchema = z
  .object({
    sessionId: z.string(),
    relPath: z.string(),
    vaultPath: z.string(),
    fileName: z.string(),
    mimeType: z.string(),
    sizeBytes: z.number().int(),
    sessionSpacePath: z.string(),
  })
  .strict();

export const CreateSessionInputSchema = z.object({
  taskId: z.string().optional(),
  agentProfile: z.string().optional(),
});

export const UploadSessionAttachmentInputSchema = z.object({
  fileName: z.string().min(1),
  mimeType: z.string().optional(),
  base64Data: z.string().min(1),
});

export const ConfirmIdeaInputSchema = z.object({
  title: z.string().optional(),
  goalNote: z.string().optional(),
  categoryDir: z.string().optional(),
  idempotencyKey: z.string().min(1).optional(),
});

export const PromoteSessionInputSchema = z.object({
  targetCategoryDir: z.string().min(1),
  title: z.string().optional(),
});

export const SessionListResponseSchema = ApiDataSchema(z.array(SessionSchema));
export const SessionResponseSchema = ApiDataSchema(SessionSchema);
export const SessionDetailResponseSchema = ApiDataSchema(SessionDetailSchema);
export const SessionHistoryListResponseSchema = ApiDataSchema(
  z.array(SessionHistoryItemSchema)
);
export const SessionSpaceResponseSchema = ApiDataSchema(SessionSpaceInfoSchema);
export const SessionAttachmentResponseSchema = ApiDataSchema(AttachmentResultSchema);
export const SessionPromoteResponseSchema = PromoteIdeaTaskResponseSchema;

export const ConfirmIdeaResponseSchema = ApiDataSchema(
  z
    .object({
      task: TaskSchema,
      parseJobs: z.array(ParseJobSummarySchema),
      movedFiles: z.array(z.string()),
      alreadyMaterialized: z.boolean(),
      warnings: z.array(z.string()),
    })
    .strict()
);
