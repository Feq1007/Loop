# REQ-20261221-06 「02 目标规划」与「05 复盘评估」对齐 Loop Demo

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261221-06 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `packages/shared`、`apps/server`、`apps/web` |
| 提出日期 | 2026-12-21 |
| 来源 | 用户 `/goal` 指令：目标规划与复盘评估页均需与最新 Loop Demo 保持一致且 100% 使用真实数据 |

### 1. 需求背景

对标 `D:\1.AINative\projects\WorkPlatformDesign\Loop` 后，发现两个核心 Hub 页面存在明显结构与交互落差：
- **02 目标规划**：顶部切换卡片误用 124px `.big-ring` 撑爆高度；时间轴缺少 9 列月份表头、日期定位条与今日线；分栏左侧仅首个里程碑可点、无法直接新建行动或提交闭环证据；缺少阶段编辑能力；「回 01 继续讨论优化」总是新建空会话。
- **05 复盘评估**：热点图星期列多出一行空白、月份标签每周重复；计划 vs 实际退化为 2 根内联柱状图；目标进展缺少应达进度刻度 `.gb-exp`；偏差分析与调整建议夹带开发术语；复盘纪要未用 `MarkdownView` 渲染，确认记忆按钮无即时状态反馈。

### 2. 场景

- **目标规划**：
  - 顶部紧凑圆环目标切换栏（支持鼠标拖拽横向滚动、`+ 新建目标`、`+ 从 01 探索立项`）。
  - 规划体检显示健康态（绿色 `.ok`）或缺失验收标准/逾期/缺阶段/缺行动告警，并提供「一键补全验收标准」。
  - 新建/编辑目标弹窗支持维护阶段、目标日期与里程碑（保留既有 ID 不丢失行动关联）。
  - 主从分栏全部里程碑可点击切换；行动行支持真实勾选（`check` 直通闭环、`file`/`link`/`note` 打开 `ClosureProofDialog`）、重开、推入排期与去执行；支持直接新增行动或关联已有任务。
  - 时间轴渲染 8 个月表头、按日期定位的阶段条与今日竖线，点击阶段条跳回分栏。
  - 完整保留「目标资料」区域（源码包、附件、解析结果自动汇聚）。
- **复盘评估**：
  - 16 周热点图严格 7 行星期标签、仅在月初显示月份、带错峰显影动画。
  - 计划 vs 实际分组柱状图（7 天 / 4 周 / 3 个月自动分桶），完全来自真实 `schedule_allocations` 与 `time_entries`。
  - 目标进展显示「实际 / 应达」及 `.gb-exp` 目标刻度针。
  - 3 列均衡偏差分析卡片与可采纳的「调整建议」（采纳写入待确认记忆或直达对应工作台）。
  - 复盘纪要使用 `MarkdownView` 安全渲染，确认候选记忆后即时切换为「已确认 ✓」。

### 3. 约束

- 100% 真实数据库聚合，严禁 Mock 或伪造数值。
- 严格遵循 `packages/shared` `.strict()` 契约，不破坏现有 Phase 1–3 单测。
- 仅使用 `tokens.css` 变量与既有动效图谱 `@keyframes`。
- 不修改 `data/workbench.db`、`vault_sandbox/`。

### 4. 方案

1. **共享契约**：
   - `packages/shared/src/contracts/goals.ts`：`GoalDetailSchema` 增加 `sourceSessionId`；`UpdateGoalInputSchema` 支持 `stages`（支持可选 `id` 保留既有阶段/里程碑 ID）。
   - `packages/shared/src/contracts/review.ts`：`ReviewGoalProgressSchema` 增加 `expectedProgressPct`；`ReviewMetricsSchema` 增加 `planVsActualSeries` 与 `suggestions`。
2. **后端服务**：
   - `apps/server/src/domain/goal-service.ts`、`apps/server/src/routes/goals-schedule.ts`：解析 `sourceSessionId` 并支持更新 `stages`。
   - `apps/server/src/domain/review-service.ts`：严格同时校验 `startDate` 与 `endDate` 上下界；聚合 `schedule_allocations` 与 `time_entries` 生成真实 `planVsActualSeries`；按目标起止日计算 `expectedProgressPct`；基于真实指标生成可操作 `suggestions`。
3. **前端页面**：
   - `apps/web/src/pages/GoalsPage.tsx`、`apps/web/src/pages/hub-extra.css`
   - `apps/web/src/pages/ReviewPage.tsx`

### 5. 测试用例

| 用例 | 类型 | 输入/步骤 | 预期结果 | 证据与结果 |
|---|---|---|---|---|
| 阶段更新保留 ID & 解析 `sourceSessionId` | 自动化（Vitest 隔离库） | `apps/server/tests/phase3-goals-review-alignment.test.ts` | 原阶段/里程碑 ID 不变、新增阶段二落库、`sourceSessionId` 返回绑定会话 | `npm run verify` 通过（40/112） |
| 复盘窗口 `endDate` 截断、`planVsActualSeries`、`expectedProgressPct`、`suggestions` | 自动化（Vitest 隔离库） | 同文件第 2 用例 | 历史窗口返回 `0` 任务、7 天窗口返回 7 个每日桶、目标应达率在 `0..100`、建议非空 | `npm run verify` 通过（40/112） |
| 前端构建与一致性门禁 | 自动化（`npm run verify`） | `tsc --noEmit && vite build` + Vitest + guardrails | 零类型错误、零未登记色值/动画、全绿 | `npm run verify` 通过（17/63） |

### 6. 验收标准

- [x] 「02 目标规划」卡片圆环、拖拽滚动、阶段编辑、交互式闭环勾选、时间轴与目标资料全部对齐 Demo 且使用真实数据。
- [x] 「05 复盘评估」热点图、分组柱状图、应达进度针、偏差分析、可采纳建议与 Markdown 纪要全部对齐 Demo。
- [x] 根目录 `npm run verify` 退出码 `0`（`ALL GREEN`）。

### 7. 实施记录与验证

- **改动文件**：
  - `packages/shared/src/contracts/goals.ts`
  - `packages/shared/src/contracts/review.ts`
  - `apps/server/src/domain/goal-service.ts`
  - `apps/server/src/routes/goals-schedule.ts`
  - `apps/server/src/domain/review-service.ts`
  - `apps/server/tests/phase3-goals-review-alignment.test.ts`
  - `apps/web/src/pages/GoalsPage.tsx`
  - `apps/web/src/pages/ReviewPage.tsx`
  - `apps/web/src/pages/hub-extra.css`
- **修复过程**：首轮 `npm run verify` 捕获 `GoalsPage.tsx` 使用了旧 `completeTaskClosure` 签名与多余 `status` 字段、`ReviewPage.tsx` 导航参数 `'plan'` 应为 `'goals'`，改为复用 `api.submitClosureProof` 与 `'goals'` 后一次性全绿。
- **最终门禁**：`npm run verify` 退出码 `0`（`ALL GREEN`）：
  - `guardrails`: OK
  - `apps/web`: build OK，17 test files / 63 tests passed
  - `apps/server`: tsc OK，40 test files / 112 tests passed
  - `apps/ai-worker`: compileall OK，36 tests OK

### 8. 风险与未决

- 复盘中的 `suggestions` 当前基于确定性规则生成，后续可在多模型切片中按需叠加可选 LLM 总结。
- 阶段内单个里程碑与任务目前通过 `stageId` 关联；若后续需要里程碑级任务筛选，可在 `goal_tasks` 增加可选 `milestone_id`。
