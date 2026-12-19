# REQ-20261219-11 动效图谱更新同步到生产组件（首页弹幕 / 时间条 / Tab / 骨架屏 / 提示气泡）

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261219-11 |
| 状态 | 已完成（2026-12-19） |
| 优先级 | P1（动效规范一致性问题；其中自定义光标、拖尾等全局层已在 REQ-20261219-10 修复） |
| 涉及模块 | `apps/web`：`TodayPage`、`ExplorePage`、`TimeRecordsDialog`、`Skeleton`、全局 tooltip 接线、`motion-catalog.ts` |
| 提出日期 | 2026-12-19 |
| 来源 | 用户复核：「你更新了动效图谱，但是其他页面中的元素没有对应修改，比如首页的弹幕」 |
| 关系 | 承接 [REQ-20261219-09](../REQ-20261219-09-motion-atlas/README.md) 与 [REQ-20261219-10](../REQ-20261219-10-motion-atlas-demo-parity/README.md) 的图谱实现；本轮只同步已有生产元素，不处理用户已明确暂缓的 AI Deck 拖拽 / 时间胶囊 / 弹窗原点动画（见 §8） |

### 1. 需求背景

REQ-09/10 把动效图谱做成了最新 demo 的样式与交互，但实际页面中还有一批**旧的 `loop-*` 实现**没有跟着改：首页弹幕仍是旧的 `.loop-dm-comet` 单标签样式（无多标签、无收起、无分批轮换），时间记录仍用旧的 `.loop-time-strip*` 与 `loop-time-strip-grow`，Explore 画布 Tab 还是静态下划线（没有图谱里的 `.tab-ink` 滑动条），Skeleton 还是旧的 `.loop-skeleton`/`loop-shimmer`，REQ-10 新加的全局 TooltipLayer 也没有任何生产按钮使用 `data-tip`。用户指出「其他页面中的元素没有对应修改，比如首页的弹幕」。

### 2. 场景

1. 首页有 inbox 闪念时，顶部弹幕与图谱 #27「顶层流星弹幕」一致：多标签、36s 巡游、18s 分批轮换、悬停暂停并可点 `×` 收起、可点开去探索、收起后可撤销；
2. 打开「时间记录」弹窗，今日时间构成用图谱 #30 的 `.time-strip` / `.time-strip-seg` 生长动画；
3. Explore 右侧「课题画布」切换 Tab 时 `.tab-ink` 平滑滑动对齐当前 tab；
4. Execute / SystemStatus / CommandPalette 的骨架屏使用图谱 #23 的 `.skeleton` 1.4s shimmer；
5. 生产页面的短 `title` 提示改为 `data-tip`，悬停 Topbar / Sidebar / Explore 图标按钮时出现 demo 同款 400ms 延迟 + 热切换 Tooltip。

### 3. 约束

- 不改后端、不新增 API / 表：闪念的收起/撤销复用已有任务更新接口 `api.updateTask`（`status: 'canceled'` ↔ `'inbox'`），不引入 demo 的 `/flashes/:id/dismiss` 平行接口；
- 只用真实数据：首页弹幕来自 `tasks.status === 'inbox'` 的真实任务，不写死 demo 文案；
- 不新增 `@keyframes`；删除的旧 keyframes 必须同步从 `motion-catalog.ts` 移除，由 `tests/motion-catalog.test.ts` 守护「CSS 中所有 `@keyframes` 均归属图谱」；
- 保留 `prefers-reduced-motion` / `motion === 'off'` 时的现有降级（`showDanmaku` 本来就排除 reduced 与 off；新 `.danmaku-layer` 也有 `[data-motion="off"]` 隐藏规则）；
- 不触碰用户明确暂缓的三项：AI Deck 拖拽惯性、时间胶囊完整 picker、Dialog 点击原点动画；页面转场按用户确认保持不变。

### 4. 方案

| 旧实现 | 本轮同步 |
|---|---|
| `TodayPage.FlashDanmaku` 使用 `.loop-danmaku-layer` / `.loop-dm-comet` / `.loop-dm-dot` / `.loop-dm-tag` / `.loop-dm-text` / `.loop-dm-cta`；`ideas = inbox.slice(0,4)`；固定 `20+3i s` / `i*4 s`，无收起 | 改用 demo 的 `.danmaku-layer` + `.dm-comet` + `.dm-dot` + `.dm-tags` 内多枚 `.tag-chip.dm-tag-chip`（取 `tagsJson`，空则「闪念」）+ `.dm-text` + `.dm-cta`「去探索 →」+ `.dm-close`；`DM_BATCH=8` / `DM_DUR=36` / `DM_SWITCH=18` / 2 泳道、同泳道相位铺开（与 demo `renderDanmaku` 相同）；`ideas` 改为全部 inbox；新任务到达自动切到所在批次；`onOpen` 仍去 `explore`；`dm-comet` 用 `role=button` + `tabIndex=0` + Enter/Space 支持键盘；`dm-close` 用真实 `api.updateTask { status: 'canceled' }` 收起，pushToast `actionLabel: '撤销'` 时 `updateTask { status: 'inbox' }` 恢复（均为既有 contract） |
| `home.css` 的整块 `.loop-danmaku-layer` / `.loop-dm-*` 样式 + `motion.css` 的 `@keyframes loop-dm-glide` | 删除（新样式已在 REQ-09 引入的 `hub-components.css` 中全局可用）；`motion-catalog.ts` 的 danmaku keyframes 去掉 `loop-dm-glide` |
| `TimeRecordsDialog` 用 `.loop-time-strip` / `.loop-time-strip__seg` / `.loop-time-strip__empty`，样式文件在本组件内；`@keyframes loop-time-strip-grow`（900ms `--d-5`） | 改用图谱同款 `.time-strip` / `.time-strip-seg` / `.time-strip-empty`（`hub-time-records.css` 已在 main.tsx 全局引入）；删除组件 CSS 的旧三段样式与 `loop-time-strip-grow`；catalog time-strip keyframes 去掉 `loop-time-strip-grow`；新动画为 `time-strip-grow` `calc(680ms * var(--m))` |
| Explore `canvas-tabs` 仅靠 `.tab.is-active::after` 静态下划线 | `.tab-list` 内加 `<span className="tab-ink" aria-hidden="true" />`；`useLayoutEffect([canvasTab, canvasCollapsed])` 同步 `width = active.offsetWidth`、`transform = translateX(active.offsetLeft)`，并监听 resize；与图谱 #14 的 `syncTabs` 相同 |
| design-system `Skeleton` 用 `.loop-skeleton`（`::after` + `loop-shimmer`） | 改为 `.skeleton`（demo 的 `shimmer 1.4s linear infinite`，与图谱 #23 同）；删除 `components.css` 的 `.loop-skeleton*` 旧段与 `motion.css` 的 `loop-shimmer`；catalog skeleton keyframes 去掉 `loop-shimmer`；保留 `.loop-skeleton-group` 布局容器 |
| 生产页面短 `title` 原生提示 | 改为 `data-tip`：`Sidebar` 4 处（导航项、本周闭环、在线状态、插件项）、`Topbar` 5 处（面包屑、快速记录、时间记录、副驾驶、主题）、`ExplorePage` 6 处、`TodayPage` 3 处（Orbit 节点、记闪念、计时）、`TimeRecordsDialog` 1 处（时长段）、`DropdownMenu` trigger、`GoalsPage` 1 处、`ReviewPage` 1 处。保留长上下文类的原生 `title`（`ExecutePage` closureSummary、`SchedulePage` 记忆内容/日程事件）与 Dialog 组件的 `title` prop（不是 HTML 属性） |

### 5. 测试用例

| 用例 | 方式 | 输入与预期 | 结果 |
|---|---|---|---|
| TC-SYNC-01 首页弹幕渲染 | Playwright（Vite dev `5173`，Chrome 1440×1000）+ `page.route('**/api/v1/tasks')` 临时追加 2 条 inbox 任务（不改数据库；现有 6 条 inbox 共 8 条），然后 `#/today` | `.danmaku-layer` 存在；`.dm-comet` 8 个；`.dm-tag-chip` 9 个（含一条多标签）；computed `animation-name: dm-glide`、`--dm-dur 36s`、`--dm-delay -0.6s`、`--lane-top 4px` | 通过；截图 [p6-home-danmaku.png](<artifacts/p6-home-danmaku.png>) 可见 #阅读 #科普 多标签与两泳道 |
| TC-SYNC-02 首页弹幕悬停 | Playwright：对移动中的 `.dm-comet` 用 `hover({ force: true })`（元素在动画中不能等稳定） | `:hover` 命中 → `animation-play-state: paused`；`.dm-close` 从 `display:none` 变 `grid` | 通过 |
| TC-SYNC-03 首页弹幕收起 / 撤销 | Playwright：拦截唯一目标任务 `PATCH /api/v1/tasks/:id` 并返回 mock 成功响应（不写 dev DB），点 `.dm-close` 再点 Toast「撤销」 | 两次 PATCH body 依次 `{"status":"canceled"}`、`{"status":"inbox"}`；出现「已收起闪念…撤销」；撤销后 Toast「已恢复闪念测试2」 | 通过 |
| TC-SYNC-04 时间条 | Playwright：首页点 `.loop-action--time` | 存在 `.time-strip`；`.loop-time-strip*` 数量 0；弹窗标题「任务执行时间记录」；当日 dev DB 无时间事实时存在 `.time-strip-empty`（今日无分段，动画未触发） | 通过（空态） |
| TC-SYNC-05 Explore Tab | Playwright：`#/hub/explore` → 点第二个画布 Tab | 3 个 tab；`.tab-ink` 存在；点击后 `inkW 102px`、`inkX translateX(109px)`、`activeW 102`、`activeLeft 109`、active 文本「方案对比 0」 | 通过 |
| TC-SYNC-06 生产 Tooltip | Playwright：`#/today` hover `.loop-theme-toggle` 等 520ms | `.tooltip.is-on` 文本「切换到夜间工作室」= `data-tip`；移走后 `.tooltip.is-on` 数量 0 | 通过 |
| TC-SYNC-07 全量门禁 | `npm run verify` | Guardrails OK、Web 类型+构建+测试、Core 85/85、Python 25/25 | **ALL GREEN**：Web 39/39（9 文件）、Core 85/85（29 文件）、Python 25/25；只有既有 `corsReflection 1/1` |

### 6. 验收标准

- [x] 首页弹幕的 DOM 结构与动效类名（`.danmaku-layer` / `.dm-comet` / `.dm-tag-chip` / `.dm-close`）与图谱 #27 一致；支持多标签、分批、悬停暂停与收起/撤销；
- [x] 时间记录时长条改用图谱 #30 的 `.time-strip` / `.time-strip-seg`；
- [x] Explore 画布 tab 使用图谱 #14 的 `.tab-ink` 滑动指示条；
- [x] Skeleton 使用图谱 #23 的 `.skeleton` shimmer；
- [x] 生产中短 `title` 改用 `data-tip` 并实际触发全局 TooltipLayer；
- [x] 旧 CSS 与旧 keyframes 清理后 `motion-catalog.test.ts` 仍通过，`npm run verify` ALL GREEN。

### 7. 实施记录与验证

- **实现提交**：`0a38e3c` `fix(web): sync production surfaces with motion atlas`（本 README 的文档提交在其后）。
- 修改文件：`apps/web/src/pages/TodayPage.tsx`（FlashDanmaku 重写 + `dismissIdea`）、`apps/web/src/components/TimeRecordsDialog.tsx` + `apps/web/src/components/time-records.css`、`apps/web/src/pages/ExplorePage.tsx`、`apps/web/src/design-system/Skeleton.tsx` + `components.css`、`apps/web/src/design-system/home.css` + `motion.css` + `motion-catalog.ts`、`Sidebar.tsx` / `Topbar.tsx` / `DropdownMenu.tsx` / `GoalsPage.tsx` / `ReviewPage.tsx` 的 `data-tip` 接线。
- 浏览器验证：见 §5 的 TC-SYNC-01～06；验证用 Playwright route 注入 inbox 条目并拦截 PATCH 以免污染现有 dev DB；console error 0。截图：[p6-home-danmaku.png](<artifacts/p6-home-danmaku.png>)。
- 门禁：`npm run verify` ALL GREEN（Web 39/39、Core 85/85、Python 25/25）。

### 8. 风险与未决

- **「收起闪念」= 将 inbox 任务更新为 `canceled`**（撤销恢复 `inbox`），复用既有 `updateTask` contract，未新增 `/flashes/...` 接口。若产品希望「收起」只是从弹幕隐藏、不改变任务状态，需要新增一个持久化的 dismiss 字段/接口——按仓库「single slice、共享契约优先」另开需求；当前实现是真实持久化且可撤销的状态变更。
- 首页弹幕目前只在 `motionEffects.danmaku && motion !== 'off' && !systemReduced && ideas.length > 0` 时渲染（沿用旧条件）；`prefers-reduced-motion` 时不显示；<=900px 由 `hub-responsive.css` 的 `.danmaku-layer { display:none }` 隐藏（与 demo 相同）。
- 仅同步了已有对应生产元素的 5 类（弹幕、时间条、Tab、骨架、Tooltip）；图谱中 `tilt` / `spotlight` / `shared-element` / `carousel` / `icon-morph` / `number-roll` / `tag-add-remove` / `flip-layout` / `accordion` / `ripple` / `magnetic` 等目前没有对应的生产使用实例（不会强行套用）。用户已明确暂缓的 AI Deck 拖拽惯性、时间胶囊完整 picker、Dialog 原点动画仍未改；页面转场保持真实 `navigateHub`。
- 生产里保留了少数长上下文的原生 `title`（`ExecutePage` closureSummary、`SchedulePage` 记忆内容/日程事件），因为 demo Tooltip 为单行 `white-space: nowrap`，长文本会超出视口；这些若也要统一，需要重做 Tooltip 的换行/最大宽度样式，另开切片。
- 本轮曾因 PowerShell 批量字符串替换（数组展平）误伤 4 个文件，已用 `git checkout` 恢复并改用逐处 `edit` 重做；最终 `npm run verify` 与 typecheck 证明无残留损坏。后续批量改写含 `$` 模板字符串的 TSX 不应使用该脚本方式。
