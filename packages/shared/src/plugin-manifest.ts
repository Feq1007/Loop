import { z } from 'zod';
import { CLOSURE_TYPES } from './enums.js';

/**
 * 插件图标白名单（映射到前端 Lucide 图标，禁止任意字符串或 HTML）。
 */
export const PLUGIN_ICON_NAMES = [
  'video',
  'code',
  'wallet',
  'book',
  'pen',
  'sparkles',
  'layers',
  'briefcase',
  'globe',
  'plug',
] as const;
export const PluginIconNameSchema = z.enum(PLUGIN_ICON_NAMES);
export type PluginIconName = z.infer<typeof PluginIconNameSchema>;

/**
 * 插件识别色令牌白名单（仅允许引用 tokens.css 语义色，严禁硬编码十六进制色值）。
 */
export const PLUGIN_HUE_TOKENS = [
  '--accent',
  '--c-explore',
  '--c-research',
  '--c-plan',
  '--c-schedule',
  '--c-execute',
  '--c-review',
  '--c-memory',
] as const;
export const PluginHueTokenSchema = z.enum(PLUGIN_HUE_TOKENS);
export type PluginHueToken = z.infer<typeof PluginHueTokenSchema>;

/**
 * 外部执行入口类型：
 * - url：仅允许 https://
 * - vscode：仅允许 vscode://
 * - vault_dir / command_template：仅作前端复制模板，绝不在后端执行
 * - mcp_handoff：触发标准 ExternalAgentHandoffDialog
 */
export const EXTERNAL_ENTRY_KINDS = [
  'url',
  'vscode',
  'vault_dir',
  'command_template',
  'mcp_handoff',
] as const;
export const ExternalEntryKindSchema = z.enum(EXTERNAL_ENTRY_KINDS);

export const PluginExternalEntrySchema = z
  .object({
    id: z.string().min(1),
    label: z.string().min(1),
    kind: ExternalEntryKindSchema,
    target: z.string().min(1),
    description: z.string().optional(),
  })
  .strict()
  .superRefine((entry, ctx) => {
    if (entry.kind === 'url' && !/^https:\/\/\S+$/i.test(entry.target)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['target'],
        message: 'External url entry target must start with https://',
      });
    }
    if (entry.kind === 'vscode' && !/^vscode:\/\/\S+$/i.test(entry.target)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['target'],
        message: 'External vscode entry target must start with vscode://',
      });
    }
  });
export type PluginExternalEntry = z.infer<typeof PluginExternalEntrySchema>;

export const PluginPipelineStageSchema = z
  .object({
    stageId: z.string().min(1).regex(/^[a-z0-9][a-z0-9_-]*$/, 'stageId must be lowercase slug'),
    name: z.string().min(1),
    description: z.string().optional(),
    defaultClosureType: z.enum(CLOSURE_TYPES).default('check'),
    estimatedMinutes: z.number().int().min(5).max(480).default(45),
    skillId: z.string().min(1).optional(),
    agentId: z.string().min(1).optional(),
    artifactType: z.string().min(1).optional(),
    externalEntries: z.array(PluginExternalEntrySchema).optional(),
  })
  .strict();
export type PluginPipelineStage = z.infer<typeof PluginPipelineStageSchema>;

export const PluginPipelineSchema = z
  .object({
    stages: z.array(PluginPipelineStageSchema).min(1),
    allowAdHocTasks: z.boolean().default(true),
    externalEntries: z.array(PluginExternalEntrySchema).optional(),
  })
  .strict()
  .superRefine((pipeline, ctx) => {
    const seen = new Set<string>();
    pipeline.stages.forEach((stage, index) => {
      if (seen.has(stage.stageId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['stages', index, 'stageId'],
          message: `Duplicate stageId: ${stage.stageId}`,
        });
      }
      seen.add(stage.stageId);
    });
  });
export type PluginPipeline = z.infer<typeof PluginPipelineSchema>;

export const PluginMobileSduiSchema = z
  .object({
    summaryMode: z.enum(['tasks', 'records', 'knowledge']).default('tasks'),
    recordType: z.string().min(1).optional(),
    activeLabel: z.string().min(1).optional(),
    doneLabel: z.string().min(1).optional(),
    listTitle: z.string().min(1).optional(),
    extraMetric: z.enum(['running_jobs', 'sandbox_count', 'none']).default('none'),
    quickAction: z
      .object({
        id: z.string().min(1),
        label: z.string().min(1),
        route: z.string().min(1),
      })
      .strict()
      .optional(),
  })
  .strict();
export type PluginMobileSdui = z.infer<typeof PluginMobileSduiSchema>;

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
    icon: PluginIconNameSchema.optional(),
    hueToken: PluginHueTokenSchema.optional(),
    dataScope: z.string().optional(),
    permissions: z.array(PluginPermissionSchema).default([]),
    pipeline: PluginPipelineSchema.optional(),
    ui: z
      .object({
        web: z
          .object({
            hub: z.string().nullable().optional(),
            taskWorkspace: z.string().nullable().optional(),
            personalTab: z.string().nullable().optional(),
            standalone: z.boolean().optional(),
            viewMode: z.enum(['generic_pipeline', 'custom_slot']).optional(),
            slotId: z.string().min(1).optional(),
          })
          .strict()
          .optional(),
        mobile: z
          .object({
            schemaVersion: z.string().min(1).default('1.0'),
            hubCardEndpoint: z.string().optional(),
            taskSummaryEndpoint: z.string().optional(),
            sdui: PluginMobileSduiSchema.optional(),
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
