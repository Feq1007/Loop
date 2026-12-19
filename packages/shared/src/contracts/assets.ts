import { z } from 'zod';
import { ApiDataSchema } from './common.js';

export const AssetSchema = z
  .object({
    id: z.string(),
    assetCategory: z.string(),
    title: z.string(),
    vaultPath: z.string(),
    thumbPath: z.string().nullable(),
    mimeType: z.string().nullable(),
    tagsJson: z.array(z.string()),
    sourceTaskId: z.string().nullable(),
    metaJson: z.record(z.string(), z.unknown()).nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const ArchiveArtifactInputSchema = z.object({
  artifactId: z.string().min(1),
  assetCategory: z.string().min(1),
  title: z.string().optional(),
  tags: z.array(z.string()).optional(),
});

export const AssetListResponseSchema = ApiDataSchema(z.array(AssetSchema));
export const AssetResponseSchema = ApiDataSchema(AssetSchema);
