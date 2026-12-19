import { z } from 'zod';
import { ApiDataSchema } from './common.js';

const RuntimeIdSchema = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{1,63}$/);

export const RuntimeSkillSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    tags: z.array(z.string()),
    requiredTools: z.array(z.string()),
    content: z.string(),
    source: z.enum(['runtime', 'plugin']),
    pluginId: z.string().optional(),
    filePath: z.string(),
    editable: z.boolean(),
  })
  .strict();

export const RuntimeAgentSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    modelSlot: z.string(),
    systemPrompt: z.string(),
    skills: z.array(z.string()),
    tools: z.array(z.string()),
    memoryScopes: z.array(z.string()),
    canDelegateTo: z.array(z.string()),
    interruptBefore: z.array(z.string()),
    budget: z
      .object({
        maxSteps: z.number().int(),
        maxRuntimeSeconds: z.number().int(),
        maxToolCalls: z.number().int(),
      })
      .strict(),
    source: z.enum(['runtime', 'plugin']),
    pluginId: z.string().optional(),
    filePath: z.string(),
    editable: z.boolean(),
  })
  .strict();

export const RuntimeTeamMemberSchema = z
  .object({
    agentId: z.string(),
    role: z.string(),
    handoffRule: z.string(),
  })
  .strict();

export const RuntimeTeamSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    mode: z.enum(['supervisor', 'parallel_fanout', 'pipeline']),
    leadAgent: z.string(),
    sharedMemoryScope: z.string(),
    members: z.array(RuntimeTeamMemberSchema),
    budget: z
      .object({
        maxSteps: z.number().int(),
        maxRuntimeSeconds: z.number().int(),
      })
      .strict(),
    filePath: z.string(),
    editable: z.boolean(),
  })
  .strict();

export const RuntimeToolDescriptorSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    source: z.enum(['mcp', 'builtin_worker', 'custom']),
    toolType: z.string(),
    riskLevel: z.enum(['R0', 'R1', 'R2', 'R3']),
    enabled: z.boolean(),
    schema: z.record(z.string(), z.unknown()),
    config: z.record(z.string(), z.unknown()).optional(),
    editable: z.boolean(),
  })
  .strict();

export const CustomToolSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    toolType: z.string(),
    riskLevel: z.enum(['R0', 'R1', 'R2', 'R3']),
    schemaJson: z.record(z.string(), z.unknown()),
    configJson: z.record(z.string(), z.unknown()),
    enabled: z.boolean(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const RuntimeSkillFieldsSchema = z.object({
  name: z.string().trim().min(1),
  description: z.string().optional(),
  tags: z.array(z.string()).optional(),
  requiredTools: z.array(z.string()).optional(),
  content: z.string(),
});

export const RuntimeAgentFieldsSchema = z.object({
  name: z.string().trim().min(1),
  description: z.string().optional(),
  modelSlot: z.string().optional(),
  systemPrompt: z.string().optional(),
  skills: z.array(z.string()).optional(),
  tools: z.array(z.string()).optional(),
  memoryScopes: z.array(z.string()).optional(),
  canDelegateTo: z.array(z.string()).optional(),
  interruptBefore: z.array(z.string()).optional(),
  budget: z
    .object({
      maxSteps: z.number().int().positive().optional(),
      maxRuntimeSeconds: z.number().int().positive().optional(),
      maxToolCalls: z.number().int().positive().optional(),
    })
    .optional(),
});

export const RuntimeTeamFieldsSchema = z.object({
  name: z.string().trim().min(1),
  description: z.string().optional(),
  mode: z.enum(['supervisor', 'parallel_fanout', 'pipeline']).optional(),
  leadAgent: z.string().min(1),
  sharedMemoryScope: z.string().optional(),
  members: z.array(
    z.object({
      agentId: z.string().min(1),
      role: z.string().optional(),
      handoffRule: z.string().optional(),
    })
  ),
  budget: z
    .object({
      maxSteps: z.number().int().positive().optional(),
      maxRuntimeSeconds: z.number().int().positive().optional(),
    })
    .optional(),
});

export const CreateRuntimeSkillInputSchema = RuntimeSkillFieldsSchema.extend({
  id: RuntimeIdSchema,
});

export const CreateRuntimeAgentInputSchema = RuntimeAgentFieldsSchema.extend({
  id: RuntimeIdSchema,
});

export const CreateRuntimeTeamInputSchema = RuntimeTeamFieldsSchema.extend({
  id: RuntimeIdSchema,
});

export const UpdateRuntimeSkillInputSchema = RuntimeSkillFieldsSchema;
export const UpdateRuntimeAgentInputSchema = RuntimeAgentFieldsSchema;
export const UpdateRuntimeTeamInputSchema = RuntimeTeamFieldsSchema;

export const UpsertCustomToolInputSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
  toolType: z.enum(['http_webhook', 'shell_template']),
  riskLevel: z.enum(['R0', 'R1', 'R2', 'R3']).optional(),
  schemaJson: z.record(z.string(), z.unknown()).optional(),
  configJson: z.record(z.string(), z.unknown()),
  enabled: z.boolean().optional(),
});

export const RuntimeSkillListResponseSchema = ApiDataSchema(z.array(RuntimeSkillSchema));
export const RuntimeSkillResponseSchema = ApiDataSchema(RuntimeSkillSchema);
export const RuntimeAgentListResponseSchema = ApiDataSchema(z.array(RuntimeAgentSchema));
export const RuntimeAgentResponseSchema = ApiDataSchema(RuntimeAgentSchema);
export const RuntimeTeamListResponseSchema = ApiDataSchema(z.array(RuntimeTeamSchema));
export const RuntimeTeamResponseSchema = ApiDataSchema(RuntimeTeamSchema);
export const RuntimeToolListResponseSchema = ApiDataSchema(z.array(RuntimeToolDescriptorSchema));
export const RuntimeCustomToolResponseSchema = ApiDataSchema(CustomToolSchema);

export const RuntimeDeleteResponseSchema = ApiDataSchema(
  z
    .object({
      deleted: z.literal(true),
      id: z.string(),
    })
    .strict()
);

export const RuntimeToolDeleteResponseSchema = ApiDataSchema(
  z
    .object({
      deleted: z.literal(true),
      id: z.string(),
      name: z.string(),
    })
    .strict()
);
