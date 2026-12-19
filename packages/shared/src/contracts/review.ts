import { z } from 'zod';
import { ApiDataSchema } from './common.js';
import { MemoryCandidateResultSchema } from './memory.js';

const ReviewWindowSchema = z
  .object({
    startDate: z.string(),
    endDate: z.string(),
  })
  .strict();

const ReviewSummarySchema = z
  .object({
    totalTasks: z.number().int(),
    completedCount: z.number().int(),
    doingCount: z.number().int(),
    todoCount: z.number().int(),
    inboxCount: z.number().int(),
    completionRatePct: z.number().int(),
    verifiedEvidenceCount: z.number().int(),
    knowledgeSourcesIndexed: z.number().int(),
    confirmedMemoriesCount: z.number().int(),
    inferredMemoriesCount: z.number().int(),
  })
  .strict();

const ReviewTimeVarianceSchema = z
  .object({
    tasksWithEstimateCount: z.number().int(),
    totalEstimatedMinutes: z.number(),
    totalActualMinutes: z.number(),
    varianceMinutes: z.number(),
  })
  .strict();

const ReviewCategorySchema = z
  .object({
    categoryDir: z.string(),
    label: z.string(),
    total: z.number().int(),
    completed: z.number().int(),
    doing: z.number().int(),
    completionRatePct: z.number().int(),
  })
  .strict();

const ReviewHotspotSchema = z
  .object({
    id: z.string(),
    displayCode: z.string(),
    title: z.string(),
    categoryDir: z.string(),
    rescheduleCount: z.number().int(),
    status: z.string(),
  })
  .strict();

const ReviewClosureHighlightSchema = z
  .object({
    id: z.string(),
    displayCode: z.string(),
    title: z.string(),
    categoryDir: z.string(),
    closureSummary: z.string(),
    completedAt: z.string().nullable(),
  })
  .strict();

const ReviewGoalProgressSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    status: z.string(),
    progressPct: z.number().int(),
    linkedTaskCount: z.number().int(),
  })
  .strict();

export const ReviewMetricsSchema = z
  .object({
    window: ReviewWindowSchema,
    generatedAt: z.string(),
    summary: ReviewSummarySchema,
    timeVariance: ReviewTimeVarianceSchema,
    byCategory: z.array(ReviewCategorySchema),
    rescheduleHotspots: z.array(ReviewHotspotSchema),
    recentClosureHighlights: z.array(ReviewClosureHighlightSchema),
    goalProgress: z.array(ReviewGoalProgressSchema),
  })
  .strict();

export const ReviewGenerateInputSchema = z.object({
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

export const ReviewMetricsResponseSchema = ApiDataSchema(ReviewMetricsSchema);
export const ReviewGenerateResponseSchema = ApiDataSchema(
  z
    .object({
      metrics: ReviewMetricsSchema,
      narrative: z.string(),
      proposedMemory: MemoryCandidateResultSchema,
    })
    .strict()
);
