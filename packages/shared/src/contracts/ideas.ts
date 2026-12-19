import { z } from 'zod';
import { ApiDataSchema } from './common.js';
import { ArtifactSchema, TaskSchema } from './tasks.js';

export const CrystallizeIdeaInputSchema = z.object({
  sessionId: z.string().optional(),
  title: z.string().trim().min(1),
  goalNote: z.string().optional(),
  taskType: z.enum(['one_off', 'recurring']).optional(),
  recurrenceRule: z.string().optional(),
  plannedStartAt: z.string().optional(),
  recommendedCategoryDir: z.string().optional(),
  priority: z.number().optional(),
  energyCost: z.number().optional(),
  estimatedMinutes: z.number().optional(),
  tags: z.array(z.string()).optional(),
  customCriteria: z.array(z.string()).optional(),
  summaryMarkdown: z.string().optional(),
});

export const CrystallizeIdeaResultSchema = z
  .object({
    task: TaskSchema,
    artifact: ArtifactSchema,
    summaryPath: z.string(),
  })
  .strict();

export const CrystallizeIdeaResponseSchema = ApiDataSchema(CrystallizeIdeaResultSchema);
