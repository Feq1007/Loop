import { z } from 'zod';
import { ApiDataSchema } from './common.js';
import { SentinelAlertSchema } from './sentinel.js';

export const TopFocusRecommendationSchema = z
  .object({
    taskId: z.string(),
    displayCode: z.string(),
    title: z.string(),
    categoryDir: z.string(),
    priority: z.number().int(),
    estimatedMinutes: z.number().int().nullable(),
    goalId: z.string().nullable(),
    goalTitle: z.string().nullable(),
    pinnedToday: z.boolean(),
    score: z.number(),
    reasons: z.array(z.string()),
  })
  .strict();

export const GoalHealthItemSchema = z
  .object({
    goalId: z.string(),
    title: z.string(),
    priority: z.number().int(),
    status: z.string(),
    progressPct: z.number().int(),
    linkedTaskCount: z.number().int(),
    openTaskCount: z.number().int(),
    lastActivityAt: z.string().nullable(),
    daysSinceActivity: z.number().int().nullable(),
    allocatedMinutesNext3Days: z.number().int(),
    health: z.enum(['on_track', 'stagnant', 'drifting', 'no_tasks']),
  })
  .strict();

export const PersonaSummarySchema = z
  .object({
    totalConfirmedMemories: z.number().int(),
    hobbiesAndInterests: z.array(z.string()),
    workHabitsAndRhythm: z.array(z.string()),
    boundariesAndRules: z.array(z.string()),
    generalFacts: z.array(z.string()),
  })
  .strict();

export const DeferralCandidateSchema = z
  .object({
    taskId: z.string(),
    displayCode: z.string(),
    title: z.string(),
    priority: z.number().int(),
    rescheduleCount: z.number().int(),
    reason: z.string(),
  })
  .strict();

export const PluginPulseItemSchema = z
  .object({
    pluginId: z.string(),
    name: z.string(),
    recentRecordCount: z.number().int(),
    openTaskCount: z.number().int(),
  })
  .strict();

export const UserLiveBriefSchema = z
  .object({
    generatedAt: z.string(),
    todayKey: z.string(),
    dailyFocusMinutes: z.number().int(),
    dailyEnergyBudget: z.number().int(),
    todayPlannedMinutes: z.number().int(),
    persona: PersonaSummarySchema,
    goalHealth: z.array(GoalHealthItemSchema),
    topFocus: z.array(TopFocusRecommendationSchema),
    deferralCandidates: z.array(DeferralCandidateSchema),
    activeAlerts: z.array(SentinelAlertSchema),
    pluginPulse: z.array(PluginPulseItemSchema),
    briefMarkdown: z.string(),
  })
  .strict();

export const GenerateDailyPlanInputSchema = z.object({
  autoProposeSchedule: z.boolean().optional(),
  pinTopTasks: z.boolean().optional(),
});

export const DailyPlanResultSchema = z
  .object({
    generatedAt: z.string(),
    todayKey: z.string(),
    pinnedTaskIds: z.array(z.string()),
    topFocus: z.array(TopFocusRecommendationSchema),
    scheduleProposalId: z.string().nullable(),
    schedulePlanVersionId: z.string().nullable(),
    scheduledSlotCount: z.number().int(),
    message: z.string(),
  })
  .strict();

export type TopFocusRecommendation = z.infer<typeof TopFocusRecommendationSchema>;
export type GoalHealthItem = z.infer<typeof GoalHealthItemSchema>;
export type PersonaSummary = z.infer<typeof PersonaSummarySchema>;
export type DeferralCandidate = z.infer<typeof DeferralCandidateSchema>;
export type PluginPulseItem = z.infer<typeof PluginPulseItemSchema>;
export type UserLiveBrief = z.infer<typeof UserLiveBriefSchema>;
export type GenerateDailyPlanInput = z.infer<typeof GenerateDailyPlanInputSchema>;
export type DailyPlanResult = z.infer<typeof DailyPlanResultSchema>;

export const UserLiveBriefResponseSchema = ApiDataSchema(UserLiveBriefSchema);
export const DailyPlanResponseSchema = ApiDataSchema(DailyPlanResultSchema);
