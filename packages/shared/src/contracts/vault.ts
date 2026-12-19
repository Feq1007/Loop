import { z } from 'zod';
import { ApiDataSchema } from './common.js';

export const VaultFileResponseSchema = ApiDataSchema(
  z
    .object({
      relPath: z.string(),
      content: z.string(),
    })
    .strict()
);
