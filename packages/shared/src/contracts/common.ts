import { z } from 'zod';

export const ValidationIssueSchema = z
  .object({
    path: z.string(),
    message: z.string(),
  })
  .strict();

export const ApiErrorSchema = z
  .object({
    error: z.string(),
    details: z.unknown().optional(),
  })
  .strict();

export const ValidationErrorSchema = ApiErrorSchema.extend({
  error: z.literal('VALIDATION_ERROR'),
  details: z.array(ValidationIssueSchema),
}).strict();

export const ApiDataSchema = <T extends z.ZodTypeAny>(data: T) => z.object({ data }).strict();
