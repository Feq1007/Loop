# 复盘周期与工时事实
## 0 元信息
REQ-20261221-09 · 已完成 · P0 · 2026-12-21 · 用户评审收口 · review-facts
## 1 需求背景
复盘周期与工时事实影响主流程可信度。
## 2 场景
本地周一零点跨周记录应分摊，旧任务改备注不计本期，未计时任务不填估时。
## 3 约束
隔离库与 Vault，保持现有安全断言，不推送。
## 4 方案
共享契约区分计划、预计、实际与缺失；闭环看 completedAt，图表与汇总共用区间，热力图按本地日拆分。
## 5 测试用例
自动化运行 `npm run verify`。本地周一零点跨周记录应分摊，旧任务改备注不计本期，未计时任务不填估时。
## 6 验收标准
上述输入符合预期且全量门禁通过。
## 7 实施记录与验证
refactor/v3.5-unified

phase3-goals-review-alignment.test.ts 3/3；跨周各 30 分钟，缺失偏差 null。只统计 time_entries，未迁移历史任务字段。根目录 npm run verify 全绿（Tests  63 passed，Tests  114 passed，Ran 36 tests）。提交号由 git log -1 --format=%h --grep=REQ-20261221-09 查询。
## 8 风险与未决
仅覆盖本切片，浏览器全链路另验。
