import { z } from 'zod';
import { TIME_ENTRY_SOURCES } from '../enums.js';
import { ApiDataSchema } from './common.js';

export const TimeEntryViewSchema = z
  .object({
    id: z.string(),
    taskId: z.string().nullable(),
    goalId: z.string().nullable(),
    title: z.string(),
    goal: z.string(),
    hue: z.string(),
    day: z.number().int(),
    start: z.number(),
    end: z.number(),
    durSecs: z.number().int(),
    source: z.enum(TIME_ENTRY_SOURCES),
    note: z.string(),
    startedAt: z.string(),
    endedAt: z.string(),
  })
  .strict();

export const CreateTimeEntryInputSchema = z.object({
  taskId: z.string().min(1).nullable().optional(),
  goalId: z.string().min(1).nullable().optional(),
  title: z.string().optional(),
  goalLabel: z.string().optional(),
  hue: z.string().optional(),
  source: z.enum(TIME_ENTRY_SOURCES).optional(),
  startedAt: z.string().min(1).optional(),
  endedAt: z.string().min(1).optional(),
  durationSecs: z.number().int().positive(),
  note: z.string().optional(),
});

export const TimeEntryResponseSchema = ApiDataSchema(TimeEntryViewSchema);
export const TimeEntryListResponseSchema = ApiDataSchema(z.array(TimeEntryViewSchema));

export type CreateTimeEntryInput = z.infer<typeof CreateTimeEntryInputSchema>;
