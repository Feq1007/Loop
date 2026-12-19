# Phase 1 Slice 1.3i：Runtime Runs、Overview 与 Internal 回调契约 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 为 AgentRun/Step/RunControl/RuntimeOverview 与 runtime runs/internal 回调建立 shared 契约，让 `/runtime/overview`、`/runtime/runs*`、`/internal/runtime/runs/*` 共约 12 个端点经 Schema 校验；移除 internal steps/status 的 `req.body as any`（guardrails baseline 3→1）。

**Architecture:** 新增 `contracts/runs.ts`，定义 AgentRun、AgentRunStep、Detail、Control、Overview 与输入 Schema；routes 使用 Schema.parse。内部回调继续由 onRequest internal-secret 鉴权。

**Tech Stack:** Zod、Fastify、Vitest、Drizzle。

---

## File Structure

- Create: `packages/shared/src/contracts/runs.ts`
- Modify: `packages/shared/src/index.ts`
- Modify: `apps/server/src/routes/api.ts`
- Modify: `scripts/guardrails.mjs`（api.ts baseline 3→1）
- Create: `apps/server/tests/phase1-runtime-run-contracts.test.ts`
- Update requirement README/索引/root/plan。

---

### Tasks

- [x] `runs.ts`：
  - `AgentRunSchema`（agent_runs 全字段，nullable JSON 字段准确）、`AgentRunStepSchema`；
  - `AgentRunDetailSchema`（run/steps/childRuns）、`RuntimeRunControlSchema`；
  - `RuntimeOverviewSchema`（skills/agents/teams/tools/recentRuns）；
  - 输入：`StartAgentRunInputSchema`、`InterruptRunInputSchema`、`ResumeRunInputSchema`、`RecordRunStepInputSchema`、`UpdateRunStatusInputSchema`；
  - 响应：run/list/detail/step/control/overview。
- [x] routes：
  - GET `/runtime/overview`；
  - GET/POST `/runtime/runs`、GET `/runtime/runs/:id`、POST `/runtime/runs/:id/interrupt`、POST `/runtime/runs/:id/resume`；
  - POST `/internal/runtime/runs/:id/steps`、POST `/internal/runtime/runs/:id/status`（均移除 `req.body as any`）、GET `/internal/runtime/runs/:id/control`。
- [x] 测试 `phase1-runtime-run-contracts.test.ts`：
  - POST registerOnly run → schema；GET 列表/详情；GET overview；
  - internal step（带 X-Internal-Secret）→ step schema + stepCount 增长；
  - internal status completed → run schema + finishedAt；
  - internal control → control schema；
  - 非法 start/interrupt 输入 → 400 ValidationError。
- [x] guardrails 实际 1/1，baseline 3→1；`npm run verify` ALL GREEN。
- [x] 文档回写与提交：

```bash
git add -A
git commit -m "refactor(phase1): add runtime run contracts"
```
