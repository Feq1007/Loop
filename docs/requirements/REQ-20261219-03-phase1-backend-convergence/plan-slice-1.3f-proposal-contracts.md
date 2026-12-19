# Phase 1 Slice 1.3f：Proposal 共享契约与审批响应闭环 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 把 Proposal/ExecutionRecord 与 Proposal 创建/列表/详情/批准/拒绝响应收敛到 `packages/shared`，让 `/api/v1/proposals*` 全部经共享 Schema 校验；补齐共享 `PROPOSAL_OPERATIONS`/`PROPOSAL_RISK_LEVELS` 词表，移除 `POST /proposals` 的 `req.body as any`（guardrails baseline 10→9）。

**Architecture:** `enums.ts` 增加 proposal operation/risk 词表；`contracts/proposals.ts` 定义 ProposalSchema、ExecutionRecordSchema、输入与五组响应 Schema。routes 使用 `.parse`；测试通过真实 create→detail→approve/reject 验证 Domain Command Gateway 执行与状态。

**Tech Stack:** Zod、Fastify、Vitest、Drizzle。

---

## File Structure

- Modify: `packages/shared/src/enums.ts` — `PROPOSAL_OPERATIONS`/`PROPOSAL_RISK_LEVELS`。
- Create: `packages/shared/src/contracts/proposals.ts`
- Modify: `packages/shared/src/index.ts`
- Modify: `apps/server/src/routes/api.ts`
- Modify: `scripts/guardrails.mjs`（api.ts baseline 10→9）
- Create: `apps/server/tests/phase1-proposal-contracts.test.ts`
- Update requirements README/索引/root/plan。

---

### Tasks

- [x] 共享词表：`PROPOSAL_OPERATIONS`（goal.create/task.create/task.create_batch/task.update_fields/idea.crystallize/task.promote/memory.confirm/mcp_tool_call/approval.request）与 `PROPOSAL_RISK_LEVELS`（R0..R3）。
- [x] 新增 `contracts/proposals.ts`：
  - `ProposalSchema`（22 字段）、`ExecutionRecordSchema`；
  - `CreateProposalInputSchema`、`ProposalDecisionInputSchema`（decisionNote?）；
  - `ProposalMutationResponseSchema`（proposal+deduplicated）、`ProposalListResponseSchema`、`ProposalDetailResponseSchema`、`ProposalApproveResponseSchema`、`ProposalRejectResponseSchema`。
- [x] routes：
  - GET `/proposals` → list schema；GET `/proposals/:id` → detail schema；
  - POST `/proposals` → input + mutation schema（移除 `req.body as any`）；
  - POST `/proposals/:id/approve` / reject → decision input（默认备注保留）+ 对应 response schema。
- [x] 测试 `phase1-proposal-contracts.test.ts`：
  - 创建 task.create proposal → pending_approval，响应通过 schema；
  - GET list/detail schema；
  - approve 后 proposal 为 executed，task 实际创建，响应通过 approve schema；
  - reject 另一 proposal → rejected，响应通过 reject schema；
  - 非法创建输入 → 400 ValidationError。
- [x] guardrails 实际 9/9，baseline 10→9；`npm run verify` ALL GREEN。
- [x] 文档回写与提交：

```bash
git add -A
git commit -m "refactor(phase1): add proposal contracts"
```

剩余：Slice 1.3g（session/parse-job 契约、UTC/IANA 日期与 explore 核心路由）、Slice 1.4c、Slice 1.5。
