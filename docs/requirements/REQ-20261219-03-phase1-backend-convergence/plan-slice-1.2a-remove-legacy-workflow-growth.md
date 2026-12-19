# Phase 1 Slice 1.2a：删除旧工作流/成长引擎与 7 张旧表 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 本次是 Phase 1 的下一片，继续内联执行。Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 删除已经确认淘汰的 workflow-engine 与 growth-assessment-service 及其 REST 入口，通过 Drizzle 正式迁移删除 `workflow_*`（3 张）与 `growth_*`（4 张）表；保留 proposals、tasks、time_entries 等核心表。

**Architecture:** 先删除路由/模块引用，再从 `schema.ts` 移除 7 个 Drizzle 表定义并用 Drizzle Kit 生成 `0001_*` 迁移。迁移使用 `DROP TABLE IF EXISTS`，在基线迁移 0000 之后执行；`initDatabase()` 仍只负责 `migrate()` + seed。

**Tech Stack:** Drizzle ORM 0.38.4、Drizzle Kit 0.30.6、better-sqlite3、Vitest、Fastify inject。

---

## File Structure

- Delete: `apps/server/src/ai-control/workflow/workflow-engine.ts`
- Delete: `apps/server/src/domain/growth-assessment-service.ts`
- Modify: `apps/server/src/routes/api.ts` — 删除 workflow/growth imports、初始化调用与两段 REST 路由
- Modify: `apps/server/src/db/schema.ts` — 删除 workflow_* / growth_* 7 个表定义
- Create: `apps/server/drizzle/0001_drop_workflow_growth.sql` 与 `meta/`（Drizzle Kit 生成）
- Modify: `scripts/guardrails.mjs` — 删除已无命中的 `verdictAccept` 白名单项；api.ts 中 `req.body as any` baseline 从 15 收紧到 13
- Modify: `apps/server/tests/phase1-migrations.test.ts` — 断言 7 张旧表已不存在
- Create: `apps/server/tests/phase1-legacy-routes.test.ts` — 断言 workflow/growth API 已下线，proposals 仍在
- Modify: Phase 1 需求 README、需求索引状态
- Modify: `docs/requirements/REQ-20261219-03-phase1-backend-convergence/README.md`

---

### Task 1: 删除旧路由引用与 REST 入口

**Files:**
- Modify: `apps/server/src/routes/api.ts`
- Delete: `apps/server/src/ai-control/workflow/workflow-engine.ts`
- Delete: `apps/server/src/domain/growth-assessment-service.ts`

- [x] **Step 1: 删除 imports**

从 `routes/api.ts` 删除整段：

```ts
import {
  ensureWorkflowEngineInitialized,
  listWorkflowDefinitions,
  listWorkflowRuns,
  getWorkflowRunDetail,
  startWorkflowRun,
  resumeWorkflowRun,
} from '../ai-control/workflow/workflow-engine.js';
import {
  ensureGrowthDimensionsSeeded,
  listGrowthDimensions,
  createGrowthDimension,
  recordGrowthEvidence,
  evaluateGrowthDimension,
  getGrowthDimensionTrend,
} from '../domain/growth-assessment-service.js';
```

- [x] **Step 2: 删除初始化和路由块**

1. 删除 `ensureWorkflowEngineInitialized();`；
2. 删除 `app.get('/api/v1/workflows' ...)` 至 `app.post('/api/v1/workflow-runs/:id/resume' ...)` 整段工作流路由；
3. 删除 `// Agent OS v2.0 Phase 3: 个人成长证据评估 API` 注释块、`ensureGrowthDimensionsSeeded();` 及 `app.get('/api/v1/growth/dimensions' ...)` 至 `app.get('/api/v1/growth/dimensions/:id/trend' ...)` 整段成长路由；
4. 把注释 `// Agent OS v2.0 Phase 1: Proposals & Workflow Engine API` 改为 `// Agent OS v2.0 Phase 1: Proposals API`。

保留 proposals、tool gateway、MCP 路由不变。

- [x] **Step 3: 删除两个旧模块文件**

删除目标（确认路径后执行）：

```powershell
Remove-Item -LiteralPath 'D:\WorkPlatform\apps\server\src\ai-control\workflow\workflow-engine.ts'
Remove-Item -LiteralPath 'D:\WorkPlatform\apps\server\src\domain\growth-assessment-service.ts'
```

- [x] **Step 4: 编译检查**

Run:
```bash
npm --prefix apps/server run build
```
Expected: 编译成功；若仍有 workflow/growth 引用，按报错删除或替换。

---

### Task 2: 从 schema 删除 7 张表并生成迁移

**Files:**
- Modify: `apps/server/src/db/schema.ts`
- Create: `apps/server/drizzle/0001_*.sql`、`meta/*`

- [x] **Step 1: 删除 schema 中 workflow 3 表与 growth 4 表**

从 `export const workflowDefinitions` 开始，删除到 `growthAssessments` 定义结束（保留其前的 `executionRecords` 与 `// 9. Loop 正式工作台补齐实体` 开始的 `timeEntries`/`exploreTopics`）。

同时将第 7 节标题从 `Proposal / Domain Command & Workflow Engine` 简化为 `Proposal / Domain Command`。

- [x] **Step 2: 生成 0001 迁移**

Run:
```bash
npm --prefix apps/server run db:generate -- --name=drop_workflow_growth
```
Expected: 生成 `apps/server/drizzle/0001_drop_workflow_growth.sql` 与更新后的 `meta/_journal.json`、snapshot。SQL 应包含 7 条 `DROP TABLE`（先子表后父表）。

- [x] **Step 3: 将 DROP 改为幂等**

将 0001 SQL 中的 `DROP TABLE ` 统一为 `DROP TABLE IF EXISTS `；保持 Drizzle 的 `--> statement-breakpoint` 分隔符。

- [x] **Step 4: 重新编译并确认没有 schema 引用**

Run:
```bash
npm --prefix apps/server run build
npm --prefix apps/server run db:generate
```
Expected: 编译 0 错误；`db:generate` 显示 `No schema changes, nothing to migrate`。

---

### Task 3: 更新守卫与测试

**Files:**
- Modify: `scripts/guardrails.mjs`
- Modify: `apps/server/tests/phase1-migrations.test.ts`
- Create: `apps/server/tests/phase1-legacy-routes.test.ts`

- [x] **Step 1: 收紧守卫白名单**

- 删除 `LEGACY_ALLOWLIST.verdictAccept` 中的 `apps/server/src/ai-control/workflow/workflow-engine.ts` 项（文件已删除）；
- 更新 `LEGACY_ALLOWLIST.reqBodyAsAny['apps/server/src/routes/api.ts']` 从 `15` 到 `13`（删除两个 growth 路由的 `req.body as any`）；
- 更新文件头注释，去掉“verdictAccept 属于待删除旧工作流引擎”的过时描述（改为说明该规则持续扫描、当前白名单为空）。

- [x] **Step 2: 迁移测试断言旧表已删除**

在 `phase1-migrations.test.ts` 的 fresh 初始化测试中增加：

```ts
for (const removed of [
  'workflow_definitions',
  'workflow_runs',
  'workflow_node_runs',
  'growth_dimensions',
  'growth_indicators',
  'growth_evidence',
  'growth_assessments',
]) {
  expect(tables).not.toContain(removed);
}
```

- [x] **Step 3: 新增路由下线测试**

Create `apps/server/tests/phase1-legacy-routes.test.ts`：

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('Phase 1 removed legacy routes', () => {
  it('no longer exposes workflow or growth endpoints but keeps proposals', async () => {
    for (const url of ['/api/v1/workflows', '/api/v1/growth/dimensions']) {
      const res = await app!.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(404);
    }
    const proposals = await app!.inject({ method: 'GET', url: '/api/v1/proposals' });
    expect(proposals.statusCode).toBe(200);
  });
});
```

- [x] **Step 4: 运行测试与守卫**

Run:
```bash
npm --prefix apps/server run test
node scripts/guardrails.mjs
```
Expected: TS 测试全部通过（包含新增 1 个路由下线用例）；guardrails OK，无新增白名单项。

---

### Task 4: 旧库副本验证

**Files:**
- 不改真实 `data/`。

- [x] **Step 1: 复制现有 DB 并跑迁移**

使用 `data/workbench.db*` 的临时副本，设置临时的 `WORKBENCH_DB_PATH`/`VAULT_ROOT`，调用 `initDatabase()`，确认：

- `__drizzle_migrations` 有 2 条记录；
- `workflow_*` 与 `growth_*` 七张表已不在 `sqlite_master`；
- 原有 tasks/memories 数据未丢失；
- 不写真实 `data/`。

- [x] **Step 2: 清理临时副本**

删除本次验证的 `%TEMP%/wp-phase1-1.2a-*` 目录；真实 DB 的备份已有 Phase 1 Slice 1.1 前备份。

---

### Task 5: 文档、最终门禁与提交

**Files:**
- Modify: `docs/requirements/REQ-20261219-03-phase1-backend-convergence/README.md`
- Modify: `docs/requirements/README.md`、`docs/需求文档.md`（状态）
- Modify: `README.md`（如当前阶段摘要需要）

- [x] **Step 1: 回写 Slice 1.2a 的实际结果**

在 Phase 1 README 中拆分并记录 1.2a 完成：删除 2 个旧服务、7 张表、workflow/growth 路由；迁移文件 `0001`；测试计数与 guardrails 白名单缩减；旧库副本验证结果；提交信息。

- [x] **Step 2: 最终门禁**

Run:
```bash
npm run verify
git status --short
```
Expected: `ALL GREEN`；工作区仅剩本次待提交文件或干净。

- [x] **Step 3: 提交**

```bash
git add -A
git commit -m "refactor(phase1): remove workflow and growth engines"
```
Expected: 独立提交，工作区干净。
