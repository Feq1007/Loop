import { z } from 'zod';
import { PROPOSAL_OPERATIONS, PROPOSAL_RISK_LEVELS, PROPOSAL_STATUSES } from '../enums.js';
import { ApiDataSchema } from './common.js';

export const ProposalSchema = z
  .object({
    id: z.string(),
    ownerId: z.string(),
    sourceRunId: z.string().nullable(),
    workflowRunId: z.string().nullable(),
    operation: z.enum(PROPOSAL_OPERATIONS),
    targetType: z.string(),
    targetId: z.string().nullable(),
    payloadJson: z.record(z.string(), z.unknown()),
    payloadHash: z.string(),
    baseVersion: z.number().int().nullable(),
    rationale: z.string(),
    evidenceRefsJson: z.array(z.string()),
    riskLevel: z.enum(PROPOSAL_RISK_LEVELS),
    status: z.enum(PROPOSAL_STATUSES),
    idempotencyKey: z.string(),
    decisionNote: z.string().nullable(),
    decidedAt: z.string().nullable(),
    userDecisionJson: z.record(z.string(), z.unknown()).nullable(),
    executedAt: z.string().nullable(),
    expiresAt: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const ExecutionRecordSchema = z
  .object({
    id: z.string(),
    proposalId: z.string(),
    operation: z.string(),
    targetType: z.string(),
    targetId: z.string().nullable(),
    status: z.string(),
    resultJson: z.record(z.string(), z.unknown()).nullable(),
    errorMessage: z.string().nullable(),
    executedBy: z.string(),
    executedAt: z.string(),
  })
  .strict();

export const CreateProposalInputSchema = z.object({
  ownerId: z.string().optional(),
  sourceRunId: z.string().nullable().optional(),
  workflowRunId: z.string().nullable().optional(),
  operation: z.enum(PROPOSAL_OPERATIONS),
  targetType: z.string().min(1),
  targetId: z.string().nullable().optional(),
  payload: z.record(z.string(), z.unknown()),
  baseVersion: z.number().int().nullable().optional(),
  rationale: z.string().min(1),
  evidenceRefs: z.array(z.string()).optional(),
  riskLevel: z.enum(PROPOSAL_RISK_LEVELS).optional(),
  idempotencyKey: z.string().min(1).optional(),
  expiresInSeconds: z.number().int().positive().optional(),
});

export const ProposalDecisionInputSchema = z.object({
  decisionNote: z.string().optional(),
});

export const ProposalMutationResponseSchema = ApiDataSchema(
  z
    .object({
      proposal: ProposalSchema,
      deduplicated: z.boolean(),
    })
    .strict()
);

export const ProposalListResponseSchema = ApiDataSchema(z.array(ProposalSchema));

export const ProposalDetailResponseSchema = ApiDataSchema(
  z
    .object({
      proposal: ProposalSchema,
      executionRecords: z.array(ExecutionRecordSchema),
    })
    .strict()
);

export const ProposalApproveResponseSchema = ApiDataSchema(
  z
    .object({
      proposal: ProposalSchema,
      executionRecord: ExecutionRecordSchema,
      result: z.record(z.string(), z.unknown()),
    })
    .strict()
);

export const ProposalRejectResponseSchema = ApiDataSchema(
  z
    .object({
      proposal: ProposalSchema,
    })
    .strict()
);

export type ProposalDecisionInput = z.infer<typeof ProposalDecisionInputSchema>;
