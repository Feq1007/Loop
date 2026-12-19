# REQ-20261219-09 动效图谱（Motion Atlas）落地与动效目录治理

> 后续修订：用户复核后指出 6 个与 demo 不一致的交互缺陷（自定义光标缺失、拖尾错位、Tooltip 僵硬、聚光灯一拖二、共享元素未展开、轮播无进度条/不可拖动），已由 [REQ-20261219-10](../REQ-20261219-10-motion-atlas-demo-parity/README.md) 修复。本文件保留了首版决策的历史表述；其中「自定义光标停用」已被用户明确要求覆盖，现状以 REQ-10 与 DESIGN_SYSTEM 为准。

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261219-09 |
| 状态 | 已完成（2026-12-19） |
| 优先级 | P0 |
| 涉及模块 | `apps/web`（页面 `/hub/motion`、侧栏、路由、动效目录、样式与测试）、`docs/` |
| 提出日期 | 2026-12-19 |
| 来源 | 用户要求：使用 demo（`D:\1.AINative\projects\WorkPlatformDesign\_compare\new-demo\新工作台demo\demo`）中的「动效图谱」进行开发，并提供快速查看按钮；所有组件的动效只能从动效图谱中选择，没有的按规范新增后再使用，新增的必须在图谱中 |
| 关系 | 补齐 [REQ-20261219-05](../REQ-20261219-05-loop-latest-design-fidelity/README.md) 中「完整 32 项动效图谱页仍待后续设计系统切片补齐」的遗留 |

### 1. 需求背景

Phase 2 已建立动效令牌（`--d-1`~`--d-5`、`--stagger`、三档 `data-motion`）与部分通用动效（FLIP、涟漪、Toast、Skeleton、弹窗等），但完整 32 项动效图谱页一直没有落地：`DesignSystemPage` 在复核修复中被删，侧栏也没有「设计系统 → 动效图谱」入口。用户明确要求按 demo 的动效图谱开发，并提供快速查看按钮；同时要求建立「组件只能使用动效图谱中的动效」的治理机制：没有的必须按动效拓扑/规范新增后再使用，且新增项必须出现在图谱中。

### 2. 场景

1. 用户在侧栏点击「设计系统 → 动效图谱」（或访问 `#/hub/motion`，或通过 Ctrl/Cmd+K 搜索「动效图谱」）即可打开图谱页；
2. 图谱写清 32 项动效（11 个分组），每个卡片都有可交互演示、编号、名称、参数摘要与落点；
3. 动效令牌 `d-1`~`d-5` 有真实时长条演示，可点「播放时长对比」重播；
4. 开发者新增组件/页面动效时，必须先写入 `motion-catalog.ts` 并在图谱页添加演示；否则 `motion-catalog.test.ts` 会因存在图谱之外的 `@keyframes` 而失败；
5. 原有动效（首页轨道/Deck/弹幕、时间条、Toast、Dropdown、Dialog、Skeleton、Flip、页面转场等）全部仍可正常工作。

### 3. 约束

- 严格使用 demo 的动效图谱结构/类名/文案骨架（`.page[data-page="motion"]`、`.lab-head`、`.tokens-card`、`.lab-group`、`.lab-tile`、`.lab-stage`、`.lab-cap` 等），不得另起一套版式；
- 只使用 `tokens.css` 中的令牌与 `color-mix`，不得在 `apps/web/src` 除 `tokens.css` 外出现 hex；
- 自定义光标继续停用（图谱中保留第 05 项但标注「永久停用」，无交互）；
- 不新增平行 API / 表；图谱页完全前端、不依赖后端数据；
- 新增 demo 样式 `hub-ai-deck.css` / `hub-time-records.css` / `hub-time-fields.css` / `hub-icons.css` 仅用于补齐图谱演示所需类名，复制时清除 hex，不改动既有 `loop-*` 组件语义；
- 每个动效必须登记到 `motion-catalog.ts`（`id` / `no` / `name` / `group` / `summary` / `tokens` / `keyframes`），图谱页按目录渲染卡片；
- `npm run verify` 必须通过（含新目录治理测试）。

### 4. 方案

1. **动效目录（唯一真相）**：`apps/web/src/design-system/motion-catalog.ts` 定义 `MOTION_CATALOG`（32 项，编号 1–32，11 个分组）与 `MOTION_GROUPS`；每项含 `summary`、`tokens`、`keyframes`（占用的 CSS `@keyframes` 名称）。
2. **图谱页**：`apps/web/src/pages/MotionAtlasPage.tsx`：
   - 顶部 `page-head lab-head` + Hero 文案 + `tokens-card`（d-1 120ms / d-2 200ms / d-3 340ms / d-4 520ms / d-5 900ms，可重播）；
   - 按 `MOTION_GROUPS` 渲染 11 个分组、32 张 `AtlasTile`（`data-motion-id` / `data-motion-no`）+ 图标规范说明卡；
   - 每项演示：悬停反馈、下拉菜单、磁吸按钮、跟随鼠标转动、自定义光标（停用说明）、指针响应背景（局部光照）、光标拖尾、倾斜卡片、悬停显现、提示气泡、光标聚光灯、共享元素展开、轮播（前后/播放暂停/圆点）、标签切换、图标形变、点击涟漪（`rippleAt`）、成功反馈、数字滚动、轻提示（全局 Toast）、抽屉/快收集/副驾驶（打开真实 QuickCaptureDialog / CopilotPanel）、布局过渡（`runFlip` + `flushSync`）、折叠展开、骨架屏、弹窗（受控 `Dialog`）、错误反馈、页面转场（真实 `navigateHub`）、闪念流星弹幕、AI 建议（上下切换）、时长条生长（重播）、时间胶囊（日期/时间输入）、图标规范 + 图标微动效；
3. **快速入口**：
   - `routes.ts`：`HUB_ROUTES` 增加 `motion`，`HUB_ROUTE_META.motion`（label「动效图谱」）；`hub-icons.ts` 增加 `motion: Sparkles`；
   - `Sidebar.tsx` 在「专业工坊」之后增加「设计系统 → 动效图谱」`NavItem`（与 demo 侧栏一致）；
   - `AppShell.tsx` 的 `renderPage` 增加 `case 'motion'`，`FULL_PAGE_ROUTES` 增加 `motion`；
   - `CommandPalette` 自动随 `HUB_ROUTES` 获得「动效图谱」跳转项。
4. **demo 样式补齐**：复制 demo 的 `ai-deck.css`、`time-records.css`、`time-fields.css`、`icons.css` 为 `apps/web/src/pages/hub-*.css`（hex → 令牌），`main.tsx` 全局引入；新增 `motion-atlas.css`（仅演示辅助布局，只使用令牌、**不新增 @keyframes**）。
5. **治理测试**：`apps/web/tests/motion-catalog.test.ts`
   - 目录必须恰好 32 项、id/编号唯一、覆盖 11 个分组；
   - 扫描 `apps/web/src/**/*.css` 全部 `@keyframes`：每个都必须出现在某个目录项的 `keyframes` 中，且目录声明的 keyframes 必须真实存在（保证「所有动效都在图谱中」）；
   - 自定义光标项 `disabled: true`。

### 5. 测试用例

| 用例 | 内容 | 方式 | 输入与预期 | 结果 |
|---|---|---|---|---|
| TC-MA-01 | 图谱路由与入口 | 浏览器 | 点击侧栏「动效图谱」→ URL `#/hub/motion`、文档标题「动效图谱 · Loop」；侧栏出现「设计系统」分组与选中态 | 通过（[图谱页顶部](<artifacts/p4-motion-atlas.png>)：侧栏「设计系统 → 动效图谱」高亮） |
| TC-MA-02 | 32 项 + 11 分组 | 浏览器/DOM | `[data-motion-id]` 33 个（32 动效 + 1 图标规范）、`.lab-group` 11 个 | 通过：tiles=33、atlas=33、groups=11 |
| TC-MA-03 | 目录治理 | Vitest | 32 项编号 1–32 唯一；CSS `@keyframes` 全部被目录覆盖；无陈旧目录项；自定义光标 `disabled` | 通过：`tests/motion-catalog.test.ts` 3/3 |
| TC-MA-04 | 交互演示 | 浏览器脚本 | 下拉切换为「按优先级」；轮播下一张 `translateX(-100%)`；折叠 `phase mini is-open`；标签切到「风险」；弹窗打开/Esc 关闭；Toast 显示「已保存」；点击涟漪出现 `.loop-ripple` | 通过（见 §7） |
| TC-MA-05 | 响应式 | 浏览器脚本 | 1440/1200/780 下 `document.scrollWidth===clientWidth` 且 `.loop-view` 无横向溢出 | 通过：1440 → 1440、1200 → 1200、780 → 780；view 分别 1192/952/780 |
| TC-MA-06 | 全量门禁 | 命令 | `npm run verify` 退出码 0；guardrails 无新增白名单；无 hex | 通过：ALL GREEN；Web 38/38（9 文件）、Core 85/85（29 文件）、Python 25/25 |

### 6. 验收标准

- [x] `#/hub/motion` 动效图谱页可用，按 demo 结构展示 32 项动效（11 分组）并可交互；
- [x] 侧栏有「设计系统 → 动效图谱」按钮，可快速查看；路由/Ctrl+K 也可达；
- [x] 动效目录 `motion-catalog.ts` 为唯一清单；每个动效都有图谱卡片；
- [x] 治理测试保证无图谱之外的 `@keyframes`；新增动效必须同时进入目录与图谱；
- [x] `npm run verify` ALL GREEN；无 hex 违规；自定义光标保持停用说明。

### 7. 实施记录与验证

- **实现提交**：`2e54526` `feat(web): add interactive motion atlas and catalogue governance`。
- **代码改动**：
  - 新增 `apps/web/src/design-system/motion-catalog.ts`、`apps/web/src/pages/MotionAtlasPage.tsx`、`apps/web/src/pages/motion-atlas.css`、`apps/web/tests/motion-catalog.test.ts`；
  - 新增 `apps/web/src/pages/hub-ai-deck.css`、`hub-time-records.css`、`hub-time-fields.css`、`hub-icons.css`（demo 样式清洗 hex：AI Deck / 闪念弹幕 / 时间条 / 时间字段 / 图标库）；
  - 修改 `routes.ts`（HUB_ROUTES + meta）、`hub-icons.ts`、`Sidebar.tsx`（设计系统→动效图谱）、`AppShell.tsx`（motion 路由/full-page）、`main.tsx`（引入 5 个新 CSS）。
- **测试**：`npm run verify` → **ALL GREEN**：Web Vitest **38/38（9 文件）**、TS Core **85/85（29 文件）**、Python **25/25**；guardrails OK（仅既有 `corsReflection 1/1`）。
- **浏览器验证**（Vite dev `127.0.0.1:5173` + Core `3891`，Chrome 1440×1000；截图见 artifacts）：
  - 页面加载：title「动效图谱 · Loop」、hash `#/hub/motion`、33 个 tile / 11 组、0 console error；
  - 交互脚本结果：`menuOpen=1` → 选择后值「按优先级」；`carousel transform: translateX(-100%)`；`accordion: phase mini is-open`；`tab: 风险`；`dialog=1` → Esc 后 `0`；Toast 文本「已保存 / 成功反馈 · 来自动效图谱演示」；点击后 `.loop-ripple` 数量 1；
  - 1440/1200/780 三档 `document` 与 `.loop-view` 均无横向溢出。
- **证据**：[图谱页顶部](<artifacts/p4-motion-atlas.png>)、[图谱页中段](<artifacts/p4-motion-mid.png>)、[图谱页底部（时间字段/图标）](<artifacts/p4-motion-bottom.png>)。

### 8. 风险与未决

- 交互演示是 React 重实现（`hub-*.css` + 本地状态），并非照搬 demo 的静态 `motion.js`；部分演示为等价简化：图标形变使用 lucide 图标切换而非 SVG path 插值、时间胶囊使用原生 date/time 输入套 `.qc-chip-ctrl` 外观（未复刻 demo 的年月网格弹层）、共享元素使用卡片展开而非完整 FLIP 共享层、数字滚动为整体数值缓动而非逐位滚轮；
- 新增了 `hub-*.css` 的 demo 样式（约 13KB~52KB）使 CSS 体积增加，属图谱与 Phase 3 页面所需的类名补齐；
- 目录测试只校验 `@keyframes` 的归属（确保没有图谱外动画），不限制 CSS transition；新增 `transition` 类微交互请自觉登记到对应目录项（如 hover、tilt 等）；
- `--motion` 三档/`prefers-reduced-motion` 仍由全局 `data-motion` 与各动画的 `--m` 倍率/禁用规则控制；自定义光标永久停用；
- 未来若修改 Vite 端口或新增动效，请同步维护 `motion-catalog.ts` 与 `DESIGN_SYSTEM.md` §5.3。
