import { z } from 'zod';
import { CLOSURE_TYPES } from '../enums.js';
import { ApiDataSchema } from './common.js';
import { ParseJobSummarySchema } from './parse-jobs.js';
import { PromoteIdeaTaskResponseSchema, TaskSchema } from './tasks.js';

export const SessionSchema = z
  .object({
    id: z.string(),
    taskId: z.string().nullable(),
    channel: z.string(),
    agentProfile: z.string().nullable(),
    title: z.string().nullable(),
    topicGroup: z.string().nullable(),
    pinned: z.boolean(),
    workerThreadId: z.string().nullable(),
    status: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const MessageSchema = z
  .object({
    id: z.string(),
    sessionId: z.string(),
    role: z.string(),
    content: z.string(),
    metaJson: z.record(z.string(), z.unknown()).nullable(),
    createdAt: z.string(),
  })
  .strict();

export const ExploreVerifyItemSchema = z
  .object({
    id: z.string(),
    text: z.string().min(1),
    status: z.enum(['pending', 'confirmed', 'rejected']),
    source: z.string(),
    isNew: z.boolean().optional(),
    memoryId: z.string().nullable().optional(),
  })
  .strict();

export const ExploreIntentHistorySchema = z
  .object({
    version: z.number().int(),
    real: z.string(),
    scope: z.string(),
    acceptance: z.string(),
    outOfScope: z.string(),
    confirmedAt: z.string(),
  })
  .strict();

export const ExploreIntentStateSchema = z
  .object({
    initial: z.string(),
    goal: z.string(),
    real: z.string(),
    scope: z.string(),
    acceptance: z.string(),
    outOfScope: z.string(),
    status: z.enum(['exploring', 'proposed', 'confirmed']),
    version: z.number().int().min(1),
    confirmedAt: z.string().nullable(),
    confirmedBy: z.enum(['user']).nullable(),
    awaitingRevision: z.boolean().optional(),
    history: z.array(ExploreIntentHistorySchema),
    constraints: z.array(ExploreVerifyItemSchema),
    memories: z.array(ExploreVerifyItemSchema),
  })
  .strict();

export const ExploreOptionStepSchema = z
  .object({
    title: z.string().min(1),
    desc: z.string(),
    time: z.string(),
    targetDate: z.string().date().optional(),
    closureType: z.enum(CLOSURE_TYPES).optional(),
  })
  .strict();

export const ExploreOptionRiskSchema = z
  .object({
    level: z.enum(['high', 'mid', 'low']),
    label: z.string(),
    title: z.string(),
    desc: z.string(),
    accepted: z.boolean(),
  })
  .strict();

export const ExploreOptionEvidenceSchema = z
  .object({
    hue: z.string(),
    meta: z.string(),
    title: z.string(),
  })
  .strict();

export const ExploreOptionSchema = z
  .object({
    key: z.string().min(1),
    tag: z.string(),
    title: z.string().min(1),
    weeks: z.number().positive(),
    desc: z.string(),
    effort: z.number().min(0).max(100),
    ux: z.number().min(0).max(100),
    risk: z.number().min(0).max(100),
    note: z.string(),
    steps: z.array(ExploreOptionStepSchema),
    risks: z.array(ExploreOptionRiskSchema),
    evidences: z.array(ExploreOptionEvidenceSchema),
  })
  .strict();

export const ExploreWeightsSchema = z
  .object({
    effort: z.number().min(0).max(100),
    ux: z.number().min(0).max(100),
    risk: z.number().min(0).max(100),
  })
  .strict();

export const ExploreArchiveSchema = z
  .object({
    adoptedKey: z.string(),
    adoptedTitle: z.string(),
    adoptedAt: z.string(),
    rationale: z.string(),
    taskId: z.string().nullable(),
    goalId: z.string().nullable(),
    studioId: z.string().nullable(),
  })
  .strict();

export const ExploreWorkspaceStateSchema = z
  .object({
    clarity: z.number().min(0).max(100),
    planStale: z.boolean(),
    intent: ExploreIntentStateSchema,
    weights: ExploreWeightsSchema,
    pinnedSourceIds: z.array(z.string()),
    options: z.array(ExploreOptionSchema),
    archive: ExploreArchiveSchema.nullable(),
  })
  .strict();

export type ExploreVerifyItem = z.infer<typeof ExploreVerifyItemSchema>;
export type ExploreIntentState = z.infer<typeof ExploreIntentStateSchema>;
export type ExploreOption = z.infer<typeof ExploreOptionSchema>;
export type ExploreArchive = z.infer<typeof ExploreArchiveSchema>;
export type ExploreWorkspaceState = z.infer<typeof ExploreWorkspaceStateSchema>;

export const PatchExploreStateInputSchema = z
  .object({
    clarity: z.number().min(0).max(100).optional(),
    planStale: z.boolean().optional(),
    intent: ExploreIntentStateSchema.partial().optional(),
    weights: ExploreWeightsSchema.optional(),
    pinnedSourceIds: z.array(z.string()).optional(),
    options: z.array(ExploreOptionSchema).optional(),
  })
  .strict();
export type PatchExploreStateInput = z.infer<typeof PatchExploreStateInputSchema>;

export const SynthesizeExploreInputSchema = z
  .object({
    mode: z.enum(['intent', 'options', 'all', 'iterate']),
    instruction: z.string().trim().max(1000).optional(),
  })
  .strict();
export type SynthesizeExploreInput = z.infer<typeof SynthesizeExploreInputSchema>;

export const AdoptExploreOptionInputSchema = z
  .object({
    optionKey: z.string().min(1),
    title: z.string().trim().max(120).optional(),
    rationale: z.string().trim().max(2000).optional(),
    goalId: z.string().min(1).optional(),
    createGoal: z.boolean().optional(),
    studioId: z.string().trim().max(80).nullable().optional(),
    categoryDir: z.string().optional(),
  })
  .strict();
export type AdoptExploreOptionInput = z.infer<typeof AdoptExploreOptionInputSchema>;

export const ExploreStateResponseSchema = ApiDataSchema(ExploreWorkspaceStateSchema);

export const AdoptExploreOptionResponseSchema = ApiDataSchema(
  z
    .object({
      exploreState: ExploreWorkspaceStateSchema,
      task: TaskSchema,
      goalId: z.string().nullable(),
      movedFiles: z.array(z.string()),
      warnings: z.array(z.string()),
    })
    .strict()
);

export const SessionDetailSchema = z
  .object({
    session: SessionSchema,
    messages: z.array(MessageSchema),
    parseJobs: z.array(ParseJobSummarySchema),
    sessionSpacePath: z.string(),
    exploreState: ExploreWorkspaceStateSchema.optional(),
  })
  .strict();

export const SessionHistoryItemSchema = SessionSchema.extend({
  messageCount: z.number().int(),
  firstUserMessage: z.string().nullable(),
  lastMessagePreview: z.string().nullable(),
  lastMessageRole: z.string().nullable(),
  linkedTask: z
    .object({
      id: z.string(),
      displayCode: z.string(),
      title: z.string(),
      categoryDir: z.string(),
      status: z.string(),
    })
    .strict()
    .nullable(),
  parseJobCount: z.number().int(),
  parseJobsCompleted: z.number().int(),
  parseJobsRunning: z.number().int(),
  parseJobsFailed: z.number().int(),
}).strict();

export const SessionSpaceInfoSchema = z
  .object({
    sessionId: z.string(),
    sessionSpacePath: z.string(),
    exists: z.boolean(),
    files: z.array(z.string()),
  })
  .strict();

export const AttachmentResultSchema = z
  .object({
    sessionId: z.string(),
    relPath: z.string(),
    vaultPath: z.string(),
    fileName: z.string(),
    mimeType: z.string(),
    sizeBytes: z.number().int(),
    sessionSpacePath: z.string(),
  })
  .strict();

export const CreateSessionInputSchema = z.object({
  taskId: z.string().optional(),
  agentProfile: z.string().optional(),
  title: z.string().trim().max(120).optional(),
  topicGroup: z.string().trim().max(40).optional(),
});

export type CreateSessionInput = z.infer<typeof CreateSessionInputSchema>;

export const UpdateSessionInputSchema = z.object({
  title: z.string().trim().max(120).nullable().optional(),
  topicGroup: z.string().trim().max(40).nullable().optional(),
  pinned: z.boolean().optional(),
  status: z.enum(['active', 'archived']).optional(),
});

export type UpdateSessionInput = z.infer<typeof UpdateSessionInputSchema>;

export const DeleteSessionResponseSchema = ApiDataSchema(
  z
    .object({
      deleted: z.literal(true),
      sessionId: z.string(),
    })
    .strict()
);

export const UploadSessionAttachmentInputSchema = z.object({
  fileName: z.string().min(1),
  mimeType: z.string().optional(),
  base64Data: z.string().min(1),
});

export const ConfirmIdeaInputSchema = z.object({
  title: z.string().optional(),
  goalNote: z.string().optional(),
  categoryDir: z.string().optional(),
  goalId: z.string().min(1).optional(),
  createGoal: z.boolean().optional(),
  idempotencyKey: z.string().min(1).optional(),
});

export const PromoteSessionInputSchema = z.object({
  targetCategoryDir: z.string().min(1),
  title: z.string().optional(),
});

export const SessionListResponseSchema = ApiDataSchema(z.array(SessionSchema));
export const SessionResponseSchema = ApiDataSchema(SessionSchema);
export const SessionDetailResponseSchema = ApiDataSchema(SessionDetailSchema);
export const SessionHistoryListResponseSchema = ApiDataSchema(
  z.array(SessionHistoryItemSchema)
);
export const SessionSpaceResponseSchema = ApiDataSchema(SessionSpaceInfoSchema);
export const SessionAttachmentResponseSchema = ApiDataSchema(AttachmentResultSchema);
export const SessionPromoteResponseSchema = PromoteIdeaTaskResponseSchema;

export const ConfirmIdeaResponseSchema = ApiDataSchema(
  z
    .object({
      task: TaskSchema,
      parseJobs: z.array(ParseJobSummarySchema),
      movedFiles: z.array(z.string()),
      alreadyMaterialized: z.boolean(),
      goalId: z.string().nullable().optional(),
      warnings: z.array(z.string()),
    })
    .strict()
);

const ChatAttachmentInputSchema = z.object({
  assetId: z.string().optional(),
  vaultPath: z.string().optional(),
  fileName: z.string().optional(),
  mimeType: z.string().optional(),
  sizeBytes: z.number().optional(),
});

export const SendMessageInputSchema = z.object({
  content: z.string().trim().min(1),
  forceDeep: z.boolean().optional(),
  agentId: z.string().optional(),
  teamId: z.string().optional(),
  attachments: z.array(ChatAttachmentInputSchema).optional(),
});

export type SendMessageInput = z.infer<typeof SendMessageInputSchema>;
export type ChatAttachmentInput = z.infer<typeof ChatAttachmentInputSchema>;
export type UploadSessionAttachmentInput = z.infer<typeof UploadSessionAttachmentInputSchema>;
export type ConfirmIdeaInput = z.infer<typeof ConfirmIdeaInputSchema>;
export type PromoteSessionInput = z.infer<typeof PromoteSessionInputSchema>;

export const UrlHintKindSchema = z.enum([
  'github_repo',
  'github_resource',
  'video',
  'social_post',
  'article',
  'webpage',
]);

export const UrlHintSchema = z
  .object({
    url: z.string(),
    kind: UrlHintKindSchema,
    platform: z.string(),
    host: z.string(),
    owner: z.string().optional(),
    repo: z.string().optional(),
    inferredSummary: z.string(),
  })
  .strict();

export const ChatIntentKindSchema = z.enum([
  'explore_with_source',
  'parse_only',
  'parse_status_query',
  'parse_download_repo',
  'parse_retry',
  'content_followup',
  'deep_explore',
  'fast_lane',
]);

export const ChatIntentClassificationSchema = z
  .object({
    tier: z.enum(['rule_regex', 'heuristic']),
    intent: ChatIntentKindSchema,
    confidence: z.number().min(0).max(1),
    needsBackgroundParse: z.boolean(),
    needsImmediateExplore: z.boolean(),
    userQuestion: z.string(),
    urlHints: z.array(UrlHintSchema),
    requestedAction: z.array(z.string()),
    reason: z.string(),
  })
  .strict();

export type UrlHint = z.infer<typeof UrlHintSchema>;
export type ChatIntentKind = z.infer<typeof ChatIntentKindSchema>;
export type ChatIntentClassification = z.infer<typeof ChatIntentClassificationSchema>;

export const SessionChatResultSchema = z
  .object({
    mode: z.enum(['fast_lane', 'deep_worker', 'parse_task', 'parse_task_status']),
    sessionId: z.string(),
    taskId: z.string().nullable().optional(),
    createdIdea: TaskSchema.nullable().optional(),
    userMessage: MessageSchema,
    assistantMessage: MessageSchema.nullable(),
    runId: z.string().optional(),
    steeredRunId: z.string().optional(),
    sessionSpacePath: z.string().nullable().optional(),
    parseJobs: z.array(ParseJobSummarySchema).optional(),
    reused: z.array(z.boolean()).optional(),
    intent: ChatIntentClassificationSchema.nullable().optional(),
  })
  .passthrough();

export const SessionChatResponseSchema = ApiDataSchema(SessionChatResultSchema);

/**
 * `POST /api/v1/sessions/:id/messages` 在 `Accept: text/event-stream` 下的事件契约。
 * - result：本轮会话结果（含 userMessage / mode / runId 等）；
 * - delta：assistant 文本分片（拼接后等于最终 assistantMessage.content）；
 * - delta_reset：清空当前正在流式累积的 assistant 文本（如工具调用前的过渡语句）；
 * - step：统一 Runtime 运行步骤事件（deep_worker 模式）；
 * - message：Runtime 异步写回的 assistant 消息；
 * - done / error：流结束或失败。
 */
export const SessionChatStreamEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('result'), result: SessionChatResultSchema }).strict(),
  z.object({ type: z.literal('delta'), text: z.string() }).strict(),
  z.object({ type: z.literal('delta_reset') }).strict(),
  z.object({ type: z.literal('message'), message: MessageSchema }).strict(),
  z.object({ type: z.literal('step'), event: z.record(z.string(), z.unknown()) }).strict(),
  z.object({ type: z.literal('done') }).strict(),
  z.object({ type: z.literal('error'), error: z.string() }).strict(),
]);

export type SessionChatStreamEvent = z.infer<typeof SessionChatStreamEventSchema>;
export type SessionChatResult = z.infer<typeof SessionChatResultSchema>;

export const SessionExportStepSchema = z
  .object({
    id: z.string(),
    stepNo: z.number().int(),
    stepType: z.string(),
    toolName: z.string().nullable(),
    summary: z.string(),
    durationMs: z.number().nullable(),
    createdAt: z.string(),
  })
  .strict();

export const SessionExportRunSchema = z
  .object({
    id: z.string(),
    agentId: z.string(),
    teamId: z.string().nullable(),
    mode: z.string(),
    status: z.string(),
    prompt: z.string(),
    stepCount: z.number().int(),
    maxSteps: z.number().int(),
    summary: z.string().nullable(),
    errorMessage: z.string().nullable(),
    startedAt: z.string(),
    finishedAt: z.string().nullable(),
    steps: z.array(SessionExportStepSchema),
  })
  .strict();

export const SessionExportPayloadSchema = z
  .object({
    exportedAt: z.string(),
    session: SessionSchema,
    messages: z.array(MessageSchema),
    parseJobs: z.array(ParseJobSummarySchema),
    runs: z.array(SessionExportRunSchema),
    sessionSpaceFiles: z.array(z.string()),
    markdown: z.string(),
    suggestedFileName: z.string(),
  })
  .strict();

export const SessionExportResponseSchema = ApiDataSchema(SessionExportPayloadSchema);

export type SessionExportStep = z.infer<typeof SessionExportStepSchema>;
export type SessionExportRun = z.infer<typeof SessionExportRunSchema>;
export type SessionExportPayload = z.infer<typeof SessionExportPayloadSchema>;
