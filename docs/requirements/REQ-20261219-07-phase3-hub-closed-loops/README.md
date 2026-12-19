# REQ-20261219-07 Phase 3：个人主控台（Hub）6 大核心闭环全真接入

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261219-07 |
| 状态 | 已完成（2026-12-19） |
| 优先级 | P0 |
| 涉及模块 | `apps/web`、`apps/server`（会话流式传输 / 目标编辑）、`packages/shared`（流式事件与输入类型）、`docs/` |
| 提出日期 | 2026-12-19 |
| 来源 | 用户指令「按照计划把 phase3 全实现了」+ 三条附加约束：对话改为流式、快收集快捷键改为 Alt+N、所有页面设计对齐 Phase 2 的 Loop demo，不得自主创新 |
| 依据 | [重构总计划 Phase 3](../../refactor/refactoring_master_plan.md#phase-3--个人主控台hub6-大核心闭环全真接入预计-57-天)、[PRODUCT_V4.md](../../PRODUCT_V4.md)、[DESIGN_SYSTEM.md](../../DESIGN_SYSTEM.md)、设计参考 `D:\1.AINative\projects\WorkPlatformDesign\_compare\new-demo\新工作台demo\demo` |
| 执行计划 | [implementation-plan.md](implementation-plan.md) |
| 实现提交 | `ce862e8` `feat(phase3): deliver six hub loops, streaming chat and alt+n capture` |

### 1. 需求背景

Phase 0–2 已完成：Core 契约/领域收敛完成，React 19 + 设计系统 + AppShell + 真实今日页已落地。但六个 Hub 业务页仍是 `ModulePlaceholder` 占位，无法完成日常闭环。总计划要求 Phase 3 按依赖顺序以垂直切片逐页接入真实 API，做到零假数据、刷新不丢、每天可用。用户同时要求：

1. 会话对话改为流式（SSE）；
2. 全局快收集快捷键由 `N` 改为 `Alt+N`；
3. 所有页面视觉/结构与 Phase 2 使用的最新 Loop demo 对齐，不自主发明版式；
4. 完整实现 Phase 3 的 4 个切片。

### 2. 场景

1. **探索与设计（3.1）**：新建课题 → 输入想法/链接/上传附件 → 实时看到流式回复与解析任务进度 → 历史课题续聊 → 右栏三态画布（意图与资料 / 方案对比 / 立项档案）→ 确认立项为 Idea 任务、转目标分类或挂载目标。
2. **全局快收集（3.1）**：任意页面 `Alt+N` 打开居中快收集，输入内容可含链接或选择文件，提交后创建会话并进入探索页；解析与对话均走真实接口。
3. **今日 + 执行跟踪（3.2）**：今日页展示真实待办、提案、时间线，并可开始/停止专注计时自动写入 `time_entries` 与任务工时；执行跟踪页按范围/状态/优先级/空间/关键词筛选真实任务，阻塞由真实依赖推导，支持开始任务与 check/file/link/note 分级闭环证明。
4. **目标规划 + 时间安排（3.3）**：多目标横向栏与目标详情（阶段/里程碑/行动）；就地编辑目标（PATCH）；周视图读取真实日历分配，待排期任务由确定性排期接口一键无冲突排期并提交版本。
5. **复盘评估 + 记忆沉淀 + 副驾驶（3.4）**：按周/月/季读取真实 `review/metrics`（热点、分类、目标进展、时间偏差）；记忆收件箱确认/忽略/纠正/删除真实候选与已确认记忆；副驾驶通过统一 Python Runtime 流式对话，并可在通知/预览/副驾驶中批准或拒绝真实 Proposal（原子执行 + SSE 刷新）。
6. **失败场景**：Worker 离线、无数据、401 等显示真实错误/空态，不回退 Mock 或演示数据；解析中不允许立项时展示服务端错误。

### 3. 约束

- 页面视觉与布局以最新 Loop demo 为准：复制其页面/组件 CSS（`hub-base.css`、`hub-components.css`、`hub-pages.css`、`hub-intent.css`、`hub-responsive.css`）并在 `main.tsx` 全局引入，清除硬编码 hex；页面类名与 demo 对齐；
- 不引入假数据、演示日期/人名/计数；不实现「模拟发 GitHub 截图」等 demo 假能力；
- 不新增平行 API / 平行表 / 旁路 AI 通道；对话与副驾驶走现有会话 API 与统一 Python Runtime；
- 流式对话复用 `POST /api/v1/sessions/:id/messages`：`Accept: text/event-stream` 时返回 SSE，非流式仍返回原 JSON；流事件契约定义在 `packages/shared` 的 `SessionChatStreamEventSchema`；
- 新接口/字段/输入 Schema 先在 `packages/shared` 定义，再写后端与真库单测；前端只通过契约解析；
- 不修改 `docs/archive/`、`legacy/`、`apps/mobile/`；`LEGACY_ALLOWLIST` 未新增；
- `apps/web/src` 除 `tokens.css` 外不得出现硬编码 hex 色值、不得使用未消毒 `innerHTML`；新增 `--on-color` / `--mask-ink` 两个令牌；
- 测试只用临时 SQLite/Vault；浏览器验证使用隔离端口与临时数据目录，不触碰 `data/`。

### 4. 方案

- **3.1 探索与设计 + 流式对话 + 快收集**
  - 共享契约 `sessions.ts`：新增 `SessionChatStreamEventSchema`（`result` / `delta` / `step` / `message` / `done` / `error`）以及 `SendMessageInput`、`CreateSessionInput` 等类型；`tasks/goals/memory/proposals/schedule/time-entries.ts` 补输入类型别名。
  - Core 新增 `routes/session-chat-stream.ts`：`Accept: text/event-stream` 时先订阅 SSE 并缓冲，`handleUserChatTurn` 返回后写 SSE —— 同步模式（fast_lane/parse_task/parse_task_status）发 `result` → `delta*` → `done`；Runtime 模式（deep_worker）发 `result` 后转发 `run.*` 步骤事件，等到统一 Runtime 写回的 assistant `session.message` 或运行失败/超时（120s）时结束。错误在写头前以 400 JSON 返回。
  - `session-service`：`forceDeep / agentId / teamId` 的 Runtime 对话不再自动创建 Idea（避免每次 Agent 对话污染收件箱；立项走显式 confirm-idea）。
  - 前端 `api/session-stream.ts`（fetch + `Authorization: Bearer`，复用 `parseSseFrames`）与 `ExplorePage.tsx`：三栏布局（课题栏 / 对话 / 三态画布），真实 `sessions/history`、会话详情、消息、解析任务进度、`session space` 文件；立项确认（`confirm-idea`）、转分类（`promote`）与挂载目标（`linkTaskToGoal`）；附件上传走 `POST /sessions/:id/attachments`。
  - 快收集：`Alt+N` 触发；`QuickCaptureDialog` 增加文件选择；AppShell 提交时 `createSession → uploadSessionAttachment* → sendMessage`，带链接/附件时创建真实解析任务，并跳转 `Explore` 选中新会话。
- **3.2 今日 + 执行跟踪**
  - Today 页新增 `.focus-timer-bar`：只在实际计时期间每秒刷新；停止时调用 `POST /api/v1/time-entries`（真实 `durationSecs`、`startedAt`、`endedAt`），成功后失效时间/任务/复盘缓存；开始计时顺便把 todo/inbox 任务置为 doing。
  - `ExecutePage.tsx`：demo `.page[data-page="execute"]` 结构；统计来自真实任务；阻塞 = 未完成任务依赖了未完成上游任务（纯前端派生，不新增状态枚举）；范围/状态/优先级/空间/搜索筛选；开始（PATCH status doing）；复用 `ClosureProofDialog` 调 `POST /tasks/:id/closure-proof`；工坊链接仅在 `ownerPluginId` 真实存在时显示。
- **3.3 目标规划 + 时间安排**
  - 共享 `UpdateGoalInputSchema` + `PATCH /api/v1/goals/:id`（`goal-service.updateGoal`，支持 `expectedVersion` 乐观锁、递增 version、写 `goal.updated` 领域事件并广播 SSE）。
  - `GoalsPage.tsx`：demo `.page[data-page="plan"]` 结构；目标搜索与筛选、横向目标卡、Hero 进度（真实 progressPct）、阶段/里程碑/真实行动；就地编辑走 PATCH；新建目标；关联已有真实任务；「回 01 继续讨论优化」创建真实会话并跳转 Explore；规划体检只是基于真实逾期行动的确定性提示。
  - `SchedulePage.tsx`：demo `.page[data-page="schedule"]` 结构；本地周切换；`getCalendarWindow` 真实分配渲染到 7 日 × 14 小时网格（重叠按 lane 偏移）；`deriveBacklog` 从真实任务推导待排期；「无冲突排期」= `schedule/propose` → 展示冲突/未排列表 → `schedule/commit`；约束来自已确认记忆（无则不显示假 chip）。
- **3.4 复盘 + 记忆 + 副驾驶 + 审批**
  - `ReviewPage.tsx`：真实 `review/metrics`（完成率/估时偏差/分类/目标进展/重排热点/闭环亮点）；16 周热点图由真实 `time_entries` 聚合；「生成复盘」调用 `POST /review/generate` 展示服务端 narrative 与 proposedMemory，并可确认成真实记忆；
  - `MemoryPage.tsx`：待确认为 `confirmationStatus === 'inferred'` 的真实候选（忽略=reject，确认=confirm，全部确认循环调用）；已确认列表（`user_confirmed`）支持类型筛选/搜索/排序/卡片-列表切换、纠正、删除；
  - `CopilotChat.tsx` 替换原 `CopilotBrief`：真实会话（`agentProfile: copilot`）经 `streamSessionMessage` + `forceDeep: true` 走统一 Runtime；面板内展示真实 pending proposals 并可直接批准/拒绝；`ProposalPreviewDialog` 增加批准执行/拒绝按钮，成功后失效 proposals/tasks/goals/calendar/plans/review-metrics/memories/global-search 查询。
  - 删除 `ModulePlaceholder.tsx`、`CopilotBrief.tsx` 死代码。

### 5. 测试用例

| 用例 | 内容 | 方式 | 输入与预期 | 结果 |
|---|---|---|---|---|
| TC-P3-01 | 流式对话 | 服务端集成 + 浏览器 | `Accept: text/event-stream` 返回 `result`→`delta*`→`done`，拼接等于最终 assistant 消息；非流式仍返回 JSON | **通过**：`phase3-chat-stream.test.ts` 4/4（流式拼接/JSON 兼容/缺会话 400 JSON/forceDeep 不建 Idea）；浏览器在临时 Core + Python Worker（`LLM_MODE=mock`）下新建课题发消息，页面收到统一 Runtime 的完成后回复（[explore-stream](<artifacts/p3-explore-stream.png>)） |
| TC-P3-02 | Runtime 模式不建 Idea | 服务端单测 | `forceDeep: true` 的新会话不自动创建 Idea，`mode=deep_worker` | **通过**：`phase3-chat-stream.test.ts` 断言 tasks 数量前后一致，`createdIdea` 为空 |
| TC-P3-03 | 快收集 Alt+N | 浏览器脚本 + 代码检查 | `Alt+N` 打开快收集；填写标题提交后跳转 `#/hub/explore` 且生成会话；普通 `N` 不再绑定 | **通过**：Playwright `Alt+n` → dialog 可见（[quick-capture](<artifacts/p3-quick-capture.png>)）；填写「验证快收集 Alt+N 流程」点「记下来」→ URL 变为 `#/hub/explore`，会话标题正确；`AppShell.tsx` 仅 `altKey && key==='n'` |
| TC-P3-04 | Explore 真实数据 | 浏览器脚本 | 真实会话列表、消息、解析任务、会话空间、三态画布；新建课题/流式回复/历史切换可用 | **通过（核心路径）**：[explore](<artifacts/p3-explore.png>)、[explore-stream](<artifacts/p3-explore-stream.png>)；新建课题、流式回复、历史列表/切换、真实会话详情均已验证；立项确认/转分类/附件上传按真实接口实现并通过 typecheck，未在浏览器脚本中逐一点击 |
| TC-P3-05 | 今日计时 + 执行跟踪 | 浏览器脚本 + 单测 | 开始专注→停止生成 `time_entries` 并累加任务工时；执行页筛选/阻塞推导/开始/闭环 | **通过**：Playwright 今日页点「开始专注」→ `.focus-timer-bar` 显示 00:01 → 点「暂停并记录时长」→ `time-entries` 4→5；`tests/phase3-helpers.test.ts` 6/6 覆盖阻塞推导/筛选；[execute](<artifacts/p3-execute.png>) 显示真实 3 项待开始、1 进行中、1 阻塞（依赖推导）、1 本周完成；闭环证明按钮经 `ClosureProofDialog` + 真实 POST 实现，接口已在 seed 中验证 |
| TC-P3-06 | 目标编辑 + 排期 | 服务端单测 + 浏览器脚本 | `PATCH /api/v1/goals/:id` 更新并版本递增/乐观锁；周视图真实分配；propose+commit 写入日历 | **通过**：`phase3-goal-update.test.ts` 2/2（更新+v2、stale 400、缺失 400）；浏览器 Goals 页「编辑目标」保存后标题变为「…（联调）」；[goals](<artifacts/p3-goals.png>)、[schedule](<artifacts/p3-schedule.png>) 展示真实阶段/任务/3 条日历分配；propose+commit 已在临时库通过 HTTP 验证写入 3 条 |
| TC-P3-07 | 复盘 + 记忆 | 浏览器脚本 + 单测 | 指标/热点图/目标进展/分类与 API 一致；记忆确认/忽略/纠正/删除 | **通过**：[review](<artifacts/p3-review.png>) 由真实 metrics + 500 条时间记录构成；[memory](<artifacts/p3-memory.png>) 显示 3 条待确认 + 2 条已确认；浏览器点击忽略后收件箱 3→2；筛选/排序/纠正/删除经 client 与 typecheck；`tests/phase3-helpers.test.ts` 覆盖周期、热点图、记忆筛选 |
| TC-P3-08 | 副驾驶 + 审批 | 浏览器脚本 + 服务端 | 副驾驶流式走统一 Runtime；Proposal 批准/拒绝后状态与执行记录变化，SSE 刷新 | **通过**：副驾驶面板可打开（[copilot](<artifacts/p3-copilot.png>)），Worker 离线时显式显示错误不回退假回复；通知中心 → Proposal 预览 → 「批准执行」后 pending 2→1、dialog 关闭；Python Worker（mock）运行时 Explore 流式回复成功；直接批准 `task.create` 返回 `executed`/`succeeded` |
| TC-P3-09 | 全量门禁 | 命令 | `npm run verify` 退出码 0；guardrails 无新增白名单；无硬编码 hex | **通过**：ALL GREEN；Web Vitest **35/35（8 文件）**、TS Core **82/82（28 文件）**、Python **25/25**；guardrails OK（仅既有 `corsReflection 1/1`） |
| TC-P3-10 | 视觉对齐与响应式 | 浏览器脚本/截图 | 6 个 Hub 页在 1440 与 demo 结构/类名一致；1440/1200/780 无横向溢出；明暗主题可用 | **通过**：6 张 1440×1000 截图（[explore](<artifacts/p3-explore.png>)、[goals](<artifacts/p3-goals.png>)、[schedule](<artifacts/p3-schedule.png>)、[execute](<artifacts/p3-execute.png>)、[review](<artifacts/p3-review.png>)、[memory](<artifacts/p3-memory.png>)）；`document/body/loop-view` 在 1440/1200/780 三档全部 `scrollWidth === clientWidth`（18 组全 0 溢出）；暗色 [goals-dark](<artifacts/p3-goals-dark.png>) 正常；控制台 0 新增错误（仅 Core 重启瞬间的既有连接拒绝） |

**浏览器验证环境**：临时 SQLite/Vault（`%TEMP%\workplatform-shot-p3`）上的 Core `127.0.0.1:3893`；Python AI Worker `127.0.0.1:8011`，`LLM_MODE=mock` 仅用于隔离环境证据；`apps/web/dist` 由 `npm run verify` 构建；Chromium 1440×1000/1200/780。未触碰仓库 `data/` 与 `vault_sandbox/`。

### 6. 验收标准

- [x] 3.1–3.4 全部页面替换占位并接入真实 API，无 Mock/假数据；
- [x] 对话为 SSE 流式；快收集 `Alt+N` 生效；
- [x] 6 个 Hub 页面结构与最新 Loop demo 对齐（截图 1440，1200/780 无横向溢出，暗色可用）；
- [x] 新接口/字段全部经 shared 契约并有服务端测试（`phase3-chat-stream`、`phase3-goal-update`）；
- [x] `npm run verify` 通过并已提交；需求索引与本记录回填；
- [x] 无新增平行 API/表/旁路 AI，未触碰禁区与生产数据。

### 7. 实施记录与验证

- **实现提交**：`ce862e8` `feat(phase3): deliver six hub loops, streaming chat and alt+n capture`（45 files，+9497 / -180）。
- **后端/契约**：
  - `packages/shared/src/contracts/sessions.ts`：`SessionChatStreamEventSchema` + 输入类型；`goals.ts` 新增 `UpdateGoalInputSchema`；其余 contracts 追加 `z.infer` 输入类型；
  - `apps/server/src/routes/session-chat-stream.ts`（新增）、`routes/api.ts`（messages SSE 分支 + `PATCH /api/v1/goals/:id`）、`domain/session-service.ts`（Runtime 模式不自动建 Idea）、`domain/goal-service.ts`（`updateGoal`）、`domain/runtime-run-service.ts`（派发失败回写加 try/catch 防未处理拒绝）；
  - 测试：`tests/phase3-chat-stream.test.ts` 4 个、`tests/phase3-goal-update.test.ts` 2 个。
- **前端**：新增 `ExplorePage` / `ExecutePage` / `GoalsPage` / `SchedulePage` / `ReviewPage` / `MemoryPage`、`api/session-stream.ts`、`app/CopilotChat.tsx`、`lib/files.ts`、`pages/explore.css`、`pages/review-memory.css`、`pages/hub-*.css`（从最新 demo 清洗 hex 后迁入，`#fff`→`var(--on-color)`、`#000`→`var(--mask-ink)`、`#FFB347`→`var(--accent-2)`，`tokens.css` 新增两令牌）；修改 `api/client.ts`、`AppShell.tsx`（六页接线、`loop-page--full`、`Alt+N`、快收集提交链）、`QuickCaptureDialog.tsx`（文件）、`Topbar.tsx`、`TodayPage.tsx`（专注计时）、`ProposalPreviewDialog.tsx`（批准/拒绝）、`ui-store.ts`（`activeSessionId`）、`main.tsx`；删除 `ModulePlaceholder.tsx`、`CopilotBrief.tsx`；新增 `tests/session-stream.test.ts` 2 个、`tests/phase3-helpers.test.ts` 6 个。
- **文档**：本需求 `README.md` / `implementation-plan.md`、`docs/requirements/README.md`、`docs/需求文档.md`、`docs/refactor/README.md`、`README.md` 已同步；本目录 `artifacts/` 含 10 张截图证据（六页浅色 + 暗色 Goals + 快收集 + 副驾驶 + Explore 流式回复）。
- **验证命令**（最终代码状态重新执行）：`npm run verify` → **ALL GREEN**。
  - guardrails OK：仅既有 `corsReflection 1/1`，无新增 allowlist；新增 CSS 0 hex；
  - Web 类型检查/构建通过；Web Vitest **35/35（8 文件）**；
  - TS Core **82/82（28 文件）**；Python **25/25**。
- **浏览器脚本结果**（临时 Core 3893 + Worker 8011 mock + dist）：见 §5 各用例。
- **未触及**：`apps/mobile/`、`docs/archive/`、`legacy/`、`data/`、`vault_sandbox/`、`runtime/` 正式注册表。

### 8. 风险与未决

- **demo 私有数据模型未照搬**：demo 的意图澄清/方案评分/三态确认依赖其私有 demo 数据；本仓库 Phase 1 契约没有对应表。为遵守「不新增平行表/不造假数据」，Explore 右栏三态使用真实会话数据承载（意图与资料 = 初始诉求 + 解析任务 + 会话空间文件；方案对比 = 真实对话迭代；立项档案 = 真实任务 + 决策记录 + 确认立项/转分类/挂目标），未实现 demo 的评分卡与「模拟截图 OCR」按钮；
- **浏览器脚本未逐一点击的路径**：Explore 附件上传 + 解析任务全链路（需外部网络/解析能力）、`confirm-idea`/`promote` 按钮、执行页 UI 提交闭环证明、记忆纠正/删除按钮、复盘「生成复盘」按钮、排期页「无冲突排期/提交排期」的 UI 点击、目标关联任务按钮。这些路径都走已通过 typecheck 的 `api` 客户端与已存在的服务端接口（部分经 HTTP 直接验证），但建议后续用真实 E2E 再补一次点击级证据；
- **流式语义**：同步模式的 `delta` 是对已生成 assistant 文本的 SSE 分片（非 LLM token 级）；Runtime 模式是真实的 `run.step` / `session.message` 事件流。Python Worker 证据使用 `LLM_MODE=mock` 隔离环境，未验证真实 LLM key 下的输出质量；
- **一次交付**：按用户要求一次性完成 Phase 3 全部 4 个切片的验收范围；代码合并在 `ce862e8` 一个实现提交 + 文档提交，没有为 3.1–3.4 各自重建中间可验证提交；后续迭代建议恢复「一页一提交」；
- **其他**：同步对话的编辑/重排等 demo 交互细节（如时间轴/精简清单的复杂动效）已做功能等价但未逐像素比对；Explore「方案对比」仅展示真实回复迭代，不做推荐排序；快收集 `Alt+N` 仅匹配无 Ctrl/Meta 的 Alt+N，普通 `N` 不再触发。
