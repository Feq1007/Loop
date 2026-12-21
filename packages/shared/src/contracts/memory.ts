import { z } from 'zod';
import { ApiDataSchema } from './common.js';

export const MemorySchema = z
  .object({
    id: z.string(),
    workspaceId: z.string(),
    scope: z.string(),
    type: z.string(),
    content: z.string(),
    sourceType: z.string(),
    sourceId: z.string().nullable(),
    confidence: z.number(),
    confirmationStatus: z.string(),
    supersedesMemoryId: z.string().nullable(),
    sensitivity: z.string(),
    validFrom: z.string().nullable(),
    validUntil: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const MemoryCandidateResultSchema = z
  .object({
    memory: MemorySchema,
    deduplicated: z.boolean(),
    conflictWithId: z.string().nullable(),
  })
  .strict();

export const ProposeCandidateMemoryInputSchema = z.object({
  scope: z.string().min(1),
  type: z.enum(['working', 'episodic', 'semantic', 'procedural']),
  content: z.string().trim().min(1),
  sourceType: z.string().min(1),
  sourceId: z.string().optional(),
  confidence: z.number().min(0).max(1).optional(),
  supersedesMemoryId: z.string().optional(),
  sensitivity: z.enum(['normal', 'sensitive']).optional(),
});

export const ConfirmMemoryInputSchema = z.object({
  action: z.enum(['confirm', 'reject']),
  editedContent: z.string().optional(),
});

export const CorrectMemoryInputSchema = z.object({
  newContent: z.string().trim().min(1),
});

export const CreateManualMemoryInputSchema = z.object({
  content: z.string().trim().min(1).max(2000),
  type: z.enum(['working', 'episodic', 'semantic', 'procedural']).default('semantic'),
  scope: z.string().trim().min(1).max(60).default('global'),
  sensitivity: z.enum(['normal', 'sensitive']).optional(),
});

export const MemoryResponseSchema = ApiDataSchema(MemorySchema);
export const MemoryListResponseSchema = ApiDataSchema(z.array(MemorySchema));
export const ProposeCandidateMemoryResponseSchema = ApiDataSchema(MemoryCandidateResultSchema);
export const DeleteMemoryResponseSchema = ApiDataSchema(
  z
    .object({
      deleted: z.literal(true),
      memoryId: z.string(),
    })
    .strict()
);

export type ProposeCandidateMemoryInput = z.infer<typeof ProposeCandidateMemoryInputSchema>;
export type ConfirmMemoryInput = z.infer<typeof ConfirmMemoryInputSchema>;
export type CorrectMemoryInput = z.infer<typeof CorrectMemoryInputSchema>;
export type CreateManualMemoryInput = z.infer<typeof CreateManualMemoryInputSchema>;
