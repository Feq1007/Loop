# Phase 1 Slice 1.3e：Memory 与 Review 共享契约 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 把 Memory 与确定性 Review 域的请求/响应定义收敛到 `packages/shared`，让 `/api/v1/memories`、`/memories/candidates`、`/memories/:id/confirm`、`/memories/:id/correct`、`DELETE /memories/:id`、`/review/metrics`、`/review/generate` 经共享 Schema 校验；移除 memory candidates 的 `req.body as any`（baseline 11→10）。

**Architecture:** 新增 `contracts/memory.ts`（Memory/Candidate/Confirm/Correct/Delete 与响应）与 `contracts/review.ts`（ActionReviewMetricsSchema、Generate 输入/响应）；routes 使用 Schema.parse；测试通过 HTTP 验证写入、读取与校验。

**Tech Stack:** Zod、Fastify、Vitest、Drizzle。

---

## File Structure

- Create: `packages/shared/src/contracts/memory.ts`
- Create: `packages/shared/src/contracts/review.ts`
- Modify: `packages/shared/src/index.ts`
- Modify: `apps/server/src/routes/api.ts`
- Modify: `scripts/guardrails.mjs`（api.ts baseline 11→10）
- Create: `apps/server/tests/phase1-memory-review-contracts.test.ts`
- Update requirements docs/plan。

---

### Tasks

- [x] 新增 shared memory/review contract 与导出。
- [x] 更新 memory routes：
  - GET `/memories` → MemoryListResponseSchema；
  - POST `/memories/candidates` → ProposeCandidateMemoryInputSchema + response（移除 `req.body as any`）；
  - POST `/memories/:id/confirm` → ConfirmMemoryInputSchema + memory response；
  - POST `/memories/:id/correct` → CorrectMemoryInputSchema + memory response；
  - DELETE `/memories/:id` → DeleteMemoryResponseSchema。
- [x] 更新 review routes：
  - GET `/review/metrics` → ReviewMetricsResponseSchema；
  - POST `/review/generate` → GenerateReviewInputSchema + ReviewGenerateResponseSchema。
- [x] 新测试 `phase1-memory-review-contracts.test.ts`：
  - candidate → confirm → list 返回共享 Schema；
  - 确认非法 candidate 返回 400；
  - 创建并闭环任务后 `/review/generate` 与 `/review/metrics` 响应符合 Schema；
  - 确认重复 generate 的 proposedMemory deduplicated 为 true（去重）。
- [x] 运行测试与 guardrails，baseline 实际 10/10。
- [x] `npm run verify` ALL GREEN；更新 README/索引/root；提交：

```bash
git add -A
git commit -m "refactor(phase1): add memory and review contracts"
```
