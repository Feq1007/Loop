import { sqliteTable, text, integer, real, index, uniqueIndex, primaryKey } from 'drizzle-orm/sqlite-core';

// ==========================================
// 1. 核心执行域：任务、依赖、闭环标准与证据、产物
// ==========================================

export const tasks = sqliteTable(
  'tasks',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id').notNull().default('default'),
    displayCode: text('display_code').notNull().unique(),
    categoryDir: text('category_dir').notNull(),
    parentDir: text('parent_dir'),
    vaultPath: text('vault_path').notNull(),

    title: text('title').notNull(),
    goalNote: text('goal_note'),
    progress: text('progress'),
    tagsJson: text('tags_json', { mode: 'json' }).$type<string[]>().notNull().default([]),
    todosJson: text('todos_json', { mode: 'json' })
      .$type<Array<{ id: string; text: string; done: boolean }>>()
      .notNull()
      .default([]),
    conclusionsJson: text('conclusions_json', { mode: 'json' }).$type<string[]>().notNull().default([]),
    referencesJson: text('references_json', { mode: 'json' })
      .$type<Array<{ title?: string; url: string; note?: string }>>()
      .notNull()
      .default([]),

    taskType: text('task_type').notNull().default('one_off'), // one_off | recurring
    recurrenceRule: text('recurrence_rule'), // e.g. "每周六 21:00"
    plannedStartAt: text('planned_start_at'), // 预计开始处理时间
    recommendedCategoryDir: text('recommended_category_dir'), // Idea 推荐转化的目标模块
    status: text('status').notNull().default('todo'),
    closureStatus: text('closure_status').notNull().default('pending_evidence'),
    closureSummary: text('closure_summary'),
    priority: integer('priority').notNull().default(2),
    energyCost: integer('energy_cost').notNull().default(2), // 1(低耗) ~ 5(高脑力消耗)

    sourceTaskId: text('source_task_id'),
    promotedToTaskId: text('promoted_to_task_id'),

    estimatedMinutes: integer('estimated_minutes'),
    actualMinutes: integer('actual_minutes'),
    dueAt: text('due_at'),
    startedAt: text('started_at'),
    completedAt: text('completed_at'),
    rescheduleCount: integer('reschedule_count').notNull().default(0),

    ownerPluginId: text('owner_plugin_id'),
    metaJson: text('meta_json', { mode: 'json' }).$type<Record<string, unknown>>(),
    version: integer('version').notNull().default(1),
    createdBy: text('created_by').notNull().default('user'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    deletedAt: text('deleted_at'),
  },
  (t) => ({
    catStatusIdx: index('idx_tasks_cat_status').on(t.categoryDir, t.status),
    dueIdx: index('idx_tasks_due').on(t.dueAt),
  })
);

export const taskDependencies = sqliteTable(
  'task_dependencies',
  {
    id: text('id').primaryKey(),
    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    dependsOnTaskId: text('depends_on_task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    depType: text('dep_type').notNull().default('finish_to_start'), // finish_to_start | start_to_start | finish_to_finish
    createdAt: text('created_at').notNull(),
  },
  (t) => ({
    uniqDep: uniqueIndex('uniq_task_dep').on(t.taskId, t.dependsOnTaskId),
  })
);

export const acceptanceCriteria = sqliteTable(
  'acceptance_criteria',
  {
    id: text('id').primaryKey(),
    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    criteriaVersion: integer('criteria_version').notNull().default(1),
    kind: text('kind').notNull().default('checklist'),
    title: text('title').notNull(),
    definitionJson: text('definition_json', { mode: 'json' }).$type<Record<string, unknown>>(),
    required: integer('required', { mode: 'boolean' }).notNull().default(true),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => ({
    taskIdx: index('idx_criteria_task').on(t.taskId),
  })
);

export const acceptanceEvidence = sqliteTable(
  'acceptance_evidence',
  {
    id: text('id').primaryKey(),
    criteriaId: text('criteria_id')
      .notNull()
      .references(() => acceptanceCriteria.id, { onDelete: 'cascade' }),
    criteriaVersion: integer('criteria_version').notNull().default(1),
    evidenceType: text('evidence_type').notNull(),
    evidenceRef: text('evidence_ref'),
    summary: text('summary'),
    source: text('source').notNull(),
    verificationStatus: text('verification_status').notNull().default('accepted'),
    verifiedBy: text('verified_by'),
    verifiedAt: text('verified_at'),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({
    criteriaIdx: index('idx_evidence_criteria').on(t.criteriaId),
  })
);

export const artifacts = sqliteTable(
  'artifacts',
  {
    id: text('id').primaryKey(),
    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    artifactType: text('artifact_type').notNull(),
    title: text('title').notNull(),
    vaultPath: text('vault_path').notNull(),
    previewPath: text('preview_path'),
    mimeType: text('mime_type'),
    metaJson: text('meta_json', { mode: 'json' }).$type<Record<string, unknown>>(),
    archivedAssetId: text('archived_asset_id'),
    createdBy: text('created_by').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({
    taskIdx: index('idx_artifacts_task').on(t.taskId),
  })
);

// ==========================================
// 2. 目标与排期域：长期目标、阶段里程碑、版本化计划与时间块
// ==========================================

export const goals = sqliteTable('goals', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull().default('default'),
  title: text('title').notNull(),
  description: text('description'),
  status: text('status').notNull().default('active'), // draft | active | paused | completed | abandoned | archived
  priority: integer('priority').notNull().default(2),
  startDate: text('start_date'),
  targetDate: text('target_date'),
  metricsJson: text('metrics_json', { mode: 'json' })
    .$type<Array<{ name: string; baseline: number; target: number; current: number; unit: string }>>()
    .default([]),
  metaJson: text('meta_json', { mode: 'json' }).$type<Record<string, unknown>>(),
  version: integer('version').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const goalStages = sqliteTable('goal_stages', {
  id: text('id').primaryKey(),
  goalId: text('goal_id')
    .notNull()
    .references(() => goals.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  outcome: text('outcome').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  targetDate: text('target_date'),
  createdAt: text('created_at').notNull(),
});

export const milestones = sqliteTable('milestones', {
  id: text('id').primaryKey(),
  stageId: text('stage_id')
    .notNull()
    .references(() => goalStages.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  status: text('status').notNull().default('pending'), // pending | achieved | missed
  targetDate: text('target_date'),
  achievedAt: text('achieved_at'),
});

export const goalTasks = sqliteTable(
  'goal_tasks',
  {
    goalId: text('goal_id')
      .notNull()
      .references(() => goals.id, { onDelete: 'cascade' }),
    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    stageId: text('stage_id').references(() => goalStages.id, { onDelete: 'set null' }),
    isPrimary: integer('is_primary', { mode: 'boolean' }).notNull().default(true),
    weight: real('weight').notNull().default(1.0),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.goalId, t.taskId] }),
  })
);

export const plans = sqliteTable('plans', {
  id: text('id').primaryKey(),
  goalId: text('goal_id').references(() => goals.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  activeVersionId: text('active_version_id'),
  version: integer('version').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const planVersions = sqliteTable(
  'plan_versions',
  {
    id: text('id').primaryKey(),
    planId: text('plan_id')
      .notNull()
      .references(() => plans.id, { onDelete: 'cascade' }),
    versionNo: integer('version_no').notNull(),
    status: text('status').notNull().default('draft'), // draft | confirmed | superseded | rejected
    proposalJson: text('proposal_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    confirmedAt: text('confirmed_at'),
    createdBy: text('created_by').notNull().default('scheduler'),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({
    planVerUniq: uniqueIndex('uniq_plan_ver').on(t.planId, t.versionNo),
  })
);

export const scheduleAllocations = sqliteTable(
  'schedule_allocations',
  {
    id: text('id').primaryKey(),
    planVersionId: text('plan_version_id').references(() => planVersions.id, {
      onDelete: 'set null',
    }),
    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    startAt: text('start_at').notNull(),
    endAt: text('end_at').notNull(),
    energyCost: integer('energy_cost').notNull().default(2),
    locked: integer('locked', { mode: 'boolean' }).notNull().default(false),
    title: text('title'),
    note: text('note'),
    reasonCodesJson: text('reason_codes_json', { mode: 'json' }).$type<string[]>().default([]),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({
    timeIdx: index('idx_alloc_time').on(t.startAt, t.endAt),
    taskIdx: index('idx_alloc_task').on(t.taskId),
  })
);

// ==========================================
// 3. 记忆、知识库与素材中心
// ==========================================

export const memories = sqliteTable(
  'memories',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id').notNull().default('default'),
    scope: text('scope').notNull().default('global'),
    type: text('type').notNull(),
    content: text('content').notNull(),
    sourceType: text('source_type').notNull(),
    sourceId: text('source_id'),
    confidence: real('confidence').notNull().default(0.75),
    confirmationStatus: text('confirmation_status').notNull().default('inferred'),
    supersedesMemoryId: text('supersedes_memory_id'),
    sensitivity: text('sensitivity').notNull().default('normal'),
    validFrom: text('valid_from'),
    validUntil: text('valid_until'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => ({
    scopeStatusIdx: index('idx_memories_scope_status').on(t.scope, t.confirmationStatus),
  })
);

export const assets = sqliteTable(
  'assets',
  {
    id: text('id').primaryKey(),
    assetCategory: text('asset_category').notNull().default('other'),
    title: text('title').notNull(),
    vaultPath: text('vault_path').notNull().unique(),
    thumbPath: text('thumb_path'),
    mimeType: text('mime_type'),
    tagsJson: text('tags_json', { mode: 'json' }).$type<string[]>().notNull().default([]),
    sourceTaskId: text('source_task_id'),
    metaJson: text('meta_json', { mode: 'json' }).$type<Record<string, unknown>>(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => ({
    catIdx: index('idx_assets_cat').on(t.assetCategory),
  })
);

export const knowledgeSources = sqliteTable('knowledge_sources', {
  id: text('id').primaryKey(),
  sourceType: text('source_type').notNull().default('book'),
  title: text('title').notNull(),
  author: text('author'),
  url: text('url'),
  vaultPath: text('vault_path'),
  parseStatus: text('parse_status').notNull().default('indexed'),
  linkedTaskId: text('linked_task_id'),
  metaJson: text('meta_json', { mode: 'json' }).$type<Record<string, unknown>>(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const documentChunks = sqliteTable(
  'document_chunks',
  {
    id: text('id').primaryKey(),
    sourceId: text('source_id')
      .notNull()
      .references(() => knowledgeSources.id, { onDelete: 'cascade' }),
    chunkIndex: integer('chunk_index').notNull(),
    locator: text('locator'),
    content: text('content').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({
    sourceIdx: index('idx_chunks_source').on(t.sourceId, t.chunkIndex),
  })
);

// ==========================================
// 4. AI 会话、审批治理、插件记录、Outbox、Jobs 与设备推送
// ==========================================

export const aiSessions = sqliteTable('ai_sessions', {
  id: text('id').primaryKey(),
  taskId: text('task_id').references(() => tasks.id, { onDelete: 'set null' }),
  channel: text('channel').notNull().default('fast_lane'),
  agentProfile: text('agent_profile'),
  workerThreadId: text('worker_thread_id'),
  status: text('status').notNull().default('active'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const aiMessages = sqliteTable(
  'ai_messages',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => aiSessions.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    content: text('content').notNull(),
    metaJson: text('meta_json', { mode: 'json' }).$type<Record<string, unknown>>(),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({
    sessionIdx: index('idx_messages_session').on(t.sessionId, t.createdAt),
  })
);

export const approvals = sqliteTable(
  'approvals',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id').references(() => aiSessions.id, { onDelete: 'set null' }),
    workerThreadId: text('worker_thread_id'),
    capability: text('capability').notNull(),
    riskLevel: text('risk_level').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    expectedVersion: integer('expected_version'),
    title: text('title').notNull(),
    cardSchemaJson: text('card_schema_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    paramsSnapshotJson: text('params_snapshot_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    userDecisionJson: text('user_decision_json', { mode: 'json' }).$type<Record<string, unknown>>(),
    status: text('status').notNull().default('pending'),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    expiresAt: text('expires_at'),
    decidedAt: text('decided_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => ({
    statusIdx: index('idx_approvals_status').on(t.status, t.createdAt),
  })
);

export const pluginRecords = sqliteTable(
  'plugin_records',
  {
    id: text('id').primaryKey(),
    pluginId: text('plugin_id').notNull(),
    taskId: text('task_id').references(() => tasks.id, { onDelete: 'cascade' }),
    recordType: text('record_type').notNull(),
    dataJson: text('data_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    version: integer('version').notNull().default(1),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => ({
    pluginTaskIdx: index('idx_plugin_records').on(t.pluginId, t.recordType, t.taskId),
  })
);

export const domainEvents = sqliteTable(
  'domain_events',
  {
    id: text('id').primaryKey(),
    aggregateType: text('aggregate_type').notNull(),
    aggregateId: text('aggregate_id').notNull(),
    aggregateVersion: integer('aggregate_version').notNull(),
    eventType: text('event_type').notNull(),
    actorType: text('actor_type').notNull(),
    actorId: text('actor_id').notNull(),
    idempotencyKey: text('idempotency_key'),
    payloadJson: text('payload_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    occurredAt: text('occurred_at').notNull(),
  },
  (t) => ({
    typeIdx: index('idx_events_type').on(t.eventType, t.occurredAt),
  })
);

export const outboxEvents = sqliteTable(
  'outbox_events',
  {
    id: text('id').primaryKey(),
    eventId: text('event_id')
      .notNull()
      .unique()
      .references(() => domainEvents.id, { onDelete: 'cascade' }),
    eventType: text('event_type').notNull(),
    payloadJson: text('payload_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    nextRetryAt: text('next_retry_at'),
    createdAt: text('created_at').notNull(),
    deliveredAt: text('delivered_at'),
  },
  (t) => ({
    pollIdx: index('idx_outbox_poll').on(t.status, t.nextRetryAt),
  })
);

export const idempotencyCache = sqliteTable(
  'idempotency_cache',
  {
    scopeKey: text('scope_key').primaryKey(),
    responseJson: text('response_json', { mode: 'json' }).$type<unknown>().notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({
    createdIdx: index('idx_idem_created').on(t.createdAt),
  })
);

export const jobs = sqliteTable(
  'jobs',
  {
    id: text('id').primaryKey(),
    taskId: text('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    sessionId: text('session_id').references(() => aiSessions.id, { onDelete: 'set null' }),
    jobType: text('job_type').notNull(),
    status: text('status').notNull().default('queued'),
    progress: integer('progress').notNull().default(0),
    paramsJson: text('params_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    resultJson: text('result_json', { mode: 'json' }).$type<Record<string, unknown>>(),
    errorMessage: text('error_message'),
    onCompleteEvent: text('on_complete_event'),
    onFailedEvent: text('on_failed_event'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => ({
    statusIdx: index('idx_jobs_status').on(t.status, t.createdAt),
    taskIdx: index('idx_jobs_task').on(t.taskId),
    sessionIdx: index('idx_jobs_session').on(t.sessionId, t.createdAt),
  })
);

export const pushDevices = sqliteTable('push_devices', {
  id: text('id').primaryKey(),
  deviceId: text('device_id').notNull().unique(),
  platform: text('platform').notNull().default('ios'),
  pushToken: text('push_token').notNull(),
  deviceName: text('device_name'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

// ==========================================
// 5. AI 运行时基础设施：自定义工具、Agent 运行实例与轨迹步骤
// ==========================================

export const customTools = sqliteTable('custom_tools', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  description: text('description').notNull(),
  toolType: text('tool_type').notNull().default('http_webhook'), // http_webhook | shell_template
  riskLevel: text('risk_level').notNull().default('R1'), // R0 | R1 | R2 | R3
  schemaJson: text('schema_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
  configJson: text('config_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const agentRuns = sqliteTable(
  'agent_runs',
  {
    id: text('id').primaryKey(),
    threadId: text('thread_id').notNull().unique(),
    rootRunId: text('root_run_id'),
    parentRunId: text('parent_run_id'),
    workflowRunId: text('workflow_run_id'),
    snapshotId: text('snapshot_id'),
    sessionId: text('session_id').references(() => aiSessions.id, { onDelete: 'set null' }),
    taskId: text('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    agentId: text('agent_id').notNull(),
    teamId: text('team_id'),
    mode: text('mode').notNull().default('single'), // single | supervisor | parallel_fanout | pipeline | worker | reviewer
    prompt: text('prompt').notNull(),
    status: text('status').notNull().default('queued'), // queued | preparing | running | waiting_for_user | waiting_for_child | waiting_for_approval | waiting_approval | paused | recovering | succeeded | completed | failed | cancelled | canceled | timed_out
    executorSyncState: text('executor_sync_state').notNull().default('idle'), // idle | attached | executor_lost | reconciling | detached
    executorId: text('executor_id'),
    priority: integer('priority').notNull().default(80),
    depth: integer('depth').notNull().default(0),
    budgetLimitJson: text('budget_limit_json', { mode: 'json' }).$type<{
      maxTokens?: number;
      maxCost?: number;
      maxSteps?: number;
    }>(),
    budgetReservedJson: text('budget_reserved_json', { mode: 'json' }).$type<{
      tokens: number;
      cost: number;
    }>(),
    budgetUsedJson: text('budget_used_json', { mode: 'json' }).$type<{
      promptTokens: number;
      completionTokens: number;
      estimatedCost: number;
      stepsUsed: number;
    }>(),
    deadlineAt: text('deadline_at'),
    version: integer('version').notNull().default(1),
    idempotencyKey: text('idempotency_key'),
    traceId: text('trace_id'),
    controlSignal: text('control_signal').notNull().default('none'), // none | pause | cancel | steer
    steeringNote: text('steering_note'),
    stepCount: integer('step_count').notNull().default(0),
    maxSteps: integer('max_steps').notNull().default(12),
    summary: text('summary'),
    errorMessage: text('error_message'),
    metaJson: text('meta_json', { mode: 'json' }).$type<Record<string, unknown>>(),
    startedAt: text('started_at').notNull(),
    finishedAt: text('finished_at'),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => ({
    taskIdx: index('idx_runs_task').on(t.taskId, t.startedAt),
    sessionIdx: index('idx_runs_session').on(t.sessionId, t.startedAt),
    statusIdx: index('idx_runs_status').on(t.status, t.updatedAt),
    rootIdx: index('idx_runs_root').on(t.rootRunId, t.startedAt),
    schedIdx: index('idx_runs_sched').on(t.status, t.priority, t.startedAt),
  })
);

export const agentRunSteps = sqliteTable(
  'agent_run_steps',
  {
    id: text('id').primaryKey(),
    runId: text('run_id')
      .notNull()
      .references(() => agentRuns.id, { onDelete: 'cascade' }),
    stepNo: integer('step_no').notNull(),
    stepType: text('step_type').notNull(), // thought | tool_call | tool_result | interrupt | resume | subagent | final | error
    toolName: text('tool_name'),
    summary: text('summary').notNull(),
    inputJson: text('input_json', { mode: 'json' }).$type<Record<string, unknown>>(),
    outputJson: text('output_json', { mode: 'json' }).$type<Record<string, unknown>>(),
    durationMs: integer('duration_ms'),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({
    runIdx: index('idx_run_steps_run').on(t.runId, t.stepNo),
  })
);

// ==========================================
// 6. Agent OS v2.0 Control Plane 核心表
// ==========================================

export const agentRunSnapshots = sqliteTable(
  'agent_run_snapshots',
  {
    id: text('id').primaryKey(),
    runId: text('run_id')
      .notNull()
      .references(() => agentRuns.id, { onDelete: 'cascade' }),
    agentId: text('agent_id').notNull(),
    agentVersion: text('agent_version').notNull().default('1.0.0'),
    promptHash: text('prompt_hash').notNull(),
    systemPrompt: text('system_prompt').notNull(),
    skillsJson: text('skills_json', { mode: 'json' }).$type<Array<Record<string, unknown>>>().notNull(),
    toolsJson: text('tools_json', { mode: 'json' }).$type<string[]>().notNull(),
    modelPolicyJson: text('model_policy_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    executionPolicyJson: text('execution_policy_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    outputSchemaJson: text('output_schema_json', { mode: 'json' }).$type<Record<string, unknown> | null>(),
    contextManifestJson: text('context_manifest_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({
    runIdx: uniqueIndex('uniq_snapshot_run').on(t.runId),
  })
);

export const runEvents = sqliteTable(
  'run_events',
  {
    seq: integer('seq').primaryKey({ autoIncrement: true }),
    eventId: text('event_id').notNull().unique(),
    runId: text('run_id')
      .notNull()
      .references(() => agentRuns.id, { onDelete: 'cascade' }),
    rootRunId: text('root_run_id').notNull(),
    type: text('type').notNull(),
    payloadJson: text('payload_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({
    runSeqIdx: index('idx_run_events_run_seq').on(t.runId, t.seq),
    rootSeqIdx: index('idx_run_events_root_seq').on(t.rootRunId, t.seq),
  })
);

export const executorHandles = sqliteTable(
  'executor_handles',
  {
    id: text('id').primaryKey(),
    runId: text('run_id')
      .notNull()
      .references(() => agentRuns.id, { onDelete: 'cascade' }),
    executorId: text('executor_id').notNull(),
    externalRefId: text('external_ref_id').notNull(),
    lastExternalCursor: text('last_external_cursor'),
    lastHeartbeatAt: text('last_heartbeat_at').notNull(),
    status: text('status').notNull().default('active'), // active | paused | completed | failed | cancelled | lost
    metaJson: text('meta_json', { mode: 'json' }).$type<Record<string, unknown>>(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => ({
    runExecIdx: uniqueIndex('uniq_handle_run_exec').on(t.runId, t.executorId),
    heartbeatIdx: index('idx_handle_heartbeat').on(t.status, t.lastHeartbeatAt),
  })
);

export const delegations = sqliteTable(
  'delegations',
  {
    id: text('id').primaryKey(),
    parentRunId: text('parent_run_id')
      .notNull()
      .references(() => agentRuns.id, { onDelete: 'cascade' }),
    childRunId: text('child_run_id').references(() => agentRuns.id, { onDelete: 'set null' }),
    idempotencyKey: text('idempotency_key').notNull(),
    mode: text('mode').notNull().default('worker'), // worker | reviewer | parallel_branch
    status: text('status').notNull().default('requested'), // requested | admitted | running | collecting | validated | completed | failed | cancelled | timed_out
    joinGroupId: text('join_group_id'),
    requestJson: text('request_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    resultJson: text('result_json', { mode: 'json' }).$type<Record<string, unknown> | null>(),
    reservedBudgetJson: text('reserved_budget_json', { mode: 'json' }).$type<{
      maxTokens?: number;
      maxCost?: number;
      maxSteps?: number;
    }>(),
    settledBudgetJson: text('settled_budget_json', { mode: 'json' }).$type<{
      promptTokens: number;
      completionTokens: number;
      estimatedCost: number;
      stepsUsed: number;
    } | null>(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => ({
    idemIdx: uniqueIndex('uniq_delegation_idem').on(t.parentRunId, t.idempotencyKey),
    parentStatusIdx: index('idx_delegation_parent_status').on(t.parentRunId, t.status),
  })
);

export const capabilityTokens = sqliteTable(
  'capability_tokens',
  {
    jti: text('jti').primaryKey(),
    runId: text('run_id')
      .notNull()
      .references(() => agentRuns.id, { onDelete: 'cascade' }),
    rootRunId: text('root_run_id').notNull(),
    executorId: text('executor_id').notNull(),
    scopesJson: text('scopes_json', { mode: 'json' }).$type<{
      allowedTools: string[];
      workspaceDir?: string;
      artifactWritePrefix?: string;
    }>().notNull(),
    expiresAt: text('expires_at').notNull(),
    revokedAt: text('revoked_at'),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({
    runRevokedIdx: index('idx_cap_token_run').on(t.runId, t.revokedAt),
    rootRevokedIdx: index('idx_cap_token_root').on(t.rootRunId, t.revokedAt),
  })
);

// ==========================================
// 7. Agent OS v2.0 Phase 1: Proposal / Domain Command & Workflow Engine
// ==========================================

export const proposals = sqliteTable(
  'proposals',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id').notNull().default('default'),
    sourceRunId: text('source_run_id').references(() => agentRuns.id, { onDelete: 'set null' }),
    workflowRunId: text('workflow_run_id'),
    operation: text('operation').notNull(), // goal.create | task.create | task.create_batch | task.update_fields | memory.confirm
    targetType: text('target_type').notNull(),
    targetId: text('target_id'),
    payloadJson: text('payload_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    payloadHash: text('payload_hash').notNull(),
    baseVersion: integer('base_version'),
    rationale: text('rationale').notNull(),
    evidenceRefsJson: text('evidence_refs_json', { mode: 'json' }).$type<string[]>().notNull().default([]),
    riskLevel: text('risk_level').notNull().default('R2'), // R1 | R2 | R3
    status: text('status').notNull().default('pending_approval'), // draft | validated | pending_approval | approved | rejected | executed | expired | stale
    idempotencyKey: text('idempotency_key').notNull().unique(),
    decisionNote: text('decision_note'),
    decidedAt: text('decided_at'),
    executedAt: text('executed_at'),
    expiresAt: text('expires_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => ({
    statusIdx: index('idx_proposals_status').on(t.status, t.createdAt),
    sourceRunIdx: index('idx_proposals_run').on(t.sourceRunId, t.status),
    wfRunIdx: index('idx_proposals_wf').on(t.workflowRunId, t.status),
  })
);

export const executionRecords = sqliteTable(
  'execution_records',
  {
    id: text('id').primaryKey(),
    proposalId: text('proposal_id')
      .notNull()
      .references(() => proposals.id, { onDelete: 'cascade' }),
    operation: text('operation').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id'),
    status: text('status').notNull(), // succeeded | failed
    resultJson: text('result_json', { mode: 'json' }).$type<Record<string, unknown>>(),
    errorMessage: text('error_message'),
    executedBy: text('executed_by').notNull().default('domain_command_gateway'),
    executedAt: text('executed_at').notNull(),
  },
  (t) => ({
    proposalIdx: index('idx_exec_records_proposal').on(t.proposalId),
  })
);

export const workflowDefinitions = sqliteTable('workflow_definitions', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  version: text('version').notNull().default('1.0.0'),
  trigger: text('trigger').notNull(),
  description: text('description').notNull(),
  nodesJson: text('nodes_json', { mode: 'json' }).$type<Array<Record<string, unknown>>>().notNull(),
  edgesJson: text('edges_json', { mode: 'json' }).$type<Array<Record<string, unknown>>>().notNull(),
  completionPolicyJson: text('completion_policy_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
  status: text('status').notNull().default('active'), // draft | active | deprecated
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const workflowRuns = sqliteTable(
  'workflow_runs',
  {
    id: text('id').primaryKey(),
    workflowId: text('workflow_id')
      .notNull()
      .references(() => workflowDefinitions.id, { onDelete: 'restrict' }),
    workflowVersion: text('workflow_version').notNull().default('1.0.0'),
    ownerId: text('owner_id').notNull().default('default'),
    status: text('status').notNull().default('queued'), // queued | running | waiting_for_user | waiting_for_approval | succeeded | failed | cancelled
    currentNodeId: text('current_node_id'),
    inputJson: text('input_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    contextJson: text('context_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    outputJson: text('output_json', { mode: 'json' }).$type<Record<string, unknown> | null>(),
    errorMessage: text('error_message'),
    idempotencyKey: text('idempotency_key'),
    startedAt: text('started_at').notNull(),
    finishedAt: text('finished_at'),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => ({
    wfStatusIdx: index('idx_wf_runs_status').on(t.status, t.updatedAt),
  })
);

export const workflowNodeRuns = sqliteTable(
  'workflow_node_runs',
  {
    id: text('id').primaryKey(),
    workflowRunId: text('workflow_run_id')
      .notNull()
      .references(() => workflowRuns.id, { onDelete: 'cascade' }),
    nodeId: text('node_id').notNull(),
    nodeType: text('node_type').notNull(), // agent | tool | function | approval | wait | parallel | review
    attempt: integer('attempt').notNull().default(1),
    status: text('status').notNull().default('pending'), // pending | running | waiting_for_user | waiting_for_approval | succeeded | failed | skipped
    inputJson: text('input_json', { mode: 'json' }).$type<Record<string, unknown>>(),
    outputJson: text('output_json', { mode: 'json' }).$type<Record<string, unknown> | null>(),
    agentRunId: text('agent_run_id'),
    proposalId: text('proposal_id'),
    errorMessage: text('error_message'),
    startedAt: text('started_at').notNull(),
    finishedAt: text('finished_at'),
  },
  (t) => ({
    wfNodeIdx: index('idx_wf_node_runs_wf').on(t.workflowRunId, t.startedAt),
  })
);

// ==========================================
// 8. Agent OS v2.0 Phase 3: 个人成长证据评估模型
// Dimension -> Indicator -> Evidence -> Assessment -> Trend
// ==========================================

export const growthDimensions = sqliteTable('growth_dimensions', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id').notNull().default('default'),
  name: text('name').notNull(),
  description: text('description').notNull(),
  sensitivity: text('sensitivity').notNull().default('normal'), // normal | sensitive
  status: text('status').notNull().default('active'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const growthIndicators = sqliteTable(
  'growth_indicators',
  {
    id: text('id').primaryKey(),
    dimensionId: text('dimension_id')
      .notNull()
      .references(() => growthDimensions.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    unit: text('unit').notNull().default('次'),
    targetValue: real('target_value').notNull().default(4),
    weight: real('weight').notNull().default(1),
    scoringRuleJson: text('scoring_rule_json', { mode: 'json' }).$type<{
      type: 'ratio' | 'count';
      windowDays: number;
    }>().notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({
    dimIdx: index('idx_growth_ind_dim').on(t.dimensionId),
  })
);

export const growthEvidence = sqliteTable(
  'growth_evidence',
  {
    id: text('id').primaryKey(),
    dimensionId: text('dimension_id')
      .notNull()
      .references(() => growthDimensions.id, { onDelete: 'cascade' }),
    indicatorId: text('indicator_id')
      .notNull()
      .references(() => growthIndicators.id, { onDelete: 'cascade' }),
    sourceType: text('source_type').notNull().default('manual'), // task_closure | artifact | manual | workflow | bill_sync
    sourceRefId: text('source_ref_id'),
    value: real('value').notNull().default(1),
    summary: text('summary').notNull(),
    observedAt: text('observed_at').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({
    indObsIdx: index('idx_growth_ev_ind_obs').on(t.indicatorId, t.observedAt),
    dimObsIdx: index('idx_growth_ev_dim_obs').on(t.dimensionId, t.observedAt),
  })
);

export const growthAssessments = sqliteTable(
  'growth_assessments',
  {
    id: text('id').primaryKey(),
    dimensionId: text('dimension_id')
      .notNull()
      .references(() => growthDimensions.id, { onDelete: 'cascade' }),
    windowStart: text('window_start').notNull(),
    windowEnd: text('window_end').notNull(),
    score: real('score'), // 数据缺失时为 null，严禁无证据伪造分数
    confidence: real('confidence').notNull().default(0),
    dataCompleteness: text('data_completeness').notNull().default('insufficient'), // sufficient | partial | insufficient
    breakdownJson: text('breakdown_json', { mode: 'json' }).$type<Array<Record<string, unknown>>>().notNull(),
    narrative: text('narrative').notNull(),
    suggestedProposalId: text('suggested_proposal_id'),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({
    dimCreatedIdx: index('idx_growth_assess_dim').on(t.dimensionId, t.createdAt),
  })
);

// ==========================================
// 9. Loop 正式工作台补齐实体：时间记录事实 & 探索与设计课题空间
// ==========================================

export const timeEntries = sqliteTable(
  'time_entries',
  {
    id: text('id').primaryKey(),
    taskId: text('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    goalId: text('goal_id').references(() => goals.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    goalLabel: text('goal_label'),
    hue: text('hue'),
    source: text('source').notNull().default('timer'), // timer | manual | import
    startedAt: text('started_at').notNull(),
    endedAt: text('ended_at').notNull(),
    durationSecs: integer('duration_secs').notNull().default(0),
    note: text('note'),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({
    startedIdx: index('idx_time_entries_started').on(t.startedAt),
    taskIdx: index('idx_time_entries_task').on(t.taskId),
  })
);

export const exploreTopics = sqliteTable(
  'explore_topics',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .unique()
      .references(() => aiSessions.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    sub: text('sub'),
    status: text('status').notNull().default('exploring'), // exploring | designing | planned
    clarity: integer('clarity').notNull().default(24),
    step: integer('step').notNull().default(0),
    studioId: text('studio_id'),
    goalId: text('goal_id').references(() => goals.id, { onDelete: 'set null' }),
    intentJson: text('intent_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    researchJson: text('research_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    archiveJson: text('archive_json', { mode: 'json' }).$type<Record<string, unknown> | null>(),
    planStale: integer('plan_stale', { mode: 'boolean' }).notNull().default(false),
    pinned: integer('pinned', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => ({
    updatedIdx: index('idx_explore_topics_updated').on(t.updatedAt),
    goalIdx: index('idx_explore_topics_goal').on(t.goalId),
  })
);
