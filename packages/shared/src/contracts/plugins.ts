import { z } from 'zod';
import { ApiDataSchema } from './common.js';
import { PluginManifestSchema } from '../plugin-manifest.js';

export const PluginRecordSchema = z
  .object({
    id: z.string(),
    pluginId: z.string(),
    taskId: z.string().nullable(),
    recordType: z.string(),
    dataJson: z.record(z.string(), z.unknown()),
    version: z.number().int(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const MobileHubCardSchema = z
  .object({
    schemaVersion: z.string(),
    pluginId: z.string(),
    title: z.string(),
    categoryDir: z.string().optional(),
    blocks: z.array(z.record(z.string(), z.unknown())),
  })
  .passthrough();

export const CreateWealthLedgerRecordInputSchema = z.object({
  date: z.string().optional(),
  direction: z.enum(['expense', 'income']).optional(),
  category: z.string().optional(),
  amount: z.number().optional(),
  merchant: z.string().optional(),
  note: z.string().optional(),
  rawText: z.string().optional(),
});

export const ReverseWealthLedgerRecordInputSchema = z.object({
  reason: z.string().optional(),
});

export const ImportWealthBillsInputSchema = z.object({
  provider: z.enum(['alipay', 'wechat']),
  fileName: z.string().trim().min(1),
  base64Data: z.string().optional(),
  rawText: z.string().optional(),
  taskId: z.string().optional(),
});

export const PluginListResponseSchema = ApiDataSchema(z.array(PluginManifestSchema));
export const PluginByCategoryResponseSchema = ApiDataSchema(PluginManifestSchema.nullable());
export const MobileHubCardResponseSchema = ApiDataSchema(MobileHubCardSchema);
export const PluginRecordListResponseSchema = ApiDataSchema(z.array(PluginRecordSchema));
export const PluginRecordResponseSchema = ApiDataSchema(PluginRecordSchema);
export const ReverseWealthLedgerRecordResponseSchema = ApiDataSchema(
  z
    .object({
      original: PluginRecordSchema,
      reversal: PluginRecordSchema,
    })
    .strict()
);
export const ImportWealthBillsResponseSchema = ApiDataSchema(
  z
    .object({
      batchId: z.string(),
      provider: z.string(),
      providerLabel: z.string(),
      fileName: z.string(),
      vaultPath: z.string(),
      parsedCount: z.number().int(),
      totalExpense: z.number(),
      totalIncome: z.number(),
      artifact: z.unknown(),
      evidence: z.unknown().nullable().optional(),
      sampleRecords: z.array(PluginRecordSchema),
    })
    .strict()
);
