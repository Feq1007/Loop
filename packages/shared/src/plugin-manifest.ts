import { z } from 'zod';

/**
 * 插件 Manifest 的唯一严格契约。新增字段必须先改这里，再改后端/前端。
 * 外层与嵌套对象均 strict；幽灵字段会被 guardrails 与插件发现直接拒绝。
 */
export const PluginPermissionSchema = z.string().min(1);

export const PluginEventHookSchema = z
  .object({
    agentProfile: z.string().min(1).optional(),
    skill: z.string().min(1).optional(),
    autoTrigger: z.boolean().optional(),
  })
  .strict();

export const PluginManifestSchema = z
  .object({
    id: z.string().min(1).regex(/^[a-z0-9][a-z0-9-]*$/, 'id must be kebab-case'),
    name: z.string().min(1),
    version: z.string().min(1).default('3.0.0'),
    apiVersion: z.string().min(1).default('3.0'),
    categoryDir: z.string().min(1).optional(),
    description: z.string().optional(),
    dataScope: z.string().optional(),
    permissions: z.array(PluginPermissionSchema).default([]),
    ui: z
      .object({
        web: z
          .object({
            hub: z.string().nullable().optional(),
            taskWorkspace: z.string().nullable().optional(),
            personalTab: z.string().nullable().optional(),
            standalone: z.boolean().optional(),
          })
          .strict()
          .optional(),
        mobile: z
          .object({
            schemaVersion: z.string().min(1).default('1.0'),
            hubCardEndpoint: z.string().optional(),
            taskSummaryEndpoint: z.string().optional(),
          })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
    events: z.record(PluginEventHookSchema).optional(),
    ai: z
      .object({
        agents: z.array(z.string().min(1)).optional(),
        skills: z.array(z.string().min(1)).optional(),
        tools: z.array(z.unknown()).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export type PluginManifest = z.infer<typeof PluginManifestSchema>;
export type PluginEventHook = z.infer<typeof PluginEventHookSchema>;
