# Phase 1 Slice 1.3j：Orchestrator Control Plane 共享契约 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 为 Executor、Orchestrator start/tree/events/steer/cancel/reconcile/sweep 与 token verify 建立 shared 契约，让 9 个 orchestrator 路由经 Schema 校验；清除最后 1 处 `req.body as any`（guardrails baseline 1→0）。

**Architecture:** 新增 `contracts/orchestrator.ts`，复用 `AgentRunSchema`；复杂嵌套（snapshot/handle/routing）用 unknown 顶层校验，稳定字段严格校验。routes 使用 Schema.parse，SSE 分支保持原始流。

**Tech Stack:** Zod、Fastify、Vitest。

---

## File Structure

- Create: `packages/shared/src/contracts/orchestrator.ts`
- Modify: `packages/shared/src/index.ts`
- Modify: `apps/server/src/routes/api.ts`
- Modify: `scripts/guardrails.mjs`（api.ts baseline 1→0）
- Create: `apps/server/tests/phase1-orchestrator-contracts.test.ts`
- Update requirement README/索引/root/plan。

---

### Tasks

- [x] `orchestrator.ts`：ExecutorCapabilities/ExecutorDescriptor、CapabilityToken、StartOrchestratedRunInput、OrchestratorStartResult（dedup/new 两形态）、RunTree、RunEvent、Steer、Cancel、Reconcile、Sweep、TokenVerify 的响应 Schema。
- [x] routes：
  - GET `/orchestrator/executors`；
  - POST `/orchestrator/runs`（移除 `req.body as any`）；
  - GET `/orchestrator/runs/:runId`、`/events`（仅非 SSE 分支 parse）；
  - POST steer/cancel/reconcile、`/reconcile/sweep`、`/tokens/verify`。
- [x] 测试 `phase1-orchestrator-contracts.test.ts`：
  - GET executors；
  - 创建 registerOnly runtime run → GET orchestrator tree/events schema；
  - token verify（非法 token）响应 schema；
  - reconcile sweep 响应 schema；
  - cancel run 响应 schema；
  - 非法 start / steer 输入返回 400 ValidationError。
- [x] guardrails 0/0；`npm run verify` ALL GREEN。
- [x] 文档回写与提交：

```bash
git add -A
git commit -m "refactor(phase1): add orchestrator contracts"
```
