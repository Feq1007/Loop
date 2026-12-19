import { z } from 'zod';

export const McpToolSchema = z
  .object({
    name: z.string(),
    description: z.string(),
    riskLevel: z.enum(['R0', 'R1', 'R2', 'R3']),
    requiresIdempotency: z.boolean(),
    inputSchema: z.record(z.string(), z.unknown()),
  })
  .strict();

export const McpToolResultSchema = z
  .object({
    ok: z.literal(true),
    idempotentReplay: z.boolean(),
    data: z.unknown(),
  })
  .strict();

export const McpToolErrorSchema = z
  .object({
    ok: z.literal(false),
    error: z.string(),
  })
  .strict();

export const ToolGatewayInvokeInputSchema = z.object({
  token: z.string().optional(),
  toolName: z.string().optional(),
  args: z.record(z.string(), z.unknown()).optional(),
});

export const ToolGatewayErrorSchema = z
  .object({
    ok: z.literal(false),
    httpStatus: z.number().int(),
    error: z.string(),
  })
  .strict();

export const ToolGatewayExecutedSchema = z
  .object({
    ok: z.literal(true),
    httpStatus: z.literal(200),
    mode: z.literal('executed'),
    data: z.unknown().optional(),
  })
  .strict();

export const ToolGatewayProposalSchema = z
  .object({
    ok: z.literal(true),
    httpStatus: z.literal(202),
    mode: z.literal('proposal_intercepted'),
    proposalId: z.string(),
    payloadHash: z.string(),
    status: z.literal('pending_approval'),
  })
  .strict();

export const ToolGatewayResponseSchema = z.union([
  ToolGatewayErrorSchema,
  ToolGatewayExecutedSchema,
  ToolGatewayProposalSchema,
]);

export const McpToolEndpointResponseSchema = z.union([
  ToolGatewayResponseSchema,
  McpToolResultSchema,
  McpToolErrorSchema,
]);

export const McpToolsResponseSchema = z
  .object({
    tools: z.array(McpToolSchema),
  })
  .strict();

export const McpResourceResponseSchema = z
  .object({
    ok: z.literal(true),
    uri: z.string(),
    data: z.unknown(),
  })
  .strict();

const McpRpcIdSchema = z.union([z.string(), z.number(), z.null()]).optional();

export const McpRpcResponseSchema = z.union([
  z
    .object({
      jsonrpc: z.literal('2.0'),
      id: McpRpcIdSchema,
      result: z.unknown(),
    })
    .strict(),
  z
    .object({
      jsonrpc: z.literal('2.0'),
      id: McpRpcIdSchema,
      error: z
        .object({
          code: z.number(),
          message: z.string(),
        })
        .strict(),
    })
    .strict(),
]);
