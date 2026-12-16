# WorkPlatform AI v3.0 · 研读笔记（重构目标态）

> 来源（共 5 份）：`WorkPlatform AI v3.0 完整架构与实施方案.md`、`WorkPlatform AI v3.0 · 数据库 ER 与 MCP 映射蓝图.html`、`TS Core ↔ Python AI Worker 联动与 Skill 规范.md`、`TS Core ↔ Python AI Worker 联动与沙箱安全蓝图.html`、`WorkPlatform AI v3.0 · DB Schema 与 MCP 完整契约.md`
> 对照基线：`architecture-current-state.md`（现状实测）
> 用途：refactor 分支重构的目标态参照，记录「现状 → v3」的关键跃迁与落地顺序。
> 说明：第 1~8 章基于前两份总览文档；第 9 章起为后三份细化文档带来的增量与修正。

---

## 1. 一句话定位

把当前「本地优先、文件真相源、9 分类 + v2 插件」的单进程工作台，升级为「**控制面 SQLite 唯一真相源 + 工作面 Vault 原地保留 + 双进程 AI + MCP 统一闸门**」的个人智能操作系统。核心矛盾不是加 AI 功能，而是**把写入权从多端收口到一个受控闸门**。

## 2. 六条不可妥协红线

1. **唯一真相源**：TS Core 的 SQLite 业务表是唯一权威；Agent / 插件 / 外部 CLI / UI 严禁直写业务库，一切变更走命令接口 + Workbench MCP Server 闸门。
2. **快慢双通道**：高频微交互（语音捕获、打标、快问）走 TS 侧 <2s 快通道；复杂拆解 / 拉片 / 多步编排交 Python `Deep Agents` 慢通道异步。
3. **控制面 / 工作面分离**：结构化元数据进 SQLite WAL；大文件与媒体留原 `00~11` Vault；Outbox 异步**单向**投影 `README.md` / `CONTEXT.md`。
4. **无状态挂起（Stateless HITL）**：到达拍板点 `interrupt()` 存 Checkpointer 后退出进程，用户点确认秒级原地恢复，绝不空等审批。
5. **沙箱熔断 + R3 门禁**：自动开发只在独立 Git Worktree 沙箱跑，绑定步数 / 时长 / 费用预算；合并主干、删数据、外部发布锁 R3 逐次人工审批。
6. **Home-First 零云端**：家里常开主机承载全部，Tailscale 加密穿透 + 单向出站推送，隐私资产 100% 留本地。

## 3. 现状 → v3 跃迁对照（重构靶点映射）

| 维度 | 现状（v2 实测） | v3 目标态 | 对应现状技术债 |
| :--- | :--- | :--- | :--- |
| 真相源 | 磁盘 `task.json` 多端直写，三文件同步非原子、无写锁 | SQLite WAL 单事务 + Outbox 投影，`task.json` 退为只读投影 | P1-5 并发无锁、P1-3 缓存失效 |
| 路由扩展 | 主壳硬编码 `__WORKBENCH_3D__` / 分类分支，v1/v2 双轨 | 主壳统一「先查插件注册表，未命中降级通用视图」，零硬编码分支 | P0-2 / P0-3 硬编码与判定顺序 |
| 视频 API | `core/video-studio.mjs` 与 `plugins/video-studio/server.mjs` 双套并存 | v3 插件契约统一；插件只经 MCP 写业务表 | P0-1 双轨重复 |
| AI | 6 槽位总线同进程同步调用 | 快慢双通道 + Deep Agents，AI Worker 独立进程 | — |
| 任务模型 | 单一 status + 全勾选闭环 | status 与 closure_status 解耦；Criteria / Evidence 分离带版本 | 强闭环升级 |
| 目标管理 | 无跨分类主线 | Goal / Stage / Milestone / PlanVersion 正交分类 | 新增 |
| 鉴权 | 仅监听回环，无鉴权 | Host/Origin 校验 + CSRF + Bearer Token，MCP R0~R3 分级 | P2-3 无鉴权 |
| 工程 | 无 schema / 无测试 / 单体巨型文件 | Monorepo 分层 + Zod Schema + 契约测试 | P1-1 / P1-4 |

## 4. 数据模型速查（25 表 / 5 域）

| 域 | 表 | 关键点 |
| :--- | :--- | :--- |
| **D1 核心执行**（陶红） | `tasks`、`task_dependencies`、`acceptance_criteria`、`acceptance_evidence`、`artifacts` | `tasks` 保留 `display_code` 与 `vault_path` 兼容原目录；`version` 乐观锁；Criteria 与 Evidence 分离且 Evidence 绑 `criteria_version` |
| **D2 目标排期**（钴蓝） | `goals`、`goal_stages`、`milestones`、`goal_tasks`、`plans`、`plan_versions`、`schedule_allocations` | `goal_tasks` 联合主键实现分类×目标正交；`plan_versions` 保证 AI 只写 draft、确认后不可静默覆盖；`locked` 时间块禁止自动重排 |
| **D3 记忆知识**（松林绿） | `memories`、`knowledge_sources`、`document_chunks` | 记忆按 `scope` 隔离、区分 `inferred`/`user_confirmed`、`supersedes` 修订链；知识切片带 `locator` 防 Prompt Injection；memory 与 knowledge FTS5 检索 |
| **D4 AI / 审批 / 插件**（赭黄） | `ai_sessions`、`ai_messages`、`approvals`、`authorization_grants`、`plugin_records`、`assets` | `ai_sessions.worker_thread_id` 映射 Python Checkpointer；`approvals` 带 `expected_version` + 幂等键；A1/A2 持续授权 `max_risk_level` 不含 R3；插件状态存 `plugin_records` 不污染 tasks |
| **D5 事件 / 任务**（灰紫） | `domain_events`、`outbox_events`、`consumer_inbox`、`jobs` | 领域事件与业务同事务写入；Outbox At-Least-Once；`consumer_inbox` 联合主键幂等去重；Job 完成可抛回调事件唤醒 Agent |

**M0 最小 5 张核心表**：`tasks` / `acceptance_criteria` / `acceptance_evidence` / `memories` / `domain_events`（+ `outbox_events`、`ai_sessions`、`ai_messages`、`approvals`、`plugin_records`、`artifacts` 在蓝图中亦标 M0）。

## 5. MCP 契约速查（6 Resources + 22 Tools）

| 分组 | 风险 | 代表工具 | 护栏要点 |
| :--- | :--- | :--- | :--- |
| RES 上下文 | R0 只读 | `tasks/{id}/context`、`goals/active`、`calendar/window`、`memories/confirmed`、`plugins/registry` | 只返回已确认记忆；过滤过期；防文档注入 |
| A 任务与提案 | R0~R2 | `create_idea`(R1)、`promote`(R2)、`update_progress`(R1)、`add_evidence`(R1)、`complete_closure`(R2) | 全部带 `expectedVersion` + `idempotencyKey`；promote 单事务强闭环 |
| B 目标排期 | R0~R2 | `create_plan_draft`(R1)、`schedule.propose`(R0)、`schedule.commit_plan`(R2)、`metrics.aggregate_review`(R0) | 确定性引擎校验 DAG 无环与硬约束；指标靠 SQL 聚合杜绝编造 |
| C 审批推送 | R0~R1 | `approvals.submit_proposal`、`get_status`、`notify.send_alert` | R2 提案生成 Approval、挂起 Worker、推 App 卡片 |
| D 记忆知识 | R0~R2 | `memory.search`(R0)、`propose_candidate`(R1)、`memory.confirm`(R2)、`knowledge.search`(R0) | 候选记忆标 `inferred` 绝不冒充用户事实；知识检索强制 locator |
| E 产物插件 | R0~R3 | `artifacts.register`(R1)、`assets.archive`(R2)、`plugins.state_patch`(R1)、`jobs.submit`(R3) | 路径穿越校验；插件按权限与 Zod Schema 隔离；高危合并/发布锁 R3 |

## 6. 五大场景的共同机制

- **事件点火**：Outbox 抛领域事件 → 唤醒对应 Agent / Job，而非轮询。
- **快升维**：App 语音快通道捕获 → 需要深聊时升维到 Deep Agent。
- **挂起恢复**：`interrupt()` + Checkpointer（`thread_id = task_id`）→ App 审批卡片 → 秒级原地恢复。
- **确定性兜底**：拆解 / 解释交给 LLM；排期、依赖无环、指标聚合交给确定性引擎。
- **闭环沉淀**：`task.completed` → 蒸馏候选经验 → 用户确认 → 按 scope 下次自动注入。

## 7. MVP 路线（M0→M4）

1. **M0 底座与无损迁库**：Fastify + Drizzle + SQLite WAL，最小核心表；MCP 首批 6 工具；导入脚本原地扫 `task.json` 入库。**验收：历史零破坏、单事务 + 幂等通过**。
2. **M1 AI Worker 与跨天审批**：FastAPI + Deep Agents + Checkpointer；跑通黄金闭环（灵感→拉片→选题挂起→确认→剧本）。**验收：Worker 重启可恢复、乐观锁冲突拦截**。
3. **M2 Tailscale 与移动端闭环**：私网穿透 + Expo Push/Bark；App 语音捕获、审批卡片、SDUI 基础组件。**验收：外网真机跑通场景 1/2/5**。
4. **M3 领域插件收口**：按 v3 契约迁 video-studio / wealth-ledger / reading / dev-workbench，退役旧硬编码分支。**验收：主壳零硬编码分支、记忆按 scope 注入**。
5. **M4 评估门禁**：核心 AI 链路离线评估集作为升级门禁；按需接 OR-Tools CP-SAT / 向量检索。

## 8. 对 refactor 分支的落地建议

- **从 M0 起步，且先在 refactor 分支做**：当前 `D:/WorkPlatform` [refactor] 基于 `19a1421`，正适合做「迁库 + 收口写入」这类不可回头的改动。
- **迁移脚本只读扫描、原目录不动**：与 v3「物理目录与文件一动不动，仅写 vault_path」一致，符合存量无损 3 步法。
- **优先收口两个 P0**：M0 的 MCP 闸门天然解决「多端直写 task.json」，M3 的「先查插件注册表」天然解决主壳硬编码——重构顺序应与 v3 阶段对齐，不要先做 UI。
- **需要补的前置能力**：Zod Schema 校验、契约测试、乐观锁/幂等键字段——现状完全没有，是 M0 验收的硬门槛。
- **黑胶（vinyl-music）仍属另一 agent**：v3 迁移时按同一插件契约收口即可，不介入其内部实现。

---

## 9. 双库物理隔离（对第 4 章的重要修正）

前两份文档只说「SQLite WAL 控制面」，细化文档明确是**两个物理库**，为规避 Node 与 Python 跨进程 `SQLITE_BUSY` 锁冲突：

| 库 | 独占写进程 | 承载 | 红线 |
| :--- | :--- | :--- | :--- |
| `data/workbench.db` | **TS Core** | 25 业务表 + 2 张 FTS5 虚表 + Domain Events + Outbox | 唯一业务真相源；Worker / CLI **严禁直连** |
| `data/ai_checkpoints.db` | **Python Worker** | LangGraph `checkpoints` / `checkpoint_writes` | 仅存推理中断现场，零业务真相；靠 `worker_thread_id` 与 `ai_sessions` 逻辑关联 |

- **建表分期**：M0 最小 12 表（`tasks`/`acceptance_criteria`/`acceptance_evidence`/`artifacts`/`memories`/`ai_sessions`/`ai_messages`/`approvals`/`plugin_records`/`domain_events`/`outbox_events`/`jobs`）；M1/M2 再增 13 表（目标排期 7 表 + `task_dependencies`/`authorization_grants`/`knowledge_sources`/`document_chunks`/`assets`/`consumer_inbox`）。**注意：这比总览文档的「M0 最小 5 表」更宽松，以细化文档为准**。
- **FTS5 起步**：`memories_fts` 与 `document_chunks_fts` 用 `unicode61` 分词，零向量库依赖。`PRAGMA`: WAL + synchronous=NORMAL + foreign_keys=ON + busy_timeout=5000。

## 10. DDL 关键字段（比 ER 蓝图更权威，建表以此为准）

- **`tasks`**：`id`(ULID) / `workspace_id`(默认 default，多工作区预留) / `display_code`(UK) / `category_dir` / `parent_dir` / `vault_path` / `title` / `goal_note` / `progress` / `tags_json` / `todos_json` / `conclusions_json` / `references_json` / `task_type`(one_off|recurring_series|occurrence|milestone_task|maintenance) / `status`/`closure_status`/`closure_summary` / `priority` / `source_task_id`/`promoted_to_task_id` / `estimated_minutes`/`remaining_minutes`/`actual_minutes` / `due_at`/`started_at`/`completed_at` / `reschedule_count` / `owner_plugin_id` / `version`(乐观锁) / `created_by` / `created_at`/`updated_at`/`deleted_at`(软删除)。索引：`idx_tasks_cat_status`、`idx_tasks_due`。
- **闭环**：`acceptance_criteria` 带 `definition_json`；`acceptance_evidence` 带 `evidence_ref`/`verified_by`/`verified_at`，绑 `criteria_version`。
- **`memories`**：新增 `sensitivity`(normal|sensitive)、`valid_from`/`valid_until`、`source_type`/`source_id`，索引 `idx_memories_scope_status`。
- **`approvals`**：状态机扩展到 `pending/approved/rejected/expired/canceled/executing/executed/failed`（比蓝图多三态），带 `card_schema_json`/`params_snapshot_json`/`user_decision_json`/`expires_at`。
- **`domain_events`**：带 `actor_type`/`actor_id`/`correlation_id`/`causation_id`/`idempotency_key`（完整因果链）。`outbox_events` 带 `next_retry_at`/`locked_until`（可恢复投递）。
- **级联策略**：子表普遍 `onDelete: cascade`；`ai_sessions.task_id`、`jobs.task_id`、`plans.goal_id` 用 `set null`。
- **所有表**几乎都有 `created_at`/`updated_at`；`tasks`/`goals`/`memories` 带 `workspace_id`。

## 11. 双进程通信契约（3 组回环端点 + SSE）

不引入 MQ / gRPC，全部走 `127.0.0.1`：

| 端点 | 作用 | 关键负载 |
| :--- | :--- | :--- |
| `POST :8100/runs` | 启动运行（TS 发起，带 `X-Internal-Secret`） | `runId`/`sessionId`/`threadId`/`taskId`/`agentProfilePath`/`triggerEvent`/`userInput`/`mcpEndpoint`/`mcpCallerToken`/`budgetOverride{maxSteps,maxRuntimeSec,maxCostUsd}` |
| `POST :8100/runs/{threadId}/resume` | 审批后原地恢复 | `approvalId`/`decision`/`userDecision{selectedOption,feedback}`/`mcpCallerToken`(刷新) |
| `POST :8100/runs/{threadId}/cancel` + `GET :8100/health` | 中止 / 15s 探活 | Worker 重启后 TS 自动扫 `approvals(status='approved')` 与未完 `jobs` 恢复 |

**SSE 事件**（Worker→TS→Web/App，同时落 `ai_messages`）：`run_started`/`step_started`/`step_completed`/`token`/`tool_started`/`tool_completed`/`interrupt_waiting_approval`/`budget_exceeded`/`run_completed`/`run_failed`。

## 12. interrupt 跨天挂起六步时序（视频场景黄金闭环）

1. **事件点火**：Outbox 捕获 `task.promoted(VID)` → TS `POST /runs` 传最小权限 MCP Token。
2. **并行筹备**：Worker 用 ffmpeg+SenseVoice 拉片 + `research_subagent` 查资料 + 拉 `video-studio` 记忆 → 3 个选题。
3. **提交审批**：MCP `submit_proposal` → 落 `approvals(pending)` → Expo Push 推卡片。
4. **挂起退出**：`langgraph.interrupt()` → Checkpointer 写 `ai_checkpoints.db` → **进程退出释放内存**，关 HTTP 连接。
5. **App 拍板**：乐观锁 `pending→approved`，落 `userDecisionJson` → TS 调 `/resume`（可隔天/主机重启过）。
6. **原地恢复**：`Command(resume=userDecision)` 秒级还原 → 续写完整剧本 → `register_artifact` → `run_completed`。

- **崩溃兜底**：`approvals.status='executing'` 超时可安全重发 resume；所有 MCP 写工具带 `idempotencyKey` 不重复建任务/产物。
- **长 Job 不干等**：下载+拉片这类 10 分钟任务走 `jobs.submit(onCompleteEvent='video.breakdown_ready')` 后**直接结束本次 Run**，完成再唤醒下一段。单次 Run 控制在 1~3 分钟。

## 13. Agent Profile YAML 与 Markdown Skill 规范

系统只有 **1 个** Python Agent Factory 引擎，靠声明式文件动态装配：

- **Profile（`plugins/<id>/agents/*.yaml`）** 字段：`id`/`version`/`model{primary,fallback,local_for_sensitive}`/`budget{max_steps,max_tool_calls,max_runtime_sec,max_cost_usd}`/`memory_scopes`/`skills`/`tools`(最小权限子集)/`subagents`/`interrupt_before`。
- **Skill（`plugins/<id>/skills/*.md`）**：YAML Frontmatter(`id`/`version`/`applies_to`/`required_tools`) + 固定 4 章「触发前提 / 执行步骤 / 输出约束 / 闭环沉淀钩子」。**改流程只改文档不改代码**。
- **四种内置角色配方**（蓝图交互数据）：`video_prep_agent`(cloud-reasoning, 20步/600s/$0.5)、`dev_architect_agent`(30步/900s/$0.8)、`ledger_classifier_agent`(本地量化 LLM, 8步/60s/$0)、`chief_of_staff_agent`(12步/180s/$0.2)。敏感领域（账单/日记）设 `local_for_sensitive: true` 强制本地模型。

## 14. 自动开发沙箱 4 层防线（对红线 5 的展开）

| 层 | 约束 | 拦截机制 |
| :--- | :--- | :--- |
| 1 规格前置(R2) | `dev_architect_agent` 先出架构+可执行用例，用户确认后才解锁编码工具 | 未批准 MCP 拒绝签发带 `dev.sandbox` 权限的 Token |
| 2 独立 Worktree 沙箱 | 仅在 `vault/.sandboxes/<taskId>/` 独立分支运行，禁碰主目录与 `.env` | `isInsideDir(sandboxDir, targetPath)`；Shell 白名单 `git/npm/pnpm/pytest/node` |
| 3 预算硬熔断 | `max_steps=30`、15 分钟、测试连败 3 次即停 | 触发推 `budget_exceeded` 卡片附报错日志 |
| 4 证据+R3 门禁 | 测试全绿打包 Git Diff+报告为 `AcceptanceEvidence` | `git merge main`/`git push`/部署锁 R3，永不自动放行 |

> 注：这套沙箱机制与本次 refactor 分支（手工创建的 `D:/WorkPlatform` worktree）是同一套思路的实践——v3 把它产品化为系统自动创建 + 强制隔离。

## 15. MCP 治理总则（细化）

- 端点 `http://127.0.0.1:3890/mcp`（Streamable HTTP，仅回环）。
- **R0 直接放行 / R1 草案候选异步 Job 直接落库 / R2 查 `authorization_grants`，未命中转 `approvals(pending)` / R3 强制逐次审批**。
- 所有写操作必传 `idempotencyKey`，所有更新必传 `expectedVersion`。

---

## 附：五份源文件位置（本分支 docs/）

总览（第 1~8 章依据）：
- `WorkPlatform AI v3.0 完整架构与实施方案.md`（254 行）
- `WorkPlatform AI v3.0 · 数据库 ER 与 MCP 映射蓝图.html`（1531 行，25 表 / 25 关系边 / 6 RES + 22 TOOL）

细化（第 9~15 章依据）：
- `TS Core ↔ Python AI Worker 联动与 Skill 规范.md`（193 行）—— 回环协议 / SSE / interrupt / Profile YAML / Skill 模板 / 沙箱
- `TS Core ↔ Python AI Worker 联动与沙箱安全蓝图.html`（466 行）—— interrupt 六步交互 / 4 种角色配方 / 4 层防线
- `WorkPlatform AI v3.0 · DB Schema 与 MCP 完整契约.md`（573 行）—— 双库隔离 / 完整 Drizzle DDL / 6 RES + 22 TOOL 契约表
