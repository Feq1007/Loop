# REQ-20261219-04 Phase 2：Loop 设计系统工程化与 React 底座重铸

> **2026-12-19 视觉纠偏**：用户验收指出本需求交付的 AppShell 与「今日」页面不符合最新版 Loop 设计 demo。已由 [REQ-20261219-05](../REQ-20261219-05-loop-latest-design-fidelity/README.md) 重做外壳与默认首页，视觉证据以该需求的 `fidelity-*` 截图为准。本需求的同源托管、设计令牌、搜索、通知、SSE 与 React 底座能力继续有效。

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261219-04 |
| 状态 | 已完成（底座与功能门禁；视觉基线已由 REQ-20261219-05 纠偏） |
| 优先级 | P0 |
| 涉及模块 | `apps/web`、`apps/server`（同源静态托管/健康响应）、`packages/shared`（健康枚举）、`scripts/`、`docs/` |
| 提出日期 | 2026-12-19 |
| 来源 | 用户指令「按照重构总计划，开启phase2阶段开发」；目标来自 [重构总计划 Phase 2](<../../refactor/refactoring_master_plan.md#phase-2--loop-设计系统工程化与-react-底座重铸>) |
| 执行计划 | [Slice 2.1 计划](<plan-slice-2.1-react-base.md>)、[Slice 2.2 计划](<plan-slice-2.2-design-system.md>)、[Slice 2.3 计划](<plan-slice-2.3-app-shell.md>)、[Slice 2.4 计划](<plan-slice-2.4-search-notifications.md>)、[Slice 2.5 计划](<plan-slice-2.5-exit-gate.md>)；验收报告见 [Phase 2 Exit Gate](<phase2-exit-gate.md>) |

### 1. 需求背景

Phase 1 已完成后端领域收敛、唯一契约与主闭环验证，但 `apps/web` 仍是 Phase 0 保留的 Loop 静态原型：`index.html` 直接加载 6,203 行 `app.js`、`data-bridge.js` 与旧 `css/*`，存在假数据、未转义 `innerHTML`、无构建类型检查、双端口与 CORS 依赖等问题。总计划要求 Phase 2 将 `legacy/v3-web-spa/` 的 React 19 + Vite + TypeScript + TanStack Query 工程骨架迁回 `apps/web/`，以 `docs/DESIGN_SYSTEM.md` 为唯一设计准绳重建设计系统与 Hub & Spoke AppShell，同时修复对比度、暗色白砖、`prefers-reduced-motion` 与 Canvas 空转。

### 2. 场景

1. **首次启动**：开发者安装依赖后运行 `npm run dev:web` 进入 Vite 开发服务器，或运行 `npm run build:web` 后直接访问 `http://127.0.0.1:3891/` 由 Core 同源托管构建产物。
2. **开发与构建门禁**：改动 Web 代码后 `npm run verify` 同时检查共享契约、守卫扫描、Web 类型/构建/测试、Core 构建/测试与 Python 测试。
3. **主题与动效**：用户在纸感浅色/夜间工作室深色之间切换，在完整/克制/关闭三档动效之间切换；系统开启 `prefers-reduced-motion: reduce` 时装饰性动效被关闭。
4. **空间切换与感知**：用户在个人主控台（Hub）与真实 `plugins/*/manifest.json` 发现的 Spoke 工坊之间切换；Core 健康状态、Worker 在线状态、SSE 连接与待决策 Proposal 均来自真实 API。
5. **全局搜索**：`Cmd/Ctrl+K` 打开命令面板，搜索真实任务、目标、记忆、会话与知识库，并可通过 Hub 路由跳转。
6. **失败场景**：未构建 Web 时 Core 根路径必须显式返回 `WEB_UI_NOT_BUILT`，不得回退旧页面；API/SSE 失败时界面显示真实错误，不回退 Mock 数据。

### 3. 约束

- 严格按总计划 Phase 2 范围执行：只做 React 底座、设计系统与 AppShell，不在本阶段提前实现 Phase 3 的六大 Hub 业务页面或 Phase 4 插件流水线；
- 只允许从 `legacy/v3-web-spa/` 迁移被总计划判定的工程骨架（Vite/React/TanStack Query/Zustand/SSE 基础设施），不得复制旧审批、旧页面耦合和旧业务字段；禁止读取 `docs/archive/`、`legacy/v2/`；
- `apps/web/src` 不得出现硬编码十六进制色值、未消毒 `innerHTML`/`dangerouslySetInnerHTML`、`catch { return mockData }`；
- 不新增 `LEGACY_ALLOWLIST`；现有 `corsReflection` 白名单只减不增；
- SSE/鉴权不得使用 `?token=`；前端远程访问令牌只通过 `Authorization: Bearer` 或 fetch 流读取，SSE 使用 fetch stream 而非 URL 查询参数；
- 字体使用本地/系统降级栈，不引入外部字体 CDN；不恢复自定义光标隐藏系统指针；
- 所有真实数据来自既有 shared 契约 API；不得新增平行 API/平行表/旁路 AI 通道；不得把测试数据写入 `data/` 或 `vault_sandbox/`；
- 每个切片必须独立 `npm run verify` 通过、更新需求记录、产生干净提交；不得跨 Phase 夹带。

### 4. 方案

Phase 2 拆为 5 个切片，逐片验证与提交：

1. **Slice 2.1 · React 底座迁移与同源托管**
   - 新建 `apps/web/package.json`、`tsconfig.json`、`vite.config.ts`、`index.html` 与最小 React 入口；
   - 删除 `apps/web/index.html` 原静态入口、`apps/web/js/*`、`apps/web/css/*` 与 `apps/server/public/index.html`；
   - Core `GET /` 只托管 `apps/web/dist/index.html`；未构建时返回显式 503 JSON；移除旧回退；
   - `npm run verify` 增加 Web 构建/测试；守卫扫描覆盖 `apps/web/src`，增加硬编码色值/未消毒 HTML/旧静态残留检查；
   - 更新启动脚本、README、AGENTS 与需求索引。
2. **Slice 2.2 · Design System 与无障碍修复**
   - 将 Loop 令牌迁入 `apps/web/src/design-system/tokens.css`，调整 `--ink-3`/`--ink-4`/`--accent`/`--ok`/`--warn`/`--err` 满足 WCAG AA 4.5:1；
   - 建立 base/components/motion 样式与 `motion.ts`；实现三档动效、系统 reduced-motion 降级、静止即停帧的点阵 Canvas；
   - 以受控 React 组件封装 Portal 下拉、居中弹层、Toast 撤销、Skeleton、FLIP 工具与设计系统验证页；
   - 通过自动化对比度/令牌测试。
3. **Slice 2.3 · AppShell 外壳**
   - 迁移 Zustand UI store 与 React Query 基础；实现 Hub/Spoke 空间切换、顶栏面包屑、主题/动效档位、通知入口、健康/SSE 状态；
   - 全局 SSE Bridge 使用 fetch stream + `Authorization`，按事件类型失效 TanStack Query 缓存；
   - 真实 `health` / `plugins` / `proposals` 查询与错误/空态。
4. **Slice 2.4 · 全局搜索、通知与页面骨架**
   - `Cmd/Ctrl+K` 命令面板接入真实 tasks/goals/memories/sessions/knowledge 搜索；
   - 通知中心展示真实待决策 Proposal；总览页展示 Core/Worker/SSE、插件与模块入口；
   - 模块占位页明确标注 Phase 3 接入范围，不使用假数据。
5. **Slice 2.5 · Phase 2 Exit Gate**
   - 浏览器实测 1440/1200/≤780、明暗双主题、动效三档与 `prefers-reduced-motion`；
   - 验证静止 CPU < 1%、无溢出/遮挡、SSE 与搜索为真实数据；
   - 回填完整测试证据、风险、提交号与验收状态。

### 5. 测试用例

| 用例 | 内容 | 方式 | 输入与预期 | 结果 |
|---|---|---|---|---|
| TC-P2-01 | 全量门禁 | 命令 | `npm run verify` 退出码 0；shared → guardrails → web → server → python 全部通过 | 通过（Web 23/23、TS 76/76（26 文件）、Python 25/25；guardrails OK） |
| TC-P2-02 | Web 构建产物 | 命令 | `npm --prefix apps/web run build` 生成 `apps/web/dist/index.html` 与 assets | 通过（Vite 5.4.21；产物 index-DkwxaI14.js / 418.21 kB） |
| TC-P2-03 | 同源托管 | Core 测试 | 存在 dist 时 `GET /` 返回 React 入口、`/assets/*` 可读、SPA 深链回退；缺失 dist 时返回 503 `WEB_UI_NOT_BUILT` | 通过（phase2-web-hosting.test.ts 2/2） |
| TC-P2-04 | 旧静态清除 | guardrails | `apps/web/js`、`apps/web/css`、`apps/server/public/index.html` 不存在；扫描不到假数据/旧 `innerHTML` | 通过（guardrails 含 webLegacyPrototype，未新增白名单） |
| TC-P2-05 | 令牌对比度 | Vitest（Node） | 浅/深主题关键文本令牌对对应表面 ≥ 4.5:1；`prefers-reduced-motion` 规则存在 | 通过（tokens.test.ts 4/4；明暗 × 8 文本 × 5 表面 + 按钮前景） |
| TC-P2-06 | 硬编码/未消毒 HTML | guardrails | `apps/web/src` 扫描 0 命中（`tokens.css` 允许令牌色值） | 通过（guardrails OK；仅 corsReflection 1/1 允许） |
| TC-P2-07 | SSE 安全与解析 | Vitest（Node） | SSE URL 不含 token 查询参数；跨 chunk/多行 data 正确解析；事件失效缓存 key 正确 | 通过（sse.test.ts 7/7；另在真实 Core 上验证 proposal.created 实时 Toast/缓存刷新） |
| TC-P2-08 | 三档动效 | 浏览器/手动 | 完整/克制/关闭三档切换后核心交互可用；系统 reduced-motion 下装饰动效停止 | 通过（动画 0.52s / 0.286s / 1e-06s；三档 Ctrl+K 开关可用；系统 reduce → off / 1e-06s） |
| TC-P2-09 | 响应式 | 浏览器/手动 | 1440、1200、≤780 三档明暗主题无横向溢出、无遮挡、无文字截断 | 通过（6 张截图；各档 scrollWidth=clientWidth；可见越界元素 0；侧栏/主区与顶栏/视图间距 12/8px） |
| TC-P2-10 | 空闲性能 | 浏览器/手动 | 静止 10 秒后无持续 rAF/Canvas 重绘，CPU < 1% | 通过（10s TaskDuration 0.001715s ≈ 0.017%，rAF=0） |
| TC-P2-11 | 真实数据搜索与通知 | 浏览器/手动 | 造真实 task/goal/memory 后 Cmd+K 可搜索到；通知中心展示真实 pending proposal | 通过（真实任务/目标/记忆/会话/知识库五源分组；通知中心 + Proposal 只读预览 + SSE 刷新） |

### 6. 验收标准

- [x] `apps/web` 为 React 19 + Vite + TypeScript + TanStack Query + Zustand 工程，旧静态原型与 `apps/server/public/index.html` 已删除；
- [x] Core 同源托管 `apps/web/dist`，缺失构建时显式报错；
- [x] 设计系统令牌、组件、三档动效、系统 reduced-motion、静止停帧 Canvas 全部落地；
- [x] AppShell 含空间切换、面包屑、Cmd+K 搜索、主题/动效、通知、SSE 桥；
- [x] 明暗主题、1440/1200/≤780 响应式、WCAG AA；无硬编码色值、无未消毒 `innerHTML`；
- [x] 空闲 CPU < 1%，真实数据接口与 SSE 接入无 Mock；
- [x] `npm run verify` 全部通过并有完整证据；需求索引与 README 已更新。

### 7. 实施记录与验证

- 2026-12-19：完成 Phase 2 范围审计与切片计划；尚未修改代码。后续切片按计划提交并回填命令输出、浏览器证据与提交号。

**Slice 2.1 实测（2026-12-19，React 底座 + 同源托管）**

- 新建 `apps/web/package.json` / `tsconfig.json` / `vite.config.ts` / `index.html` / `src/main.tsx` / `src/App.tsx`；Vite 使用 5.4.21（与根 workspace 的 Vitest 2.1 工具链对齐，避免重复 Vite 类型冲突）。
- 删除旧 Loop 静态原型：`apps/web/js/*`、`apps/web/css/*`、`apps/web/favicon.svg`（迁至 `apps/web/public/favicon.svg`）、`apps/server/public/index.html`。
- Core `GET /` 只读取 `apps/web/dist/index.html`；缺失返回 503 `WEB_UI_NOT_BUILT`；`webUiMode` shared 枚举改为 `react-spa | not-built`。
- `npm run verify` 已加入 Web build（含 tsc）与 Vitest；`guardrails.mjs` 扫描 `apps/web/src`，新增 `webHardcodedColor` / `webUnsafeHtml` / `webLegacyPrototype`，未新增白名单。
- 实测：`npm run verify` 退出码 0；TS Vitest **74/74（25 文件）**，Python **25/25**；Web Vitest 暂无测试文件；guardrails 仅 `corsReflection 1/1`；`npm --prefix apps/web run build` 产出 dist。
- 新增测试：`phase2-web-hosting.test.ts` 2/2（同源 index/assets/SPA 回退/API 404；缺失 dist 显式 503）；测试用临时 `WEB_DIST_DIR`，不触碰真实 `data/`。
- 本切片提交：`120f261` `refactor(phase2): migrate react web base and same-origin hosting`。

**Slice 2.2 实测（2026-12-19，Design System 与无障碍修复）**

- 新增 `apps/web/src/design-system/`：`tokens.css`、`base.css`、`motion.css`、`components.css`、`motion.ts`，以及 `Portal`、`DropdownMenu`、`Dialog`、`QuickCaptureDialog`、`ClosureProofDialog`、`CopilotPanel`、`ToastRegion`、`Skeleton`、`FlipList` 等受控 React 组件。
- 新增 `DesignSystemPage` 与 `design-system.css`，页面包含令牌/字体/三档动效/浮层/Toast/骨架/FLIP 验证区；无业务假数据。
- 浅色关键令牌调整：`--ink-3 #5F5F6A`、`--ink-4 #666670`、`--accent #B93B0B`、`--ok #0A7354`、`--warn #8F5C00`、`--err #C22B31`；深色 `--ink-3 #92919C`、`--ink-4 #8A8994`、`--accent-ink #141418`。`docs/DESIGN_SYSTEM.md` 已同步并增加 Phase 2 实现说明。
- 动效：`data-motion` 三档、`@media (prefers-reduced-motion: reduce)`、`[data-motion="off"]` 停止迭代；`motion.ts` 与 CSS 令牌基准值由测试同步。移除隐藏系统光标的旧做法。
- 守卫：`apps/web/src` 除 `tokens.css` 外无硬编码 hex、无 `dangerouslySetInnerHTML`/`innerHTML =`；未新增白名单；`.playwright-cli/` 加入忽略。
- 实测：`npm run verify` ALL GREEN；Web Vitest **8/8（2 文件）**（`tokens.test.ts` 4、`motion.test.ts` 4）；TS Core **74/74（25 文件）**；Python **25/25**。
- 浏览器实测（Chrome，经 `npx --no-install playwright-cli`，本地 `apps/web/dist` 4377 服务）：
  - 主题 Dropdown 打开/切换成功，`data-theme` 从 light 变为 dark；QuickCapture 打开、填标题、提交后 dialog 关闭且回调 payload 正确；ClosureProof 选择 link、填写链接与说明、提交后 payload 正确；Toast 生成后 300ms 内点击撤销得到“已撤销”；Copilot 打开后 Esc 关闭；打开 QuickCapture 时 body 滚动锁定、关闭后恢复；FLIP 列表添加后条目数 3→4（无异常）。
  - 三档切换得到 `data-motion=reduced/off`；模拟 `prefers-reduced-motion: reduce` 并清 localStorage 重载后得到 `data-motion=off`，`animation-duration` 约 `1e-06s`。
  - 截图证据：[浅色 1440](<artifacts/slice-2.2-light-1440.png>)、[深色 1440](<artifacts/slice-2.2-dark-1440.png>)、[浅色 780](<artifacts/slice-2.2-light-780.png>)。
- 本切片提交：`35f5696` `refactor(phase2): establish loop design system`。

**Slice 2.3 实测（2026-12-19，Hub & Spoke AppShell）**

- 新增 `api/client.ts`（`CoreHealthSchema` / `PluginListResponseSchema` / `ProposalListResponseSchema` 解析）、`api/sse-bridge.ts`（fetch stream + Bearer 头）、`stores/ui-store.ts`（主题/动效/路由/SSE/Toast/Token）、`app/routes.ts` 与 AppShell 组件：`Sidebar`、`WorkspaceSwitcher`、`Topbar`、`NotificationsMenu`、`PointerField`、`CommandPalette`、`AuthTokenDialog`。
- 页面支架：`OverviewPage`（真实 health/plugins/pending proposals）、`SystemStatusPage`、`ModulePlaceholder`、`SpokePlaceholder`；所有数据来自真实 API，无假任务、假日程与假计数。
- 修复同源托管关键缺陷：`.env` 的 `ALLOWED_ORIGINS` 曾不包含 Core 3891，导致同源 ES module/CSS 请求携带 Origin 时被 403。`config.ts` 现在总是把由 `SERVER_PORT` 显式生成的本机 Core origin 纳入白名单（非反射任意 Origin）；新增测试验证 own origin 放行、未知 Origin 拒绝。
- PointerField 仅在挂载/尺寸/主题/指针变化时绘制单帧，静止不保留 rAF；SSE 桥使用 fetch + Authorization，无 `?token=`；pending 查询使用规范状态 `pending_approval`。
- 实测：`npm run verify` ALL GREEN；Web Vitest **19/19（4 文件）**（routes 4、sse 7、tokens 4、motion 4）；TS Core **75/75（25 文件）**；Python **25/25**；guardrails 仅 `corsReflection 1/1`。
- 真实浏览器证据（本机 Chrome + 临时 SQLite/Vault 的 Core 3891 与 Worker 8001；未触碰 `data/`）：
  - 同源打开控制台 0 console error；导航「01 探索与设计」→ `#/hub/explore`，Ctrl+K 输入「记忆」回车 → `#/hub/memory`；通知菜单显示真实 `task.create` proposal；工作空间切换至 `video-studio` 显示真实 manifest 权限标签；系统状态页显示 Core/AI Worker/SSE/远程鉴权 metric。
  - 主题按钮切到 dark，动效菜单切到 reduced；auth token 对话框保存后 localStorage 值更新并出现「访问令牌已更新」Toast；随后清除 token 重载。
  - 通过浏览器内 POST 创建第二条真实 proposal 后，SSE 推送「新的待决策提案」Toast 且通知计数 2；说明事件桥与 Query 缓存刷新链路工作。
  - 1440/1200/780 三档 `document.documentElement.scrollWidth == clientWidth`、`.loop-view` 无横向溢出（1200 时 `.loop-view` client/scroll 均 916，780 均 692）。
  - 截图证据：[AppShell 浅色 1440](<artifacts/slice-2.3-light-1440.png>)。
- 本切片提交：`9e4abe2` `refactor(phase2): rebuild loop app shell`。

**Slice 2.4 实测（2026-12-19，全库搜索与 Proposal 预览）**

- `api/client.ts` 新增任务/目标/记忆/会话/知识库只读查询；`app/search.ts` 并行聚合五源，任务/目标客户端按标题、说明、标签过滤，其余走真实搜索接口；每源独立失败隔离、每源最多 5 条、查询少于 2 字符不发起请求。
- `CommandPalette` 接入 200ms 防抖、分组结果、加载/空态/错误、键盘上下与 Enter、点击跳转；真实查询结果按任务/目标/记忆/会话/知识库分组展示。
- `NotificationsMenu` 点击提案打开 `ProposalPreviewDialog` 只读预览（operation、target、risk、rationale、payload）；批准/拒绝仍明确留待 Phase 3。
- 修复后端中文子串检索：`memory-service.searchMemories` 将 FTS5 结果与 SQL `instr(lower(content), lower(q))` 取 OR，避免 unicode61 把连续中文识别为单 token 导致「视频」等子串查不到；新增 `phase2-memory-search.test.ts` 1 个用例。SSE 数据事件同时失效 `['global-search']`。
- 实测：`npm run verify` ALL GREEN；Web Vitest **23/23（5 文件）**（含 search 4、sse 7、routes 4、tokens 4、motion 4）；TS Core **76/76（26 文件）**；Python **25/25**；guardrails OK。
- 真实浏览器证据（临时库中创建真实 task/goal/memory/knowledge/session）：
  - Cmd+K 搜索「视频」返回 5 个分组、6 条结果：任务（视频工作台验收任务）、目标（视频内容系统）、2 条记忆、会话（通过 linkedTask 命中）、知识库（视频方法论文档）。
  - 鼠标点击会话结果 → `#/hub/explore`；重新打开搜索后 ArrowDown + Enter → `#/hub/goals`；`Escape`/结果点击均关闭弹层。
  - 通知中心真实 proposal 打开只读预览，显示 task.create / R2 / rationale / payload；关闭后 dialog 计数回到 0。
  - 截图证据：[搜索与跳转 1440](<artifacts/slice-2.4-search-1440.png>)。
- 本切片提交：`eea7752` `refactor(phase2): add global search and proposal preview`。

**Slice 2.5 实测（2026-12-19，Phase 2 Exit Gate）**

- `npm run verify` ALL GREEN：Web Vitest **23/23（5 文件）**、TS Core **76/76（26 文件）**、Python **25/25**；guardrails 仍仅 `corsReflection 1/1`。
- 浏览器（本机 Chrome + 临时 Core/Worker）：生成 6 张 1440/1200/780 × light/dark 截图；六组均 `scrollWidth == clientWidth`、可见越界元素 0；侧栏-main / topbar-view 间距分别 12/8、12/8。
- 动效：三档页面入场动画 0.52s / 0.286s / 1e-06s，三档下 Ctrl+K 打开与 Esc 关闭均成功；系统 reduced-motion 下 1e-06s 且 `data-motion=off`。
- 空闲：10 秒 CDP `TaskDuration` 增量 0.001715s（约 0.017%）、`ScriptDuration` 0.000202s（约 0.002%）、rAF 计数 0。
- 完整门控与残留风险见 [Phase 2 Exit Gate](<phase2-exit-gate.md>)。
- 本切片提交：`docs(phase2): close phase two`。

### 8. 风险与未决

- Phase 2 不实现六大 Hub 业务页与 Spoke 流水线，占位页必须在 Phase 3/4 替换；不得用假数据填充；
- 浏览器 Exit Gate 需要本机 Chrome/Playwright 环境，若不可用则以可复现脚本 + 手工记录作为证据并明确标注环境限制；
- React 19 依赖安装需更新根 `package-lock.json`，必须确认锁文件变更只来自 Web 工作区；
- 旧 `8766` CORS 白名单可在后续清理；本阶段先确保同源与 Vite 5173 正常。
