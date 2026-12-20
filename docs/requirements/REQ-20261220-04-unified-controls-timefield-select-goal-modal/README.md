# REQ-20261220-04 设计系统统一控件（TimeField + SelectMenu）与全站表单/弹窗一致化

### 0. 元信息
| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261220-04 |
| 状态 | 已完成（自动化门禁 + 隔离浏览器 E2E 全绿） |
| 优先级 | P0 |
| 涉及模块 | `apps/web/src/design-system/`、`apps/web/src/pages/`、`apps/web/src/app/AppShell.tsx`、`apps/web/src/components/ExternalAgentHandoffDialog.tsx` |
| 提出日期 | 2026-12-20 |
| 来源 | 用户 UI 风格一致性排查反馈（对齐 `WorkPlatformDesign/_compare/new-demo/新工作台demo/demo`） |

### 1. 需求背景
虽然主体外壳与多数页面已遵循动效图谱，但仍存在多处割裂的原生控件与临时样式：
- 动效图谱 #31（时间胶囊）与日程编辑、目标规划等处仍使用浏览器原生 `<input type="date">` / `<input type="time">`，与 demo 的 `TimeField` 选择面板风格割裂；
- 全站 4 个页面仍残留原生 `<select className="exec-sel">` / 裸 `<select>`，直角边框、弹出动画僵硬且易被容器裁切；
- 目标规划（`GoalsPage`）的新建目标与编辑目标使用内联 `.explore-archive-form`，由于 `.explore` 作用域外无效导致文本框排版杂乱；
- `ExplorePage` 归档表单的输入框未统一使用 `.loop-input` / `.loop-textarea`，`ExternalAgentHandoffDialog` 备注文本框误用 `.loop-input`。

### 2. 场景
- **典型场景**：在动效图谱 #31、目标规划新建/编辑弹窗、日程编辑弹窗中使用统一的 `TimeField`（跨年日历、两步小时→分钟时钟、预设+自定义时长、错峰选项列表）；在执行跟踪、记忆沉淀、目标关联与探索归档中使用圆角 Portal `SelectMenu`。
- **边界场景**：在 `Dialog` 或 `QuickCaptureDialog` 内打开 `SelectMenu` 或 `TimeField` 时，浮层位于外层弹窗之上，且按 `Escape` 只关闭最上层选择器，不误关外层弹窗；`Tab` 焦点陷阱不抢夺上层浮层焦点。
- **失败场景**：无合法日期/时间字符串时，`parseDateKey` / `parseHourMinute` 返回 `null`，不抛出运行时异常。

### 3. 约束
- 零新增未注册 `@keyframes`：全部复用 `hub-time-fields.css` 与 `hub-components.css` 已有动效，确保 `motion-catalog.test.ts` 通过；
- 零硬编码色值：仅使用 CSS 变量与 `color-mix()`；
- 不修改 `scripts/guardrails.mjs` 白名单；
- 不改动后端 API 或数据库。

### 4. 方案
1. **层级与嵌套 Esc/Tab 治理**：
   - `.qc-layer` z-index → `var(--z-dialog)`（9000）；
   - `.dd-portal` / `.dd-menu` z-index → `9150`；
   - `.tfp-layer` z-index → `9200`；
   - `Dialog.tsx` 在存在 `.tfp-layer.is-open, .dd-menu.is-open, .loop-menu` 时放行 `Escape` 与 `Tab`；
   - `AppShell.tsx` 的 `DIALOG_SELECTOR` 纳入 `.tfp-layer, .qc-layer, .dd-menu.is-open`。
2. **统一 `TimeField`（`apps/web/src/design-system/TimeField.tsx`）**：
   - 复用 `hub-time-fields.css` 完整样式与触发器翻滚动画，支持 `date`、`time`（含 `busyHours` 空闲/忙碌指示与 `allowNone`）、`duration`（预设 + 自定义分钟/小时）、`options`（错峰选项）。
3. **统一 `SelectMenu`（`apps/web/src/design-system/SelectMenu.tsx`）**：
   - 圆角 `.loop-select-trigger`（`pill` / `field` 双变体）+ Portal 渲染 `.dd-menu.is-portaled`，支持自动向上翻转、滚动重定位、键盘导航与旋转箭头。
4. **全站迁移**：
   - `MotionAtlasPage.tsx` #31 时间胶囊改用真实 `<TimeField />`（日期/时间/时长）；
   - `SchedulePage.tsx` 编辑弹窗日期/起止时间改用 `<TimeField compact />`，备注改用 `.loop-textarea`；
   - `GoalsPage.tsx` 新建/编辑目标改为统一 `<Dialog>` 弹窗（`.loop-field` / `.loop-input` / `.loop-textarea` / `<TimeField />` / `<SelectMenu />`）；
   - `ExecutePage.tsx`、`MemoryPage.tsx`、`GoalsPage.tsx`（关联任务与阶段）、`ExplorePage.tsx`（转分类/挂载目标）全部替换为 `<SelectMenu />`；
   - `ExplorePage.tsx` 立项表单与 `ExternalAgentHandoffDialog.tsx` 文本框统一为 `.loop-input` / `.loop-textarea`；
   - 移除 `hub-pages.css` 中废弃的 `.exec-sel` 样式和 `explore.css` 中裸 `input/select/textarea` 规则。

### 5. 测试用例
| 编号 | 类型 | 输入/操作 | 预期结果 | 结果 |
|---|---|---|---|---|
| T1 | 自动化（静态守卫） | `apps/web/tests/ui-controls-consistency.test.ts` 扫描 `apps/web/src` | 零 `<select>`、零 `.exec-sel`、零 `type="date"`、零 `type="time"`、`GoalsPage.tsx` 零 `explore-archive-form` | 通过（5/5） |
| T2 | 自动化（单元测试） | `TimeField` 纯函数（日期解析/跨年平移/周一首列日历/时长与时间格式化） | 跨年 12→1、1→12 与合法性校验全部准确 | 通过 |
| T3 | 自动化（动效目录） | `apps/web/tests/motion-catalog.test.ts` | 无未注册 `@keyframes`，动效图谱完整性保持通过 | 通过（5/5） |
| T4 | 自动化（全仓门禁） | 根目录 `npm run verify` | guardrails + shared + web (48/48) + server (87/87) + python (25/25) 全绿 | 通过 |

### 6. 验收标准
- [x] `apps/web/src` 无原生 `<select>` / `.exec-sel` / `type="date"` / `type="time"`
- [x] 动效图谱 #31 使用真实 `<TimeField />`
- [x] `GoalsPage` 新建/编辑目标使用统一 `<Dialog>` 弹窗
- [x] `SchedulePage` 日程编辑弹窗使用 `<TimeField />`
- [x] `npm run verify` 全绿且零新增白名单/零新增未注册 `@keyframes`

### 7. 实施记录与验证
- 主要改动文件：
  - 新增：`apps/web/src/design-system/TimeField.tsx`、`apps/web/src/design-system/SelectMenu.tsx`、`apps/web/tests/ui-controls-consistency.test.ts`
  - 修改：`apps/web/src/design-system/index.ts`、`Dialog.tsx`、`app/AppShell.tsx`、`pages/hub-components.css`、`pages/hub-time-fields.css`、`pages/hub-pages.css`、`pages/explore.css`、`pages/MotionAtlasPage.tsx`、`pages/GoalsPage.tsx`、`pages/SchedulePage.tsx`、`pages/ExecutePage.tsx`、`pages/MemoryPage.tsx`、`pages/ExplorePage.tsx`、`components/ExternalAgentHandoffDialog.tsx`
- 验证证据：`npm run verify` 退出码 0（2026-12-20，guardrails OK，Web 11 文件 48/48，Server 30 文件 87/87，Python 25/25）。
- 分支：`refactor/v3.5-unified`（本切片提交紧随 `de6f4e0`）。

### 8. 风险与未决
- 实机浏览器 E2E 验证已随切片 2（`REQ-20261220-05`）完成并通过（`errors: []`）：动效图谱 #31 跨年/选时/Esc 正常；`execute/memory/goals/explore` 零 `<select>` / `.exec-sel` 且 Portal 菜单视口内无裁切；`GoalsPage` 新建/编辑弹窗与嵌套 `TimeField` / `SelectMenu` 层级及 `Escape` 行为正常且刷新持久保留。
- 手机端底部弹出与暗色主题对比度建议在后续视觉巡检中补充。
