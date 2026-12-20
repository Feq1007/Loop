# REQ-20261221-05 时间安排缺陷修复与日/周/月/年多视图

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261221-05 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `apps/server`（确定性排期服务）、`apps/web`（时间安排页面与样式、单元测试） |
| 提出日期 | 2026-12-21 |
| 来源 | 用户 `/goal` 指令：时间安排有 bug、没法安排，且不支持切换月/年视图 |

### 1. 需求背景

用户在实际使用「03 时间安排」时遇到两大问题：
1. 排期链路存在多处缺陷，导致部分任务无法被排期、自动排期可能与已锁定块重叠、删回待排期后任务消失、已确认排期记忆不生效，且页面缺少手动排期入口。
2. 仅支持周视图，无法按日/月/年维度查看日程负荷或钻取安排。

### 2. 场景

- **典型场景**：
  - 点击待排期任务的「+ 排期」或点击空白时间格，打开「安排日程」弹窗写入真实日历分配。
  - 点击待排期卡片选中后，在日/周视图中显示脉冲推荐空槽（`.cal-slot`），一键落盘且 0 冲突。
  - 通过顶部 `SegmentedControl` 在 **日 / 周 / 月 / 年** 之间切换，月视图支持点击日期钻取日视图、年视图支持热力点阵总览并点击进入月视图。
  - 点击「无冲突排期」生成提案，在日/周视图以半透明虚线块预览，再确认提交并回写 `tasks.plannedStartAt`。
- **边界场景**：
  - 历史排期窗口（如 `phase1-timezone-date.test.ts` 的 `2026-12-19`）保持晚间 `19:00` 首选时段，不被误裁切到当前日期。
  - 当前周窗口自动跳过已过去日期与当天已过去时刻。
  - 月视图 `buildMonthGridDays` 严格按排他边界 `endOfLocalWeek` 生成 7 的倍数单元格（周一至周日）。
- **失败场景**：
  - 结束时间早于开始时间、未选择任务时表单显式报错并阻断提交。
  - 与既有日程重叠时实时提示冲突条数并提供一键替代空闲时段。

### 3. 约束

- 严禁硬编码颜色（全部使用 `tokens.css` 变量）与未登记 `@keyframes`。
- 严禁使用原生 `<select>` 或原生 date/time 输入框（统一使用 `TimeField` / `SegmentedControl`）。
- 兼容现有 `phase1-timezone-date.test.ts` 与 `phase3-handoff-and-schedule-edit.test.ts` 合约。
- 不修改 `data/workbench.db`、`vault_sandbox/`。

### 4. 方案

1. **后端排期修复（`apps/server/src/domain/scheduler-service.ts`）**：
   - 未显式传 `taskIds` 时纳入 `inbox`/`todo`/`doing`，并排除 `[windowStart, windowEnd]` 内已有排期任务。
   - 修正优先级排序为 `b.priority - a.priority`，与前端 `ExecutePage` / `TodayPage` / `SchedulePage` 一致。
   - 解析 `memories` 中 `confirmationStatus = 'user_confirmed'` 的排期约束（如「不早于 HH:00」「晚上只排 N 件」「避免晚上」）。
   - 仅当当前时间落入排期窗口时将最早排期日裁切至今天。
   - 以真实空闲区间扫描替代硬编码 `19:00 + usedM`（首选 `19:00`，冲突则在 `[09:00, 22:30]` 搜索零重叠时段）。
   - `commitPlanVersion` 同步写入 `tasks.plannedStartAt`；`deleteScheduleAllocation` 在无剩余分配时清空 `tasks.plannedStartAt`。
2. **前端交互与多视图（`apps/web/src/pages/SchedulePage.tsx`、`apps/web/src/pages/hub-extra.css`）**：
   - 修复排期约束过滤同时兼容 `user_confirmed` / `confirmed`。
   - 新增「安排日程」创建弹窗、待排期卡片点击选中 + `.cal-slot` 一键放置、卡片 `+ 排期` 按钮、空白时段点击创建。
   - 新增日/周/月/年四视图 `SegmentedControl` 与动态导航栏（上一天/周/月/年、今天/本周/本月/今年、下一天/周/月/年）。
   - 增加 `.cal-now-line`、提案虚线幽灵块、编辑弹窗「查看原任务 ↗」及冲突替代空闲时段按钮。

### 5. 测试用例

| 用例 | 类型 | 输入/步骤 | 预期结果 | 证据与结果 |
|---|---|---|---|---|
| 含 `inbox` / 排除已排期 / 避开锁定块 / 同步 `plannedStartAt` / 年窗口查询 | 自动化（Vitest 隔离库） | `apps/server/tests/phase3-schedule-fixes.test.ts` | `inbox` 被排期、已锁定任务不重复、与 `19:00–20:00` 零重叠、提交回写/删除清空 `plannedStartAt`、年查询返回该分配 | `npm run verify` 通过（39/110） |
| 优先级排序（P5 先于 P1） | 自动化（Vitest 隔离库） | 同文件第 2 用例 | 高优先级任务开始时间早于低优先级任务 | `npm run verify` 通过 |
| 历史窗口 `19:00` 兼容回归 | 自动化（Vitest 隔离库） | `apps/server/tests/phase1-timezone-date.test.ts` | 仍返回 `2026-12-19T11:00:00.000Z` | `npm run verify` 通过 |
| 月网格周一至周日对齐、12 月份元数据、空闲时段避开占用 | 自动化（Vitest） | `apps/web/tests/schedule-views.test.ts` | `cells.length % 7 === 0`、12 个月准确、推荐不含 `19:00` | `npm run verify` 通过（17/63） |

### 6. 验收标准

- [x] 手动排期链路完整可用（创建弹窗、`.cal-slot`、空白格点击、编辑与移回待排期）。
- [x] 自动排期覆盖 `inbox`/`todo`/`doing`、避免与锁定块重叠、尊重 `user_confirmed` 约束并正确同步 `plannedStartAt`。
- [x] 支持日/周/月/年四视图切换及真实数据聚合展示。
- [x] 根目录 `npm run verify` 全绿。

### 7. 实施记录与验证

- **改动文件**：
  - `apps/server/src/domain/scheduler-service.ts`
  - `apps/server/tests/phase3-schedule-fixes.test.ts`
  - `apps/web/src/pages/SchedulePage.tsx`
  - `apps/web/src/pages/hub-extra.css`
  - `apps/web/tests/schedule-views.test.ts`
- **修复过程**：首轮 `npm run verify` 捕获 `SchedulePage.tsx` 传入不存在的 `energyCost` 参数（已移除）；次轮捕获 `buildMonthGridDays` 因 `endOfLocalWeek` 为排他边界导致 `36` 格（改为 `cursor < gridEnd` 后严格 `35` 格）。
- **最终门禁**：`npm run verify` 退出码 `0`（`ALL GREEN`）：
  - `guardrails`: OK
  - `apps/web`: build OK，17 test files / 63 tests passed
  - `apps/server`: tsc OK，39 test files / 110 tests passed
  - `apps/ai-worker`: compileall OK，36 tests OK

### 8. 风险与未决

- 自然语言排期记忆规则当前覆盖「不早于 HH:00」「晚上只排 N 件」「避免晚上」三类常见表达；更复杂规则可在后续多模型意图切片扩展。
- 拖拽移动日程块（Drag-and-Drop）暂未在本切片引入，当前通过点击编辑弹窗与空白时段点击完成调整。
