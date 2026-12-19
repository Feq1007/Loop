# Phase 3 Implementation Plan

> **For agentic workers:** 逐切片执行，每切片 = 共享契约 → 后端测试 → 前端 → `npm run verify` → 需求回填 → 干净提交。测试全用临时 SQLite/Vault。

**Goal:** 把 Phase 3 六个 Hub 页面按最新 Loop demo 真实接入既有 API，并把对话改为 SSE 流式、快收集改为 `Alt+N`。

**Architecture:** 复用 Phase 1 的 `/api/v1/*` 与 shared Zod 契约；仅在缺口处最小扩展（会话消息 SSE 分支、`PATCH /goals/:id`、输入类型别名）。前端复用 demo 的 CSS 类与结构（清洗硬编码色值），页面只消费 `api` 客户端与共享类型。

**Tech Stack:** React 19 + Vite + TanStack Query + Zustand + Fastify + Drizzle/SQLite + Python FastAPI Worker，Vitest。

---

## 切片 3.1 探索与设计 + 快收集 + 流式对话

- [x] 共享契约：`sessions.ts` 增加 `SendMessageInput`、`SessionChatStreamEventSchema` 等类型；不改既有 JSON 响应形状。
- [x] 服务端：`POST /api/v1/sessions/:id/messages` 在 `Accept: text/event-stream` 时输出 SSE：`result` → `delta*` → `done`；`deep_worker` 模式转发 `run.step`/`run.updated`/`session.message` 直到 assistant 消息或失败；订阅需在调用前开始并缓冲；`forceDeep/agentId/teamId` 模式不再自动创建 Idea；保持 JSON 路径兼容。
- [x] 服务端测试：临时库集成测试覆盖流式事件拼接、`forceDeep` 不建 Idea、非流式 JSON 仍通过。
- [x] 前端基础：`api/client.ts` 增加 sessions/attachments/parse-jobs 方法；`api/session-stream.ts` 复用 `parseSseFrames` 解析流；`sse-bridge` 增加 `run.step` → `runtime-runs`/`session` 失效（如缺）。
- [x] Explore 页面：按 demo `page[data-page="explore"]` 三栏结构（课题栏/对话/三态画布）；真实会话列表、消息、解析任务进度、附件上传、立项确认、历史切换。
- [x] 快收集：`Alt+N` 打开；支持文本/链接/文件；提交走会话/任务真实接口并跳到探索页；更新相关 tooltip/文档。
- [x] 样式：复制 demo base/components/pages/intent/responsive 到 `apps/web/src`（移除 hex、cursor none、假数据），在 `main.tsx` 引入；新增 `--on-color`/`--mask-ink` 令牌。
- [x] 验证、回填、提交。

## 切片 3.2 今日 + 执行跟踪 + 专注计时 + 分级闭环

- [x] 共享契约：tasks 输入类型别名。
- [x] 前端 `api/client.ts`：task detail/update/create、closure-proof、dependencies、createTimeEntry。
- [x] Today：专注计时状态（开始/停止→POST time-entries）、运行中任务高亮、真实 API 不变。
- [x] Execute 页面：demo `page[data-page="execute"]` 结构；统计（待开始/进行中/阻塞/本周完成，阻塞由未完成依赖推导）；筛选/搜索/排序；任务行操作：开始（PATCH doing）、分级闭环证明（复用 `ClosureProofDialog` → POST closure-proof）；跳转目标/会话/日程/工坊胶囊。
- [x] 帮助函数单测（阻塞推导/范围过滤）；`npm run verify`；回填；提交。

## 切片 3.3 目标规划 + 唯一时间安排

- [x] 共享契约：`UpdateGoalInputSchema` + 输入类型。
- [x] 服务端：`PATCH /api/v1/goals/:id` 更新标题/说明/优先级/日期并递增 version，广播 `goal.updated`；测试。
- [x] Goals 页面：demo `page[data-page="plan"]` 结构；目标搜索/筛选/横向滚动；Hero（进度环、统计）来自真实 `goals` + detail；阶段/里程碑/行动；就地编辑（PATCH）；回探索续聊（创建会话并跳转）；新建目标。
- [x] Schedule 页面：demo `page[data-page="schedule"]` 结构；周切换；`calendar/window` 真实分配渲染到 7 日网格；待排期来自 tasks；`schedule/propose` → 展示 conflicts/unscheduled → `schedule/commit`；失败显式提示。
- [x] 样式对齐；`npm run verify`；回填；提交。

## 切片 3.4 复盘评估 + 记忆沉淀 + 副驾驶 + Proposal 审批

- [x] 前端 client：memories propose/confirm/correct/delete、review generate、proposal approve/reject/detail。
- [x] Review 页面：demo `page[data-page="review"]` 结构；周期切换（周/月/季）调用 `review/metrics`；16 周热点图由真实 `time_entries`/完成任务计算；分类/目标进展/重排热点真实卡片；可选 `review/generate` 展示服务端 narrative（不伪造）。
- [x] Memory 页面：demo `page[data-page="memory"]` 结构；待确认 `inferred` → 确认/忽略；已确认列表筛选/搜索/排序/卡片列表切换；纠正/删除；`inferred` 与确认数量真实。
- [x] 副驾驶：`CopilotPanel` 内改为流式会话（`agentProfile: copilot`，`forceDeep: true`）；展示输出、工具步骤/失败；提案列表来自真实 pending proposals；`ProposalPreviewDialog` 增加批准/拒绝（POST approve/reject）并刷新。
- [x] 样式对齐；`npm run verify`；回填；提交。
