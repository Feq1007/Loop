# WorkPlatform AI v3.0 · 数据库 Schema 与 MCP 完整契约

> **文档类型**：持久化层与 AI 控制面接口规格  
> **版本**：v3.0（家里常开 · 单机双进程版）  
> **配套视图**：`workplatform-v3-er-mcp.html`  
> **适用模块**：`packages/infrastructure/db`、`apps/server/mcp`

---

## 1. 双 SQLite 物理隔离策略

为彻底规避 Node.js（TS Core）与 Python（AI Worker）跨进程并发写入导致的 `SQLITE_BUSY` 锁冲突，本机存储采用物理双库隔离：

| 数据库文件 | 独占写进程 | 承载内容 | 隔离红线 |
| :--- | :--- | :--- | :--- |
| `data/workbench.db` | **TS Core Server** | 25 张核心业务表 + 2 张 FTS5 虚表 + Domain Events + Outbox | 唯一业务真相源；Python Worker 与外部 CLI **严禁直连** |
| `data/ai_checkpoints.db` | **Python AI Worker** | LangGraph / Deep Agents 的 `checkpoints` 与 `checkpoint_writes` | 仅存推理中断现场，**零业务真相**；通过 `worker_thread_id` 与 `ai_sessions` 逻辑关联 |

### 1.1 分阶段建表策略
* **M0 启动最小集（12 表）**：`tasks`、`acceptance_criteria`、`acceptance_evidence`、`artifacts`、`memories`、`ai_sessions`、`ai_messages`、`approvals`、`plugin_records`、`domain_events`、`outbox_events`、`jobs`。
* **M1/M2 增量表（13 表）**：`goals`、`goal_stages`、`milestones`、`goal_tasks`、`task_dependencies`、`plans`、`plan_versions`、`schedule_allocations`、`authorization_grants`、`knowledge_sources`、`document_chunks`、`assets`、`consumer_inbox`。

### 1.2 SQLite 启动初始化与 FTS5 迁移（`migrations/0000_init.sql`）

```sql
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

-- Memory FTS5 全文检索（前期零向量库依赖）
CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
  memory_id UNINDEXED,
  scope,
  content,
  tokenize = 'unicode61'
);

-- Knowledge Chunk FTS5 全文检索
CREATE VIRTUAL TABLE IF NOT EXISTS document_chunks_fts USING fts5(
  chunk_id UNINDEXED,
  source_id UNINDEXED,
  content,
  tokenize = 'unicode61'
);
```

---

## 2. 核心数据库 Schema（Drizzle ORM · SQLite WAL）

路径：`packages/infrastructure/db/schema.ts`

```ts
import {
  sqliteTable,
  text,
  integer,
  real,
  index,
  uniqueIndex,
  primaryKey,
} from 'drizzle-orm/sqlite-core';

// ==========================================
// 1. 核心执行域：任务、依赖、闭环与产物
// ==========================================

export const tasks = sqliteTable(
  'tasks',
  {
    id: text('id').primaryKey(), // ULID: tsk_01J...
    workspaceId: text('workspace_id').notNull().default('default'),
    displayCode: text('display_code').notNull().unique(), // 如 VID-202612-01
    categoryDir: text('category_dir').notNull(), // 01_idea记录 ~ 09_其他
    parentDir: text('parent_dir'),
    vaultPath: text('vault_path').notNull(), // 相对 Vault 物理目录指针

    title: text('title').notNull(),
    goalNote: text('goal_note'),
    progress: text('progress'),
    tagsJson: text('tags_json', { mode: 'json' }).$type<string[]>().notNull().default([]),
    todosJson: text('todos_json', { mode: 'json' })
      .$type<Array<{ id: string; text: string; done: boolean }>>()
      .notNull()
      .default([]),
    conclusionsJson: text('conclusions_json', { mode: 'json' })
      .$type<string[]>()
      .notNull()
      .default([]),
    referencesJson: text('references_json', { mode: 'json' })
      .$type<Array<{ title?: string; url: string; note?: string }>>()
      .notNull()
      .default([]),

    taskType: text('task_type', {
      enum: ['one_off', 'recurring_series', 'occurrence', 'milestone_task', 'maintenance'],
    })
      .notNull()
      .default('one_off'),
    status: text('status', {
      enum: ['inbox', 'todo', 'doing', 'done', 'canceled', 'archived'],
    })
      .notNull()
      .default('todo'),
    closureStatus: text('closure_status', {
      enum: ['not_required', 'pending_evidence', 'verifying', 'verified', 'rejected'],
    })
      .notNull()
      .default('pending_evidence'),
    closureSummary: text('closure_summary'),
    priority: integer('priority').notNull().default(2),

    sourceTaskId: text('source_task_id'),
    promotedToTaskId: text('promoted_to_task_id'),

    estimatedMinutes: integer('estimated_minutes'),
    remainingMinutes: integer('remaining_minutes'),
    actualMinutes: integer('actual_minutes'),
    dueAt: text('due_at'),
    startedAt: text('started_at'),
    completedAt: text('completed_at'),
    rescheduleCount: integer('reschedule_count').notNull().default(0),

    ownerPluginId: text('owner_plugin_id'),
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
    taskId: text('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
    dependsOnTaskId: text('depends_on_task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
    depType: text('dep_type', {
      enum: ['finish_to_start', 'start_to_start', 'finish_to_finish'],
    }).notNull().default('finish_to_start'),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({ uniqDep: uniqueIndex('uniq_task_dep').on(t.taskId, t.dependsOnTaskId) })
);

export const acceptanceCriteria = sqliteTable(
  'acceptance_criteria',
  {
    id: text('id').primaryKey(),
    taskId: text('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
    criteriaVersion: integer('criteria_version').notNull().default(1),
    kind: text('kind', { enum: ['checklist', 'metric', 'artifact', 'plugin_verified', 'manual'] }).notNull(),
    title: text('title').notNull(),
    definitionJson: text('definition_json', { mode: 'json' }).$type<Record<string, unknown>>(),
    required: integer('required', { mode: 'boolean' }).notNull().default(true),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => ({ taskIdx: index('idx_criteria_task').on(t.taskId) })
);

export const acceptanceEvidence = sqliteTable(
  'acceptance_evidence',
  {
    id: text('id').primaryKey(),
    criteriaId: text('criteria_id').notNull().references(() => acceptanceCriteria.id, { onDelete: 'cascade' }),
    criteriaVersion: integer('criteria_version').notNull(),
    evidenceType: text('evidence_type').notNull(),
    evidenceRef: text('evidence_ref'),
    summary: text('summary'),
    source: text('source', { enum: ['user', 'plugin', 'agent', 'system'] }).notNull(),
    verificationStatus: text('verification_status', { enum: ['pending', 'accepted', 'rejected'] })
      .notNull()
      .default('pending'),
    verifiedBy: text('verified_by'),
    verifiedAt: text('verified_at'),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({ criteriaIdx: index('idx_evidence_criteria').on(t.criteriaId) })
);

export const artifacts = sqliteTable(
  'artifacts',
  {
    id: text('id').primaryKey(),
    taskId: text('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
    artifactType: text('artifact_type').notNull(),
    title: text('title').notNull(),
    vaultPath: text('vault_path').notNull(),
    previewPath: text('preview_path'),
    mimeType: text('mime_type'),
    sha256: text('sha256'),
    metaJson: text('meta_json', { mode: 'json' }).$type<Record<string, unknown>>(),
    archivedAssetId: text('archived_asset_id'),
    createdBy: text('created_by').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({ taskIdx: index('idx_artifacts_task').on(t.taskId) })
);

// ==========================================
// 2. 目标与排期域
// ==========================================

export const goals = sqliteTable('goals', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull().default('default'),
  title: text('title').notNull(),
  description: text('description'),
  status: text('status', { enum: ['draft', 'active', 'paused', 'completed', 'abandoned', 'archived'] })
    .notNull()
    .default('draft'),
  priority: integer('priority').notNull().default(2),
  startDate: text('start_date'),
  targetDate: text('target_date'),
  metricsJson: text('metrics_json', { mode: 'json' }),
  version: integer('version').notNull().default(1),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const goalStages = sqliteTable('goal_stages', {
  id: text('id').primaryKey(),
  goalId: text('goal_id').notNull().references(() => goals.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  outcome: text('outcome').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  targetDate: text('target_date'),
  createdAt: text('created_at').notNull(),
});

export const milestones = sqliteTable('milestones', {
  id: text('id').primaryKey(),
  stageId: text('stage_id').notNull().references(() => goalStages.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  status: text('status', { enum: ['pending', 'achieved', 'missed'] }).notNull().default('pending'),
  targetDate: text('target_date'),
  achievedAt: text('achieved_at'),
});

export const goalTasks = sqliteTable(
  'goal_tasks',
  {
    goalId: text('goal_id').notNull().references(() => goals.id, { onDelete: 'cascade' }),
    taskId: text('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
    stageId: text('stage_id').references(() => goalStages.id, { onDelete: 'set null' }),
    isPrimary: integer('is_primary', { mode: 'boolean' }).notNull().default(true),
    weight: real('weight').notNull().default(1.0),
  },
  (t) => ({ pk: primaryKey({ columns: [t.goalId, t.taskId] }) })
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
    planId: text('plan_id').notNull().references(() => plans.id, { onDelete: 'cascade' }),
    versionNo: integer('version_no').notNull(),
    status: text('status', { enum: ['draft', 'confirmed', 'superseded', 'rejected'] }).notNull().default('draft'),
    proposalJson: text('proposal_json', { mode: 'json' }).notNull(),
    confirmedAt: text('confirmed_at'),
    createdBy: text('created_by').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({ planVerUniq: uniqueIndex('uniq_plan_ver').on(t.planId, t.versionNo) })
);

export const scheduleAllocations = sqliteTable(
  'schedule_allocations',
  {
    id: text('id').primaryKey(),
    planVersionId: text('plan_version_id').references(() => planVersions.id, { onDelete: 'set null' }),
    taskId: text('task_id').notNull().references(() => tasks.id, { onDelete: 'cascade' }),
    startAt: text('start_at').notNull(),
    endAt: text('end_at').notNull(),
    energyCost: integer('energy_cost').notNull().default(2),
    locked: integer('locked', { mode: 'boolean' }).notNull().default(false),
    reasonCodesJson: text('reason_codes_json', { mode: 'json' }).$type<string[]>(),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({ timeIdx: index('idx_alloc_time').on(t.startAt, t.endAt) })
);

// ==========================================
// 3. 记忆与知识域
// ==========================================

export const memories = sqliteTable(
  'memories',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id').notNull().default('default'),
    scope: text('scope').notNull().default('global'),
    type: text('type', { enum: ['episodic', 'semantic', 'procedural'] }).notNull(),
    content: text('content').notNull(),
    sourceType: text('source_type').notNull(),
    sourceId: text('source_id'),
    confidence: real('confidence').notNull().default(0.7),
    confirmationStatus: text('confirmation_status', { enum: ['inferred', 'user_confirmed', 'rejected'] })
      .notNull()
      .default('inferred'),
    supersedesMemoryId: text('supersedes_memory_id'),
    sensitivity: text('sensitivity', { enum: ['normal', 'sensitive'] }).notNull().default('normal'),
    validFrom: text('valid_from'),
    validUntil: text('valid_until'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => ({ scopeStatusIdx: index('idx_memories_scope_status').on(t.scope, t.confirmationStatus) })
);

export const knowledgeSources = sqliteTable('knowledge_sources', {
  id: text('id').primaryKey(),
  sourceType: text('source_type', { enum: ['book', 'article', 'pdf', 'webpage', 'note'] }).notNull(),
  title: text('title').notNull(),
  url: text('url'),
  vaultPath: text('vault_path'),
  parseStatus: text('parse_status', { enum: ['pending', 'indexed', 'failed'] }).notNull().default('pending'),
  metaJson: text('meta_json', { mode: 'json' }),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const documentChunks = sqliteTable(
  'document_chunks',
  {
    id: text('id').primaryKey(),
    sourceId: text('source_id').notNull().references(() => knowledgeSources.id, { onDelete: 'cascade' }),
    chunkIndex: integer('chunk_index').notNull(),
    locator: text('locator'),
    content: text('content').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({ sourceIdx: index('idx_chunks_source').on(t.sourceId, t.chunkIndex) })
);

// ==========================================
// 4. AI 会话、审批治理与插件/素材域
// ==========================================

export const aiSessions = sqliteTable(
  'ai_sessions',
  {
    id: text('id').primaryKey(),
    taskId: text('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    channel: text('channel', { enum: ['fast_lane', 'deep_worker', 'external_cli'] }).notNull(),
    agentProfile: text('agent_profile'),
    workerThreadId: text('worker_thread_id'),
    status: text('status', { enum: ['active', 'waiting_approval', 'completed', 'failed', 'canceled'] })
      .notNull()
      .default('active'),
    tokenUsageJson: text('token_usage_json', { mode: 'json' }),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => ({ taskIdx: index('idx_sessions_task').on(t.taskId) })
);

export const aiMessages = sqliteTable(
  'ai_messages',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id').notNull().references(() => aiSessions.id, { onDelete: 'cascade' }),
    role: text('role', { enum: ['user', 'assistant', 'tool', 'system'] }).notNull(),
    content: text('content').notNull(),
    metaJson: text('meta_json', { mode: 'json' }),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({ sessionIdx: index('idx_messages_session').on(t.sessionId, t.createdAt) })
);

export const approvals = sqliteTable(
  'approvals',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id').references(() => aiSessions.id, { onDelete: 'set null' }),
    workerThreadId: text('worker_thread_id'),
    capability: text('capability').notNull(),
    riskLevel: text('risk_level', { enum: ['R0', 'R1', 'R2', 'R3'] }).notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    expectedVersion: integer('expected_version'),
    title: text('title').notNull(),
    cardSchemaJson: text('card_schema_json', { mode: 'json' }).notNull(),
    paramsSnapshotJson: text('params_snapshot_json', { mode: 'json' }).notNull(),
    userDecisionJson: text('user_decision_json', { mode: 'json' }),
    status: text('status', {
      enum: ['pending', 'approved', 'rejected', 'expired', 'canceled', 'executing', 'executed', 'failed'],
    }).notNull().default('pending'),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    expiresAt: text('expires_at'),
    decidedAt: text('decided_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => ({ statusIdx: index('idx_approvals_status').on(t.status, t.createdAt) })
);

export const authorizationGrants = sqliteTable('authorization_grants', {
  id: text('id').primaryKey(),
  level: text('level', { enum: ['A0', 'A1', 'A2'] }).notNull(),
  capability: text('capability').notNull(),
  resourceScope: text('resource_scope').notNull(),
  maxRiskLevel: text('max_risk_level', { enum: ['R0', 'R1', 'R2'] }).notNull(),
  quotaRemaining: integer('quota_remaining'),
  expiresAt: text('expires_at'),
  revokedAt: text('revoked_at'),
  createdAt: text('created_at').notNull(),
});

export const pluginRecords = sqliteTable(
  'plugin_records',
  {
    id: text('id').primaryKey(),
    pluginId: text('plugin_id').notNull(),
    taskId: text('task_id').references(() => tasks.id, { onDelete: 'cascade' }),
    recordType: text('record_type').notNull(),
    dataJson: text('data_json', { mode: 'json' }).notNull(),
    version: integer('version').notNull().default(1),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => ({ pluginTaskIdx: index('idx_plugin_records').on(t.pluginId, t.recordType, t.taskId) })
);

export const assets = sqliteTable('assets', {
  id: text('id').primaryKey(),
  assetCategory: text('asset_category').notNull(),
  title: text('title').notNull(),
  vaultPath: text('vault_path').notNull(),
  thumbPath: text('thumb_path'),
  tagsJson: text('tags_json', { mode: 'json' }).$type<string[]>().notNull().default([]),
  sourceTaskId: text('source_task_id'),
  createdAt: text('created_at').notNull(),
});

// ==========================================
// 5. 事件可靠性与后台任务域
// ==========================================

export const domainEvents = sqliteTable(
  'domain_events',
  {
    id: text('id').primaryKey(),
    aggregateType: text('aggregate_type').notNull(),
    aggregateId: text('aggregate_id').notNull(),
    aggregateVersion: integer('aggregate_version').notNull(),
    eventType: text('event_type').notNull(),
    actorType: text('actor_type', { enum: ['user', 'agent', 'plugin', 'system'] }).notNull(),
    actorId: text('actor_id').notNull(),
    correlationId: text('correlation_id'),
    causationId: text('causation_id'),
    idempotencyKey: text('idempotency_key'),
    payloadJson: text('payload_json', { mode: 'json' }).notNull(),
    occurredAt: text('occurred_at').notNull(),
  },
  (t) => ({
    aggIdx: index('idx_events_agg').on(t.aggregateType, t.aggregateId),
    typeIdx: index('idx_events_type').on(t.eventType, t.occurredAt),
  })
);

export const outboxEvents = sqliteTable(
  'outbox_events',
  {
    id: text('id').primaryKey(),
    eventId: text('event_id').notNull().unique().references(() => domainEvents.id, { onDelete: 'cascade' }),
    eventType: text('event_type').notNull(),
    payloadJson: text('payload_json', { mode: 'json' }).notNull(),
    status: text('status', { enum: ['pending', 'processing', 'delivered', 'dead_letter'] })
      .notNull()
      .default('pending'),
    attempts: integer('attempts').notNull().default(0),
    nextRetryAt: text('next_retry_at'),
    lockedUntil: text('locked_until'),
    createdAt: text('created_at').notNull(),
    deliveredAt: text('delivered_at'),
  },
  (t) => ({ pollIdx: index('idx_outbox_poll').on(t.status, t.nextRetryAt) })
);

export const consumerInbox = sqliteTable(
  'consumer_inbox',
  {
    consumerName: text('consumer_name').notNull(),
    eventId: text('event_id').notNull(),
    processedAt: text('processed_at').notNull(),
  },
  (t) => ({ pk: primaryKey({ columns: [t.consumerName, t.eventId] }) })
);

export const jobs = sqliteTable(
  'jobs',
  {
    id: text('id').primaryKey(),
    taskId: text('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    jobType: text('job_type').notNull(),
    status: text('status', { enum: ['queued', 'running', 'completed', 'failed', 'canceled'] })
      .notNull()
      .default('queued'),
    progress: integer('progress').notNull().default(0),
    paramsJson: text('params_json', { mode: 'json' }).notNull(),
    resultJson: text('result_json', { mode: 'json' }),
    errorMessage: text('error_message'),
    onCompleteEvent: text('on_complete_event'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => ({ statusIdx: index('idx_jobs_status').on(t.status, t.createdAt) })
);
```

---

## 3. Workbench MCP Server 契约清单

* **监听端点**：`http://127.0.0.1:3890/mcp`（Streamable HTTP，仅本机回环）。
* **统一治理原则**：
  * `R0`（只读）直接放行；`R1`（草案/候选/异步 Job）直接落库；`R2`（业务变更）查 `authorization_grants`，未命中则拦截转 `approvals(pending)`；`R3`（外部发布/Git 合并主干/不可逆删除）强制逐次审批。
  * 所有写操作必传 `idempotencyKey`；所有更新操作必传 `expectedVersion`。

### 3.1 MCP Resources（6 个只读上下文 URI，全部 R0）

| Resource URI | 读取表 | 用途 |
| :--- | :--- | :--- |
| `workbench://tasks/{taskId}/context` | `tasks`, `acceptance_criteria`, `acceptance_evidence`, `artifacts`, `ai_messages` | 任务完整结构化上下文快照 |
| `workbench://tasks/active-summary` | `tasks` | 进行中、逾期及高频改期任务汇总 |
| `workbench://goals/active` | `goals`, `goal_stages`, `milestones`, `goal_tasks` | 活跃长期目标与里程碑推进度 |
| `workbench://calendar/window?start=&end=` | `schedule_allocations`, `plan_versions` | 窗口内固定日程、锁定时间块与精力预算 |
| `workbench://memories/confirmed?scope=` | `memories` | 按作用域拉取已确认（`user_confirmed`）记忆 |
| `workbench://plugins/registry` | `plugin_records` | 已挂载 v3 插件清单与能力声明 |

### 3.2 MCP Tools（22 个核心原子工具）

| 分组 | Tool Name | 风险 | 关键入参 | 写入/读取说明与兜底护栏 |
| :--- | :--- | :---: | :--- | :--- |
| **A. 任务闭环** | `workbench.tasks.list` | R0 | `categoryDir?, status?, goalId?, dueBefore?, limit?` | 只读条件检索，禁裸 SQL |
| | `workbench.tasks.create_idea` | R1 | `title, note?, references?, tags?, idempotencyKey` | 建 `01_idea记录` 卡片与目录，写 Outbox |
| | `workbench.tasks.promote` | R2 | `ideaTaskId, targetCategoryDir, goalId?, todos?, criteria?, expectedVersion, idempotencyKey` | 单事务 `IDEA→正式任务`，双向溯源，抛 `task.promoted` |
| | `workbench.tasks.update_progress` | R1 | `taskId, progress?, addTodos?, toggleTodoIds?, expectedVersion, idempotencyKey` | 校验乐观锁，触发异步 `CONTEXT.md` 投影 |
| | `workbench.tasks.add_evidence` | R1 | `taskId, criteriaId, evidenceType, evidenceRef?, summary, idempotencyKey` | 绑定当前 `criteriaVersion` 写入证据 |
| | `workbench.tasks.complete_closure` | R2 | `taskId, closureSummary, expectedVersion, idempotencyKey` | 强制 `validateClosure` 校验，抛 `task.completed` |
| **B. 目标排期** | `workbench.goals.create_plan_draft` | R1 | `goalId, stages[], milestones[], tasks[], assumptions[], idempotencyKey` | 校验 DAG 无环，仅写 `plan_versions(draft)` |
| | `workbench.schedule.propose` | R0 | `taskIds[], windowStart, windowEnd, timezone` | 调确定性排期优化器返回可行解与冲突 |
| | `workbench.schedule.commit_plan` | R2 | `planVersionId, expectedVersion, idempotencyKey` | 二次重验硬约束与乐观锁，锁定日程块 |
| | `workbench.metrics.aggregate_review` | R0 | `startDate, endDate, categories?` | 确定性 SQL 汇总复盘指标，零幻觉 |
| **C. 审批通知** | `workbench.approvals.submit_proposal` | R1 | `sessionId, workerThreadId, capability, riskLevel, targetId, cardSchema, idempotencyKey` | 落库 `approvals(pending)` 并推 App 卡片 |
| | `workbench.approvals.get_status` | R0 | `approvalId` | 查审批状态与用户决策 `userDecisionJson` |
| | `workbench.notify.send_alert` | R1 | `severity, title, summary, deepLink, dedupeKey` | 经免打扰与频控过滤推送主动预警 |
| **D. 记忆知识** | `workbench.memory.search` | R0 | `query, scope?, types?, confirmedOnly=true, limit=10` | FTS5 + 作用域/有效期检索，带置信度 |
| | `workbench.memory.propose_candidate` | R1 | `scope, type, content, sourceType, sourceId, confidence, supersedesMemoryId?, idempotencyKey` | 写入 `inferred` 候选记忆，不冒充确认事实 |
| | `workbench.memory.confirm` | R2 | `memoryId, editedContent?, action, idempotencyKey` | 确认生效，自动处理 `supersedes` 修订链 |
| | `workbench.knowledge.search` | R0 | `query, sourceTypes?, limit=8` | FTS5 检索切片，强制返回 `locator` 原文定位 |
| **E. 产物插件** | `workbench.artifacts.register` | R1 | `taskId, artifactType, title, vaultPath, generatePreview=true, idempotencyKey` | `isInsideDir` 校验防穿越，异步生成预览 |
| | `workbench.assets.search` | R0 | `query?, assetCategory?, tags?, limit=20` | 检索 `11_素材中心` 可复用素材 |
| | `workbench.assets.archive` | R2 | `artifactId, assetCategory, title, tags[], idempotencyKey` | 原子归档至 `11_素材中心` 并建索引 |
| | `workbench.plugins.state_patch` | R1 | `pluginId, taskId, recordType, patchJson, expectedVersion, idempotencyKey` | 隔离更新插件专属 JSON（如 `studio.json`） |
| | `workbench.jobs.submit` | R1/R3 | `taskId, jobType, params, onCompleteEvent?, idempotencyKey` | 普通计算(R1)入队；合并/发布(R3)强制逐次审批 |