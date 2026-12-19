# REQ-20261219-10 动效图谱与最新 demo 交互对齐（6 个 P0 缺陷修复）

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261219-10 |
| 状态 | 已完成（2026-12-19） |
| 优先级 | P0 |
| 涉及模块 | `apps/web`（自定义光标、指针拖尾、Tooltip、Spotlight、共享元素、轮播、Odometer、标签/图标形变/抽屉等图谱演示） |
| 提出日期 | 2026-12-19 |
| 来源 | 用户复核 REQ-20261219-09 后指出：自定义光标缺失；光标拖尾与真实鼠标不一致（P0）；提示气泡僵硬；聚光灯一拖二（P0）；共享元素没有展开且动作僵硬（P0）；轮播没有进度条也不支持拖动（P0）；「基本上所有的都有问题，需要保持与 demo 一致，如果做不到，给我原因」 |
| 关系 | 修订 [REQ-20261219-09](../REQ-20261219-09-motion-atlas/README.md) 的首版图谱实现；用户在本次明确要求恢复 demo 的自定义光标，覆盖 Phase 2「自定义光标停用」的旧决定 |

### 1. 需求背景

REQ-20261219-09 首版图谱用 React 重新实现了 32 个演示，但为了「能点」牺牲了 demo 的交互细节：自定义光标被整体省掉；拖尾在窗口 resize 后坐标错位；Tooltip 用本地 state 立刻出现；Spotlight 把同一组 `--mx/--my` 写给了所有卡片；共享元素只是换了一张静态卡片；轮播没有 `.car-dots` 进度条也没有手势。用户复核后要求按 demo 逐项对齐，并说明无法完全一致的原因。

### 2. 场景

1. 用户在精细指针设备上移动鼠标：看到点 + 环两层自定义光标，环滞后跟随；悬停按钮/链接/输入框/带 `data-cursor-label` 的区域产生对应形变；
2. 调整浏览器窗口大小后继续快速移动鼠标：光标拖尾仍与真实指针像素对齐（修复前会整体压缩偏移）；
3. 悬停/切换图标按钮：提示气泡首次 400ms 延迟出现，650ms 内热切换立即出现，靠近视口自动上下翻转；
4. 光标聚光灯只在指针所在的那一张 `.option` 上亮起，相邻卡片不再一起亮；
5. 点击共享元素缩略图：详情卡从缩略图原位置放大展开（WAAPI FLIP），点击任意处收回；
6. 轮播每 4s 自动播放、有线形进度条、悬停暂停、可播放/暂停、可左右拖动切换；
7. Tab、数字滚动、图标形变、成功反馈、错误反馈、标签增删、抽屉等演示也按 demo 的状态类 / 过渡方式补齐。

### 3. 约束

- 以最新 demo（`D:\1.AINative\projects\WorkPlatformDesign\_compare\new-demo\新工作台demo\demo\js\motion.js` 与 `styles/*.css`）的行为为基准，不修改 demo；
- 保持 token 约束：`apps/web/src` 除 `tokens.css` 外不得出现 hex；不得新增未登记的 `@keyframes`（新增仍受 `tests/motion-catalog.test.ts` 的目录覆盖约束）；
- 自定义光标按用户要求恢复为 demo 同款、默认开启；仍提供外观菜单「自定义光标」开关，动效关闭档 / 触摸设备恢复系统光标（不违背无障碍兜底）；
- 不新增后端 API / 表 / 假数据；这些演示只发生在图谱页；
- 无法做到与 demo 逐像素一致的部分（需要整套 demo 页面状态/独立组件的）必须在风险中列明原因，不冒充已对齐。

### 4. 方案

| 缺陷 | 根因 | 修复 |
|---|---|---|
| 1 自定义光标缺失 | REQ-09 沿用了 Phase 2 的「停用」决定，只留了文字说明 | 新增 `apps/web/src/app/CustomCursor.tsx`：Portal 到 body 的 `.cursor`（点 + 环 + 标签）；点立即跟手、环 0.18 缓动；`.is-link` / `.is-text` / `.is-label` 目标形变；给 `<html>` 加 `.has-cursor` 隐藏系统光标；事件驱动 rAF，追平即停帧。`ui-store.motionEffects` 新增 `cursor`（默认 true），外观菜单新增「自定义光标」开关。恢复 demo 的 `has-cursor` CSS 路径 |
| 2 光标拖尾和鼠标错位（P0） | `PointerTrail` 只在挂载时写一次 `canvas.style.width/height`；窗口 resize 时只更新了位图 `canvas.width/height`，CSS 盒仍是旧尺寸 → 绘制被压缩（实测 1440×1000 视口下 canvas rect 仍为 1280×720） | 在 `resize` 里同步更新 `canvas.style.width/height`；复测 resize 到 1000×800 后 rect == `[0,0,1000,800]`，canvas 内非透明像素 bbox `[600,400]–[620,420]` 与最后一次指针位置 (600,400) 对齐 |
| 3 提示气泡僵硬 | 首版用组件本地 state 立刻显示，没有 demo 的延迟/热切换/翻转 | 新增 `apps/web/src/app/TooltipLayer.tsx` 全局 `[data-tip]` 气泡：首次延迟 400ms、关闭后 650ms 预热、热态即时切换、视口内左右夹取 + 上方放不下转 `is-below`、滚动/缩放隐藏；图谱提示气泡改为 `data-tip` 按钮 + demo 的 `.tooltip` CSS（无本地气泡） |
| 4 聚光灯一拖二（P0） | 首版把同一份指针坐标写成所有 `.option` 的 `--mx/--my`，两个卡片一起发光 | 按 demo `handleSpotlightMove` 改为每张卡片用「相对自己」的坐标；在 280px 光晕会溢到相邻卡片的小尺寸图谱卡里，进一步只给指针真正所在的卡片坐标，其余设为 `-999px`。实测左侧卡片 `77.5px/37.4px`，右侧 `-999px/-999px` |
| 5 共享元素没有展开、动作僵硬（P0） | 首版只是把占位区换成一个新卡片，没有 FLIP 测量与 WAAPI | 按 demo 的 share-stage 演示重写：点击 `.share-thumb` 记录原 bounding box → 渲染 `.share-expanded` → `useLayoutEffect` 中做 `translate3d(Δx,Δy,0) scale(w1/w2,h1/h2)` → `none` 的 WAAPI（`--d-4`，`cubic-bezier(.22,1,.36,1)`），源缩略图加 `.is-hidden-src`；点击展开卡任意处收回。实测点击后 1 个 `.share-expanded`、1 个 `.is-hidden-src`、1 个运行中的动画；点击后归零 |
| 6 轮播无进度条、不可拖动（P0） | 首版只实现了上一张/下一张/自写圆点，且 `.car-ctrl` 放在 `.carousel` 外面，导致 `.carousel.is-paused` 无法暂停进度动画；无拖拽逻辑 | 按 demo 重写：`.car-ctrl` 放回 `.carousel` 内；`.car-dots button > i` 使用 demo `car-prog` 4s 动画（active 进度 / is-past 已完成）；自动播放 4s、悬停暂停（`.carousel.is-paused`）、`morph-play` 播放暂停；Pointer Events 拖拽（`pointerdown/move/up/cancel` + pointer capture + `is-drag` + 阈值 `min(80, max(24, width*0.18))`），过阈值切一张，否则回弹。实测 hover 时 `animationPlayState: paused`、离开 `running`；拖拽 0.7→0.2 宽度后 `translateX(-100%)`、activeIndex 从 0 → 1 |

**同批补齐的 demo 一致性细节**（回应「基本上所有的都有问题」）：

- **标签切换**：使用 demo 的 `.tab-ink` 滑动指示条（宽度 + translateX 对齐 active 的 offsetWidth/offsetLeft），内容带 `--dir` 方向；图谱内隐藏 hub-extra 的静态下划线避免双指示；
- **数字滚动**：从整体数值缓动改为 demo 的 Odometer 结构（`.odo-col` / `.odo-strip` 0–9 列，`translateY(-d em)` + `--oi` 60ms 错峰过渡）；
- **图标形变**：改用 demo 的 `.morph-play`（clip-path 播放↔暂停）、`.morph-menu`（三线↔×）、`.morph-add`（加号↔对勾，`path` 的 `d` 过渡 + 旋转）；
- **成功反馈**：补上 `.btn-check` 对勾层与成功瞬间的 `.burst` 粒子爆发；
- **错误反馈**：无效提交时加 demo 的 `.is-shake` 抖动类并用 key 重放，合法提交走真实 Toast 校验通过；
- **标签增删**：新增 `is-entering` 弹性入场，删除先 `is-leaving` 退场 220ms 再移除；
- **抽屉 / 快收集 / 副驾驶**：抽屉改为 demo 的 body Portal `.drawer-layer` + `.drawer-scrim` + `.drawer`（右侧滑入、背景模糊、Esc / 遮罩关闭）；另外两个按钮仍打开真实 QuickCapture / Copilot；
- **指针响应背景**：图谱演示改用 demo 的 `.glow-stage` + `--px/--py` 径向光晕；
- **聚光灯提示**：目录第 05 项摘要更新为「自定义光标 · 可在外观菜单关闭」，目录治理测试新增「每个目录 id 必须在 `MotionAtlasPage` 的 switch 中有演示分支」。

### 5. 测试用例

| 用例 | 运行方式 | 输入与预期 | 实测结果 |
|---|---|---|---|
| TC-PAR-01 自定义光标 | Playwright | 精细指针下 `html.has-cursor`、`.cursor` display block、`body cursor = none`；移动 (500,400) 后点 transform 对齐；悬停 `.zone` → `is-link`；悬停 `[data-cursor-label]` → `is-label` + label「拖拽」；输入框 → `is-text` | 通过：`hasCursor true / bodyCursor none`；`dot/ring = translate3d(500px,400px,0)`；依次 `cursor is-link` → `cursor is-label`（label 文本「拖拽」）→ `cursor is-text` |
| TC-PAR-02 拖尾 resize（P0） | Playwright | 1440×1000 → 1000×800 后 `.loop-pointer-trail` rect 与 viewport 一致；在 (600,400) 附近的拖尾像素 bbox 应覆盖该点 | 通过：rect/style/attr 均为 1000×800；bbox `[600,400,620,420]` 与指针位置对齐 |
| TC-PAR-03 Tooltip | Playwright | hover 后 100ms 不出；450ms 后显示「置顶到侧栏」；热切换第二按钮 60ms 显示「关联到目标」；离开 120ms 后消失 | 通过：`early 0 → late 1「置顶到侧栏」→ warm on 1「关联到目标」→ afterLeave 0` |
| TC-PAR-04 聚光灯（P0） | Playwright | hover 第一张 `.option`，第一张 `--mx/--my` 为正且贴近指针，第二张必须为 `-999px` | 通过：第一张 `77.5px/37.4px`；第二张 `-999px/-999px` |
| TC-PAR-05 共享元素（P0） | Playwright | 点击 `.share-thumb` → `.share-expanded` 存在 + 1 个 `.is-hidden-src` + 动画数 1 + 文案「方案 A · FLIP」；点击展开卡 → 归零 | 通过：`exists true, hiddenSrc 1, anims 1, text 方案 A · FLIP`；点击后存在数 0 |
| TC-PAR-06 轮播（P0） | Playwright | `.car-dots` 有 3 个按钮，active 的 `i` 动画 `car-prog 4s`；hover 后 `animationPlayState paused`、离开 `running`；在轨上从 70% 拖到 20% 后 `translateX(-100%)`、activeIndex=1 | 通过：`dots 3, anim car-prog 4s`；`carousel is-paused / paused` → `carousel / running`；拖拽后 `translateX(-100%), activeIndex 1` |
| TC-PAR-07 图表补齐 | Playwright | Tabs 的 `.tab-ink` 宽 = active offsetWidth 且 translateX = active offsetLeft；Odometer 点击后 strips 位移从 `-1em,-2em,-8em` 变为 `-8em,-6em,-4em`；morph-play 点击去掉 is-playing、morph-add 加 is-on；错误提交 `field is-error is-shake` | 通过：`inkW 53px / inkX translateX(57px) / activeW 53 / activeLeft 57`；位移、类名、错误类均符合 |
| TC-PAR-08 抽屉 | Playwright | 点「打开抽屉」→ `.drawer-layer.is-open` 1 个、标题「抽屉转场」、`.drawer-scrim` 1 个；Esc 后 `.drawer-layer` 0 | 通过 |
| TC-PAR-09 全量门禁 | `npm run verify` | Guardrails OK、Web 类型+构建+测试、Core 编译+测试、Python compileall+unittest 全绿 | **ALL GREEN**：Web 39/39（9 文件，新增「每个目录 id 都有演示」用例）；Core 85/85（29 文件）；Python 25/25；guardrails 仅放行既有 `corsReflection 1/1` |

### 6. 验收标准

- [x] 自定义光标按 demo 出现并可开关，系统光标在关闭档/触摸设备恢复；
- [x] 拖尾在窗口 resize 后与鼠标位置一致（根因修复，有像素级验证）；
- [x] 提示气泡 400ms 延迟 + 热切换 + 翻转；
- [x] 聚光灯只点亮指针所在卡片；
- [x] 共享元素真实 FLIP 展开/收回；
- [x] 轮播有进度条、自动播放、悬停暂停、可拖拽；
- [x] 同批补齐 tab-ink / odometer / icon morph / success / error / tag / drawer / pointer glow 的 demo 行为；
- [x] `npm run verify` ALL GREEN；无新增 hex；无未登记 @keyframes。

### 7. 实施记录与验证

- **实现提交**：`c52cb93` `fix(web): align motion atlas demos with latest demo interactions`（本 README 的文档提交在其后）。
- 修改：`apps/web/src/app/CustomCursor.tsx`（新）、`apps/web/src/app/TooltipLayer.tsx`（新）、`apps/web/src/app/PointerTrail.tsx`（resize 修复）、`apps/web/src/app/AppShell.tsx`（挂载两层）、`apps/web/src/app/AppearanceMenu.tsx`（自定义光标开关 + 说明）、`apps/web/src/stores/ui-store.ts`（`motionEffects.cursor` 默认 true）、`apps/web/src/design-system/motion-catalog.ts`（05 项恢复为可用自定义光标）、`apps/web/src/pages/MotionAtlasPage.tsx`、`apps/web/src/pages/motion-atlas.css`、`apps/web/tests/motion-catalog.test.ts`。
- 浏览器验证：Chrome 1440×1000（另做 1000×800 resize 检查）对 `http://127.0.0.1:5173/#/hub/motion` 实测，数值见 §5；验证过程曾见 Vite 代理的 3 条 `/api/v1/* 500` 控制台记录，直接请求 `5173/api/v1/tasks` 与 `3891/api/v1/tasks` 均返回 200，为 Core dev watch 瞬时重启（端口进程号变化），与本图谱纯前端演示无关。
- 证据截图：[修复后图谱页](<artifacts/p5-motion-atlas.png>)、[共享元素展开](<artifacts/p5-shared.png>)、[轮播进度条 + 拖拽后第 2 项](<artifacts/p5-carousel.png>)、[Tooltip 出现](<artifacts/p5-tooltip.png>)。

### 8. 风险与未决 / 无法逐像素一致的部分

- **自定义光标**：按用户本次明确要求恢复 demo 行为，覆盖 Phase 2「自定义光标停用」的决定；当前实现仍保留关闭开关，并在 `motion === 'off'`（含系统 reduce 的首选档）与 `(pointer: coarse)` 设备恢复系统光标。如果产品最终仍要全站禁用，可视作一次显式决策回退，而非代码缺陷；
- **尚未完全复刻的 demo 演示**（如实说明）：
  1. **时间胶囊（31）**：目前是原生 `date` / `time` 输入套 `.qc-chip-ctrl` 外观，没有 demo 的自定义年/月网格弹层与 `tfp-*` 翻滚动画。原因：demo 的时间字段是独立交互子系统，牵涉月份网格、滚动定位、滚动锁定；本仓库已有自己的 QuickCapture 时间输入，完整照搬会引入第二套日期选择器并与现有表单重复。要完全一致需另开需求；
  2. **AI 建议 · 上下抽屉（27）**：目前是上下切换的 AI 建议卡，没有 demo `ai-deck.js` 的拖拽/惯性/高度展开整套 deck 手势；原因：demo 的 deck 依赖独立脚本与 `--ai-slide-h` 等一整套布局状态，和本仓库既有首页轨道的实现不同；本轮已修复用户点名的 6 个 P0，其余如继续对齐建议按 demo 专项移植；
  3. **页面转场（26）**：按钮调用真实 `navigateHub` 走本应用真实页面切换（含真实数据页），不是 demo 的静态切页演示——这是有意保留真实行为；
  4. **弹窗（24）**：使用设计系统受控 `Dialog`（焦点陷阱、Esc、滚动锁），没有 demo 的「从点击位置 transform-origin 展开」；demo 的 `confirmModal` 依赖全局 `#modal` 单例，本仓库设计系统已有更完整的 Dialog 能力，若需按点击原点缩放可在后续以 `Dialog` 增加 origin 选项实现；
  5. **图标规范卡**：为说明规范而加的静态卡，非独立动效项。
- 拖尾/指针背景/自定义光标都是全局装饰层（不在图谱页时也生效）；本轮修了拖尾 resize 根因并新加 cursor，全站页面会一并获得自定义光标。需确认这是期望行为（与 demo 一致：demo 的 `.cursor` 也是全局的）。
- 未做新的 @keyframes；新演示沿用 demo 既有 `car-prog` / `loop-pop-in` / `odo` / `morph` 等，已受目录测试守护。
