# Phase 1 Slice 1.2c：closure_type 与核心索引 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 把任务分级闭环字段 `closure_type`（check/file/link/note）正式落库并经核心 task-service 接线；补齐评审指出的任务/agent_runs 索引与 agent_runs idempotency unique 约束，并用正式迁移 0003 落地。本切片不改表数量、不处理 delegations（留下一切片 1.2d）。

**Architecture:** `packages/shared` 定义 `CLOSURE_TYPES`/`ClosureType`；`tasks` 增加 `closure_type` 列；Drizzle Kit 生成 0003 迁移，再补一段 SQL 从 `meta_json`/验收标准回填既有任务。核心 `task-service` 的创建/转化/更新函数接受并持久化 `closureType`；loop-workbench 已有 `cType` 的创建点同步传列。额外新增 tasks 的 deleted/status/updated_at 索引、agent_runs idempotency 唯一索引与 proposals.operation 索引。

**Tech Stack:** TypeScript、Drizzle ORM/Kit、better-sqlite3、Vitest、@workplatform/shared。

---

## File Structure

- Modify: `packages/shared/src/enums.ts` — 新增 `CLOSURE_TYPES`、`ClosureType`、`isClosureType`。
- Modify: `apps/server/src/db/schema.ts` — tasks 增加 `closureType`、索引；agentRuns 增加 idempotency unique 索引；proposals 增加 operation 索引。
- Modify: `apps/server/src/domain/task-service.ts` — createIdeaTask/createCategoryTask/promoteIdeaTask/updateTaskFields 接受并写入 closureType。
- Modify: `apps/server/src/domain/loop-workbench-service.ts` — 在已有 `cType` 的 createCategoryTask 调用点传入 `closureType`。
- Modify: `apps/server/src/ai-control/proposals/proposal-service.ts` — task.create/task.create_batch/task.update_fields/task.promote 透传 closureType。
- Create: `apps/server/drizzle/0003_*.sql` + meta（Drizzle Kit 生成；补回填 UPDATE）
- Create: `apps/server/tests/phase1-task-closure-type.test.ts`
- Modify: `apps/server/tests/phase1-migrations.test.ts` — journal >=4。
- Update Phase 1 README、计划 checkbox、需求索引。

---

### Task 1: Shared enum 与 schema 定义

**Files:**
- Modify: `packages/shared/src/enums.ts`
- Modify: `apps/server/src/db/schema.ts`

- [x] **Step 1: 增加 closure type 词表**

在 `packages/shared/src/enums.ts` 增加：

```ts
export const CLOSURE_TYPES = ['check', 'file', 'link', 'note'] as const;
export type ClosureType = (typeof CLOSURE_TYPES)[number];

export function isClosureType(value: unknown): value is ClosureType {
  return typeof value === 'string' && (CLOSURE_TYPES as readonly string[]).includes(value);
}
```

（`index.ts` 已 `export * from './enums.js'`，无需改导出。）

- [x] **Step 2: tasks 增加 closureType**

在 `schema.ts` 顶部导入 `type ClosureType`（`import type { ClosureType } from '@workplatform/shared';`），在 tasks 的 `closureStatus`/`closureSummary` 附近加入：

```ts
closureType: text('closure_type').$type<ClosureType>().notNull().default('check'),
```

并在 tasks 的 index 回调中加入：

```ts
deletedIdx: index('idx_tasks_deleted').on(t.deletedAt),
statusIdx: index('idx_tasks_status').on(t.status),
updatedIdx: index('idx_tasks_updated_at').on(t.updatedAt),
```

- [x] **Step 3: agent_runs 与 proposals 索引**

- `agentRuns` 的 index 回调加入：`idemKeyIdx: uniqueIndex('uniq_runs_idem_key').on(t.idempotencyKey)`；
- `proposals` 的 index 回调加入：`operationIdx: index('idx_proposals_operation').on(t.operation)`。

- [x] **Step 4: 编译 shared 与 server**

```bash
npm run build:shared
npm --prefix apps/server run build
```
Expected: 两者退出码 0。

---

### Task 2: task-service 与 loop/proposal 接线

**Files:**
- Modify: `apps/server/src/domain/task-service.ts`
- Modify: `apps/server/src/domain/loop-workbench-service.ts`
- Modify: `apps/server/src/ai-control/proposals/proposal-service.ts`

- [x] **Step 1: task-service 接收 closureType**

- 从 `@workplatform/shared` 导入 `isClosureType` 与 `type ClosureType`；
- `createIdeaTask`、`createCategoryTask`、`promoteIdeaTask`、`updateTaskFields` 的 input 增加 `closureType?: ClosureType`；
- 三处 insert `.values` 增加 `closureType: input.closureType || 'check'`；
- promote 使用 `input.closureType || (isClosureType(idea.closureType) ? idea.closureType : 'check')`；
- `createCategoryTask` 委托 createIdeaTask 时透传 `closureType`；
- `updateTaskFields` 的 `.set` 增加 `closureType: input.closureType !== undefined ? input.closureType : task.closureType`。

- [x] **Step 2: 同步 loop-workbench 现有创建点**

在 loop-workbench-service 中已有 `const cType = ...` 的 createCategoryTask 调用（搜索 `closureType: cType` 附近）传入 `closureType: cType`；在 `createQuickTask` 等已计算 closureType 的调用点也传入。没有 closureType 的调用保持默认 `check`。不改变旧 UI 的 criteria/meta 行为。

- [x] **Step 3: proposal-service 透传 closureType**

在 `executeDomainCommand`：
- `task.create` / `task.create_batch` 的 createCategoryTask 参数增加 `closureType: isClosureType(p.closureType) ? p.closureType : undefined`（batch 使用 item.closureType 优先）；
- `task.update_fields` 的 updateTaskFields 参数增加 `closureType`；
- `task.promote` 的 promoteIdeaTask 参数增加 `closureType`；
- `idea.crystallize` 的 crystallizeIdeaFromSession 可暂不扩展（其签名不在本切片改动范围）。

- [x] **Step 4: 编译**

```bash
npm --prefix apps/server run build
```
Expected: 0 错误。

---

### Task 3: 生成迁移 0003 与回填

**Files:**
- Create: `apps/server/drizzle/0003_add_closure_type_and_indexes.sql` + meta

- [x] **Step 1: 生成迁移**

```bash
npm --prefix apps/server run db:generate -- --name=add_closure_type_and_indexes
```
Expected: 生成 `tasks.closure_type` 列、5 个新索引（tasks 3、agent_runs unique、proposals operation）的迁移，无其他 diff。

- [x] **Step 2: 追加既有数据回填**

在 0003 SQL 末尾追加（使用 `--> statement-breakpoint` 分隔）：

```sql
--> statement-breakpoint
UPDATE `tasks`
SET `closure_type` = CASE
  WHEN json_valid(`meta_json`) AND json_extract(`meta_json`, '$.closureType') IN ('check','file','link','note')
    THEN json_extract(`meta_json`, '$.closureType')
  ELSE COALESCE((
    SELECT CASE WHEN `kind` IN ('check','file','link','note') THEN `kind` ELSE 'check' END
    FROM `acceptance_criteria`
    WHERE `acceptance_criteria`.`task_id` = `tasks`.`id`
    ORDER BY `created_at`
    LIMIT 1
  ), 'check')
END;
```

- [x] **Step 3: 生成稳定性与旧库副本验证**

```bash
npm --prefix apps/server run db:generate
```
Expected: `No schema changes, nothing to migrate`。

复制 `data/workbench.db*` 到临时目录并执行 0000→0003，确认 journal=4、`tasks` 有 `closure_type` 列、新索引存在、旧数据（如有）回填成功；真实 `data/` 不改。

---

### Task 4: 测试

**Files:**
- Create: `apps/server/tests/phase1-task-closure-type.test.ts`
- Modify: `apps/server/tests/phase1-migrations.test.ts`

- [x] **Step 1: 迁移测试**

将 journal 断言提高到 `>= 4`。

- [x] **Step 2: closureType 与索引测试**

新增测试文件（动态 import db/task-service，使用 `createIsolatedTestEnv`，afterAll 关闭 sqlite）。至少覆盖：

1. `createCategoryTask({ categoryDir: '05_开发计划', title: '...', closureType: 'file', actorType: 'system', idempotencyKey: '...' })` 后查询 tasks 行，`closureType === 'file'`；
2. 不传 closureType 创建任务，行内为 `'check'`；
3. `updateTaskFields({ taskId, closureType: 'link' })` 后行内更新为 `'link'`；
4. 用 raw SQL 插入两条 `agent_runs`，相同 `idempotency_key` 时第二条抛出 SQLite constraint 错误（证明 unique 索引生效）；
5. 查询 `sqlite_master` 中存在 `idx_tasks_deleted`/`idx_tasks_status`/`idx_tasks_updated_at`/`uniq_runs_idem_key`/`idx_proposals_operation`。

- [x] **Step 3: 运行测试与守卫**

```bash
npm --prefix apps/server run test
node scripts/guardrails.mjs
```
Expected: 全部通过；guardrails OK；无新增白名单。

---

### Task 5: 门禁、文档与提交

- [x] **Step 1: 旧库副本验证**（若 Task 3 未做则补做）；
- [x] **Step 2: 回写 Phase 1 README**：拆分 1.2c/1.2d，记录 closure_type/索引、迁移 0003、测试计数和提交；
- [x] **Step 3: `npm run verify`** 退出码 0，`git status` 干净；
- [x] **Step 4: 提交**：

```bash
git add -A
git commit -m "refactor(phase1): add closure type and core indexes"
```

剩余：Slice 1.2d（delegations、剩余表集冻结）、Slice 1.3（REST 契约/路由收敛）。
