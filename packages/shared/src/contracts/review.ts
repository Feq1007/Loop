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
    totalPlannedMinutes: z.number().nonnegative(),
    missingTimeCount: z.number().int().nonnegative(),
    totalActualMinutes: z.number(),
    varianceMinutes: z.number().nullable(),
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
    expectedProgressPct: z.number().int().min(0).max(100),
    linkedTaskCount: z.number().int(),
  })
  .strict();

export const ReviewPlanVsActualPointSchema = z
  .object({
    label: z.string(),
    plannedHours: z.number(),
    actualHours: z.number(),
  })
  .strict();

export const ReviewSuggestionSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    scope: z.string(),
    actionType: z.enum(['propose_memory', 'open_schedule', 'open_goals', 'open_execute']),
    memoryContent: z.string().optional(),
    memoryId: z.string().optional(),
    memoryStatus: z.enum(['inferred', 'user_confirmed', 'rejected']).optional(),
  })
  .strict();

export type ReviewSuggestionItem = z.infer<typeof ReviewSuggestionSchema>;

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
    planVsActualSeries: z.array(ReviewPlanVsActualPointSchema),
    suggestions: z.array(ReviewSuggestionSchema),
  })
  .strict();

export const ReviewGenerateInputSchema = z.object({
  timeZone: z.string().max(128).refine(zone => {
    try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; }
    catch { return false; }
  }).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

export type ReviewWindowInput = z.infer<typeof ReviewGenerateInputSchema>;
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
