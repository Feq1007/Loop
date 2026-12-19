import { z } from 'zod';
import { ApiDataSchema } from './common.js';

export const SentinelAlertSchema = z
  .object({
    id: z.string(),
    rule: z.enum(['DEADLINE_AT_RISK', 'CHRONIC_RESCHEDULE', 'DEPENDENCY_BLOCKED', 'APPROVAL_STALE']),
    severity: z.enum(['info', 'warning', 'critical']),
    targetType: z.enum(['task', 'approval']),
    targetId: z.string(),
    displayCode: z.string().optional(),
    title: z.string(),
    summary: z.string(),
    suggestedAction: z.string(),
    dedupeKey: z.string(),
    detectedAt: z.string(),
  })
  .strict();

export const SentinelSweepInputSchema = z.object({
  notifyMobile: z.boolean().optional(),
  force: z.boolean().optional(),
});

export const SentinelSweepResultSchema = z
  .object({
    scannedAt: z.string(),
    totalActiveAlerts: z.number().int(),
    newlyDispatchedCount: z.number().int(),
    alerts: z.array(SentinelAlertSchema),
  })
  .strict();

export const SentinelAlertsResponseSchema = ApiDataSchema(z.array(SentinelAlertSchema));
export const SentinelSweepResponseSchema = ApiDataSchema(SentinelSweepResultSchema);
