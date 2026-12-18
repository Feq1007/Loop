# WorkPlatform AI v3.0 · M1-A 真实业务闭环与异步算力规格

> **文档类型**：M1-A 工程实现规格（Elastic Chat + Async Media Job Callback）  
> **前置基线**：M0 最小闭环验收通过（`workbench.db` 9 表 + `ai_checkpoints.db` + MCP Server）  
> **配套视图**：`workplatform-v3-m1a-flow.html`  
> **核心目标**：打通真实**场景 1 与场景 2**——实现「App/Web 弹性对话升维（快通道 ↔ 慢通道无缝接力）」「长耗时本机计算（下载参考片 + `ffmpeg` 抽帧 + `SenseVoice` ASR 拉片）」「异步 Job 回调唤醒」，彻底告别 M0 的 mock 假数据。

---

## 1. M1-A 补齐的 4 张核心表（对齐完整契约）

在 M0 已落地的 9 张表基础上，补齐 `ai_sessions`、`ai_messages`、`plugin_records` 与 `jobs`，支撑多轮弹性对话、视频拉片状态隔离与长耗时本地算力排队。

### 1.1 Drizzle Schema 增量（`apps/server/src/db/schema.ts`）

```ts
export const aiSessions = sqliteTable(
  'ai_sessions',
  {
    id: text('id').primaryKey(), // ses_01J...
    taskId: text('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    channel: text('channel', { enum: ['fast_lane', 'deep_worker', 'external_cli'] })
      .notNull()
      .default('fast_lane'),
    agentProfile: text('agent_profile'), // idea_brainstorm_agent | video_prep_agent
    workerThreadId: text('worker_thread_id'), // 关联 ai_checkpoints.db 的 thread_id
    status: text('status', {
      enum: ['active', 'waiting_approval', 'waiting_job', 'completed', 'failed', 'canceled'],
    })
      .notNull()
      .default('active'),
    tokenUsageJson: text('token_usage_json', { mode: 'json' }).$type<{
      input: number;
      output: number;
      costUsd: number;
    }>(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => ({ taskIdx: index('idx_sessions_task').on(t.taskId) })
);

export const aiMessages = sqliteTable(
  'ai_messages',
  {
    id: text('id').primaryKey(), // msg_01J...
    sessionId: text('session_id')
      .notNull()
      .references(() => aiSessions.id, { onDelete: 'cascade' }),
    role: text('role', { enum: ['user', 'assistant', 'tool', 'system'] }).notNull(),
    channel: text('channel', { enum: ['fast_lane', 'deep_worker', 'external_cli'] }).notNull(),
    content: text('content').notNull(),
    metaJson: text('meta_json', { mode: 'json' }).$type<{
      intent?: 'capture_only' | 'escalate_deep' | 'direct_reply';
      toolCalls?: Array<{ tool: string; ok: boolean; durationMs: number }>;
      citations?: Array<{ title: string; url?: string; locator?: string }>;
    }>(),
    createdAt: text('created_at').notNull(),
  },
  (t) => ({ sessionIdx: index('idx_messages_session').on(t.sessionId, t.createdAt) })
);

export const pluginRecords = sqliteTable(
  'plugin_records',
  {
    id: text('id').primaryKey(),
    pluginId: text('plugin_id').notNull(), // video-studio
    taskId: text('task_id').references(() => tasks.id, { onDelete: 'cascade' }),
    recordType: text('record_type').notNull(), // studio_state
    dataJson: text('data_json', { mode: 'json' }).notNull(),
    version: integer('version').notNull().default(1),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => ({ pluginTaskIdx: index('idx_plugin_records').on(t.pluginId, t.recordType, t.taskId) })
);

export const jobs = sqliteTable(
  'jobs',
  {
    id: text('id').primaryKey(), // job_01J...
    taskId: text('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    sessionId: text('session_id').references(() => aiSessions.id, { onDelete: 'set null' }),
    jobType: text('job_type').notNull(), // video.download_breakdown
    status: text('status', {
      enum: ['queued', 'running', 'completed', 'failed', 'canceled'],
    })
      .notNull()
      .default('queued'),
    progress: integer('progress').notNull().default(0), // 0 ~ 100
    paramsJson: text('params_json', { mode: 'json' }).notNull(),
    resultJson: text('result_json', { mode: 'json' }),
    errorMessage: text('error_message'),
    onCompleteEvent: text('on_complete_event'), // 跑完后自动写入 Outbox 唤醒下一阶段 Agent
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => ({ statusIdx: index('idx_jobs_status').on(t.status, t.createdAt) })
);
```

---

## 2. 弹性对话升维（Fast Lane ↔ Deep Worker 无缝接力）

用户在 App 或 Web 对话框发送消息时，全部统一进入 **`POST /api/v1/sessions/:id/messages`**，所有历史对话统一沉淀在 `ai_messages` 表中（实现手机聊一半、回家电脑接着聊的单一真相）。

### 2.1 TS Core 快通道路由判定（< 1.5s 结构化分类）

TS Core 收到用户消息后，先经过轻量快通道（使用 `deepseek-chat` + 严格 JSON Schema，超时 2s）：

```ts
// 快通道意图路由器输出 Schema
const FastRouterSchema = z.object({
  route: z.enum([
    'capture_idea_only',   // 仅记录闪念（如“记一下，下周买体检套餐”）-> 直接建 IDEA 任务并秒回卡片
    'direct_fast_reply',   // 简单追问/改标题/加标签 -> 快通道直接生成回复，不拉起 Python Worker
    'escalate_deep_agent', // 需要联网搜索、竞品调研、拆解方案或多步工具调用 -> 升维慢通道
  ]),
  extractedIdea: z.object({
    title: z.string(),
    tags: z.array(z.string()),
    references: z.array(z.string()),
  }).optional(),
  fastReplyText: z.string().optional(),
  targetAgentProfile: z.enum(['idea_brainstorm_agent', 'general_planner_agent']).optional(),
});
```

### 2.2 弹性升维执行时序

```text
用户发送消息 ("帮我查下全网同类科普视频怎么切的，切入点有啥新意")
       │
       ▼
[TS Core Fast Lane] 写入 ai_messages(role='user') -> 路由判定: escalate_deep_agent
       │
       ├─ 1. 更新 ai_sessions.channel = 'deep_worker'
       ├─ 2. 从 ai_messages 拉取最近 12 条对话历史作为上下文
       └─ 3. 调用 Python Worker: POST :8001/runs/chat
                 │
                 ▼
[Python Worker · idea_brainstorm_agent]
       ├─ 加载 plugins/idea/skills/idea-brainstorm.md
       ├─ 调用搜索工具 (Tavily / DuckDuckGo / 内部 Knowledge FTS5)
       ├─ 通过 SSE 流式回传 token 与 tool_completed 进度
       └─ 结束时调用 MCP 将完整助手回复写入 ai_messages(role='assistant', channel='deep_worker')
```

---

## 3. 长耗时媒体拉片（Job Callback 两段式解耦）

下载 1GB 参考视频 + `ffmpeg` 关键帧抽帧 + `SenseVoice` ASR 转录可能耗时 5~15 分钟。**严禁让 LangGraph 节点在内存中 `sleep` 干等**，必须采用 **「两段式事件驱动（Job Callback）」**，确保每次 Python Run 都控制在 1~2 分钟的短平快窗口内。

### 3.1 两段式流水线设计

```text
[阶段 A · 派发即退出]
  task.promoted (03_视频制作)
       │
       ▼
  video_prep_agent (Run #1)
       ├─ 检查任务 referencesJson 是否包含视频 URL
       ├─ 调用 MCP: workbench.jobs.submit({
       │      taskId,
       │      jobType: "video.download_breakdown",
       │      params: { urls: [...], vaultPath },
       │      onCompleteEvent: "video.breakdown_ready"   <-- 关键回调契约
       │  })
       └─ 立刻结束 Run #1（释放内存），ai_sessions.status 置为 waiting_job

[后台计算 · 本机重算力 Worker]
  Python 媒体执行器领取 job_xxx
       ├─ 1. yt-dlp 下载参考视频至 <vaultPath>/.refs/ref_01.mp4（实时上报 progress: 0->40%）
       ├─ 2. ffmpeg 按场景变化阈值抽取关键帧至 <vaultPath>/.refs/frames/（40->65%）
       ├─ 3. SenseVoice ASR（复用现有本地/HTTP 适配器）转录带时间戳逐字稿（65->90%）
       ├─ 4. 视觉/文本模型归纳镜头节奏结构与前 15 秒钩子拆解（90->100%）
       └─ 5. 调用 MCP: workbench.plugins.state_patch("video-studio", taskId, "studio_state", breakdown)
              并标记 Job 完成 -> TS Core 自动将 onCompleteEvent ("video.breakdown_ready") 写入 Outbox

[阶段 B · 事件唤醒出选题]
  Outbox 捕获 video.breakdown_ready
       │
       ▼
  video_prep_agent (Run #2)
       ├─ 读取 plugin_records 中的真实拉片数据 + 个人 scope="video-studio" 记忆
       ├─ 生成 3 个结合参考片短板的差异化选题
       └─ 调用 workbench.approvals.submit_proposal -> interrupt() 挂起推手机 Push 卡片
```

### 3.2 `studio_state` 标准数据结构（存入 `plugin_records`）

严格遵守「插件专属状态独立存储，绝不污染 `tasks` 核心表」红线：

```json
{
  "breakdown": {
    "sourceUrl": "https://example.com/ref-video",
    "localVideoPath": "03_视频制作/VID-202612-02_xxx/.refs/ref_01.mp4",
    "durationSec": 482,
    "hookAnalysis": "前 12 秒采用微观故障画面切入，信息密度高，但 01:40 处概念铺垫过长导致节奏拖沓",
    "segments": [
      { "start": "00:00", "end": "00:15", "type": "hook", "transcript": "...", "framePath": ".refs/frames/001.jpg" },
      { "start": "00:15", "end": "01:40", "type": "context", "transcript": "...", "framePath": ".refs/frames/008.jpg" }
    ],
    "asrEngine": "sensevoice-local",
    "completedAt": "2026-12-14T12:30:00Z"
  },
  "selectedTopic": null,
  "scriptVersion": 0
}
```

---

## 4. 新增 MCP 工具与 REST 端点清单

### 4.1 MCP 新增工具（补齐 M1-A 闭环）

| Tool Name | 风险 | 关键入参 | 职责说明 |
| :--- | :---: | :--- | :--- |
| `workbench.sessions.append_message` | R1 | `sessionId, role, channel, content, metaJson?, idempotencyKey` | Python Worker 将多轮对话回复与工具引用写回统一消息表 |
| `workbench.plugins.state_patch` | R1 | `pluginId, taskId, recordType, patchJson, expectedVersion?, idempotencyKey` | 原子更新 `plugin_records`（如写入 `video-studio` 的拉片结果） |
| `workbench.jobs.submit` | R1 | `taskId, sessionId?, jobType, params, onCompleteEvent?, idempotencyKey` | 创建异步重计算 Job；支持无 URL 时跳过下载直接进入下一步 |
| `workbench.jobs.report_progress` | R1 | `jobId, status, progress, resultJson?, errorMessage?` | 媒体 Worker 上报 0~100% 进度（经 SSE 实时推前端）；状态变 `completed` 时自动触发 `onCompleteEvent` 写入 Outbox |

### 4.2 新增 REST API（供 Web / App 调用）

* `POST /api/v1/sessions`：创建新对话会话（可绑定 `taskId`，也可独立全局发散）。
* `GET /api/v1/sessions/:id/messages`：拉取跨端统一聊天记录。
* `POST /api/v1/sessions/:id/messages`：发送消息（内置 Fast Lane 路由判定，自动决定秒回还是升维唤醒 Deep Worker）。
* `GET /api/v1/jobs?taskId=...`：查询当前任务的后台拉片/转码进度。
* `POST /api/v1/jobs/:id/cancel`：取消正在下载或转码的媒体任务。

---

## 5. 本机媒体工具依赖与降级策略

为保证不同环境均可平滑运行，Python AI Worker 的媒体执行器按三级优雅降级：

1. **下载器**：优先调用本机 `yt-dlp`（支持 B 站/YouTube/常见直链）；若未安装或 URL 为本地测试占位链接（如 `https://example.com/...`），自动降级为生成仿真拉片元数据，不阻断主流程。
2. **抽帧工具**：调用本机 `ffmpeg` 按场景变化阈值抽帧并生成 `480px` 缩略图。
3. **ASR 语音转录**：优先复用现有工作台已配置的 `sensevoice-asr` 本地端点/脚本；未配置时回退至 OpenAI 兼容 `/audio/transcriptions` 接口或字幕提取。

---

## 6. M1-A 验收门控

1. **`.gitignore` 安全锁死**：确认 `.env`、`data/`、`vault_sandbox/`、`.venv/`、`node_modules/` 均已加入 `.gitignore`，敏感 Key 零泄露。
2. **弹性对话升维验证**：在同一个会话先发“记一下，下周整理报销单”（验证 Fast Lane <2s 建 IDEA 卡片），紧接着发“帮我调研下视频剪辑工作流自动化方案”（验证自动升维 Python Worker 联网调研，且两轮消息统一落在 `ai_messages`）。
3. **真实拉片 Job 回调验证**：创建带参考链接的 IDEA 并转为 `03_视频制作` → 验证 Run #1 提交 `video.download_breakdown` Job 后立即退出（`waiting_job`）→ 媒体 Worker 上报进度并写入 `plugin_records` → `video.breakdown_ready` 自动唤醒 Run #2 生成结合拉片细节的 3 个选题卡片。
4. **端到端闭环回归**：沿用 M0 烟雾测试验证后续审批恢复、剧本产物注册、强闭环与记忆沉淀 100% 兼容。