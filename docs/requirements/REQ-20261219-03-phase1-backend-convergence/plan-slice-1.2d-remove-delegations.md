# Phase 1 Slice 1.2d：删除 delegations 与委派预算旁路 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 删除已确认过度设计的 `delegations` 表及 `/api/v1/orchestrator/runs/:runId/delegate` 旁路委派 API，移除 orchestrator 中对应的预算预扣/结算与 run tree 委派列表；保留 agent_runs 的 parentRunId、runtime 子运行与 capability token 机制。

**Architecture:** 先删除 route/import 与 orchestrator 的 delegation 代码，再从 schema 移除 `delegations`，用 Drizzle Kit 生成 `0004_*` 迁移（`DROP TABLE IF EXISTS delegations`）。`agent_runs`、子运行 parentRunId 与执行器快照不变；Python Runtime 的子 Agent 仍通过既有 `/runtime/runs`（registerOnly）路径，不依赖 delegations 表。

**Tech Stack:** Drizzle ORM/Kit、Fastify、Vitest、TypeScript。

---

## File Structure

- Modify: `apps/server/src/ai-control/orchestrator/orchestrator-service.ts` — 删除 DelegateRunCommand、MAX_DELEGATION_DEPTH、settleDelegationForChild、delegateOrchestratedRun、cancel 中 delegations 更新、run tree 的 delegations 列表。
- Modify: `apps/server/src/routes/api.ts` — 删除 `delegateOrchestratedRun` import 与 `/orchestrator/runs/:runId/delegate` 路由；同步 guardrails baseline。
- Modify: `apps/server/src/db/schema.ts` — 删除 `delegations` 表。
- Create: `apps/server/drizzle/0004_remove_delegations.sql` + meta（DROP 改为幂等）。
- Modify: `scripts/guardrails.mjs` — api.ts 的 `req.body as any` baseline 从 13 收紧到 12（若实际删除后计数不同，以实际命中为准且只能下降）。
- Modify: `apps/server/tests/phase1-migrations.test.ts` — 断言 delegations 表不存在，journal >=5。
- Modify: `apps/server/tests/phase1-legacy-routes.test.ts` — 断言 delegate 路由已下线。
- Create: `docs/requirements/REQ-20261219-03-phase1-backend-convergence/schema-inventory.md` — 当前 35 张表清单与下一轮逐表去留标记。
- Update Phase 1 README、需求索引。

---

### Task 1: 删除 orchestrator delegation 代码

**Files:**
- Modify: `apps/server/src/ai-control/orchestrator/orchestrator-service.ts`

- [x] **Step 1: 删除导入与常量/接口**

- 从 `../../db/schema.js` 导入中移除 `delegations`；
- 删除 `export const MAX_DELEGATION_DEPTH = 2;`；
- 删除 `DelegateRunCommand` interface。

- [x] **Step 2: 删除结算逻辑**

- 删除 `finalizeOrchestratedRun` 中对 `settleDelegationForChild(runId, res)` 的调用；
- 删除 `settleDelegationForChild` 整个函数。

- [x] **Step 3: 删除委派入口**

- 删除 `delegateOrchestratedRun` 整个函数（含幂等、深度熔断、预算预扣、写入/更新 delegations、agent.delegated 事件）；
- 清理仅因该函数存在的 `parent` 变量等死代码；
- `steerOrchestratedRun`、`startOrchestratedRun`、`cancelOrchestratedRun`、`reconcileOrchestratedRun`、`getOrchestratedRunTree` 保留。

- [x] **Step 4: 清理 cancel 与 run tree**

- `cancelOrchestratedRun` 删除 `db.update(delegations)...` 块，保留 run 取消/预算归零逻辑；
- `getOrchestratedRunTree` 删除 `delegations` 查询与返回值 `delegations` 字段；
- 更新注释（不再声称有 delegations 结算）。

---

### Task 2: 删除路由并调整 guardrails

**Files:**
- Modify: `apps/server/src/routes/api.ts`
- Modify: `scripts/guardrails.mjs`

- [x] **Step 1: 删除 import 与路由**

- 从 orchestrator imports 中移除 `delegateOrchestratedRun`；
- 删除 `app.post('/api/v1/orchestrator/runs/:runId/delegate', ...)` 路由块。

- [x] **Step 2: 收紧 baseline**

检查 `api.ts` 的 `req.body as any` 数量（预期从 13→12），将 `LEGACY_ALLOWLIST.reqBodyAsAny['apps/server/src/routes/api.ts']` 更新为实际数量（只减不增）。

- [x] **Step 3: 编译**

```bash
npm --prefix apps/server run build
```
Expected: 0 错误。

---

### Task 3: 删除表并生成迁移 0004

**Files:**
- Modify: `apps/server/src/db/schema.ts`
- Create: `apps/server/drizzle/0004_remove_delegations.sql` + meta

- [x] **Step 1: 删除 delegations schema 定义**

从 `schema.ts` 删除 `export const delegations = sqliteTable('delegations', ...)` 定义；更新 section 6 注释（如仍提 delegation）。

- [x] **Step 2: 生成迁移**

```bash
npm --prefix apps/server run db:generate -- --name=remove_delegations
```
Expected: 只生成 `DROP TABLE delegations`；没有其他 schema diff。

- [x] **Step 3: 幂等化与稳定检查**

把迁移中 `DROP TABLE ` 改为 `DROP TABLE IF EXISTS `；再跑 `npm --prefix apps/server run db:generate` 应显示 `No schema changes, nothing to migrate`。

---

### Task 4: 测试与旧库副本验证

**Files:**
- Modify: `apps/server/tests/phase1-migrations.test.ts`
- Modify: `apps/server/tests/phase1-legacy-routes.test.ts`

- [x] **Step 1: 迁移测试**

- `removed` 列表加入 `'delegations'`；
- journal 断言改为 `>= 5`。

- [x] **Step 2: 路由下线测试**

在 `phase1-legacy-routes.test.ts` 增加：

```ts
const delegate = await app!.inject({
  method: 'POST',
  url: '/api/v1/orchestrator/runs/run_test/delegate',
  payload: {},
});
expect(delegate.statusCode).toBe(404);
```

（proposals 200 断言保留。）

- [x] **Step 3: 运行测试与 guardrails**

```bash
npm --prefix apps/server run test
node scripts/guardrails.mjs
```
Expected: 全部通过；guardrails OK；api baseline 至少降低 1。

- [x] **Step 4: 旧库副本验证**

复制 `data/workbench.db*` 到临时目录，执行 0000→0004，确认：

- `__drizzle_migrations=5`；
- `delegations` 表不存在；
- 其余核心表和数据（如有）保留；
- 不写真实 `data/`。

---

### Task 5: 表清单、文档与提交

**Files:**
- Create: `docs/requirements/REQ-20261219-03-phase1-backend-convergence/schema-inventory.md`
- Modify: `docs/requirements/REQ-20261219-03-phase1-backend-convergence/README.md`
- Modify: `docs/requirements/README.md`、`docs/需求文档.md`、`README.md` 状态

- [x] **Step 1: 写 schema inventory**

列出 35 张 Drizzle 表，标注：
- 保留（核心业务）
- 保留（运行/基础设施）
- 待下一轮评估（例如 goal_stages/milestones/plans/plan_versions 等）
并明确：`~18 张` 的核心表目标与当前 35 张的差异需要后续切片给出逐表裁决，不在本切片暗中删核心表。表格同时列出 4 个 FTS/迁移辅助对象不计入 Drizzle 表。

- [x] **Step 2: 回写 Phase 1 README**

记录 1.2d 完成、迁移 0004、测试计数、旧库副本结果、提交；状态更新为 Slice 1.2d 完成，下一步进入 Slice 1.3（或先做表清单裁决）。

- [x] **Step 3: 最终门禁**

```bash
npm run verify
git status --short
```
Expected: `ALL GREEN`；工作区干净。

- [x] **Step 4: 提交**

```bash
git add -A
git commit -m "refactor(phase1): remove delegations"
```
