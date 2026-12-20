import { z } from 'zod';

const CategoryMetaSchema = z
  .object({
    prefix: z.string(),
    label: z.string(),
    defaultClosure: z.array(z.string()),
  })
  .strict();

export const CoreHealthSchema = z
  .object({
    ok: z.boolean(),
    service: z.string(),
    version: z.string(),
    webUiMode: z.enum(['react-spa', 'not-built']),
    authRequired: z.boolean(),
    vaultRoot: z.string(),
    vaultProjectionMode: z.enum(['v3_only', 'all', 'disabled']),
    dbPath: z.string(),
    workerOnline: z.boolean(),
    categories: z.record(z.string(), CategoryMetaSchema),
    pluginsCount: z.number().int(),
  })
  .strict();

export const WorkerEventInputSchema = z.object({
  type: z.string().optional(),
  data: z.record(z.string(), z.unknown()).optional(),
});

export const WorkerEventResponseSchema = z
  .object({
    ok: z.literal(true),
  })
  .strict();

export const CoreHealthResponseSchema = CoreHealthSchema;
