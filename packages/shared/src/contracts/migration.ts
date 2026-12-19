import { z } from 'zod';
import { ApiDataSchema } from './common.js';

const MigrationBucketSchema = z
  .object({
    found: z.number().int(),
    imported: z.number().int(),
    skipped: z.number().int(),
  })
  .strict();

export const MigrationScanInputSchema = z.object({
  vaultRoot: z.string().optional(),
  dryRun: z.boolean().optional(),
  only: z.string().optional(),
});

export const MigrationReportSchema = z
  .object({
    vaultRoot: z.string(),
    dryRun: z.boolean(),
    tasks: MigrationBucketSchema,
    profile: MigrationBucketSchema,
    ledger: MigrationBucketSchema,
    library: MigrationBucketSchema,
    assets: MigrationBucketSchema,
  })
  .strict();

export const MigrationScanResponseSchema = ApiDataSchema(MigrationReportSchema);
