# WorkPlatform 全量 REST 接口汇总

> 生成时间：2026-12-16
> 口径：以当前活跃开发线 **v3 AI 底座** 为主（`D:/WorkPlatform/v3-m0/`），附 v2 主壳 legacy 概览。
> 源码依据：`apps/server/src/routes/api.ts`（单文件 `registerRoutes()`，130 个路由）、`apps/ai-worker/app/main.py`（12 个 FastAPI 端点）、`server.mjs`（v2 手写路由判断）。
> 服务地址：TS Core `http://127.0.0.1:3891` ｜ Python AI Worker `http://127.0.0.1:8001` ｜ v2 主壳 `http://127.0.0.1:3890`。
> 约定：v3 响应统一包在 `{ "data": ... }`；写操作支持 `Idempotency-Key` 请求头幂等；除标注外均为本地回环、无 token（`authRequired=false`）。

---

## 方法分布

| 服务 | GET | POST | PUT | PATCH | DELETE | 合计 |
|---|---:|---:|---:|---:|---:|---:|
| v3 TS Core (3891) | 53 | 68 | 3 | 1 | 5 | **130** |
| v3 AI Worker (8001) | 1 | 11 | 0 | 0 | 0 | **12** |
| v3 合计 | 54 | 79 | 3 | 1 | 5 | **142** |
| v2 主壳 (3890, legacy) | 手写路由判断，约 121 处 | — | — | — | — | ~121 |

---

# 一、v3 TS Core（130 个）

## 1. 系统、前端托管与事件流（4）

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/` | 返回 SPA 首页（有 `apps/web/dist` 则 React SPA，否则旧控制台） |
| GET | `/assets/*` | 静态资源（SPA 分包），路径防穿越校验 |
| GET | `/api/v1/health` | 健康检查：版本 `3.6.0-runtime`、webUiMode、workerOnline、vaultRoot、投影模式、分类表、插件数 |
| GET | `/api/v1/events/stream` | 全局 SSE 事件流（15s 心跳，前端 invalidate 用） |

## 2. 目标、依赖 DAG 与确定性排期（M2，10）

| 方法 | 路径 | 用途 / 关键参数 |
|---|---|---|
| GET | `/api/v1/goals` | 目标列表 |
| GET | `/api/v1/goals/:id` | 目标详情 |
| POST | `/api/v1/goals` | 创建目标（幂等键） |
| POST | `/api/v1/goals/:id/tasks` | 任务挂到目标阶段（`taskId` / `stageId` / `weight`） |
| GET | `/api/v1/dependencies` | 全部任务依赖边 |
| POST | `/api/v1/tasks/:id/dependencies` | 加依赖边（`dependsOnTaskId` / `depType`，成环返回 400） |
| POST | `/api/v1/schedule/propose` | 确定性排期预演（DAG 拓扑 + 精力/时长硬约束） |
| POST | `/api/v1/schedule/commit` | 提交排期版本（`planVersionId` / `lockAllocations`，幂等） |
| GET | `/api/v1/calendar/window` | 日历窗口（`start` / `end`） |
| GET | `/api/v1/plans/versions` | 最近 15 个排期版本 |

## 3. Fast Lane 快通道（M3，2）

| 方法 | 路径 | 用途 |
|---|---|---|
| POST | `/api/v1/fast-lane/classify` | `<2s` 无状态意图分类（`text`，实测最大 86ms） |
| POST | `/api/v1/fast-lane/bill-tag` | 账单结构化打标（`text` → 金额/方向/类别/商户） |

## 4. 主动哨兵与零幻觉复盘（M2，4）

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/v1/sentinel/alerts` | 只读拉取 4 类阻塞/逾期/延期预警 |
| POST | `/api/v1/sentinel/sweep` | 执行哨兵扫描（`notifyMobile` / `force`） |
| GET | `/api/v1/review/metrics` | SQL 确定性汇总（`startDate` / `endDate` / `categories`） |
| POST | `/api/v1/review/generate` | 调 Worker 生成复盘分析 + inferred 记忆候选（代理非 2xx 返回 502） |

## 5. 隔离开发沙箱（M2，4）

| 方法 | 路径 | 用途 |
|---|---|---|
| POST | `/api/v1/dev-sandbox/:taskId/trigger-agent` | 唤醒 Worker dev-agent |
| POST | `/api/v1/dev-sandbox/:taskId/prepare` | 在 vault_sandbox 内建隔离 git worktree（`baseBranch`） |
| POST | `/api/v1/dev-sandbox/:taskId/run-tests` | 跑单测 + 归档证据 + 提交 R3 合并闸门（幂等） |
| POST | `/api/v1/dev-sandbox/merge` | R3 批准后执行 sandbox origin repo 内合并（`approvalId`） |

## 6. 移动端专属（M1-C，4）

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/v1/mobile/home` | 首屏一次聚合（inbox / 审批 / 插件 SDUI 卡片） |
| GET | `/api/v1/mobile/devices` | Push 设备列表 |
| POST | `/api/v1/mobile/devices` | 注册设备（`deviceId` / `platform` / `pushToken`） |
| POST | `/api/v1/mobile/attachments` | Base64 附件落盘 + 幂等（`fileName` / `base64Data` / `taskId` 等） |

## 7. 插件宿主与领域插件（M1-B，10）

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/v1/plugins` | 插件注册表 |
| POST | `/api/v1/plugins/refresh` | 热重载插件发现 |
| GET | `/api/v1/plugins/resolve-category` | 分类 → 插件视图路由 |
| GET | `/api/v1/plugins/:id/mobile/hub-card` | 插件 Mobile SDUI 卡片 |
| GET | `/api/v1/plugins/:id/records` | 插件记录 |
| POST | `/api/v1/plugins/wealth-ledger/records` | 账本记账（不可删冲正） |
| POST | `/api/v1/plugins/wealth-ledger/records/:recordId/reverse` | 冲正 |
| POST | `/api/v1/plugins/wealth-ledger/import-bills` | 支付宝/微信 CSV 账单导入（`provider` / `fileName` / `base64Data`） |
| POST | `/api/v1/ideas/crystallize` | 灵感对话总结落盘 + 建 Idea 任务 |
| POST | `/api/v1/video-studio/:taskId/breakdown` | 提交拉片 job（`referenceUrl`），异步 `video.breakdown_ready` |

## 8. 迁移 / 知识库 / 素材 / 媒体流（M1-B，8）

| 方法 | 路径 | 用途 |
|---|---|---|
| POST | `/api/v1/migration/scan` | 存量目录扫描（`vaultRoot` / `dryRun` / `only`） |
| GET | `/api/v1/knowledge/overview` | 阅读知识库概览 |
| POST | `/api/v1/knowledge/sources` | 知识源入库 + FTS5 切片（`title` / `chunks[]`） |
| GET | `/api/v1/knowledge/search` | FTS5 检索（`q` / `sourceType` / `limit`） |
| GET | `/api/v1/assets` | 素材列表（`category` / `query`） |
| POST | `/api/v1/assets/archive` | 产物归档到 `11_素材中心`（幂等） |
| GET | `/api/v1/vault/stream` | **Range 206** 媒体流（`relPath`，防穿越） |
| GET | `/api/v1/vault/file` | 读取 Vault 文本文件（`relPath`，防穿越） |

## 9. 弹性会话、临时空间与异步 Jobs（M1-A + REQ-20261216-01，13）

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/v1/sessions` | 最近 20 个会话 |
| POST | `/api/v1/sessions` | 建会话（`taskId` / `agentProfile`） |
| GET | `/api/v1/sessions/:id` | 会话详情（含消息、最近 `parseJobs` 摘要、`sessionSpacePath`） |
| POST | `/api/v1/sessions/:id/messages` | 对话一轮（`content` / `forceDeep` / `agentId` / `teamId` / `attachments`）；有来源时返回 `mode: parse_task`、`intent`、`parseJobs`、`sessionSpacePath` |
| POST | `/api/v1/sessions/:id/attachments` | 上传附件到会话临时空间 `.session_space/<sessionId>/attachments/`（不写 `assets`，`fileName` / `mimeType` / `base64Data`） |
| GET | `/api/v1/sessions/:id/space` | 查看会话临时空间元信息与文件清单 |
| POST | `/api/v1/sessions/:id/confirm-idea` | 用户确认生成 Idea：创建 `01_idea记录` 任务、迁移临时会话内容、登记 artifacts、更新 jobs/session（`title` / `goalNote` / `categoryDir`） |
| POST | `/api/v1/sessions/:id/promote` | 会话升级为正式任务（先需 `confirm-idea` 绑定 Idea，`targetCategoryDir`） |
| POST | `/api/v1/parse-jobs` | 创建 `content.parse` 解析任务（`sessionId` / `taskId` / `source` / `instruction` / `requestedAction`） |
| GET | `/api/v1/parse-jobs` | 解析任务列表（`sessionId` / `taskId` / `status` / `limit`） |
| GET | `/api/v1/parse-jobs/:id` | 解析任务详情（含 `paramsJson` / `resultJson` / summary） |
| GET | `/api/v1/jobs` | Job 列表（`taskId` / `sessionId`） |
| GET | `/api/v1/jobs/:id` | Job 详情（异步算力状态；解析任务含 `sessionId` / `onFailedEvent` / `resultJson` 结果地址） |

> 解析任务 `content.parse`：消息含 URL/附件时立即创建，`taskId` 在临时阶段为 `null`，内容写入 `.session_space/<sessionId>/`；
> 完成后 Outbox 事件 `content.parse_ready` 通知当前会话并启动 `content_analyst_agent` 续写分析；失败事件 `content.parse_failed` 通知会话。
> 确认生成 Idea 前不写 `assets` / `11_素材中心` / 任务 artifacts。

## 10. 任务与强闭环（9）

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/v1/tasks` | 任务列表（`categoryDir` / `status`） |
| GET | `/api/v1/tasks/:id` | 任务详情（含 studioState / devSandboxState / jobs） |
| POST | `/api/v1/tasks` | 建正式任务（多字段，幂等，409 版本冲突） |
| PATCH | `/api/v1/tasks/:id` | 改任务字段（乐观锁，冲突 409） |
| POST | `/api/v1/tasks/:id/evidence` | 补验收证据 |
| POST | `/api/v1/tasks/:id/artifacts/markdown` | 落 Markdown 产物 |
| POST | `/api/v1/tasks/idea` | 建 Idea 收集箱任务 |
| POST | `/api/v1/tasks/:id/promote` | Idea 转正式任务（`targetCategoryDir` 等） |
| POST | `/api/v1/tasks/:id/closure` | 强制闭环（`closureSummary` / `expectedVersion`） |

## 11. 审批与记忆库（8）

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/v1/approvals` | 审批列表（`status`） |
| POST | `/api/v1/approvals/:id/decide` | R2/R3 决策（`decision` / `selectedOption` / `comment`） |
| GET | `/api/v1/memories` | 记忆检索（`query` / `scope` / `confirmedOnly` / `includeSuperseded`） |
| POST | `/api/v1/memories/candidates` | 提交 inferred 候选记忆 |
| POST | `/api/v1/memories/:id/confirm` | 确认/拒绝候选（`action`） |
| POST | `/api/v1/memories/:id/correct` | 记忆修订（`newContent`，supersedes 链；旧记忆 validUntil 保留历史，需 `includeSuperseded=true` 查询） |
| DELETE | `/api/v1/memories/:id` | 删除记忆 |
| POST | `/api/v1/internal/worker-event` | Worker → Core 广播 SSE 内部钩子 |

## 12. 统一 AI Runtime（3.6.0，24）

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/v1/runtime/overview` | 注册表总览（skills/agents/teams/tools/recentRuns） |
| GET / POST | `/api/v1/runtime/skills` | 技能列表 / 热注册 upsert |
| PUT / DELETE | `/api/v1/runtime/skills/:id` | 更新 / 删除技能 |
| GET / POST | `/api/v1/runtime/tools` | 工具注册表（MCP + 自定义）/ 注册自定义工具 |
| DELETE | `/api/v1/runtime/tools/:id` | 删除自定义工具 |
| GET / POST | `/api/v1/runtime/agents` | Agent 列表 / 热注册 |
| PUT / DELETE | `/api/v1/runtime/agents/:id` | 更新 / 删除 Agent |
| GET / POST | `/api/v1/runtime/teams` | Team 列表 / 热注册 |
| PUT / DELETE | `/api/v1/runtime/teams/:id` | 更新 / 删除 Team |
| GET | `/api/v1/runtime/runs` | Run 列表（`taskId` / `sessionId` / `status` / `limit`） |
| GET | `/api/v1/runtime/runs/:id` | Run 详情（步骤轨迹） |
| POST | `/api/v1/runtime/runs` | 起 Run（`prompt` / `agentId` / `teamId` / `workspacePath` / `registerOnly`） |
| POST | `/api/v1/runtime/runs/:id/interrupt` | 中断控制（`signal`: pause/cancel/steer） |
| POST | `/api/v1/runtime/runs/:id/resume` | 原地恢复（`decision` / `steeringNote`） |
| POST | `/api/v1/internal/runtime/runs/:id/steps` | 内部：记录步骤 |
| POST | `/api/v1/internal/runtime/runs/:id/status` | 内部：状态跃迁 |
| GET | `/api/v1/internal/runtime/runs/:id/control` | 内部：控制信号低延迟轮询 |

## 13. Orchestrator 控制平面（Agent OS v2.0，10）

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/v1/orchestrator/executors` | 执行器体检（`refresh`） |
| POST | `/api/v1/orchestrator/runs` | 起编排 Run |
| GET | `/api/v1/orchestrator/runs/:runId` | Run 树（父子） |
| GET | `/api/v1/orchestrator/runs/:runId/events` | 事件游标 / SSE 流（`cursor` / `stream` / `limit`） |
| POST | `/api/v1/orchestrator/runs/:runId/delegate` | 委托子 Run |
| POST | `/api/v1/orchestrator/runs/:runId/steer` | 转向（`message`） |
| POST | `/api/v1/orchestrator/runs/:runId/cancel` | 取消（`reason`） |
| POST | `/api/v1/orchestrator/runs/:runId/reconcile` | 对账（`simulateLostFirst`） |
| POST | `/api/v1/orchestrator/reconcile/sweep` | 全局对账扫描（`heartbeatTimeoutMs`） |
| POST | `/api/v1/orchestrator/tokens/verify` | 能力 Token 校验（`token` / `requiredTool`） |

## 14. Tool Gateway / Proposals / Workflows / Growth（Agent OS v2.0，21）

| 方法 | 路径 | 用途 |
|---|---|---|
| POST | `/api/v1/tool-gateway/invoke` | 统一工具网关（强制 `x-capability-token`，R2/R3 写入自动转 Proposal） |
| GET / POST | `/api/v1/proposals` | 提案列表 / 创建 |
| GET | `/api/v1/proposals/:id` | 提案详情 |
| POST | `/api/v1/proposals/:id/approve` | 批准（仅收 `decisionNote`，禁改 payload） |
| POST | `/api/v1/proposals/:id/reject` | 拒绝 |
| GET | `/api/v1/workflows` | 工作流定义列表 |
| POST | `/api/v1/workflows/:id/runs` | 起工作流 Run（`input` / `idempotencyKey`） |
| GET | `/api/v1/workflow-runs` | 工作流 Run 列表 |
| GET | `/api/v1/workflow-runs/:id` | 工作流 Run 详情 |
| POST | `/api/v1/workflow-runs/:id/resume` | 恢复工作流 Run |
| GET / POST | `/api/v1/growth/dimensions` | 成长维度列表 / 创建 |
| POST | `/api/v1/growth/evidence` | 记录成长证据 |
| POST | `/api/v1/growth/dimensions/:id/evaluate` | 维度评估（`windowDays` / `generateAdjustmentProposal`） |
| GET | `/api/v1/growth/dimensions/:id/trend` | 维度趋势（`limit`） |

## 15. MCP Server（4）

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/mcp/tools` | 工具清单 |
| GET | `/mcp/resources` | 资源读取（`uri`） |
| POST | `/mcp/tools/:name` | 单工具调用（可选 `x-capability-token`） |
| POST | `/mcp` | JSON-RPC 入口（tools/list、tools/call、resources/read） |

---

# 二、v3 Python AI Worker（12 个，端口 8001）

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/health` | 健康 + 版本 + llmMode + unifiedRuntime |
| POST | `/runs` | 起通用 LangGraph Run（video_prep 等，异步） |
| POST | `/runs/{thread_id}/resume` | 从 checkpoint 原地恢复 |
| POST | `/runs/dev-agent` | 开发 Agent Run |
| POST | `/runs/dev-agent/{thread_id}/resume` | 开发 Agent 恢复 |
| POST | `/runs/review-analyst` | 复盘分析（同步，含 MCP 聚合） |
| POST | `/runs/idea-brainstorm` | 灵感头脑风暴 Run |
| POST | `/jobs/execute` | 异步 Job 执行（拉片/媒体管线） |
| POST | `/runs/distill-memory` | 记忆蒸馏 |
| POST | `/runtime/runs` | 统一 Agentic Runtime Run |
| POST | `/runtime/runs/{run_id}/interrupt` | Runtime 中断 |
| POST | `/runtime/runs/{thread_id}/resume` | Runtime 恢复 |

> Worker 的 `/runs/*` 与 `/runtime/runs` 会被 TS Core 反向调用；外部一般只走 TS Core 的 REST 门面。

---

# 三、v2 主壳 legacy（3890，参考）

`D:/1.AINative/9.workplatform/server.mjs` 用 Node 原生 `http` 手写路由判断（约 121 处 `req.method === 'GET' && pathname === ...`），非 Fastify 路由表。按前缀归类：

| 前缀 | 用途域 |
|---|---|
| `/api/bootstrap`、`/api/refresh` | 引导与缓存刷新 |
| `/api/tasks`、`/api/parents`、`/api/jobs`、`/api/jobs/stream` | 任务、父任务、Job 与 SSE |
| `/api/plugins/*` | 插件宿主（含黑胶，另一 agent 负责） |
| `/api/ai/*`（capabilities / invoke / logs） | v2 AI 调用 |
| `/api/assets-lib/*`（含 upload-raw / external / meta / item / thumb） | 素材库 CRUD |
| `/api/wealth/*`、`/api/reading/*`、`/api/video/*` | 账本 / 阅读 / 视频领域 |
| `/api/tools`、`/api/memory/*`、`/3d-workbench` | 工具、记忆、3D 工作台 |

> v3 与 v2 完全隔离：v3 增量全部在 `v3-m0/` 内，v2 主壳 `index.html`/`server.mjs`/`core/*`/`ui/*` 零改动。

---

## 鉴权与通用约定

- **Bearer Token**：`WORKPLATFORM_AUTH_TOKEN` 配在 `.env` 才启用；当前为空（本地开发模式），本机回环豁免。测试钩子 `x-enforce-auth: 1` 可强制校验。支持 `Authorization: Bearer` 与 `?token=`。
- **Origin 防护**：配置 `ALLOWED_ORIGINS` 后，恶意 Origin 返回 403。
- **能力 Token**：Tool Gateway 与 Runtime 工具调用用 `x-capability-token`（`POST /api/v1/tool-gateway/invoke`、`POST /mcp/tools/:name`）。
- **幂等**：写操作读 `Idempotency-Key` 头，缺省由服务端生成 ULID；重复提交不双写。
- **乐观锁**：任务更新/闭环支持 `expectedVersion`，冲突返回 409。
- **响应包装**：v3 业务端点统一 `{ "data": ... }`；MCP 走 JSON-RPC 2.0 结构。
- **SSE**：`/api/v1/events/stream` 全局事件；`/api/v1/orchestrator/runs/:runId/events?stream=true` 编排事件流。
