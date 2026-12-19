# Phase 1 Slice 1.2e：删除 goal_stages / milestones / plans / plan_versions（按总计划收敛核心表） Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 严格按 `docs/refactor/refactoring_master_plan.md` Phase 1 的表收敛目标，删除 4 张候选核心表，使核心业务表回到 18 张（总表 35→31），同时保持现有 Goal/Schedule API 行为与验证。

**Architecture:**
- Goal stages/milestones 迁移为 `goals.meta_json.stages`（含稳定 stage/milestone ID），`goal_tasks.stage_id` 保留为普通文本列，移除对 goal_stages 的外键。
- Plan versions 迁入唯一的 `proposals` 表（内部 operation `schedule.plan`），`schedule_allocations.plan_version_id` 保留为普通文本列并移除外键；`/plans/versions` 仍读取并映射为原响应形状。
- `proposals` 列表/详情过滤内部 `schedule.plan`，不向治理 API 泄漏计划版本；审批路径禁止内部计划版本。
- 写正式 Drizzle 迁移：先回填 JSON/Proposal，再重建 goal_tasks/schedule_allocations 移除 FK，最后 drop 4 表。

**Tech Stack:** Drizzle schema、SQLite JSON1、Drizzle Kit migration、Vitest。

---

## File Structure

- Modify: `apps/server/src/db/schema.ts`
- Modify: `apps/server/src/domain/goal-service.ts`
- Modify: `apps/server/src/domain/scheduler-service.ts`
- Modify: `apps/server/src/ai-control/proposals/proposal-service.ts`（过滤/禁止内部计划版本）
- Generate/Modify: `apps/server/drizzle/0005_*.sql` + `meta/_journal.json`
- Modify: `apps/server/tests/phase1-migrations.test.ts`
- Create/Modify tests: `apps/server/tests/phase1-goal-schedule-contracts.test.ts`（如行为保持，则仅补充兼容断言）
- Modify: `docs/requirements/.../schema-inventory.md`、`README.md`
- Update shared/inventory docs as needed。

---

### Tasks

- [x] Schema：删除 `goalStages`、`milestones`、`plans`、`planVersions`；`goalTasks.stageId`、`scheduleAllocations.planVersionId` 去外键。
- [x] Goal service：读写 `goals.metaJson.stages`；创建时生成稳定 ID；详情按 sortOrder 输出；保留任务 stageId 存储。
- [x] Schedule service：
  - propose 写 `proposals`（operation=`schedule.plan`, status=draft, baseVersion=versionNo）；
  - commit 从 proposals 读取草案并原子确认 + 写 allocations；
  - listPlanVersions 映射 `proposals` 行为 `PlanVersionSchema`；
  - 不再读写 plans/plan_versions。
- [x] Proposal service：listProposals/getProposalDetail/approve 过滤或拒绝 `schedule.plan`。
- [x] Migration 0005：
  - 回填 goals.meta_json.stages（JSON1）；
  - 回填 plan_versions → proposals（schedule.plan）；
  - 重建 goal_tasks / schedule_allocations 去 FK；
  - drop milestones、goal_stages、plan_versions、plans；
  - 迁移测试：旧数据（goal stage + milestone + plan version）迁移后仍可查询；
- [x] 测试：
  - `phase1-migrations.test.ts` 增加表不存在/JSON 回填/计划转换断言；
  - goal/schedule API 现有契约测试继续通过；
  - 可加 `phase1-1.2e-convergence.test.ts`（迁移兼容 + proposal 不泄漏）。
- [x] `npm run verify` ALL GREEN；表计数 35→31（核心 22→18）。
- [x] 文档回写与提交：`refactor(phase1): remove schedule and goal stage tables`。
