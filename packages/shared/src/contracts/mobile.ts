import { z } from 'zod';
import { ApiDataSchema } from './common.js';
import { ApprovalSchema } from './approvals.js';
import { AssetSchema } from './assets.js';
import { MemorySchema } from './memory.js';
import { JobSchema } from './parse-jobs.js';
import { MobileHubCardSchema } from './plugins.js';
import { ProposalSchema } from './proposals.js';
import { SentinelAlertSchema } from './sentinel.js';
import { TaskSchema } from './tasks.js';

export const PushDeviceSchema = z
  .object({
    id: z.string(),
    deviceId: z.string(),
    platform: z.string(),
    pushToken: z.string(),
    deviceName: z.string().nullable(),
    active: z.boolean(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const MobileHomePayloadSchema = z
  .object({
    serverTime: z.string(),
    counts: z
      .object({
        pendingApprovals: z.number().int(),
        todayFocus: z.number().int(),
        inboxIdeas: z.number().int(),
        runningJobs: z.number().int(),
        pendingMemories: z.number().int(),
      })
      .strict(),
    pendingApprovals: z.array(ApprovalSchema),
    pendingProposals: z.array(ProposalSchema).optional(),
    sentinelAlerts: z.array(SentinelAlertSchema).optional(),
    todayFocus: z.array(TaskSchema),
    inboxIdeas: z.array(TaskSchema),
    runningJobs: z.array(JobSchema),
    pendingMemories: z.array(MemorySchema),
    pluginCards: z.array(MobileHubCardSchema),
  })
  .strict();

export const PushDeviceInputSchema = z.object({
  deviceId: z.string().min(1),
  platform: z.string().min(1),
  pushToken: z.string().min(1),
  deviceName: z.string().optional(),
});

export const UploadMobileAttachmentInputSchema = z.object({
  fileName: z.string().min(1),
  mimeType: z.string().optional(),
  base64Data: z.string().min(1),
  taskId: z.string().optional(),
  createIdeaTitle: z.string().optional(),
  goalNote: z.string().optional(),
  tags: z.array(z.string()).optional(),
  triggerParse: z.boolean().optional(),
});

export const UploadMobileAttachmentResponseSchema = ApiDataSchema(
  z
    .object({
      relPath: z.string(),
      sizeBytes: z.number().int(),
      asset: AssetSchema,
      createdIdea: TaskSchema.nullable(),
      parseJobId: z.string().nullable().optional(),
    })
    .strict()
);

export const MobileHomeResponseSchema = ApiDataSchema(MobileHomePayloadSchema);
export const PushDeviceListResponseSchema = ApiDataSchema(z.array(PushDeviceSchema));
export const PushDeviceResponseSchema = ApiDataSchema(PushDeviceSchema);
