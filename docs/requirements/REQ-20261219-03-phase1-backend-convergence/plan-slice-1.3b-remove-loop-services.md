# Phase 1 Slice 1.3b：删除 Loop 平行后端并保留核心能力 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 删除旧 `loop-api.ts`、`loop-workbench-service.ts`、`explore-flow-service.ts`、`fast-lane-service.ts`，同时把主闭环仍需的核心能力保留到正式核心域：`time_entries` 的读写服务/路由、`closure-proof` 分级闭环、`DELETE /tasks/:id` 软删除与 workspace auth 路由；为后续 explore 主题 API 与 AI 运行时统一扫清旧服务依赖。

**Architecture:** `loop-api` 的 auth/time-entries 路由拆到独立 `routes/auth.ts`、`routes/time-entries.ts`；`time-entry-service.ts` 承载 time_entries 领域逻辑。`submitTypedTaskClosure` 与 `softDeleteTask` 迁入 `task-service.ts`，通过 shared contracts 新增输入/响应 Schema 并接入 `/tasks/:id/closure-proof`、`DELETE /tasks/:id`。`fast-lane` 只保留账单打标纯函数到 `domain/bill-tagging.ts` 供账单导入使用；capture 分类与 fast-lane REST/MCP 工具下线。`loop-workbench-service`、`explore-flow-service`、`loop-api` 及其它调用点全部删除。

**Tech Stack:** TypeScript、Fastify、Drizzle、Zod、Vitest。

---

## File Structure

- Create: `apps/server/src/domain/time-entry-service.ts`
- Create: `apps/server/src/routes/time-entries.ts`
- Create: `apps/server/src/routes/auth.ts`
- Create: `apps/server/src/domain/bill-tagging.ts`
- Modify: `packages/shared/src/enums.ts` — `TIME_ENTRY_SOURCES`；`packages/shared/src/contracts/time-entries.ts`；`contracts/tasks.ts` — typed closure/delete schemas；`index.ts` exports。
- Modify: `apps/server/src/domain/task-service.ts` — 增加 `submitTypedTaskClosure`、`softDeleteTask`。
- Modify: `apps/server/src/routes/api.ts` — 删除 fast-lane 路由；增加 closure-proof 与 DELETE task 路由；改用 bill-tagging。
- Modify: `apps/server/src/domain/bill-import-service.ts` — 改用 bill-tagging。
- Modify: `apps/server/src/mcp/server.ts` — 删除 fast-lane 工具注册。
- Modify: `apps/server/src/app.ts` — 移除 loop routes，注册 auth/time-entry routes。
- Delete: `apps/server/src/routes/loop-api.ts`
- Delete: `apps/server/src/domain/loop-workbench-service.ts`
- Delete: `apps/server/src/domain/explore-flow-service.ts`
- Delete: `apps/server/src/domain/fast-lane-service.ts`
- Modify: `scripts/guardrails.mjs` — 删除 loop-api 的 `reqBodyAsAny` 白名单行。
- Create: `apps/server/tests/phase1-core-time-closure.test.ts`
- Modify: `apps/server/tests/phase1-legacy-routes.test.ts` — 断言旧 Loop/fast-lane 入口 404、时间/认证入口存活。
- Update plan/README/索引/状态。

---

### Task 1: Shared contracts 增量

- [x] **Step 1:** `enums.ts` 增加 `TIME_ENTRY_SOURCES = ['timer','manual','import'] as const` 与 `TimeEntrySource`。
- [x] **Step 2:** 新增 `contracts/time-entries.ts`：
  - `TimeEntryViewSchema`（id/taskId/goalId/title/goal/hue/day/start/end/durSecs/source/note/startedAt/endedAt）；
  - `CreateTimeEntryInputSchema`（taskId?/goalId?/title?/goalLabel?/hue?/source?/startedAt?/endedAt?/durationSecs/datetime optional/note?，durationSecs 正整数）；
  - `TimeEntryResponseSchema`、`TimeEntryListResponseSchema`。
- [x] **Step 3:** `contracts/tasks.ts` 增加：
  - `ClosureProofSchema`（type/value/note/time）；
  - `TypedTaskClosureInputSchema`（closureType default check / proofValue optional / note optional）；
  - `TypedTaskClosureResponseSchema = ApiDataSchema({ task: TaskSchema, proof: ClosureProofSchema })`；
  - `DeleteTaskResponseSchema = ApiDataSchema({ deleted: literal(true), taskId: string })`。
- [x] **Step 4:** `packages/shared/src/index.ts` 导出 `contracts/time-entries.js`；构建 shared。

---

### Task 2: 核心 time-entry 与任务能力迁移

- [x] **Step 1:** `time-entry-service.ts` 从 loop-workbench 迁移并脱耦：
  - `listTimeEntries(limit=120)` 返回与旧接口一致的映射视图（含 day/start/end/durSecs）；
  - `createTimeEntry(input)` 写入 `time_entries`、更新任务 actualMinutes/startedAt、广播 SSE；
  - 只依赖 `db/sqlite/config/tasks/timeEntries/events`；不 import loop 服务。
- [x] **Step 2:** `task-service.ts`：
  - 增加 `softDeleteTask(taskId)`（软删任务 + 删 schedule_allocations，广播 `task.deleted`）；
  - 增加 `submitTypedTaskClosure({ taskId, closureType, proofValue?, note?, idempotencyKey? })`：缺 criteria 时补默认 criterion；用 closureType 写 evidence；调用 completeTaskClosure；更新 meta/progress/closureType，返回 `{task, proof}`；file/link/note 无 proofValue 报 `CLOSURE_PROOF_REQUIRED`。
- [x] **Step 3:** 编译 core 服务。

---

### Task 3: 路由拆分与 legacy 删除

- [x] **Step 1:** 新增 `routes/time-entries.ts`，注册：
  - `GET /api/v1/time-entries`（limit 1..500，默认 120，shared response parse）
  - `POST /api/v1/time-entries`（shared input parse，返回 shared response）
- [x] **Step 2:** 新增 `routes/auth.ts`，迁移 loop-api 的四个 auth 路由到 `workspace-auth-service`（users/me/login/logout）。
- [x] **Step 3:** `api.ts`：
  - 删除 fast-lane 路由块与 import；
  - 导入 `tagBillText`（bill-tagging）替换 API 内 bill 打标调用；
  - 新增 `POST /api/v1/tasks/:id/closure-proof`（shared input/response；服务错误 400）；
  - 新增 `DELETE /api/v1/tasks/:id`（softDeleteTask + shared response）。
- [x] **Step 4:** `bill-import-service.ts` 改用 `tagBillText`；新增 `bill-tagging.ts`（复制 bill 打标 schema/规则/函数，重命名 `tagBillText`）；删除 `fast-lane-service.ts`。
- [x] **Step 5:** `mcp/server.ts` 移除 `workbench.fast_lane.classify`、`workbench.fast_lane.bill_tag` 两个工具与 fast-lane import。
- [x] **Step 6:** `app.ts` 移除 `registerLoopRoutes` 导入/调用，注册 auth/time-entry 路由。
- [x] **Step 7:** 删除 `loop-api.ts`、`loop-workbench-service.ts`、`explore-flow-service.ts`、`fast-lane-service.ts`；删除 guardrails 中 loop-api 的 reqBodyAsAny 行。
- [x] **Step 8:** 全仓搜索确认无残留 import；构建 server。

---

### Task 4: 测试与验证

- [x] **Step 1:** 新测试 `phase1-core-time-closure.test.ts`：
  1. 创建任务 → POST time-entry（durationSecs 1800）→ `TimeEntryResponseSchema` 通过；GET `/time-entries` 包含该条；任务 actualMinutes 更新；
  2. POST `time-entries` 缺少 durationSecs → 400 ValidationErrorSchema；
  3. 创建任务 → POST `/tasks/:id/closure-proof`（file + proofValue）→ `TypedTaskClosureResponseSchema` 通过，task.closureStatus verified、closureType file，proof.type file；
  4. 对 file 类型缺 proofValue → 400 且任务状态不被破坏（可单独再建任务验证）。
- [x] **Step 2:** `phase1-legacy-routes.test.ts` 增加断言：
  - 404：`/api/v1/loop/bootstrap`、`/api/v1/flashes`、`/api/v1/explore/topics`、`/api/v1/fast-lane/classify`、`/api/v1/loops/...`（按存在性）；
  - 200：`/api/v1/time-entries`、`/api/v1/auth/users`、`/api/v1/proposals`。
- [x] **Step 3:** 运行 `npm --prefix apps/server run test`、`node scripts/guardrails.mjs`，确认全部通过、无新增白名单、api.ts baseline 不增。
- [x] **Step 4:** `npm run verify` ALL GREEN。

---

### Task 5: 文档与提交

- [x] **Step 1:** 回写 Phase 1 README：Slice 1.3b 完成、删除文件/保留能力、测试计数、提交；
- [x] **Step 2:** 更新需求索引与 root README 当前阶段；
- [x] **Step 3:** 提交：

```bash
git add -A
git commit -m "refactor(phase1): remove loop parallel backend"
```

剩余：Slice 1.3c（进一步契约覆盖/GET 零写入/idempotency/date 修复）、Slice 1.4（AI Runtime 统一）、Slice 1.5（全主闭环集成与 Exit Gate）。
