import { z } from 'zod';
import { ApiDataSchema } from './common.js';

export const KnowledgeSourceSchema = z
  .object({
    id: z.string(),
    sourceType: z.string(),
    title: z.string(),
    author: z.string().nullable(),
    url: z.string().nullable(),
    vaultPath: z.string().nullable(),
    parseStatus: z.string(),
    linkedTaskId: z.string().nullable(),
    metaJson: z.record(z.string(), z.unknown()).nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const KnowledgeSearchResultSchema = z
  .object({
    chunkId: z.string(),
    sourceId: z.string(),
    sourceTitle: z.string(),
    sourceType: z.string(),
    author: z.string().nullable(),
    locator: z.string().nullable(),
    snippet: z.string(),
  })
  .strict();

export const KnowledgeOverviewSchema = z
  .object({
    totalSources: z.number().int(),
    totalChunks: z.number().int(),
    recentSources: z.array(KnowledgeSourceSchema),
  })
  .strict();

export const IndexKnowledgeSourceInputSchema = z.object({
  sourceType: z.string().optional(),
  title: z.string().min(1),
  author: z.string().optional(),
  url: z.string().optional(),
  linkedTaskId: z.string().optional(),
  chunks: z
    .array(
      z.object({
        locator: z.string().optional(),
        content: z.string(),
      })
    )
    .min(1),
});

export const KnowledgeOverviewResponseSchema = ApiDataSchema(KnowledgeOverviewSchema);
export const KnowledgeSourceResponseSchema = ApiDataSchema(KnowledgeSourceSchema);
export const KnowledgeSearchResponseSchema = ApiDataSchema(z.array(KnowledgeSearchResultSchema));
export type IndexKnowledgeSourceInput = z.infer<typeof IndexKnowledgeSourceInputSchema>;
