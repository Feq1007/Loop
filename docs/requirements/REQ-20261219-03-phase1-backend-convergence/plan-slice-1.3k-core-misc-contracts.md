# Phase 1 Slice 1.3k：Task 读接口、依赖、Approval 与系统接口契约 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 为 Task 列表/详情、TaskDependency、Approval 旧门面、auth/health/internal worker-event 建立 shared 契约并接入路由校验；不改业务逻辑。

**Architecture:** 扩展 `contracts/tasks.ts`（TaskDetail/依赖输入输出）；新增 `contracts/approvals.ts`、`contracts/system.ts`（health、workspace auth、worker event）。routes 使用 Schema.parse；GET 列表/健康检查保持只读。

**Tech Stack:** Zod、Fastify、Vitest。

---

## File Structure

- Modify: `packages/shared/src/contracts/tasks.ts`
- Create: `packages/shared/src/contracts/approvals.ts`
- Create: `packages/shared/src/contracts/system.ts`
- Modify: `packages/shared/src/index.ts`
- Modify: `apps/server/src/routes/api.ts`
- Create: `apps/server/tests/phase1-core-misc-contracts.test.ts`
- Update requirement README/索引/root/plan。

---

### Tasks

- [x] tasks.ts：
  - `TaskDependencySchema`、`AddTaskDependencyInputSchema`；
  - `AcceptanceCriterionWithEvidenceSchema`；
  - `TaskDetailSchema`（task/criteria/artifacts/studioState/devSandboxState/jobs）与列表/详情/依赖响应。
- [x] approvals.ts：`ApprovalSchema`、列表/决策输入与响应。
- [x] system.ts：HealthResponse、WorkspaceUser、Auth users/me/login/logout 响应、WorkerEventInput/Response。
- [x] routes：
  - GET `/tasks`、GET `/tasks/:id`；
  - GET `/dependencies`、POST `/tasks/:id/dependencies`；
  - GET `/approvals`、POST `/approvals/:id/decide`；
  - GET `/health`、GET/POST `/auth/*`、POST `/internal/worker-event`。
- [x] 测试 `phase1-core-misc-contracts.test.ts`：
  - task list/detail/dependency 响应经 Schema；
  - approval list/decide（通过 approval-service 创建临时审批）响应经 Schema；
  - health/auth users/me/logout 与 worker-event（X-Internal-Secret）响应经 Schema；
  - 不触碰真实 `data/workspace`（仅 GET 或避免 login）。
- [x] `npm run verify` ALL GREEN；若发现校验不匹配，修正真实响应或 Schema，不放宽断言。
- [x] 文档回写与提交：

```bash
git add -A
git commit -m "refactor(phase1): add task read and system contracts"
```
