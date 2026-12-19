# Phase 1 Slice 1.2b：统一审批模型到 proposals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 删除重复的 `approvals` 表，把审批卡片（R0–R3 decision card / R3 合并审批）统一存到 `proposals`，同时保持 `listApprovals`、`decideApproval`、dev-sandbox merge gate、Outbox 与移动端/哨兵的现有行为。

**Architecture:** `approval-service` 改为 `proposals` 的兼容门面：`operation='approval.request'`，审批卡片字段保存在 proposal 的 `payloadJson`（受 payloadHash 保护），审批结果存 `proposals.user_decision_json`，通过 `proposals.status`（pending_approval / approved / rejected / stale）驱动现有 Outbox `approval.approved` / `approval.rejected` 事件。删除 `approvals` 表；`approvals` 旧 REST 入口保留为兼容门面，待 Slice 1.3 统一路由时再与 proposals 入口合并。所有直接查 `approvals` 表的模块改为调用门面函数。

**Tech Stack:** Drizzle ORM/Kit、better-sqlite3、Vitest、Fastify。

---

## File Structure

- Modify `apps/server/src/ai-control/proposals/proposal-service.ts` — 扩展 `ProposalOperation`（`approval.request`）、`ProposalRiskLevel` 支持 R0。
- Modify `apps/server/src/db/schema.ts` — `proposals` 增加 `user_decision_json`；删除 `approvals` 表。
- Rewrite `apps/server/src/domain/approval-service.ts` — proposals 兼容门面。
- Modify consumers:
  - `apps/server/src/ai-control/orchestrator/orchestrator-service.ts`
  - `apps/server/src/outbox/worker.ts`
  - `apps/server/src/domain/dev-sandbox-service.ts`
  - `apps/server/src/domain/sentinel-service.ts`
  - （`mobile-service.ts`、`mcp/server.ts`、`routes/api.ts` 可继续使用门面，无需改字段）
- Create `apps/server/drizzle/0002_*.sql` + meta（Drizzle Kit 生成，DROP 幂等）
- Create `apps/server/tests/phase1-approval-proposals.test.ts`
- Modify `apps/server/tests/phase1-migrations.test.ts`（断言 approvals 表已删除）
- Modify guardrail? 无白名单变化，只需确认提案没有引入新违规。
- Update Phase 1 需求 README、计划 checkbox、需求索引。

---

### Task 1: 扩展 proposals 承载审批

**Files:**
- Modify: `apps/server/src/ai-control/proposals/proposal-service.ts`
- Modify: `apps/server/src/db/schema.ts`

- [x] **Step 1: 扩展操作与风险枚举**

在 `proposal-service.ts`：
- `ProposalOperation` 增加 `'approval.request'`；
- `ProposalRiskLevel` 改为 `'R0' | 'R1' | 'R2' | 'R3'`。

- [x] **Step 2: 给 proposals 增加决策 payload 列**

`schema.ts` 的 `proposals` 表增加：

```ts
userDecisionJson: text('user_decision_json', { mode: 'json' }).$type<Record<string, unknown> | null>(),
```

放在 `decidedAt` 附近；把 riskLevel 注释更新为 `R0 | R1 | R2 | R3`。

- [x] **Step 3: 暂不删除 approvals，先写兼容层**（顺序可改为先写门面再删表；本切片最终 schema 不再含 approvals）。

---

### Task 2: 将 approval-service 改为 proposals 门面

**Files:**
- Rewrite: `apps/server/src/domain/approval-service.ts`

- [x] **Step 1: 定义审批视图与映射**

导出 `ApprovalRecord`（保持旧 approvals 字段形状：id/sessionId/workerThreadId/capability/riskLevel/targetType/targetId/expectedVersion/title/cardSchemaJson/paramsSnapshotJson/userDecisionJson/status/idempotencyKey/expiresAt/decidedAt/createdAt/updatedAt）。状态映射：
- proposal `pending_approval` → approval `pending`
- `approved` → `approved`，`rejected` → `rejected`，`stale` → `stale`，`expired` → `expired`
- `operation` 必须是 `'approval.request'`。

审批卡片字段放 payload：

```ts
{
  capability,
  sessionId,
  workerThreadId,
  expectedVersion,
  title,
  cardSchema,
  paramsSnapshot,
}
```

标题同时作为 `rationale`，`expectedVersion` 作为 `baseVersion`，`capability` 从 payload 读取。

- [x] **Step 2: 实现门面函数**

导出：
- `listApprovals(status?: string)` — 只查 `operation='approval.request'` 的 proposals 并映射，按 status 过滤；
- `getApprovalById(id)` — 返回映射视图或 undefined；
- `markApprovalsStaleByWorkerThreads(threadIds: string[])` — 仅将 `pending_approval` 且 payload.workerThreadId 命中的审批置 `stale`，返回变更数；
- `createPendingApproval(input)` — 调用 `createProposal`，幂等兼容；`deduplicated=false` 时广播 `approval.created` 并发送移动推送，返回 `ApprovalRecord`；
- `decideApproval(input)` — 事务内校验 `pending_approval`，更新 status 为 `approved`/`rejected` 与 userDecisionJson，追加 `approval.{decision}` domain event/outbox，广播 SSE，返回 `ApprovalRecord`。

`decideApproval` 必须写出的事件 payload 至少包含 `approvalId`、`decision`、`workerThreadId`、`targetId`、`userDecision`，供 Outbox Worker 继续恢复 Worker 或执行 R3 merge。

- [x] **Step 3: 去掉 approvals 表依赖**

删除 `approval-service.ts` 对 `approvals` 表的 import 与 SQL；不保留旧表写入。

---

### Task 3: 迁移所有 approvals 表消费者

**Files:**
- Modify: `apps/server/src/ai-control/orchestrator/orchestrator-service.ts`
- Modify: `apps/server/src/outbox/worker.ts`
- Modify: `apps/server/src/domain/dev-sandbox-service.ts`
- Modify: `apps/server/src/domain/sentinel-service.ts`
- Modify: `apps/server/src/db/schema.ts` — 删除 `approvals` 表定义

- [x] **Step 1: orchestrator**

- 移除 `approvals` import；
- 从 `approval-service.js` 引入 `markApprovalsStaleByWorkerThreads`；
- 将原本 `db.update(approvals)...` 替换为 `staleApprovalsCount = markApprovalsStaleByWorkerThreads(affectedThreads)`；
- 保留对 `proposals` 的 `markProposalsStaleByRunIds`、token 和 delegation 逻辑。

- [x] **Step 2: outbox worker**

- 移除 `approvals` import，引入 `getApprovalById`；
- `const apr = approvalId ? getApprovalById(approvalId) : undefined;`
- 其余 R3 merge 条件与恢复逻辑不变。

- [x] **Step 3: dev-sandbox**

- 移除 `approvals` import，引入 `getApprovalById`；
- `executeApprovedDevMerge` 用 `getApprovalById(input.approvalId)` 获取视图；仍校验 `capability==='git.merge_main'`、`riskLevel==='R3'`、`status==='approved'`。

- [x] **Step 4: sentinel**

- 移除 `approvals`/`eq` 相关 import（按实际使用清理）；
- `pendingApprovals = listApprovals('pending')`；其余报警逻辑保持。

- [x] **Step 5: schema 删表**

从 `schema.ts` 删除 `approvals` 定义；检查编译没有剩余 `approvals` 表引用（除字符串/注释/测试）。

---

### Task 4: 生成迁移 0002

**Files:**
- Create: `apps/server/drizzle/0002_*.sql` + `meta/*`

- [x] **Step 1: 生成迁移**

```bash
npm --prefix apps/server run db:generate -- --name=unify_approvals_into_proposals
```

Expected: 生成 `user_decision_json` 列变更 + `DROP TABLE approvals`；没有其他 schema diff。

- [x] **Step 2: 把 DROP 语句改为幂等**

将 0002 中的 `DROP TABLE ` 改为 `DROP TABLE IF EXISTS `（如生成器已生成则保持）。检查 journal 中已有 3 条迁移。

- [x] **Step 3: 确认生成稳定**

```bash
npm --prefix apps/server run db:generate
```
Expected: `No schema changes, nothing to migrate`。

---

### Task 5: 测试

**Files:**
- Create: `apps/server/tests/phase1-approval-proposals.test.ts`
- Modify: `apps/server/tests/phase1-migrations.test.ts`

- [x] **Step 1: 迁移测试**

在 fresh 初始化测试中增加 `expect(tables).not.toContain('approvals')`，并把迁移日志断言保持 `>= 3`（当前 0000/0001/0002）。

- [x] **Step 2: 门面测试**

新增测试（使用 `createIsolatedTestEnv` + 动态 import）：

```ts
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let dbModule: typeof import('../src/db/index.js') | undefined;
let approvalService: typeof import('../src/domain/approval-service.js') | undefined;

beforeAll(async () => {
  dbModule = await import('../src/db/index.js');
  approvalService = await import('../src/domain/approval-service.js');
  dbModule.initDatabase();
});

afterAll(() => {
  dbModule?.sqlite.close();
  env.restore();
});

describe('Phase 1 unified approvals in proposals', () => {
  it('stores a pending approval card as an approval.request proposal and dedupes idempotency', () => {
    const input = {
      sessionId: undefined,
      workerThreadId: 'rt_test_thread',
      capability: 'git.merge_main',
      riskLevel: 'R3' as const,
      targetType: 'task',
      targetId: 'tsk_test',
      expectedVersion: 1,
      title: 'R3 merge approval',
      cardSchema: { options: [{ id: 'merge_squash', title: 'Merge' }] },
      paramsSnapshot: { branchName: 'feat/test', baseBranch: 'main' },
      idempotencyKey: 'phase1-approval-idem',
    };
    const created = approvalService!.createPendingApproval(input);
    expect(created.id).toMatch(/^prp_/);
    expect(created.status).toBe('pending');
    expect(created.capability).toBe('git.merge_main');
    expect(created.workerThreadId).toBe('rt_test_thread');
    expect(approvalService!.listApprovals('pending').some((a) => a.id === created.id)).toBe(true);
    const again = approvalService!.createPendingApproval(input);
    expect(again.id).toBe(created.id);
  });

  it('decides an approval in proposals and emits approval.approved', async () => {
    const created = approvalService!.createPendingApproval({ /* 另一条 idem/thread */ });
    const decided = await approvalService!.decideApproval({
      approvalId: created.id,
      decision: 'approved',
      userDecision: { selectedOption: 'merge_squash', comment: 'LGTM' },
    });
    expect(decided.status).toBe('approved');
    expect(decided.userDecisionJson).toEqual({ selectedOption: 'merge_squash', comment: 'LGTM' });
    const { domainEvents, proposals } = await import('../src/db/schema.js');
    const row = dbModule!.db.select().from(proposals).where(eq(proposals.id, created.id)).get();
    expect(row?.operation).toBe('approval.request');
    expect(row?.status).toBe('approved');
    const events = dbModule!.db.select().from(domainEvents).all();
    expect(events.some((e) => e.eventType === 'approval.approved' && e.aggregateId === created.id)).toBe(true);
  });

  it('marks only pending approvals for matching worker threads stale', async () => {
    const created = approvalService!.createPendingApproval({ /* workerThreadId 'rt_stale_thread' */ });
    const count = approvalService!.markApprovalsStaleByWorkerThreads(['rt_stale_thread']);
    expect(count).toBeGreaterThanOrEqual(1);
    expect(approvalService!.getApprovalById(created.id)?.status).toBe('stale');
  });
});
```

（测试中每个 `createPendingApproval` 用不同的 `idempotencyKey`，避免互相命中幂等；第二轮测试不得复用第一条已删除/已审批的 key。）

- [x] **Step 3: 运行测试**

```bash
npm --prefix apps/server run test
```
Expected: 所有测试通过；新测试 3 个通过。

---

### Task 6: 旧库副本、门禁、文档、提交

- [x] **Step 1: 旧库副本验证**：复制当前 DB，跑 0000→0002，确认 `__drizzle_migrations=3`、`approvals` 表不存在、`proposals` 有 `user_decision_json` 列；真实 `data/` 不改。
- [x] **Step 2: 回写 Phase1 README**：记录 1.2b 完成、测试计数、迁移文件名、提交信息、剩余 1.2c 工作。
- [x] **Step 3: 最终门禁**：`npm run verify` ALL GREEN；`git status` 干净。
- [x] **Step 4: 提交**：

```bash
git add -A
git commit -m "refactor(phase1): unify approvals into proposals"
```
