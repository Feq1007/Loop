# REQ-20261219-05 Loop 最新设计基线对齐（Phase 2 纠偏）

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261219-05 |
| 状态 | 已完成（最新设计基线纠偏；2026-12-19） |
| 优先级 | P0 |
| 涉及模块 | `apps/web`、`apps/server`（仅复用既有 API）、`packages/shared`（只读类型推导）、`docs/` |
| 提出日期 | 2026-12-19 |
| 来源 | 用户纠偏：「完全不对，你看看最新版的设计，和你这个完全不一样。」设计参考位于 `D:\1.AINative\projects\WorkPlatformDesign\_compare\new-demo\新工作台demo\demo` |
| 关系 | 纠正 [REQ-20261219-04 Phase 2](../REQ-20261219-04-phase2-react-shell/README.md) 对最新 Loop 设计还原不到位的问题；后续业务页仍按 [重构总计划](../../refactor/refactoring_master_plan.md) 进入 Phase 3/4 |
| 设计审计 | [design-gap-audit.md](<design-gap-audit.md>) |

### 1. 需求背景

Phase 2 在 2026-12-19 完成时，依据的是 `docs/DESIGN_SYSTEM.md` 中 12 月 17 日版本的 Loop 规范。用户随后指出实现与最新设计「完全不一样」。复核发现，设计仓的 `_compare/new-demo/新工作台demo/demo` 已在 12 月 18 日更新：

- 布局改为全高、贴边的 248px 侧栏 + 64px 顶栏，而不是内缩的卡片式后台壳子；
- 顶栏固定包含空间面包屑、居中搜索、快速记录、时间记录、副驾驶、动效设置、主题、提醒和头像；
- 侧栏包含品牌、工作空间切换、六步闭环导航、工坊入口、本周闭环卡；
- 首页是编辑排版风格的「今日」：大字号衬线标题、AI 建议 Deck、闭环轨道、今日待办与时间线；
- 设计目录中的动效数量已从 28 项扩展到 32 项，并新增首页氛围、时间记录、时间字段等能力。

旧实现把「今日」做成了系统状态仪表盘，并用内缩卡片、顶部状态胶囊替代了最新外壳，因此视觉和结构都不符合最新基线。用户明确要求以最新设计为准，本需求据此重新建立视觉基线并纠偏。

### 2. 场景

1. 用户打开默认入口 `#/hub/today`，第一屏应与最新设计 demo 的「今日」一致：暖纸感/夜间工作室背景、点阵画布、左侧固定导航、顶栏搜索和快捷入口、大标题、闭环轨道、AI 建议、今日待办与时间线。
2. 用户在 1440px、1200px、780px 以及更窄的窗口下使用；≤900px 时侧栏收起为可关闭的抽屉，正文占满可用宽度。
3. 用户在浅色与深色主题、完整/克制/关闭动效之间切换；设置项和系统 reduced-motion 仍然生效。
4. 用户点击顶栏「快速记录」「时间记录」「副驾驶」、全局 `Ctrl/Cmd+K` 搜索、通知中心和头像菜单，入口可见且不依赖假数据。
5. 今日页只能展示来自真实 Core API 的任务、提案、时间记录、日程与工坊数据；无数据时展示明确的空态，不出现演示日期、演示人名、演示任务或 `catch { return mockData }`。
6. 用户切换侧栏导航、工作空间与顶栏入口时，路由、键盘焦点、移动端抽屉和关闭行为保持可用。

### 3. 约束

- 最新设计 demo 仅作为视觉与交互参考；不得把其静态 `app.js`、内联假数据或 `data-bridge.js` 当作生产实现；
- 不修改 `docs/archive/`、`legacy/v2/`；不恢复旧静态前端；
- 不新增平行 API、平行表或旁路 AI 通道；只使用 `packages/shared` 中已有的任务、提案、时间记录、日历、复盘、插件与健康契约；
- `apps/web/src` 除 `design-system/tokens.css` 外不得出现硬编码十六进制色值，不得出现未消毒 `innerHTML`/`dangerouslySetInnerHTML`；
- 字体优先使用本机/本地字体，不引入运行时外部字体 CDN；
- 自定义光标继续停用；点阵背景与拖尾只在指针移动时渲染，静止时不得保留 rAF 循环；
- SSE 继续使用 fetch stream + `Authorization: Bearer`，不使用 `?token=`；
- 所有测试使用临时 SQLite/Vault；不写入 `data/`、`vault_sandbox/` 或 `runtime/`。

### 4. 方案

外壳与默认首页互相依赖（AppShell 的默认入口就是 TodayPage），因此作为一个纠偏切片交付，不拆成不可运行的中间状态：

1. **最新 Loop 外壳**
   - 重写 AppShell 布局为最新 demo 的全高 248px 侧栏 / 64px 顶栏 / 独立滚动主视口，主内容最大 1440px；
   - 侧栏：品牌、工作空间切换、今日、六步导航、四个真实工坊；
   - 顶栏：模块面包屑、居中搜索、快速记录、时间记录、副驾驶、动效设置、主题、提醒、头像菜单；
   - 动效设置包含完整/克制/关闭三档与背景/拖尾/弹幕开关；自定义光标继续停用；
   - 移动端 ≤900px 抽屉导航；≤1100px 图标侧栏；≤780px 紧凑顶栏；
   - 系统状态与访问令牌收进头像菜单；品牌灯展示真实 Core/Worker/SSE 连接状态；
   - 静止 2 秒后暂停高开销装饰动画，指针/键盘/滚轮/触摸活动后恢复；点阵、拖尾继续保持事件驱动、静止停帧。
2. **今日页**
   - 以最新 demo 的「今日」结构重做默认页：Serif 大标题、实时上下文、输入框、快捷 chips、闭环轨道、待决策 Deck、今日待办、时间线、工坊快捷入口；
   - 所有数据来自真实 API：`/health`、`/plugins`、`/proposals`、`/tasks`、`/time-entries`、`/calendar/window`、`/review/metrics`、`/memories`、`/goals`；
   - 待决策 Deck 使用真实 `pending_approval` 提案；无提案时展示真实空态；点击可打开只读提案预览；
   - 今日待办按今日 due/plan/doing/逾期与完成事实取自真实任务；时间线来自真实日历分配与时间记录；
   - 输入框与全局快速记录使用真实 `POST /api/v1/tasks/idea`，不伪造 AI 对话回复；
   - 不实现尚未进入 Phase 3 的完整探索对话、目标规划、排期、专注计时、审批执行与记忆收件箱流程。
3. **设计底座补充**
   - 增加首页/轨道/Deck/弹幕样式与本地字体（Bricolage Grotesque、JetBrains Mono；中文 Noto 使用本机字体）；
   - 按钮主样式按最新设计改为 ink 反色，hover 转 accent；工具栏图标按钮改为圆角方形；
   - 补充时间记录只读弹层、系统状态/访问令牌头像菜单、动效设置弹出层与 `N`、`Ctrl+J` 快捷键；
   - 保留 32 项动效目标；本轮落地首页/轨道/Deck/弹幕/时间条/标签 chips 等首页相关能力，完整 32 项图谱页仍待后续设计系统切片。
4. **验证**
   - 自动化：`npm run verify`，新增日期/周次/时长单元测试；
   - 浏览器：1440/1200/780 × light/dark、抽屉、主题、三档动效、系统 reduced-motion、静止性能；
   - 真实数据：临时 SQLite/Vault + 真实 API 写入任务、提案、目标、记忆、时间记录；另起空库验证空态。

### 5. 测试用例

| 用例 | 内容 | 方式 | 输入与预期 | 结果 |
|---|---|---|---|---|
| TC-FD-01 | 外壳视觉对齐 | 浏览器/手工 | 1440px 下侧栏 248px、顶栏 64px、正文最大 1440px；与最新 demo 截图并排比对，结构、字体层级、留白一致；核心区块与最新 demo 几何位置一致（Hero 148/440、Deck 608/158、今日网格 782） | 通过；[light](<artifacts/fidelity-1440-light.png>)、[dark](<artifacts/fidelity-1440-dark.png>) |
| TC-FD-02 | 响应式与抽屉 | 浏览器/手工 | 1200/780px 无横向溢出；≤900px 侧栏抽屉可打开、遮罩关闭、点击导航自动关闭 | 通过；文档/视口/页面/顶栏 scrollWidth=clientWidth，可见越界元素 0；抽屉打开后点击导航回到今日并关闭 |
| TC-FD-03 | 真实数据今日页 | 浏览器/手工 | 临时库创建 9 条任务（含今日、已完成、inbox 闪念）、1 个目标、3 条待决策提案、4 条时间记录；今日页展示真实计数与内容；刷新不丢失；空库（端口 3892）显示 0 项、无提案、无待办、无时间线记录，不出现假数据 | 通过；空库证据 [fidelity-empty](<artifacts/fidelity-empty-1440-light.png>) |
| TC-FD-04 | 快捷入口与只读预览 | 浏览器/手工 | 点击顶栏快速记录创建 idea 任务；今日输入框提交创建真实 idea；Ctrl+K 搜索 `MCP` 返回真实任务；通知中心显示 3 条真实待决策提案；时间记录打开并展示真实 2h30m / 4 条；待决策 Deck 可切换并打开预览；副驾驶打开非阻断摘要；`N`、`Ctrl+J` 快捷键生效 | 通过；[时间记录](<artifacts/fidelity-time-records-1440-light.png>)、[搜索](<artifacts/fidelity-search-1440-light.png>)、[副驾驶](<artifacts/fidelity-copilot-1440-light.png>) |
| TC-FD-05 | 外观与静止性能 | 浏览器/手工 | light/dark、full/reduced/off 均可切换；系统 reduced-motion → off；静止 10 秒无持续 rAF，CPU < 1% | 通过；页面动画 0.52s / 0.286s / 1e-06s；系统 reduce → `data-motion=off`、动画 1e-06s；静止 10s `TaskDuration` **0.001987s（0.1987%）**、`ScriptDuration` 0.00108s（0.0108%）、rAF **0** |
| TC-FD-06 | 工程门禁 | 命令 | `npm run verify` 退出码 0；Web/TS/Python 测试全部通过；guardrails 无新增白名单 | 通过；Web Tests **27/27（6 文件）**、TS Core **76/76（26 文件）**、Python **25/25**；ALL GREEN |
| TC-FD-07 | 安全与回归 | 命令 | 无硬编码 hex、无未消毒 HTML；SSE 不带 token 查询参数；既有搜索/通知/路由/SSE 测试通过 | 通过；guardrails 仅 `corsReflection 1/1`；SSE 7/7、搜索 4/4、路由 4/4、tokens 4/4、motion 4/4；未新增 allowlist |
| TC-FD-08 | 抽屉与移动导航 | 浏览器/手工 | 780px 抽屉打开后可见完整导航与工坊列表；点击遮罩/关闭按钮/Esc 可关闭 | 通过；[780 抽屉](<artifacts/fidelity-drawer-780-light.png>) |

**布局指标（来自最终构建）**

| 宽度/主题 | document scroll/client | `.loop-view` scroll/client | `.loop-page` scroll/client | `.loop-topbar` scroll/client | 可见越界元素 |
|---|---|---|---|---|---|
| 1440 light / dark | 1440 / 1440 | 1192 / 1192 | 1192 / 1192 | 1192 / 1192 | 0 |
| 1200 light / dark | 1200 / 1200 | 952 / 952 | 952 / 952 | 952 / 952 | 0 |
| 780 light / dark | 780 / 780 | 780 / 780 | 780 / 780 | 780 / 780 | 0 |

### 6. 验收标准

- [x] 外壳结构与最新 demo 一致：全高贴边侧栏、64px 顶栏、居中搜索、完整顶栏动作区、侧栏导航与本周闭环卡；
- [x] 默认「今日」页与最新 demo 的首屏结构一致，包含 Hero、闭环轨道、AI 建议 Deck、待办与时间线；
- [x] 所有首屏数据来自真实 API，不使用 demo 数据、假日期或假人名；空库显示真实空态；
- [x] 1440/1200/780px 响应式、明暗主题、动效三档、系统 reduced-motion、移动端抽屉通过验证；
- [x] 快速记录/搜索/通知/时间记录/副驾驶入口可见且行为明确，不出现死按钮；
- [x] 静止 CPU < 1%，rAF 为 0，无持续 Canvas 空转；
- [x] `npm run verify` 全部通过，需求记录与索引已回填。

### 7. 实施记录与验证

- **审计**：对比 12 月 18 日最新 demo 与提交 `139f510` 的 React 实现，形成 [design-gap-audit.md](<design-gap-audit.md>)。
- **实现**：
  - 重写 `AppShell`：`app-shell.css` 全高布局、侧栏/顶栏/响应式、`AppearanceMenu`、`ProfileMenu`、`PointerTrail`、静止检测；
  - 新增 `TodayPage` 与 `today.css`：真实任务/提案/时间/日历/目标/记忆查询，轨道、待决策 Deck、今日待办、时间线、工坊入口；
  - 新增 `TimeRecordsDialog` 与 `time-records.css`：只读时间事实汇总；
  - `api/client.ts` 增加 `listTimeEntries`、`getCalendarWindow`、`getReviewMetrics`、`createIdeaTask`；`packages/shared` 增加 `CreateIdeaTaskInput` 类型别名；
  - 本地字体：Bricolage Grotesque、JetBrains Mono；中文 Noto/Source Han 使用本机 fallback；无运行时字体 CDN；
  - 删除已被替代的 `OverviewPage.tsx`，`today` 路由改由 `TodayPage` 承担；
  - `design-system/tokens.css` 增加 `--danmaku-*`；`components.css` 对齐最新按钮/图标/开关；`motion.css` 增加首页轨道、Deck、弹幕、脉冲等关键帧并补齐 off/reduced 清理；新增 `home.css`；
  - 新增 `apps/web/tests/format.test.ts` 4 个日期/周次/时长/问候用例。
- **验证命令**：`npm run verify` → **ALL GREEN**：
  - Web Vitest **27/27（6 文件）**；
  - TS Core Vitest **76/76（26 文件）**；
  - Python unittest **25/25**；
  - guardrails 仅允许既有 `corsReflection 1/1`，无新增白名单。
- **浏览器验证（本机 Chrome + Playwright CLI 0.1.8，临时 SQLite/Vault）**：
  - 1440/1200/780 × light/dark 六组：`document`、`.loop-view`、`.loop-page`、`.loop-topbar` 全部 `scrollWidth === clientWidth`，可见越界元素 0；
  - 主题与动效：页面入场动画 0.52s / 0.286s / 1e-06s；系统 reduce → `data-motion=off`、`1e-06s`；`N` 打开快速记录、`Ctrl+J` 打开副驾驶、`Ctrl+K` 打开搜索；
  - 空库运行在 3892 端口，今日页显示 0 项、0 条提案、0 条时间线记录，闭环轨道显示第 1 步「从闪念开始」，无假数据；
  - 静止性能：等待 2 秒 idle 后 10 秒 CDP 测量，`TaskDuration` **0.001987s（0.1987%）**，`ScriptDuration` **0.00108s（0.0108%）**，rAF 0；danmaku/trail/pointerBackground 均开启；
  - 快速记录通过 `POST /api/v1/tasks/idea` 写入临时库并出现在任务列表；今日输入框同样写入；时间记录读取 4 条真实记录共 2h30m；Deck 预览读取真实提案。
- **证据**：
  - 响应式：[1440 light](<artifacts/fidelity-1440-light.png>)、[1440 dark](<artifacts/fidelity-1440-dark.png>)、[1200 light](<artifacts/fidelity-1200-light.png>)、[1200 dark](<artifacts/fidelity-1200-dark.png>)、[780 light](<artifacts/fidelity-780-light.png>)、[780 dark](<artifacts/fidelity-780-dark.png>)
  - 交互：[时间记录](<artifacts/fidelity-time-records-1440-light.png>)、[搜索](<artifacts/fidelity-search-1440-light.png>)、[副驾驶](<artifacts/fidelity-copilot-1440-light.png>)、[780 抽屉](<artifacts/fidelity-drawer-780-light.png>)、[空库](<artifacts/fidelity-empty-1440-light.png>)
  - **实现提交**：`0817665` `refactor(phase2): align shell and today with latest loop design`（该提交已包含本需求的实现、截图证据、需求索引与文档；本行提交号为后续回填）。

### 8. 风险与未决

- 最新 demo 的「设计系统 → 动效图谱」32 项完整页面尚未迁移；侧栏尚未加入该导航分组，也没有制造假页面；完整图谱页应在后续设计系统切片补齐；
- 六大 Hub 业务页（探索对话、目标规划、时间安排、执行跟踪、复盘、记忆收件箱）仍按 Phase 3 计划逐页真实接入；本轮只把默认「今日」页按最新设计前置纠偏，未伪造其余页面；
- 真实 AI 对话、提案批准/拒绝、专注计时与 `time_entries` 自动落库仍属于 Phase 3；本轮时间记录仅只读展示真实时间事实；
- 最新 demo 的「AI 已整理今天的上下文」文案未照搬，因为本轮没有 AI 摘要生成；实际实现使用真实的本地上下文与数据驱动标题；
- 最新 demo 的「接受调整」按钮未照搬，避免在 Phase 3 审批流与原子执行前制造假批准；当前为「查看提案」只读预览；
- 本机 Chrome 的 CDP `TaskDuration` 是主线程 CPU 代理指标，并非 Windows 任务管理器 CPU；测量在 1440 light/full、idle 2 秒后采集；
- 浏览器验证使用临时 SQLite/Vault；真实 `data/` 与 `vault_sandbox/` 未迁移、未触碰；Worker 未在临时环境启动，头像菜单显示 Worker 离线；
- Bricolage Grotesque / JetBrains Mono 以本地 woff2 随包发布；中文依赖本机 Noto/Source Han 字体，缺失时降级到系统衬线/无衬线；
- 自定义光标在最新 demo 中存在，但本仓继续遵守 Phase 2 的无障碍决策，永久停用。
