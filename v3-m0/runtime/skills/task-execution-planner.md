---
id: task-execution-planner
name: 任务拆解与确定性排期 SOP
description: 结合用户已确认偏好记忆，将模糊任务拆解为可执行待办、验收标准，并调用确定性排期引擎产出排期方案
tags: [planning, schedule, todos, criteria]
required_tools:
  - workbench.memory.search
  - workbench.tasks.update_fields
  - workbench.schedule.propose
  - workbench.approvals.submit_proposal
---
# 任务拆解与确定性排期 SOP

1. **先读上下文与记忆**：检查当前任务的 `goalNote`、现有 `todos`、关联目标，并检索相关已确认记忆（`workbench.memory.search`），尊重用户的精力偏好与工作节奏。
2. **可执行拆解**：将任务拆解为 3~7 个颗粒度在 30~90 分钟的清晰 `todos`，估算合理工时（`estimatedMinutes`）与精力消耗（`energyCost` 1~5），通过 `workbench.tasks.update_fields` 回写任务。
3. **零幻觉确定性排期**：严禁心算时间块！必须调用 `workbench.schedule.propose` 计算无冲突时间块与精力预算方案。
4. **R2 人类拍板**：若需正式锁定排期，通过 `workbench.approvals.submit_proposal` 提交 R2 审批卡片等待用户确认，不越权直接覆盖已锁定日程。
