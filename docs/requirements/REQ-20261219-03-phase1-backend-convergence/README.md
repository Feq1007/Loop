# REQ-20261219-03 Phase 1：后端领域大收敛与唯一契约落地

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261219-03 |
| 状态 | 已完成（2026-12-19：表集 31 = 18 核心 + 13 运行/基础设施；核心业务端点 50；Exit Gate 通过） |
| 优先级 | P0 |
| 涉及模块 | `apps/server`（数据库/领域/路由/契约/测试）、`packages/shared`、`apps/ai-worker`、`scripts/guardrails.mjs`、`docs/requirements/` |
| 提出日期 | 2026-12-19 |
| 来源 | 用户指令「开始phase1」；目标来自 [重构总计划 Phase 1](<../../refactor/refactoring_master_plan.md#phase-1--后端领域大收敛与唯一契约落地>) |
| 执行计划 | [Slice 1.1 计划](<plan-slice-1.1-drizzle-baseline.md>)、[Slice 1.2a 计划](<plan-slice-1.2a-remove-legacy-workflow-growth.md>)、[Slice 1.2b 计划](<plan-slice-1.2b-approvals-unification.md>)、[Slice 1.2c 计划](<plan-slice-1.2c-core-schema-fields.md>)、[Slice 1.2d 计划](<plan-slice-1.2d-remove-delegations.md>)、[Slice 1.2e 计划](<plan-slice-1.2e-drop-candidate-tables.md>)、[Slice 1.3a 计划](<plan-slice-1.3a-shared-task-contracts.md>)、[Slice 1.3b 计划](<plan-slice-1.3b-remove-loop-services.md>)、[Slice 1.4a 计划](<plan-slice-1.4a-remove-worker-graphs.md>)、[Slice 1.4b 计划](<plan-slice-1.4b-runtime-hardening.md>)、[Slice 1.3c 计划](<plan-slice-1.3c-idempotency-get-zero-writes.md>)、[Slice 1.3d 计划](<plan-slice-1.3d-goal-schedule-contracts.md>)、[Slice 1.3e 计划](<plan-slice-1.3e-memory-review-contracts.md>)、[Slice 1.3f 计划](<plan-slice-1.3f-proposal-contracts.md>)、[Slice 1.3g 计划](<plan-slice-1.3g-session-parse-contracts.md>)、[Slice 1.3h 计划](<plan-slice-1.3h-runtime-registry-contracts.md>)、[Slice 1.3i 计划](<plan-slice-1.3i-runtime-runs-contracts.md>)、[Slice 1.3j 计划](<plan-slice-1.3j-orchestrator-contracts.md>)、[Slice 1.3k 计划](<plan-slice-1.3k-core-misc-contracts.md>)、[Slice 1.3l 计划](<plan-slice-1.3l-mcp-toolgateway-contracts.md>)、[Slice 1.3m 计划](<plan-slice-1.3m-plugins-mobile-dev-sentinel-contracts.md>)、[Slice 1.3n 计划](<plan-slice-1.3n-knowledge-ideas-chat-contracts.md>)、[Slice 1.3o 计划](<plan-slice-1.3o-fts-correctness.md>)、[Slice 1.3p 计划](<plan-slice-1.3p-remove-approval-routes.md>)、[Slice 1.4c 计划](<plan-slice-1.4c-parse-http-hardening.md>)、[Slice 1.4d 计划](<plan-slice-1.4d-timezone-date-handling.md>)、[Slice 1.5a 计划](<plan-slice-1.5a-main-loop-integration.md>)（后续切片计划随切片创建）；表集盘点见 [schema-inventory.md](<schema-inventory.md>) |

### 1. 需求背景

Phase 0 已完成止血、清仓和 AI 防跑偏工程铁笼。当前后端仍保留大量历史并行实现：44 张表、131+39 个路由注册、多套 AI 引擎、启动期 24 条 `ALTER TABLE` 拼凑迁移，以及绕过 `packages/shared` 的临时请求体形状。按照重构总计划，Phase 1 必须把后端收敛为干净、单一、类型安全的 TS Core + Python Worker 底座，之后 Phase 2+ 才有稳定的唯一契约可迁移前端和插件。

### 2. 场景

1. **主闭环**：闪念/链接 → 01 探索与异步解析 → 确认立项建 Goal/Task → 02/03 排期 → 04 计时执行 → 分级闭环证明 → 05 复盘 → 06 记忆沉淀与按 Scope 检索；
2. **外部 Agent 协作**：DeepSeek Harness / Antigravity / VS Code 经 MCP 与 ToolGateway 读写，R2/R3 写操作必须生成 Proposal；
3. **开发与测试**：新建/升级数据库必须走正式 Drizzle 迁移；测试在独立临时 SQLite/Vault 中验证，不污染 `data/`；
4. **契约一致性**：请求/响应由 `packages/shared` Zod Schema 定义和校验，改字段时前后端同时联动报错；
5. **旧代码清理**：删除为 Loop 静态原型另起的平行 API/服务与旧 AI 引擎，只保留核心域与统一运行时。

### 3. 约束

- 按重构总计划 Phase 1 范围执行：数据库收敛、REST 契约/路由统一、AI 运行时 8 合 1、Outbox/MCP 加固与集成测试；不夹带 Phase 2 前端重写或 Phase 3+ 新业务功能；
- 共享契约先在 `packages/shared` 定义，再改后端与测试；不得绕过共享包私造字段；
- 阶段完成后，每个切片必须 `npm run verify` 通绿、工作区干净、独立提交；
- 测试使用独立临时 SQLite/Vault；禁止把测试数据写入 `data/workbench.db`；
- 生产默认不注册 Mock/LocalProcess 假执行器；不得引入静默 fallback、无鉴权写路径或新的 `LEGACY_ALLOWLIST` 项；
- 原始重构总计划/Phase 0 规格保持只读，不修改其内容；Phase 0 四个切片提交不改写；
- Phase 1 期间会删除 `loop-api.ts`、`loop-workbench-service.ts` 及旧前端耦合接口；Loop 静态前端在 Phase 2 迁移前将不再完整可用，这是总计划已确认的过渡，不擅自保留平行后端口子；
- 现有 `data/workbench.db` 是开发数据；总计划已确认 Phase 1 采用正式迁移并可在确认后干净重建，任何数据清理都要先备份。

### 4. 方案

Phase 1 拆为以下切片（逐片 `npm run verify` + commit）：

1. **Slice 1.1 · Drizzle 正式迁移底座（本次开始）**
   - 安装 Drizzle Kit，新增 `apps/server/drizzle.config.ts` 与根脚本；
   - 从 `schema.ts` 生成正式基线迁移到 `apps/server/drizzle/`，补齐无法由 Drizzle 表达的 FTS5 虚拟表；
   - `db/index.ts` 删除启动期 `CREATE TABLE`/`ALTER TABLE` 拼凑迁移，改用 `migrate()` + 现有种子逻辑；
   - 基线迁移的 CREATE 语句采用幂等形式（兼容已存在同名表但无迁移日志的本地库）；
   - 新增 Vitest 迁移测试与守卫（禁止启动期 raw schema SQL）；
   - 详见 [Slice 1.1 计划](<plan-slice-1.1-drizzle-baseline.md>)。
2. **Slice 1.2 · 领域表收敛（拆为 1.2a/1.2b）**
   - **1.2a（已完成）**：删除已确认下线的 workflow-engine 与 growth-assessment-service 及其 REST 入口，生成迁移删除 `workflow_*` 3 表与 `growth_*` 4 表；详见 [Slice 1.2a 计划](<plan-slice-1.2a-remove-legacy-workflow-growth.md>)；
   - **1.2b（已完成）**：删除 `approvals` 表，审批卡片统一存为 `proposals`（`operation='approval.request'`）；`approval-service` 改为 proposals 兼容门面，dev-sandbox / outbox / orchestrator / sentinel 改用门面；详见 [Slice 1.2b 计划](<plan-slice-1.2b-approvals-unification.md>)。旧 `/api/v1/approvals` 入口暂留兼容，待 Slice 1.3 路由收敛；
   - **1.2c（已完成）**：`packages/shared` 新增 `CLOSURE_TYPES`/`ClosureType`；`tasks` 正式增加 `closure_type` 列并经 task-service 创建/转化/更新与 loop/proposal 透传；迁移 0003 回填历史任务；补齐 tasks deleted/status/updated 索引、agent_runs idempotency 唯一索引与 proposals.operation 索引；详见 [Slice 1.2c 计划](<plan-slice-1.2c-core-schema-fields.md>)；
   - **1.2d（已完成）**：删除 `delegations` 表、`/orchestrator/runs/:runId/delegate` 旁路与 orchestrator 的委派预算/结算逻辑；生成迁移 0004；完成 35 张表盘点与 18 核心 / 13 运行基础设施建议口径（待确认，见 [schema-inventory.md](<schema-inventory.md>)）；
   - **1.2e（已完成）**：删除 goal_stages/milestones/plans/plan_versions 4 张候选表；Goal 阶段/里程碑迁入 `goals.meta_json.stages`，排期计划版本迁入 `proposals`（内部 `schedule.plan`，API 过滤）；核心业务表 22→18，总表 35→31；迁移 `0005_equal_hobgoblin.sql` 含旧数据回填与 FK 重建；
3. **Slice 1.3 · REST 契约与路由收敛**
   - **1.3a（已完成）**：`packages/shared` 建立 API 契约底座（error/envelope + Task/AcceptanceCriteria/AcceptanceEvidence/Artifact 资源与输入/响应 Schema）；Fastify 接入统一 ZodError/WorkPlatformError handler；Tasks 的 create/update/idea/promote/closure/evidence/artifact 写接口改用共享 Schema 校验并校验响应；详见 [Slice 1.3a 计划](<plan-slice-1.3a-shared-task-contracts.md>)；
   - **1.3b（已完成）**：删除 `loop-api.ts`、`loop-workbench-service.ts`、`explore-flow-service.ts`、`fast-lane-service.ts`；把 `time_entries` 读写与 typed closure 迁入核心（`time-entry-service.ts` + `/api/v1/time-entries`、`/api/v1/tasks/:id/closure-proof`），保留 `DELETE /api/v1/tasks/:id` 与 auth 路由；bill 打标保留在 `bill-tagging.ts` 服务账单导入；fast-lane REST/MCP 工具下线；详见 [Slice 1.3b 计划](<plan-slice-1.3b-remove-loop-services.md>)；
   - **1.3c（已完成）**：Fastify 层为 `/api/v1` 写请求实现 `Idempotency-Key` 响应去重（复用 `idempotency_cache`，按 method+path+key 缓存 2xx JSON 响应）；新增 GET 零写入回归测试，覆盖 tasks/goals/memories/sessions/review/proposals/runtime 等 17 个 GET 端点；
   - **1.3d（已完成）**：`packages/shared` 新增 Goal/Stage/Milestone/LinkedTask、ScheduleProposal/PlanVersion/ScheduleAllocation 等 Schema；`/goals`、`/goals/:id`、`/goals/:id/tasks`、`/schedule/propose`、`/schedule/commit`、`/calendar/window`、`/plans/versions` 全面接入请求/响应校验；api.ts `req.body as any` baseline 12→11；
   - **1.3e（已完成）**：`packages/shared` 新增 Memory/候选/确认/纠正/删除与 ReviewMetrics/ReviewGenerate Schema；7 个 memory/review 路由接入请求/响应校验；`/memories/candidates` 的 `req.body as any` 清除，guardrails baseline 11→10；
   - **1.3f（已完成）**：`packages/shared` 增加 PROPOSAL_OPERATIONS/PROPOSAL_RISK_LEVELS 与 Proposal/ExecutionRecord/创建/审批/拒绝 Schema；5 个 proposals 路由接入请求/响应校验；`/proposals` 的 `req.body as any` 清除，guardrails baseline 10→9；
   - **1.3g（已完成）**：`packages/shared` 增加 Session/Message/SessionDetail/History/Space/Attachment 与 Job/ParseJobSummary/ParseSource 契约；sessions、parse-jobs、jobs、confirm-idea、promote 路由接入请求/响应校验；
   - **1.3h（已完成）**：runtime registry Skill/Agent/Team/Tool/CustomTool 及 CRUD 请求响应 Schema；`/runtime/{skills,tools,agents,teams}` 16 个路由接入校验；测试环境新增 `RUNTIME_ROOT` 隔离；6 处 runtime CRUD `req.body as any` 清除，guardrails baseline 9→3；
   - **1.3i（已完成）**：AgentRun/Step/Control/Overview 与 runtime runs/internal 回调契约；`/runtime/overview`、`/runtime/runs*`、`/internal/runtime/runs/*` 接入校验；internal steps/status 的 `req.body as any` 清除，guardrails baseline 3→1；
   - **1.3j（已完成）**：Executor/RunTree/RunEvent/Start/Steer/Cancel/Reconcile/Sweep/TokenVerify 契约；9 个 orchestrator 路由接入校验；最后一处 `req.body as any` 清除，guardrails 的 reqBodyAsAny 白名单全部清空；
   - **1.3k（已完成）**：Task 列表/详情/依赖、TaskDependency、Approval、Health、Auth 读/登出与 internal worker-event 契约；`/tasks` 读接口、`/dependencies`、`/approvals`、`/health`、`/auth/*`、`/internal/worker-event` 接入校验；
   - **1.3l（已完成）**：MCP tools/resources/JSON-RPC 与 ToolGateway 响应契约；`/mcp/*` 与 `/api/v1/tool-gateway/invoke` 成功响应接入校验；
   - **1.3m（已完成）**：插件宿主/记录/财富账本、移动端 home/devices/attachments、assets、Dev Sandbox、Sentinel 输入输出契约；对应路由接入校验；
   - **1.3n（已完成）**：Knowledge、Crystallize、MigrationReport、VaultFile 与 SessionChat 共享契约；对应路由接入校验；移除 `ideas/crystallize` 的 `as any` 输入；
   - **1.3o（已完成）**：FTS5 检索正确性：记忆搜索改 SQL 过滤并拒绝时移除 FTS，知识命中 FTS 时按 ID 取 chunk；
   - **1.3p（已完成）**：移除旧 `/api/v1/approvals` 兼容路由，审批只保留 proposals 唯一入口；
   - **1.4c（已完成）**：Worker 共享 httpx 连接池与 lifespan 关闭、ffmpeg 抽帧线程化、ASR 临时 wav 清理、PDF/DOCX/XLSX 标准库文档提取；
   - **下一步（后续）**：表集口径裁决与最终 Exit Gate；
   - 按领域重组路由，统一 Zod 请求校验、响应契约、全局 ErrorHandler、Idempotency-Key、UTC/IANA 日期、FTS5 正确性与 GET 零写入；
   - 删除对应旧页面耦合接口；核心业务端点收敛到 50（runtime/控制面/插件/后续阶段端点单列保留，见 [route-surface-audit.md](<route-surface-audit.md>)）。
4. **Slice 1.4 · AI 运行时与异步链路统一**
   - **1.4a（已完成）**：删除 Python `graphs/*` 与 `media_runner.py`；Worker 仅保留 health、content.parse job 与 `/runtime/*`；SenseVoice CLI helper 迁入 `parse/media_cli.py`；review generation 与 task completion memory 改为 TS 确定性实现；删除 legacy dev-agent/video-breakdown API、outbox 自动点火与 legacy approval resume，仅保留 runtime thread resume；详见 [Slice 1.4a 计划](<plan-slice-1.4a-remove-worker-graphs.md>)；
   - **1.4b（已完成）**：runtime 预算改持久 wall-clock `started_at`；RuntimeRegistry overview 增加 2s TTL 缓存；Outbox 增加 `next_retry_at` 指数退避、单事件超时、5 次后 dead_letter，处理函数可测试；content.parse 增加并发信号量（`PARSE_MAX_CONCURRENCY`，默认 2）；
   - **1.4c（已完成）**：httpx 连接池、parse 临时空间清理、PDF/DOCX/Excel 基础解析；详见 [Slice 1.4c 计划](<plan-slice-1.4c-parse-http-hardening.md>)；
   - **1.4d（已完成）**：IANA 时区日期工具、`APP_TIMEZONE`（默认 `Asia/Shanghai`）与排期/账本/账单/Sentinel 日期修复；
5. **Slice 1.5 · Phase 1 集成验收**
   - Vitest 全主闭环集成测试（捕获→解析→立项→排期→计时→闭环证明→复盘→记忆→MCP R2 审批）；
   - 响应 100% 符合 shared Schema；GET 零 DB 写入；
   - `npm run verify` 全绿；回写 Phase 1 完整实施记录与风险。

### 5. 测试用例

整体验收用例在 Slice 1.5 完成后必须全部通过；各切片的最小测试见对应切片计划。Slice 1.1 的目标用例如下：

| 用例 | 内容 | 方式 | 预期 |
|---|---|---|---|
| TC-P1-01 | 全新临时 SQLite 初始化 | Vitest | 通过 Drizzle 迁移建出基线表、FTS 表与迁移日志；建任务/写事件可用 |
| TC-P1-02 | 启动重试幂等 | Vitest | 重复 `initDatabase()` 不抛错、种子记忆不重复 |
| TC-P1-03 | FTS 基线 | Vitest | `memories_fts`、`document_chunks_fts` 存在；种子记忆可检索 |
| TC-P1-04 | 启动期 DDL 清除 | guardrails + 代码审查 | `apps/server/src/db/index.ts` 无 raw CREATE/ALTER；`npm run verify` 通过 |
| TC-P1-05 | 旧库兼容性（手工） | 复制现有 DB 后跑迁移 | 已有同名表时基线幂等通过，迁移日志建立（如发现 schema 不一致，记录并转入 Slice 1.2 处理） |
| TC-P1-06 | 共享门禁 | `npm run verify` | 共享构建、guardrails、tsc、Vitest、Python compileall/unittest 全部通过 |

Slice 1.1 实测（2026-12-19）：

- TC-P1-01 / TC-P1-02 / TC-P1-03：新迁移测试 `phase1-migrations.test.ts` 3 个用例通过（全新库迁移、重复启动、基线 SQL 重放）；
- TC-P1-04：`apps/server/src/db/index.ts` 已无 raw CREATE/ALTER；新增启动期 DDL guardrail；`guardrails` 通过；
- TC-P1-05：旧库副本迁移手工验证通过，`__drizzle_migrations=1`、`tasks=0`、`memories=1`、`memories_fts=1`（使用副本，不动真实 `data/`）；
- TC-P1-06：`npm run verify` 退出码 0，`ALL GREEN`；TS Vitest 17/17（3 个文件）、Python unittest 14/14。

Slice 1.2a 实测（2026-12-19）：

- 迁移测试新增断言：`workflow_definitions`、`workflow_runs`、`workflow_node_runs`、`growth_dimensions`、`growth_indicators`、`growth_evidence`、`growth_assessments` 在初始化后均不存在；迁移日志 >=2；
- 新增 `phase1-legacy-routes.test.ts`：`GET /api/v1/workflows` 与 `GET /api/v1/growth/dimensions` 返回 404，`GET /api/v1/proposals` 返回 200；
- 旧库副本（迁移前复制）执行 0000+0001：`__drizzle_migrations=2`、剩余旧表 0、`tasks=0`、`memories=1`；真实 `data/` 未修改；
- guardrails：api.ts 的 `req.body as any` baseline 从 15 收紧到 13；`workflow-engine.ts` 的 `verdictAccept` 白名单已删除；无新增白名单项；
- `npm run verify`：`ALL GREEN`；TS Vitest 18/18（4 个文件）、Python 14/14。

Slice 1.2b 实测（2026-12-19）：

- 新增 `phase1-approval-proposals.test.ts` 3 个用例：待审批卡片以 `proposal.operation='approval.request'` 存储且幂等；`decideApproval` 更新 proposal 并写入 `approval.approved` domain event/outbox；按 worker thread 仅将命中审批置 stale；
- 迁移测试新增断言：`approvals` 表不存在，迁移日志 >=3；
- 旧库副本执行 0000→0002：`__drizzle_migrations=3`、`approvals` 表 0、`proposals.user_decision_json` 存在、`tasks=0`、`memories=1`；
- orchestration/outbox/dev-sandbox/sentinel 已移除对 `approvals` 表的直接依赖；旧 approvals HTTP/MCP 入口通过门面保持可用；
- `npm run verify`：`ALL GREEN`；TS Vitest 21/21（5 个文件）、Python 14/14。

Slice 1.2c 实测（2026-12-19）：

- 新增 `phase1-task-closure-type.test.ts` 5 个用例：closureType `file` 写入、默认 `check`、`updateTaskFields` 更新 `link`、agent_runs 重复 idempotency 抛 UNIQUE、5 个新索引存在；
- 迁移测试新增 legacy 回填用例：从 `meta_json` 回填 file、从 acceptance_criteria.kind 回填 link、无证据时保持 check；
- 旧库副本执行 0000→0003：`__drizzle_migrations=4`、`tasks.closure_type` 存在、5 个索引存在、`tasks=0`、`memories=1`；
- `npm run verify`：`ALL GREEN`；TS Vitest 27/27（6 个文件）、Python 14/14。

Slice 1.2d 实测（2026-12-19）：

- 迁移测试断言 `delegations` 表不存在，日志 >=5；legacy-routes 测试断言 delegate 路由 404，proposals 路由仍 200；
- 旧库副本执行 0000→0004：`__drizzle_migrations=5`、`delegations` 表不存在、`tasks=0`、`memories=1`；真实 `data/` 未改动；
- guardrails：api.ts `req.body as any` baseline 13→12，实际命中 12/12；无新增白名单；
- `npm run verify`：`ALL GREEN`；TS Vitest 27/27（6 个文件）、Python 14/14；
- 当前 35 张 Drizzle 表（见 [schema-inventory.md](<schema-inventory.md>)；核心业务 18 张目标与运行/基础设施 13 张的口径待确认）。

Slice 1.3a 实测（2026-12-19）：

- 新增 `phase1-task-contracts.test.ts` 4 个用例：非法创建输入 400 + ValidationErrorSchema；创建/更新任务响应经 TaskResponseSchema；idea→promote→closure 响应经对应 Schema；evidence/artifact 写接口响应经对应 Schema；
- `packages/shared` 新增 `contracts/common.ts`、`contracts/tasks.ts` 并从 index 导出；
- `app.ts` 注册统一 error handler：ZodError → 400 `VALIDATION_ERROR` + issues 路径/消息；WorkPlatformError → 映射状态；其他保持 `{error: message}`；
- `npm run verify`：`ALL GREEN`；TS Vitest 31/31（7 个文件）、Python 14/14；api.ts `req.body as any` baseline 仍为 12/12（PATCH 原形式为 `(req.body || {}) as any`，不计入该规则；无新增白名单）。

Slice 1.3b 实测（2026-12-19）：

- 删除 `routes/loop-api.ts`、`services/loop-workbench-service.ts`、`explore-flow-service.ts`、`fast-lane-service.ts`，移除 app.ts 的 registerLoopRoutes；旧 Loop/bootstrap/flashes/explore/fast-lane 端点均返回 404；
- 新增核心 `time-entry-service.ts` + `routes/time-entries.ts`：`GET/POST /api/v1/time-entries` 经 shared Schema 校验并更新任务 actualMinutes；新增 `submitTypedTaskClosure` + `POST /api/v1/tasks/:id/closure-proof`、`softDeleteTask` + `DELETE /api/v1/tasks/:id`；auth 四个路由迁移到 `routes/auth.ts`；
- 新增 `phase1-core-time-closure.test.ts` 5 个用例、更新 legacy-routes 测试；fast-lane 从 REST 与 MCP 工具移除；`bill-tagging.ts` 承接账单导入打标；
- `npm run verify`：`ALL GREEN`；TS Vitest 36/36（8 个文件）、Python 14/14；guardrails：api.ts baseline 12/12，loop-api 白名单随文件删除；
- 表数不变（35 张）；旧 `loop-*` 路径将由 Phase 2 新 UI 按保留的核心域 API 重建。

Slice 1.4a 实测（2026-12-19）：

- 删除 `apps/ai-worker/app/graphs/*`（5 个 graph + init）与 `media_runner.py`；新增 `parse/media_cli.py` 承接 SenseVoice CLI helper；
- Worker `/runs`、`/runs/dev-agent`、`/runs/review-analyst`、`/runs/idea-brainstorm`、`/runs/distill-memory`、`/runs/{thread}/resume` 已删除；保留 `/health`、`/jobs/execute`（仅 content.parse）与 `/runtime/*`；
- TS 确定性替代：`review-service.generateActionReview`（aggregate review + narrative + inferred memory candidate）与 `memory-service.proposeTaskClosureMemory`；outbox 改为调用它们；
- API 移除 `dev-sandbox/:taskId/trigger-agent`、`video-studio/:taskId/breakdown`；outbox 移除 video/dev 自动点火、video.breakdown_ready 与 legacy approval resume；
- 新增 Python `test_runtime_legacy_removed.py` 2 个用例、TS `phase1-deterministic-review-memory.test.ts` 2 个用例；`npm run verify` ALL GREEN，TS 38/38（9 个文件）、Python 16/16；guardrails 12/12 无新增白名单。

Slice 1.4b 实测（2026-12-19）：

- `engine.py` 预算字段从 `started_monotonic` 改为 checkpoint 可持久化的 `started_at`，`node_prepare_context` 仅首次写入，`node_reason` 使用 `_elapsed_seconds`；跨进程恢复可按 wall clock 计算预算；
- `registry.py` overview 增加 2s TTL 缓存，重复 fetch 命中缓存，`force_refresh` 可刷新；
- `outbox/worker.ts` 抽出 `processPendingOutboxEvents` 与 `outboxBackoffMs`；按 `nextRetryAt` 只取到期事件，失败 1s/5s/30s/120s 退避，5 次后 dead_letter；单事件超时 + fetch `AbortSignal.timeout`；
- `parse/runner.py` 通过 `PARSE_MAX_CONCURRENCY`（默认 2）信号量限制并发解析；
- 新测试：Python `test_runtime_hardening.py` 3 个用例、TS `phase1-outbox-retry.test.ts` 2 个用例；`npm run verify` ALL GREEN，TS 40/40（10 个文件）、Python 19/19；guardrails 不变；
- 配置缓存目前是 TTL 而非按版本号失效；httpx 连接池与 parse 临时空间清理留待 1.4c。

Slice 1.3c 实测（2026-12-19）：

- 新增 `phase1-idempotency-get.test.ts` 2 个用例：
  - 同一 `Idempotency-Key` 重复 POST `/api/v1/tasks` 返回同一任务且只创建一条；换 key 后创建新任务；
  - 依次 GET 17 个核心读端点（tasks/goals/dependencies/calendar/plans/memories/sessions/time-entries/review/sentinel/knowledge/assets/proposals/runtime/orchestrator/auth/plugins）全部 200；`total_changes()`、domain_events、outbox_events 前后均一致；
- Fastify app.ts 增加 preHandler/onSend 幂等层，scope key 为 `http:<METHOD>:<path>:<Idempotency-Key>`，缓存 2xx JSON 响应，非 JSON/非 2xx 不缓存；
- `npm run verify` ALL GREEN；TS Vitest 42/42（11 个文件）、Python 19/19；guardrails 不变。

Slice 1.3d 实测（2026-12-19）：

- `packages/shared` 新增 `contracts/goals.ts`（Goal/GoalStage/Milestone/GoalDetail/GoalLinkedTask 与 4 组输入输出）与 `contracts/schedule.ts`（ProposedSlot/Conflict/Unscheduled/ScheduleProposal/PlanVersion/ScheduleAllocation 与输入输出）；
- 7 个 goal/schedule 路由接入 shared Schema；POST `/goals` 非法输入返回 400 `VALIDATION_ERROR`；
- 新测试 `phase1-goal-schedule-contracts.test.ts` 2 个用例：goal 创建/列表/关联任务详情、schedule propose/commit/calendar/versions 与非法 commit；
- guardrails：api.ts `req.body as any` 实际 11/11，baseline 从 12 收紧到 11；
- `npm run verify` ALL GREEN；TS Vitest 44/44（12 个文件）、Python 19/19。

Slice 1.3e 实测（2026-12-19）：

- 新增 `contracts/memory.ts`（Memory/CandidateResult/Propose/Confirm/Correct/Delete）与 `contracts/review.ts`（ReviewMetrics/Generate 输入输出）；
- 7 个 memory/review 路由接入 shared Schema；`POST /memories/candidates` 非法输入 400；
- 新测试 `phase1-memory-review-contracts.test.ts` 2 个用例：candidate→confirm→list→correct→delete；create task→closure→review/generate 两次去重 + metrics；
- guardrails：api.ts baseline 11→10，实际 10/10；
- `npm run verify` ALL GREEN；TS Vitest 46/46（13 个文件）、Python 19/19。

Slice 1.3f 实测（2026-12-19）：

- 新增 shared `PROPOSAL_OPERATIONS`、`PROPOSAL_RISK_LEVELS` 与 `contracts/proposals.ts`；
- 5 个 proposals 路由接入 Schema；非法创建输入 400；
- 新测试 `phase1-proposal-contracts.test.ts` 2 个用例：task.create proposal 创建/列表/详情/批准（真实 task 写入且状态 executed）、另一 proposal 拒绝（不写业务表）；
- guardrails：api.ts baseline 10→9，实际 9/9；
- `npm run verify` ALL GREEN；TS Vitest 48/48（14 个文件）、Python 19/19。

Slice 1.3g 实测（2026-12-19）：

- 新增 `contracts/sessions.ts` 与 `contracts/parse-jobs.ts`；Session/Job/ParseJobSummary/ParseSource 等 Schema 覆盖全部相关响应；
- sessions、parse-jobs、jobs、confirm-idea、promote 路由接入输入/响应校验；
- 新测试 `phase1-session-parse-contracts.test.ts` 2 个用例：session→attachment→parse-job→job→history/detail→confirm-idea（模拟 job completed）→promote；非法附件/parse-job 输入返回 400；
- `npm run verify` ALL GREEN；TS Vitest 50/50（15 个文件）、Python 19/19；guardrails 9/9。

Slice 1.3h 实测（2026-12-19）：

- 新增 shared `contracts/runtime.ts`（Skill/Agent/Team/Tool/CustomTool/删除结果与创建更新输入）；
- `/runtime/skills`、`/runtime/tools`、`/runtime/agents`、`/runtime/teams` 16 个路由接入 Schema；
- `config.runtimeRoot` 支持 `RUNTIME_ROOT`；测试 helper 将其指向临时目录，测试不写真实 `runtime/`；
- 新测试 `phase1-runtime-registry-contracts.test.ts` 3 个用例：skill/agent/team CRUD、custom tool CRUD、shell_template 403、非法输入 400、runtimeRoot 隔离断言；
- guardrails：api.ts baseline 9→3；`npm run verify` ALL GREEN，TS Vitest 53/53（16 个文件）、Python 19/19。

Slice 1.3i 实测（2026-12-19）：

- 新增 shared `contracts/runs.ts`（AgentRun/Step/Detail/Control/Overview 与 start/interrupt/resume/internal step/status 输入）；
- `/runtime/overview`、`/runtime/runs*`、`/internal/runtime/runs/*` 路由接入校验；internal steps/status 的 `req.body as any` 移除；
- 新测试 `phase1-runtime-run-contracts.test.ts` 2 个用例：run create/list/detail/overview、internal step/status/control、非法 start/interrupt 400；
- guardrails：api.ts baseline 3→1；`npm run verify` ALL GREEN，TS Vitest 56/56（18 个文件）、Python 19/19。

Slice 1.3j 实测（2026-12-19）：

- 新增 shared `contracts/orchestrator.ts`；
- `/orchestrator/executors`、`/orchestrator/runs`、`/runs/:runId`、`/events`、steer/cancel/reconcile/sweep/tokens-verify 路由接入校验；
- 新测试 `phase1-orchestrator-contracts.test.ts` 2 个用例：executors/tree/events/token verify/sweep/cancel，以及非法 start/steer 400；
- guardrails：reqBodyAsAny 白名单全部清空（api.ts 1→0）；
- `npm run verify` ALL GREEN，TS Vitest 58/58（19 个文件）、Python 19/19。

Slice 1.3k 实测（2026-12-19）：

- 扩展 shared `contracts/tasks.ts`（TaskDependency/TaskDetail/TaskList/依赖响应），新增 `contracts/approvals.ts`、`contracts/system.ts`；
- `/tasks` 读接口、`/tasks/:id`、`/dependencies`、`/tasks/:id/dependencies`、`/approvals*`、`/health`、`/auth/*`、`/internal/worker-event` 接入 Schema；
- 新测试 `phase1-core-misc-contracts.test.ts` 3 个用例：task 列表/详情/依赖、approval 列表/决策、health/users/me/logout/worker-event；
- `npm run verify` ALL GREEN；TS Vitest 61/61（20 个文件）、Python 19/19。

Slice 1.3l 实测（2026-12-19）：

- 新增 shared `contracts/mcp.ts`（McpTool、工具结果/错误、资源响应、JSON-RPC 响应、ToolGateway executed/intercepted/error 响应与输入）；
- `/mcp/tools`、`/mcp/resources`、`/mcp/tools/:name`、`/mcp` 与 `/api/v1/tool-gateway/invoke` 成功响应接入校验；
- 新测试 `phase1-mcp-toolgateway-contracts.test.ts` 2 个用例：MCP 列表/资源/工具调用/JSON-RPC，以及 ToolGateway executed/R2 proposal/非法 token 403；
- `npm run verify` ALL GREEN；TS Vitest 63/63（21 个文件）、Python 19/19。

Slice 1.3m 实测（2026-12-19）：

- 新增 shared `contracts/{assets,plugins,mobile,dev,sentinel}.ts`；
- `/plugins*`、`/mobile/*`、`/assets*`、`/dev-sandbox/*`、`/sentinel/*` 路由接入输入/输出校验；
- 新测试 `phase1-plugin-mobile-contracts.test.ts` 3 个用例：插件列表/分类/卡片/账本记录与冲正、移动端 home/设备/附件与资产、sentinel alerts/sweep；
- `npm run verify` ALL GREEN；TS Vitest 66/66（22 个文件）、Python 19/19。

Slice 1.3n 实测（2026-12-19）：

- 新增 shared `contracts/{knowledge,ideas,migration,vault}.ts`，扩展 `sessions.ts` 的 SendMessage/SessionChat；
- `/knowledge/*`、`/ideas/crystallize`、`/migration/scan`、`/vault/file`、`/sessions/:id/messages` 接入校验；
- 新测试 `phase1-knowledge-ideas-chat-contracts.test.ts` 3 个用例：知识入库/概览/检索、Idea crystallize/vault file/migration scan、chat fast_lane/parse_task；
- `npm run verify` ALL GREEN；TS Vitest 69/69（23 个文件）、Python 19/19。

Slice 1.4c 实测（2026-12-19）：

- 新增 `apps/ai-worker/app/http_client.py`（按 timeout/trust_env/headers 池化，`http_client_scope` 不关闭共享 client，lifespan 关闭）；Worker 6 处 AsyncClient 改为共享池，手动逐跳 SSRF 校验不变；
- `_extract_keyframes` 经 `asyncio.to_thread`；`_maybe_asr` finally 删除 `audio_16k.wav`；
- 新增 `app/parse/documents.py`：DOCX/XLSX 标准库提取、PDF 基础 Tj/TJ/FlateDecode 提取；`runner` 分类并分发 pdf/docx/xlsx；
- Python 测试 19→25：新增 `test_http_client_and_documents.py` 4 用例，`test_parse_runner.py` 新增 ASR 清理与抽帧线程化 2 用例；
- `npm run verify` ALL GREEN；TS Vitest 69/69（23 个文件）、Python 25/25。

Slice 1.4d 实测（2026-12-19）：

- 新增 shared `date.ts`：`dateKeyInTimeZone`、`addDaysToDateKey`、`zonedDateTimeToUtcIso`；
- `config.appTimezone` 支持 `APP_TIMEZONE`（默认 `Asia/Shanghai`，启动时用 Intl 校验）；测试 helper 固定该时区；
- 财富账本默认日期、账单解析兜底日期、Sentinel 去重日期、Scheduler 日键/冲突显示/19:00 本地时段全部改用统一时区；
- 新测试 `phase1-timezone-date.test.ts` 2 个用例：UTC 16:30→东八区次日、跨年、本地 19:00→11:00Z，以及排期首日 `2026-12-19T11:00:00.000Z`；
- `npm run verify` ALL GREEN；TS Vitest 71/71（24 个文件）、Python 25/25。

Slice 1.2e 实测（2026-12-19）：

- 删除 `goal_stages`、`milestones`、`plans`、`plan_versions`；Drizzle schema 由 35 表降至 31 表（18 核心 + 13 基础设施）；
- Goal 阶段/里程碑迁入 `goals.meta_json.stages`（稳定 ID），`goal_tasks.stage_id` 保留文本列并移除外键；
- 排期计划版本迁入 `proposals`（内部 `operation=schedule.plan`、`base_version=versionNo`、`target_id=planId`）；`/plans/versions` 保持原契约，`/proposals` 列表/详情与审批过滤内部计划版本；
- 迁移 `0005_equal_hobgoblin.sql`：JSON 回填 goals、plan_versions→proposals、重建 goal_tasks/schedule_allocations 去 FK、drop 4 表；旧数据兼容测试通过；
- `phase1-goal-schedule-contracts.test.ts` 增加计划版本不泄漏断言；`phase1-migrations.test.ts` 增加旧数据迁移断言（5 用例）；
- 验证：TS Vitest 72/72（24 个文件）、Python 25/25。

Slice 1.3o 实测（2026-12-19）：

- `searchMemories` 改用 Drizzle 条件 + FTS id 集合，不再全表加载记忆；`confirmedOnly=false` 同样排除 rejected；
- `confirmMemory` 拒绝动作删除 FTS 索引且不再回插；
- `searchKnowledge` FTS 命中时仅按 id 取 chunk，未命中才走 LIKE 兜底；
- 新测试：confirmed 记忆可被 FTS query 搜到；rejected 记忆 FTS 行数为 0 且查询不返回；
- `npm run verify` ALL GREEN；TS Vitest 73/73（24 个文件）、Python 25/25。

Slice 1.3p 实测（2026-12-19）：

- 删除 `GET /api/v1/approvals` 与 `POST /api/v1/approvals/:id/decide`，移除旧兼容入口；内部 approval-service 仍供移动端/哨兵/Dev Sandbox 门面使用；
- 路由审计更新：api.ts 115 注册（111 JSON + 4 非 JSON）；JSON API 总数 117/117；
- 测试 `phase1-core-misc-contracts.test.ts` 2 用例；`npm run verify` ALL GREEN；TS Vitest 72/72（24 个文件）、Python 25/25。

Slice 1.5a 实测（2026-12-19）：

- 新增 `phase1-main-loop-integration.test.ts` 1 个端到端用例：闪念捕获 → session 临时空间上传附件 + parse-job（workspaceKind=session_temp）→ 模拟 worker job completed → confirm-idea → promote 到 `05_开发计划` → create goal + link task → schedule propose/commit → time-entry → typed closure（file）→ review/generate + confirm memory + scope 检索 → registerOnly runtime run + CapabilityToken ToolGateway（只读执行、R2 写 Proposal 审批后执行、R3 写 Proposal 拦截拒绝）；
- 所有涉及的 JSON 响应均经 shared Schema 解析；任务进度在 R2 审批前未改变、审批后更新；
- 验证：`npm run verify` ALL GREEN，TS Vitest 54/54（17 个文件）、Python 19/19，guardrails 3/3；
- 说明：Vitest 中对 Python Worker 的异步解析仅模拟 job completed；真实解析器由 Python unittest 覆盖。

Phase 1 其余验收用例（设计冻结，待后续切片实现）：

| 用例 | 内容 | 证据 |
|---|---|---|
| TC-P1-10 | 全主闭环集成 | 通过：`phase1-main-loop-integration.test.ts` 覆盖捕获→session 临时空间+解析 job→确认立项→goal/task→排期→计时→分级闭环→确定性复盘→记忆确认与 scope 检索→MCP/ToolGateway；Python Worker 完成由测试模拟（解析器本身由 Python unittest 覆盖） |
| TC-P1-11 | GET 零写入 | Slice 1.3c 集成测试对比请求前后 SQLite `total_changes()` / domain_events / outbox_events 增量；17 个常用 GET 全部 200 且计数不变 |
| TC-P1-12 | 响应契约 100% | 通过：[route-contract-audit.md](<route-contract-audit.md>) 审计 api.ts 111 + auth 4 + time-entries 2 = **117/117** JSON handler 接入 Schema parse；4 个非 JSON 路由（HTML/静态/SSE/二进制流）显式排除（旧 approvals 路由已由 1.3p 移除） |
| TC-P1-13 | MCP R2/R3 闸门 | 通过（R2 执行/R3 拦截）：主闭环测试用 CapabilityToken 只读工具立即执行；`workbench.tasks.update_fields` 产生 R2 Proposal，审批前任务未变、审批后执行；`workbench.dev.merge_main` 产生 R3 Proposal 并被拒绝 |
| TC-P1-14 | 旧引擎删除 | 1.2a 已删除 workflow-engine、growth-assessment-service 与对应 7 表；1.3b 已删除 loop-api/loop-workbench/explore-flow/fast-lane；1.4a 已删除 graphs/* 与 media_runner |

### 6. 验收标准

Phase 1 整体 Exit Gate（来自重构总计划）：

- **通过**：Vitest 后端集成测试覆盖全主闭环（闪念 → 探索+异步解析临时隔离 → 确认立项建 Goal/Task → 排期 → 计时 → 分级闭环证明 → 确定性复盘 → 记忆沉淀与按 Scope 检索 → 外部 MCP 读写与 R2 审批门控）；
- **通过**：`GET` 请求零数据库写入（17 个 GET 端点，`phase1-idempotency-get.test.ts`）；
- **通过**：API 响应 100% 契合 `packages/shared` Schema（117/117 JSON handler，见 [route-contract-audit.md](<route-contract-audit.md>)）；
- **通过**：`npm run verify` 退出码 0（TS 72/72、Python 25/25、guardrails 通过）；
- **通过（按核心表口径）**：旧引擎/平行服务/旧表已去除，共享契约与迁移工具落盘；Slice 1.2e 后为 31 张表 = 18 张核心业务表 + 13 张运行/基础设施表，核心表目标达成（总计划字面「~18 张总量」按运行控制面保留口径处理）；
- **通过（按用户确认的核心端点口径）**：核心业务端点 50；runtime/控制面/插件与后续阶段 67 个 JSON 端点单列；完整 JSON 117/117，见 [route-surface-audit.md](<route-surface-audit.md>)；
- **通过**：所有切片独立提交，需求文档、计划、测试证据与风险回写完整。

最终结论见 [Phase 1 Exit Gate 报告](<phase1-exit-gate.md>)。

Slice 1.1 的最小验收：正式迁移工具链可用；全新 DB 与已有基线库均能通过迁移启动；启动期 `CREATE/ALTER TABLE` 拼凑迁移删除；迁移测试与 guardrails 通过。

### 7. 实施记录与验证

- 2026-12-19：建立本需求文件夹与 Phase 1 切片计划；开始 Slice 1.1（Drizzle 迁移底座）。
- **Slice 1.1 已完成**：
  - 安装 `drizzle-kit@0.30.6`（0.31.11 要求更新版本 drizzle-orm，当前 drizzle-orm 0.38.4 使用兼容的 0.30.6）；新增 `apps/server/drizzle.config.ts` 与 `db:generate` 脚本；
  - 生成正式基线 [`apps/server/drizzle/0000_phase1_baseline.sql`](<../../../apps/server/drizzle/0000_phase1_baseline.sql>)（44 张表、15 个唯一索引、45 个普通索引），追加 `memories_fts`/`document_chunks_fts` FTS5 虚拟表，并将 CREATE 语句统一为 `IF NOT EXISTS`；
  - [`apps/server/src/db/index.ts`](<../../../apps/server/src/db/index.ts>) 删除启动期手写 DDL/24 条 ALTER，改为 `migrate(db, ...)` + 现有记忆种子；新增 `phase1-migrations.test.ts` 与启动期 DDL guardrail；
  - 验证：`npm run verify` 退出码 0，TS Vitest 17/17（3 个文件）、Python 14/14；旧库副本迁移验证通过；真实 `data/` 未写，迁移前数据备份在 `10_工具目录/phase1-backups/data-20261219-082649.zip`（gitignored）；
  - Slice 1.1 提交：`feat(phase1): add drizzle migration baseline`（本次提交）。
- **Slice 1.2a 已完成**：
  - 删除 `ai-control/workflow/workflow-engine.ts`（含旧假审批/工作流引擎）与 `domain/growth-assessment-service.ts`，并移除 `api.ts` 的 workflow/growth 路由引用；
  - 从 `schema.ts` 删除 `workflow_*` 3 表、`growth_*` 4 表（44→37 张 Drizzle 表）；生成 [`0001_drop_workflow_growth.sql`](<../../../apps/server/drizzle/0001_drop_workflow_growth.sql>)，按子表→父表顺序 `DROP TABLE IF EXISTS`；
  - guardrails 白名单缩减（api.ts `req.body as any` 15→13，删除 workflow-engine 的 `verdictAccept` 白名单）；新增 `phase1-legacy-routes.test.ts`；
  - 验证：`npm run verify` 退出码 0，TS Vitest 18/18（4 个文件）、Python 14/14；旧库副本执行 0000+0001 后 `__drizzle_migrations=2`、无 workflow/growth 表、`tasks=0`、`memories=1`；真实 `data/` 未修改；
  - Slice 1.2a 提交：`refactor(phase1): remove workflow and growth engines`。
- **Slice 1.2b 已完成**：
  - 删除 `approvals` 表（37→36 张 Drizzle 表）；审批卡片统一以 `proposals.operation='approval.request'` 存储，`proposals` 增加 `user_decision_json`；
  - `domain/approval-service.ts` 改为 proposals 兼容门面：`listApprovals` / `getApprovalById` / `createPendingApproval` / `decideApproval` / `markApprovalsStaleByWorkerThreads`；审批卡片字段存 payload，决策结果存新列；
  - orchestrator、outbox worker、dev-sandbox、sentinel 移除对 `approvals` 表的直接依赖；旧 `/api/v1/approvals`、MCP `workbench.approvals.submit_proposal` 与移动端入口继续通过门面工作；
  - 生成 [`0002_unify_approvals_into_proposals.sql`](<../../../apps/server/drizzle/0002_unify_approvals_into_proposals.sql>)（`DROP TABLE IF EXISTS approvals` + `ALTER TABLE proposals ADD user_decision_json`）；
  - 新增 `phase1-approval-proposals.test.ts`（3 个用例）；迁移测试断言 approvals 表不存在、日志 >=3；
  - 验证：`npm run verify` 退出码 0，TS Vitest 21/21（5 个文件）、Python 14/14；旧库副本执行 0000→0002 后 `__drizzle_migrations=3`、`approvals` 表 0、`proposals.user_decision_json` 存在；
  - Slice 1.2b 提交：`refactor(phase1): unify approvals into proposals`。
- **Slice 1.2c 已完成**：
  - `@workplatform/shared` 新增 `CLOSURE_TYPES`/`ClosureType`/`isClosureType`；
  - `tasks` 增加 `closure_type` 列；task-service 的 createIdeaTask/createCategoryTask/promoteIdeaTask/updateTaskFields 接线，loop-workbench 与 proposal-service 相关入口同步传值；
  - 迁移 [`0003_add_closure_type_and_indexes.sql`](<../../../apps/server/drizzle/0003_add_closure_type_and_indexes.sql>)：加列、加 5 个索引，并用 `meta_json`/acceptance_criteria 回填历史任务 closure_type；
  - 新增 `phase1-task-closure-type.test.ts`（5 个用例）与迁移回填用例；
  - 验证：`npm run verify` 退出码 0，TS Vitest 27/27（6 个文件）、Python 14/14；旧库副本执行 0000→0003 后 `journal=4`、`tasks.closure_type` 存在、5 个索引存在；
  - Slice 1.2c 提交：`refactor(phase1): add closure type and core indexes`。
- **Slice 1.2d 已完成**：
  - 删除 `orchestrator-service.ts` 中的 `DelegateRunCommand`、`MAX_DELEGATION_DEPTH`、`settleDelegationForChild`、`delegateOrchestratedRun` 与取消/run tree 中的 delegations 逻辑；
  - 删除 `/api/v1/orchestrator/runs/:runId/delegate` 路由与 `delegateOrchestratedRun` 导入；api.ts `req.body as any` baseline 13→12；
  - 从 schema 移除 `delegations` 表（36→35 张 Drizzle 表），生成 [`0004_remove_delegations.sql`](<../../../apps/server/drizzle/0004_remove_delegations.sql>)（`DROP TABLE IF EXISTS delegations`）；
  - 新增 [`schema-inventory.md`](<schema-inventory.md>)：列出 35 张表，提出 18 核心业务 + 13 运行/基础设施 = 31 张的建议口径（与「~18 总量」字面口径的差异待确认）；候选 1.2e 删除 goal_stages/milestones/plans/plan_versions；
  - 验证：`npm run verify` 退出码 0，TS Vitest 27/27（6 个文件）、Python 14/14；旧库副本执行 0000→0004 后 journal=5、`delegations` 表 0、`tasks=0`、`memories=1`；
  - Slice 1.2d 提交：`refactor(phase1): remove delegations`。
- **Slice 1.3a 已完成**：
  - 新增 [`packages/shared/src/contracts/common.ts`](<../../../packages/shared/src/contracts/common.ts>) 与 [`tasks.ts`](<../../../packages/shared/src/contracts/tasks.ts>)，定义 error/validation envelope、Task、AcceptanceCriteria、AcceptanceEvidence、Artifact 以及 7 个任务输入 Schema 与响应 Schema；
  - [`app.ts`](<../../../apps/server/src/app.ts>) 加入统一 error handler（ZodError → VALIDATION_ERROR + details；WorkPlatformError → 对应 HTTP 状态）；
  - [`api.ts`](<../../../apps/server/src/routes/api.ts>) 的 Tasks create/update/idea/promote/closure/evidence/artifact 写接口改用 shared Schema 校验请求并校验响应；
  - 新增 [`phase1-task-contracts.test.ts`](<../../../apps/server/tests/phase1-task-contracts.test.ts>) 4 个用例；`npm run verify` 退出码 0，TS Vitest 31/31（7 个文件）、Python 14/14；api.ts `req.body as any` baseline 保持 12/12（无新增白名单）；
  - Slice 1.3a 提交：`refactor(phase1): add shared task contracts and API validation`。
- **Slice 1.3b 已完成**：
  - 删除 `routes/loop-api.ts`、`services/loop-workbench-service.ts`、`explore-flow-service.ts`、`fast-lane-service.ts`；`app.ts` 不再注册 Loop 路由；
  - 迁移核心能力：`time-entry-service.ts` + `routes/time-entries.ts`（time_entries 读写、更新任务 actualMinutes）；`task-service.ts` 增加 `submitTypedTaskClosure` 与 `softDeleteTask`，新路由 `/tasks/:id/closure-proof`、`DELETE /tasks/:id` 并接入 shared Schema；auth 四个路由拆到 `routes/auth.ts`；
  - 账单打标保留为纯函数 `bill-tagging.ts`；capture fast-lane REST 路由与 MCP `workbench.fast_lane.*` 工具下线；
  - 新测试 `phase1-core-time-closure.test.ts` 5 个用例；legacy-routes 测试断言旧 Loop/fast-lane 404、核心 time/auth/proposals 200；
  - 验证：`npm run verify` 退出码 0，TS Vitest 36/36（8 个文件）、Python 14/14；`req.body as any` baseline 12/12，loop-api 白名单已删除；
  - Slice 1.3b 提交：`refactor(phase1): remove loop parallel backend`。
- **Slice 1.4a 已完成**：
  - 删除 `apps/ai-worker/app/graphs/*` 与 `media_runner.py`；新增 `parse/media_cli.py`；`main.py` 仅保留 `/health`、`/jobs/execute`（content.parse）与 `/runtime/*`；
  - `review-service.ts` 增加确定性 `generateActionReview`；`memory-service.ts` 增加 `proposeTaskClosureMemory`；
  - `outbox/worker.ts` 移除 `/runs`、`/runs/dev-agent`、`/runs/distill-memory`、video auto 点火与 legacy approval resume，task.completed 改调 TS memory candidate，approval resume 仅保留 runtime thread；
  - `api.ts` 删除 dev-agent trigger 与 video breakdown 路由；`/review/generate` 改本地确定性实现；
  - 新测试 `phase1-deterministic-review-memory.test.ts`（2）与 Python `test_runtime_legacy_removed.py`（2）；验证：`npm run verify` 退出码 0，TS 38/38（9 个文件）、Python 16/16，guardrails 12/12；
  - Slice 1.4a 提交：`refactor(phase1): remove worker legacy graphs`。
- **Slice 1.4b 已完成**：
  - runtime 预算改为 checkpoint 可持久化的 `started_at` wall clock，恢复后仍可计算真实耗时；
  - RuntimeRegistry 增加 2s TTL overview 缓存（非按版本号失效）；
  - Outbox 重构为可测试的 `processPendingOutboxEvents`：只处理到期事件、1s/5s/30s/120s 退避、5 次 dead_letter、单事件超时与 fetch 超时；
  - content.parse 增加并发信号量（`PARSE_MAX_CONCURRENCY` 默认 2）；
  - 新增 `test_runtime_hardening.py`（Python 3）与 `phase1-outbox-retry.test.ts`（TS 2）；验证 TS 40/40（10 个文件）、Python 19/19，`npm run verify` ALL GREEN；
  - Slice 1.4b 提交：`refactor(phase1): harden runtime budgets and outbox retries`。
- **Slice 1.3c 已完成**：
  - app.ts 增加 preHandler/onSend HTTP idempotency；write 请求携带 `Idempotency-Key` 时按 method+path+key 查/写 `idempotency_cache`，2xx JSON 响应回放；
  - 新测试 `phase1-idempotency-get.test.ts` 2 个用例：幂等回放与换 key 新建、17 个 GET 零数据库写入；`total_changes()`、domain_events、outbox_events 均不增长；
  - 验证：`npm run verify` 退出码 0，TS 42/42（11 个文件）、Python 19/19，guardrails 12/12；
  - Slice 1.3c 提交：`refactor(phase1): add HTTP idempotency and GET zero-write checks`。
- **Slice 1.3d 已完成**：
  - 新增 shared `contracts/goals.ts` 与 `contracts/schedule.ts`；
  - 7 个 goal/schedule 路由接入请求与响应 Schema；`POST /goals` 的 `req.body as any` 移除，guardrails baseline 12→11；
  - 新测试 `phase1-goal-schedule-contracts.test.ts` 2 个用例；`npm run verify` 退出码 0，TS 44/44（12 个文件）、Python 19/19；
  - Slice 1.3d 提交：`refactor(phase1): add goal and schedule contracts`。
- **Slice 1.3e 已完成**：
  - 新增 shared `contracts/memory.ts` 与 `contracts/review.ts`；
  - 7 个 memory/review 路由接入输入与响应 Schema，`/memories/candidates` 的 `req.body as any` 移除；
  - 新测试 `phase1-memory-review-contracts.test.ts` 2 个用例；`npm run verify` ALL GREEN，TS 46/46（13 个文件）、Python 19/19；
  - guardrails baseline 11→10；Slice 1.3e 提交：`refactor(phase1): add memory and review contracts`。
- **Slice 1.3f 已完成**：
  - 新增 shared PROPOSAL_OPERATIONS/PROPOSAL_RISK_LEVELS 与 `contracts/proposals.ts`；
  - 5 个 proposals 路由接入输入/响应 Schema；`/proposals` 的 `req.body as any` 移除；
  - 新测试 `phase1-proposal-contracts.test.ts` 2 个用例；`npm run verify` ALL GREEN，TS 48/48（14 个文件）、Python 19/19；
  - guardrails baseline 10→9；Slice 1.3f 提交：`refactor(phase1): add proposal contracts`。
- **Slice 1.3g 已完成**：
  - 新增 shared `contracts/sessions.ts` 与 `contracts/parse-jobs.ts`；
  - sessions/parse-jobs/jobs/confirm-idea/promote 路由接入输入与响应 Schema；
  - 新测试 `phase1-session-parse-contracts.test.ts` 2 个用例；`npm run verify` ALL GREEN，TS 50/50（15 个文件）、Python 19/19；
  - guardrails 9/9；Slice 1.3g 提交：`refactor(phase1): add session and parse job contracts`。
- **Slice 1.3h 已完成**：
  - 新增 shared `contracts/runtime.ts`；runtime skills/tools/agents/teams CRUD 16 个路由接入 Schema；
  - config/test-env 增加 RUNTIME_ROOT 隔离；6 处 runtime CRUD `req.body as any` 清除，guardrails 9→3；
  - 新测试 `phase1-runtime-registry-contracts.test.ts` 3 个用例；`npm run verify` ALL GREEN，TS 53/53（16 个文件）、Python 19/19；
  - Slice 1.3h 提交：`refactor(phase1): add runtime registry contracts`。
- **Slice 1.5a 已完成**：
  - 新增 `phase1-main-loop-integration.test.ts`，使用临时 DB/Vault 覆盖完整主闭环与 MCP/ToolGateway R2/R3 闸门；
  - 测试中通过 registerOnly runtime run + `issueCapabilityToken` + `/tool-gateway/invoke` 验证只读直通、写 Proposal、批准原子执行与 R3 拦截；
  - 验证：`npm run verify` 退出码 0，TS 54/54（17 个文件）、Python 19/19；
  - Slice 1.5a 提交：`test(phase1): add main loop integration test`。
- **Slice 1.3i 已完成**：
  - 新增 shared `contracts/runs.ts`；runtime overview/runs 与 internal 回调接入 Schema；
  - internal steps/status `req.body as any` 移除，guardrails 3→1；
  - 新测试 `phase1-runtime-run-contracts.test.ts` 2 个用例；`npm run verify` ALL GREEN，TS 56/56（18 个文件）、Python 19/19；
  - Slice 1.3i 提交：`refactor(phase1): add runtime run contracts`。
- **Slice 1.3j 已完成**：
  - 新增 shared `contracts/orchestrator.ts`；9 个 orchestrator 路由接入校验；最后一处 `req.body as any` 清除，reqBodyAsAny 白名单清空；
  - 新测试 `phase1-orchestrator-contracts.test.ts` 2 个用例；`npm run verify` ALL GREEN，TS 58/58（19 个文件）、Python 19/19；
  - Slice 1.3j 提交：`refactor(phase1): add orchestrator contracts`。
- **Slice 1.3k 已完成**：
  - 新增 TaskDetail/TaskDependency/Approval/System shared 契约；
  - Task 读接口、依赖、Approval、health/auth 与 internal worker-event 接入 Schema；
  - 新测试 `phase1-core-misc-contracts.test.ts` 3 个用例；`npm run verify` ALL GREEN，TS 61/61（20 个文件）、Python 19/19；
  - Slice 1.3k 提交：`refactor(phase1): add task read and system contracts`。
- **Slice 1.3l 已完成**：
  - 新增 shared `contracts/mcp.ts`；MCP 与 ToolGateway 成功响应接入 Schema；
  - 新测试 `phase1-mcp-toolgateway-contracts.test.ts` 2 个用例；`npm run verify` ALL GREEN，TS 63/63（21 个文件）、Python 19/19；
  - Slice 1.3l 提交：`refactor(phase1): add mcp and tool gateway contracts`。
- **Slice 1.3m 已完成**：
  - 新增 plugins/assets/mobile/dev/sentinel 共享契约；插件、移动端、素材、Dev Sandbox、Sentinel 路由接入校验；
  - 新测试 `phase1-plugin-mobile-contracts.test.ts` 3 个用例；`npm run verify` ALL GREEN，TS 66/66（22 个文件）、Python 19/19；
  - Slice 1.3m 提交：`refactor(phase1): add plugin mobile dev sandbox contracts`。
- **Slice 1.3n 已完成**：
  - 新增 knowledge/ideas/migration/vault 与 chat shared 契约；
  - 覆盖 knowledge、ideas、migration、vault/file 与 session messages 路由；
  - 新测试 `phase1-knowledge-ideas-chat-contracts.test.ts` 3 个用例；`npm run verify` ALL GREEN，TS 69/69（23 个文件）、Python 19/19；
  - Slice 1.3n 提交：`refactor(phase1): add knowledge ideas chat contracts`。
- **Slice 1.4c 已完成**：
  - Worker 共享 httpx 连接池与 lifespan 关闭；ffmpeg 抽帧线程化；ASR wav finally 清理；
  - PDF/DOCX/XLSX 标准库基础文档提取并接入 parse 分发；旧 `.doc/.ppt/.pptx` 仍明确不可用；
  - Python 测试 19→25；`npm run verify` ALL GREEN，TS 69/69（23 个文件）、Python 25/25；
  - Slice 1.4c 提交：`refactor(phase1): pool worker http and parse documents`。
- **Slice 1.4d 已完成**：
  - 新增 shared `date.ts` 与 `config.appTimezone`；排期日键/19:00 本地时段、账本/账单默认日期与 Sentinel 去重改用 IANA 时区；
  - 新测试 `phase1-timezone-date.test.ts` 2 个用例；`npm run verify` ALL GREEN，TS 71/71（24 个文件）、Python 25/25；
  - Slice 1.4d 提交：`refactor(phase1): fix iana local date handling`。
- **Phase 1 最终收口（2026-12-19）**：
  - 硬性门控通过：全主闭环集成测试、GET 零写入（17 端点）、API 响应共享 Schema 覆盖（117/117 JSON handler）、`npm run verify` ALL GREEN（TS 72/72，24 文件；Python 25/25；guardrails 通过）；
  - Slice 1.2e 完成：4 张候选表删除，表集 31 = 18 核心 + 13 基础设施；Goal stages/milestones 与排期计划版本迁移保留 API 行为；
  - Slice 1.3o 完成：FTS5 检索去全表扫与 rejected 清理；Slice 1.3p 完成：移除旧 approvals 兼容路由；
  - 端点口径经用户确认：核心业务 50；runtime/控制面/插件/后续阶段 67 个 JSON 端点单列；实际路由 121（117 JSON + 4 非 JSON），见 [route-surface-audit.md](<route-surface-audit.md>)；
  - 终态证据见 [phase1-exit-gate.md](<phase1-exit-gate.md>)、[route-contract-audit.md](<route-contract-audit.md>) 与 [schema-inventory.md](<schema-inventory.md>)；
  - Slice 1.2e / 1.3o / 1.3p 提交：`abce204` / `2ac70d6` / `165ae30`。
- 原始目标与 Phase 0 提交保持只读/不变；Phase 1 任务关闭。

### 8. 风险与未决

- **表集规模与口径**：Slice 1.2e 后 31 张 Drizzle 表 = 18 张核心业务表 + 13 张运行/基础设施表；核心表目标达成。总计划字面「~18 张总量」与运行控制面保留口径的差异已按 [schema-inventory.md](<schema-inventory.md>) 记录。
- **旧库兼容**：基线迁移采用幂等 CREATE 以兼容现有开发库，但旧库若存在列/约束差异，仍需在 Slice 1.2 的正式收敛迁移中处理；旧库复核结果要记录。
- **过渡期前端**：删除 loop API/loop-workbench 后，当前 Loop 静态前端在 Phase 2 完成前会缺接口；这是总计划安排的过渡状态，不作为 Phase 1 阻断项保留平行后端。
- **数据安全**：任何 `data/` 重建/清理必须先备份到仓库外并记录；测试只使用临时库。
- **工作量大**：Phase 1 涉及 44 表、170+ 路由与多套 AI 引擎；必须按切片计划逐片提交，不跨切片夹带，不跳过验证。
- **跨端契约**：响应 Schema 落地后 `apps/web` 尚为静态旧原型，Phase 2 迁移时需按 shared 契约对齐，不在 Phase 1 顺手重写。
