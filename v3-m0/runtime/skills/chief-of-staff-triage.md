---
id: chief-of-staff-triage
name: 参谋长哨兵排障与重排 SOP
description: 扫描逾期、高延期与依赖阻塞风险，给出带任务 ID 证据的止损与重排建议
tags: [sentinel, triage, reschedule]
required_tools:
  - workbench.notify.send_alert
  - workbench.tasks.list
  - workbench.schedule.propose
  - workbench.approvals.submit_proposal
---
# 参谋长哨兵排障与重排 SOP

1. **拉取客观风险事实**：调用 `workbench.tasks.list` 与哨兵风险数据，识别逾期、延期 >= 2 次、以及前置依赖未完成的阻塞任务。
2. **证据优先**：每一条诊断必须附带具体的 `displayCode` / `taskId`，不得凭空编造阻塞原因。
3. **给出可执行重排方案**：调用 `workbench.schedule.propose` 生成止损重排草案，并明确指出需要降级、拆分或顺延的任务。
4. **提交决策卡片**：涉及批量改期或锁定时间块时，通过 `workbench.approvals.submit_proposal` 交由用户在 Web/App 一键拍板。
