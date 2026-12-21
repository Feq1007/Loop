import { z } from 'zod';
import { ApiDataSchema } from './common.js';

export const ScheduleBaselineSchema = z.object({
  calendarRevision: z.string().min(1),
  taskVersions: z.record(z.string(), z.number().int()),
});

export const ProposedSlotSchema = z
  .object({
    taskId: z.string(),
    displayCode: z.string(),
    title: z.string(),
    categoryDir: z.string(),
    startAt: z.string(),
    endAt: z.string(),
    durationMinutes: z.number().int(),
    energyCost: z.number().int(),
    reasonCodes: z.array(z.string()),
  })
  .strict();

export const ScheduleConflictSchema = z
  .object({
    taskId: z.string(),
    displayCode: z.string(),
    code: z.string(),
    message: z.string(),
  })
  .strict();

export const UnscheduledTaskSchema = z
  .object({
    taskId: z.string(),
    displayCode: z.string(),
    title: z.string(),
    reason: z.string(),
  })
  .strict();

export const ScheduleProposalSchema = z
  .object({
    planId: z.string(),
    planVersionId: z.string(),
    versionNo: z.number().int(),
    windowStart: z.string(),
    windowEnd: z.string(),
    dailyEnergyBudget: z.number().int(),
    dailyFocusMinutes: z.number().int(),
    allocations: z.array(ProposedSlotSchema),
    conflicts: z.array(ScheduleConflictSchema),
    unscheduledTasks: z.array(UnscheduledTaskSchema),
  })
  .strict();

export const ScheduleAllocationSchema = z
  .object({
    id: z.string(),
    planVersionId: z.string().nullable(),
    taskId: z.string(),
    startAt: z.string(),
    endAt: z.string(),
    energyCost: z.number().int(),
    locked: z.boolean(),
    title: z.string().nullable(),
    note: z.string().nullable(),
    reasonCodesJson: z.array(z.string()).nullable(),
    createdAt: z.string(),
  })
  .strict();

export const PlanVersionSchema = z
  .object({
    id: z.string(),
    planId: z.string(),
    versionNo: z.number().int(),
    status: z.string(),
    proposalJson: z.record(z.string(), z.unknown()),
    confirmedAt: z.string().nullable(),
    createdBy: z.string(),
    createdAt: z.string(),
  })
  .strict();

export const CreateScheduleProposalInputSchema = z.object({
  goalId: z.string().optional(),
  planTitle: z.string().optional(),
  taskIds: z.array(z.string().min(1)).optional(),
  windowStart: z.string().optional(),
  windowEnd: z.string().optional(),
  dailyEnergyBudget: z.number().int().min(2).max(20).optional(),
  dailyFocusMinutes: z.number().int().min(30).max(480).optional(),
});

export const CommitScheduleInputSchema = z.object({
  planVersionId: z.string().min(1),
  lockAllocations: z.boolean().optional(),
});

export const CreateScheduleAllocationInputSchema = z.object({
  taskId: z.string().min(1),
  startAt: z.string().min(1),
  endAt: z.string().min(1),
  locked: z.boolean().optional(),
  title: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
});

export const UpdateScheduleAllocationInputSchema = z.object({
  startAt: z.string().min(1).optional(),
  endAt: z.string().min(1).optional(),
  locked: z.boolean().optional(),
  title: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
});

export const ScheduleAllocationConflictSchema = z
  .object({
    allocationId: z.string(),
    taskId: z.string(),
    title: z.string(),
    startAt: z.string(),
    endAt: z.string(),
  })
  .strict();

export const CreateScheduleAllocationResponseSchema = ApiDataSchema(
  z
    .object({
      allocation: ScheduleAllocationSchema,
      conflicts: z.array(ScheduleAllocationConflictSchema),
    })
    .strict()
);

export const UpdateScheduleAllocationResponseSchema = ApiDataSchema(
  z
    .object({
      allocation: ScheduleAllocationSchema,
      conflicts: z.array(ScheduleAllocationConflictSchema),
    })
    .strict()
);

export const DeleteScheduleAllocationResponseSchema = ApiDataSchema(
  z
    .object({
      deleted: z.literal(true),
      allocationId: z.string(),
      taskId: z.string(),
    })
    .strict()
);

export const ScheduleProposalResponseSchema = ApiDataSchema(ScheduleProposalSchema);
export const ScheduleCommitResponseSchema = ApiDataSchema(
  z
    .object({
      planVersion: PlanVersionSchema,
      allocations: z.array(ScheduleAllocationSchema),
      alreadyConfirmed: z.boolean(),
    })
    .strict()
);
export const PlanVersionListResponseSchema = ApiDataSchema(z.array(PlanVersionSchema));
export const CalendarWindowResponseSchema = ApiDataSchema(z.array(ScheduleAllocationSchema));

export const AvailableTimeSlotSchema = z
  .object({
    start: z.string().regex(/^\d{2}:\d{2}$/),
    end: z.string().regex(/^\d{2}:\d{2}$/),
    label: z.string().max(40).optional(),
  })
  .strict();

export const PersonalSchedulePrefsSchema = z
  .object({
    weekdaySlots: z.array(AvailableTimeSlotSchema).min(1).max(8),
    weekendSlots: z.array(AvailableTimeSlotSchema).min(1).max(8),
    dailyFocusMinutes: z.number().int().min(30).max(720),
    dailyEnergyBudget: z.number().int().min(2).max(20),
  })
  .strict();

export const PersonalSchedulePrefsResponseSchema = ApiDataSchema(PersonalSchedulePrefsSchema);

export type CreateScheduleProposalInput = z.infer<typeof CreateScheduleProposalInputSchema>;
export type CommitScheduleInput = z.infer<typeof CommitScheduleInputSchema>;
export type CreateScheduleAllocationInput = z.infer<typeof CreateScheduleAllocationInputSchema>;
export type UpdateScheduleAllocationInput = z.infer<typeof UpdateScheduleAllocationInputSchema>;
export type ScheduleAllocationConflict = z.infer<typeof ScheduleAllocationConflictSchema>;
export type AvailableTimeSlot = z.infer<typeof AvailableTimeSlotSchema>;
export type PersonalSchedulePrefs = z.infer<typeof PersonalSchedulePrefsSchema>;
