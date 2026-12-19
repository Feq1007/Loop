# Phase 1 Slice 1.3d：Goal 与 Schedule 共享契约 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 把 Goal 与确定性排期域的请求/响应定义收敛到 `packages/shared`，让 `/api/v1/goals`、`/goals/:id`、`/goals/:id/tasks`、`/schedule/propose`、`/schedule/commit`、`/calendar/window`、`/plans/versions` 使用共享 Schema 校验；同时把 goal route 的 `req.body as any` 清零（baseline 12→11）。

**Architecture:** 新增 `contracts/goals.ts`（Goal/Stage/Milestone/LinkedTask/GoalDetail/GoalList 与输入输出）、`contracts/schedule.ts`（ProposedSlot/Conflict/Unscheduled/ScheduleProposal/PlanVersion/ScheduleAllocation 与输入输出）；routes 改用 Schema.parse，测试用真实 service/数据库验证。

**Tech Stack:** Zod、Fastify、Vitest。

---

## File Structure

- Create: `packages/shared/src/contracts/goals.ts`
- Create: `packages/shared/src/contracts/schedule.ts`
- Modify: `packages/shared/src/index.ts`
- Modify: `apps/server/src/routes/api.ts`
- Modify: `scripts/guardrails.mjs`（api.ts baseline 12→11）
- Create: `apps/server/tests/phase1-goal-schedule-contracts.test.ts`
- Update requirements README/index/root README/plan。

---

### Tasks

- [x] 新增 shared goals/schedule contract 与导出。
- [x] 更新 goal 与 schedule 路由：
  - GET goals（list schema）、GET goals/:id（detail schema）、POST goals（input+detail schema）、POST goals/:id/tasks（input+link schema）；
  - POST schedule/propose（input+proposal schema）、POST schedule/commit（input+commit schema）、GET calendar/window（allocation list schema）、GET plans/versions（plan version list schema）。
- [x] 新测试 `phase1-goal-schedule-contracts.test.ts` 2 个用例：goal 创建/列表/关联任务详情；schedule propose/commit/calendar/versions 与非法输入 400。
- [x] `api.ts` 的 `req.body as any` 实际 11，guardrails baseline 收紧到 11。
- [x] `npm run verify` ALL GREEN；文档回写与提交。

剩余：Slice 1.3e（review/memory/session 等其余共享契约、UTC/IANA 日期修复、explore/review 核心路由）、Slice 1.4c、Slice 1.5。
