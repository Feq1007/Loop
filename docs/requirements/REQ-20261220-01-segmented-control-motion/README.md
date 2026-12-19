# REQ-20261220-01 分段控件滑动动效（动效图谱第 33 项 · 全站 .seg 统一）

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261220-01 |
| 状态 | 已完成（2026-12-20） |
| 优先级 | P1 |
| 涉及模块 | `apps/web`：新增 `design-system/SegmentedControl.tsx`；`motion-catalog.ts` / `MotionAtlasPage.tsx` / `routes.ts`；迁移 7 个生产文件的 11 处分段控件 |
| 提出日期 | 2026-12-20 |
| 来源 | 用户：「class=seg的元素，移动的时候太过僵硬，没有动效，在动效图谱增加一个，然后所有的都用这个。」 |
| 关系 | 新增 REQ-20261219-09 图谱的第 33 项；承接 REQ-20261219-10/11 的「图谱=生产唯一动效来源」 |

### 1. 需求背景

`.seg` 分段控件此前切换时只是按钮自身换色，生产里靠 `hub-extra.css` 的 `.seg button.is-active { background: var(--surface); box-shadow: var(--shadow-1); }` 静态跳变，没有 demo `motion.js syncSeg` 的 `.seg-ink` 胶囊滑动指示块；`.loop-seg` 也是静态背景切换。用户指出「移动的时候太过僵硬，没有动效」，并要求在动效图谱新增一项，再让所有分段控件统一使用。

### 2. 场景

- 全站 11 处分段控件：
  - `ExecutePage` 2 处（时间范围 / 任务状态）
  - `GoalsPage` 3 处（行动筛选 / 目标筛选 / 目标视图）
  - `MemoryPage` 2 处（记忆类型 / 记忆视图）
  - `ReviewPage` 1 处（复盘周期）
  - `TodayPage` 1 处（今日待办筛选，原 `.loop-seg`）
  - `TimeRecordsDialog` 1 处（时间范围，原 `.loop-seg`）
  - `AppearanceMenu` 1 处（动效强度，原 `.loop-seg`，在下拉关闭时挂载、打开后才可测量）
- 切换时 `.seg-ink` 的宽度与 translateX 以 `--d-4`（0.52s，`cubic-bezier(.22,1,.36,1)`）滑到当前按钮；按钮文字只换色，不再出现静态背景块；
- 首帧/打开下拉/窗口 resize/字体加载后都能重新对齐 active 的 `offsetWidth`/`offsetLeft`。

### 3. 约束

- 复用 demo 既有 `.seg` / `.seg-ink` 样式与 `--d-4` 过渡；**不新增 @keyframes**（catalog 条目 `keyframes: []`）；
- 新增第 33 项必须登记到 `MOTION_CATALOG`、在图谱页面渲染演示；测试的 32→33 计数、编号范围同步更新；
- 所有 `.seg` 不再手写按钮循环：统一走 `SegmentedControl`；删除旧 `.loop-seg` / `.loop-seg__btn` 样式与 `.loop-appearance .loop-seg`；
- 必须移除 `hub-extra.css` 中 `.seg button.is-active` 的静态背景，否则会和 `.seg-ink` 出现双影；
- 不改 API / 共享契约；不引入新依赖。

### 4. 方案

1. **新组件 `apps/web/src/design-system/SegmentedControl.tsx`**（`index.ts` 导出）：
   - 泛型 `SegmentedControlProps<T extends string> { options: ReadonlyArray<readonly [T, ReactNode]>; value; onChange; ariaLabel; className?; style? }`；
   - 渲染 `<div class="seg" role="group" aria-label>` + 首个子元素 `<span class="seg-ink" aria-hidden="true"/>` + `options.map` 的按钮（`is-active`、`aria-pressed`、`onClick`）；
   - `useLayoutEffect` 中按 `active.offsetWidth` / `active.offsetLeft` 写 `ink.style.width` / `ink.style.transform = translateX(...)`（与 demo `syncSeg` 一致）；同时挂 `window.resize`、`ResizeObserver(host)`、`document.fonts.ready.then(sync)`，覆盖下拉关闭时挂载（宽度 0）后打开的首次对齐；
   - 每次 `options`/`value` 变化重新同步。
2. **全站迁移**：把 8 处 `.seg` 与 3 处 `.loop-seg` 的 map/按钮标记替换为 `<SegmentedControl ... />`（保留各页面原有 state 更新逻辑；GoalsPage 的「行动筛选」保留 `marginBottom` style）；`AppearanceMenu`、`TimeRecordsDialog`、`TodayPage` 原来用 `.loop-seg` 的视觉改为同一套 `.seg` 胶囊。
3. **CSS 清理**：`design-system/components.css` 删除 `.loop-seg` / `.loop-seg__btn*` 块（约 36 行），`.loop-appearance .loop-seg` 改为 `.loop-appearance .seg`；`pages/hub-extra.css` 删除 `.seg button.is-active` 静态背景规则（保留注释说明由 `.seg-ink` 负责）。
4. **动效图谱第 33 项**：
   - `motion-catalog.ts` 追加 `{ id: 'segmented', no: 33, name: '分段切换', groupNo: '05', group: '看详情', summary: '胶囊指示块滑动到当前分段 · 所有筛选 / 视图切换的 .seg 统一使用', tokens: ['--d-4'], keyframes: [] }`；
   - `MotionAtlasPage.tsx` 新增 `SegmentedDemo`（`SegmentedControl` 三选项 全部/待办/进行中 + 提示文案）并在 `MotionDemo` switch 加 `case 'segmented'`；
   - 页面目录行改为 `{MOTION_CATALOG.length} 项动效目录`；`routes.ts` 的 meta description 改为 `33 种动效`；
   - `tests/motion-catalog.test.ts` 计数/编号改为 33；新增一条守卫：7 个消费文件必须出现 `<SegmentedControl`，除 `MotionAtlasPage`/`SegmentedControl.tsx` 外不允许任何 TSX 出现 `className="seg"` 或 `loop-seg`。

### 5. 测试用例

| 用例 | 方式 | 输入与预期 | 结果 |
|---|---|---|---|
| TC-SEG-01 图谱新条目 | Playwright：`#/hub/motion` 1440×1000 | `[data-motion-id]` 34 个（33 动效 + 图标规范卡）、11 组；`[data-motion-id=segmented]` 存在，no=33，caption「33 · 分段切换」；初始 ink `53px | translateX(3px)`，active「全部」；点「待办」后 ink `53px | translateX(56px)`、`activeLeft 56`、`aria-pressed true`、提示「待办 4 条 · 宽度随文字长度收缩」；computed transition 为 `transform 0.52s cubic-bezier(0.22, 1, 0.36, 1), width 0.52s ...` | 通过；截图 [p8-seg-atlas.png](<artifacts/p8-seg-atlas.png>) |
| TC-SEG-02 MemoryPage | Playwright | `.seg` 2 个、`.seg-ink` 2 个；`view=列表` 切换后第二个 ink `53px | translateX(56px)`、active「列表」、w 53、left 56 | 通过 |
| TC-SEG-03 全路由巡检 | Playwright 依次访问 5 个路由并统计 `.seg` / `.seg-ink` | today 2/2（全部今日 78px、完整 53px）；execute 3/3（全部 53、全部状态 78、完整 53）；goals 2/2（全部目标 78、完整 53）；review 2/2（本周 53、完整 53）；memory 3/3（全部 53、卡片 53、完整 53）；每个 `.seg` 都有 `.seg-ink` 且 `style.width` 非空 | 通过 |
| TC-SEG-04 懒挂载下拉 | Playwright：点 Topbar「动效设置」 | `.loop-appearance .seg` 存在；ink `53px | translateX(3px)`、active「完整」、w 53 left 3（dropdown 打开后首次测量正确） | 通过 |
| TC-SEG-05 TimeRecordsDialog | Playwright：Topbar「时间记录」点开 | `.loop-tr-filter .seg` 存在，1 个 `.seg-ink`，ink `53px | translateX(3px)`、active「今天」、w 53 left 3 | 通过 |
| TC-SEG-06 全量门禁 | `npm run verify` | Guardrails OK、Web 类型+构建+测试、Core 85/85、Python 25/25 | **ALL GREEN**：Web **40/40（9 文件）**、Core 85/85、Python 25/25（新增守卫测试通过） |

### 6. 验收标准

- [x] 动效图谱新增第 33 项「分段切换」（组 05），可交互演示 `.seg-ink` 滑动；
- [x] 全站 11 处 `.seg` / `.loop-seg` 全部改用 `SegmentedControl`，同类动效只有一个来源；
- [x] 静止/切换/下拉打开/resize 后 ink 与 active 按钮宽度、位置对齐；切换时有 `--d-4` 缓动；
- [x] 无旧 `.loop-seg` 标记与 CSS、无 `.seg button.is-active` 静态双影；
- [x] catalog 测试 5/5 通过，`npm run verify` ALL GREEN。

### 7. 实施记录与验证

- **实现提交**：`9a13045` `feat(web): add segmented control motion and unify all .seg usages`（文档提交在其后）。
- 新增：`apps/web/src/design-system/SegmentedControl.tsx`；修改：`index.ts`、`motion-catalog.ts`、`MotionAtlasPage.tsx`、`routes.ts`、`AppearanceMenu.tsx`、`TimeRecordsDialog.tsx`、`TodayPage.tsx`、`ExecutePage.tsx`、`GoalsPage.tsx`、`MemoryPage.tsx`、`ReviewPage.tsx`、`components.css`、`hub-extra.css`、`tests/motion-catalog.test.ts`。
- 浏览器验证见 §5；截图：[图谱第 33 项](<artifacts/p8-seg-atlas.png>)。
- 门禁：`npm run verify` ALL GREEN（Web 40/40、Core 85/85、Python 25/25）。

### 8. 风险与未决

- 动效图谱现在是 **33 项**（新增项不在 demo 的 32 项里，是用户要求的规范补充）；`README.md`/`DESIGN_SYSTEM.md` 的「32 项」历史表述保留为 demo 基线说明，本次新增段落在权威文档中补充「+ 第 33 项 分段切换」；历史 REQ-20261219-09/10 的 32 项记录不回改。
- 第 33 项按 `no=33` 追加在目录末尾，所以在分组 05（看详情）里排在 13–15 之后，而不是紧跟 15；`motionEntriesByGroup` 按 no 排序，这是有意的（不重排既有编号）。
- `SegmentedControl` 的 `options` 数组多数在渲染时内联新建，`useLayoutEffect` 依赖变化会重复同步；开销仅为测量宽度，不产生常驻监听（cleanup 会移除 ResizeObserver）。
- 旧的 `.loop-seg` 视觉由 `components.css` 迁移到 demo 的 `.seg` 胶囊外观，AppearanceMenu / TimeRecords / Today 的按钮外观会略变（统一为同一套），这是本次「所有的都用这个」的直接结果。
