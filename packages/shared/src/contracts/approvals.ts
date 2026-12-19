import { z } from 'zod';
import { ApiDataSchema } from './common.js';

export const ApprovalSchema = z
  .object({
    id: z.string(),
    sessionId: z.string().nullable(),
    workerThreadId: z.string().nullable(),
    capability: z.string(),
    riskLevel: z.enum(['R0', 'R1', 'R2', 'R3']),
    targetType: z.string(),
    targetId: z.string(),
    expectedVersion: z.number().int().nullable(),
    title: z.string(),
    cardSchemaJson: z.record(z.string(), z.unknown()),
    paramsSnapshotJson: z.record(z.string(), z.unknown()),
    userDecisionJson: z.record(z.string(), z.unknown()).nullable(),
    status: z.string(),
    idempotencyKey: z.string(),
    expiresAt: z.string().nullable(),
    decidedAt: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const ApprovalDecisionInputSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  selectedOption: z.string().optional(),
  comment: z.string().optional(),
});

export const ApprovalListResponseSchema = ApiDataSchema(z.array(ApprovalSchema));
export const ApprovalResponseSchema = ApiDataSchema(ApprovalSchema);
