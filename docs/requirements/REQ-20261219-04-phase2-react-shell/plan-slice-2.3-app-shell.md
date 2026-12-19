# Phase 2 Slice 2.3：Hub & Spoke AppShell Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 本阶段内联执行；步骤使用 checkbox（`- [ ]`）跟踪。

**Goal:** 搭建生产 AppShell：Hub/Spoke 空间切换、面包屑、主题/动效、通知入口、健康/SSE 状态，以及基于 fetch stream 的全局 SSE → TanStack Query 缓存桥。

**Architecture:** Zustand 管理外观、路由、SSE 与 Toast；TanStack Query 管理服务端状态；`api/client.ts` 只用既有 shared 契约 API；SSE 用 fetch + ReadableStream（支持 Authorization 头），禁止 URL 查询参数鉴权。AppShell 只渲染真实 API 数据/加载/错误/空态。

**Tech Stack:** React 19、Zustand 5、TanStack Query 5、lucide-react、fetch ReadableStream、Vitest。

---

## Files

- Create: `apps/web/src/api/client.ts`
- Create: `apps/web/src/api/sse-bridge.ts`
- Create: `apps/web/src/stores/ui-store.ts`
- Create: `apps/web/src/app/routes.ts`
- Create: `apps/web/src/app/AppShell.tsx`
- Create: `apps/web/src/app/Sidebar.tsx`
- Create: `apps/web/src/app/WorkspaceSwitcher.tsx`
- Create: `apps/web/src/app/Topbar.tsx`
- Create: `apps/web/src/app/AppearanceMenu.tsx`
- Create: `apps/web/src/app/PointerField.tsx`
- Create: `apps/web/src/app/NotificationsMenu.tsx`
- Create: `apps/web/src/app/AuthTokenDialog.tsx`
- Create: `apps/web/src/pages/OverviewPage.tsx`
- Create: `apps/web/src/pages/ModulePlaceholder.tsx`
- Create: `apps/web/src/pages/SpokePlaceholder.tsx`
- Create: `apps/web/tests/routes.test.ts`
- Create: `apps/web/tests/sse.test.ts`
- Modify: `apps/web/src/App.tsx`、`main.tsx`
- Modify: `apps/web/vitest.config.ts`
- Modify: `docs/requirements/.../README.md`

## Tasks

- [ ] **Task 1：API 与 SSE 基础设施**
  - `client.ts`：`request`/`requestData`；`getHealth` 经 `CoreHealthSchema`、`listPlugins` 经 `PluginListResponseSchema`、`listPendingProposals` 经 `ProposalListResponseSchema`；支持 `Authorization: Bearer` 与 `Idempotency-Key`；`GET` 不带幂等头；错误解析 `{error}`；不得回退 mock。
  - `sse-bridge.ts`：`startSseBridge(queryClient)` 使用 `fetch('/api/v1/events/stream', { headers: { Accept: 'text/event-stream', Authorization } })`；消费 `ReadableStream`，解析 `event:`/`data:`/`id:`，处理 `connected`、断开重连（退避）；**URL 不含 token**。
  - 导出纯函数 `parseSseFrames`/`invalidateForEvent` 供测试；按事件类型最小粒度 invalidate（task/proposal/plan/goal/memory/session/job/plugin/runtime/sentinel/time_entry 等）。
  - 连接/断开更新 store 的 `sseConnected`；对 proposal.created、content.parse_ready/failed 等推送真实 Toast。
- [ ] **Task 2：Store 与路由**
  - `ui-store.ts`：theme（light/dark）、motion（full/reduced/off）、authToken、sseConnected、toasts、activeSpaceId、route、paletteOpen、quickCaptureOpen；localStorage 恢复主题/动效/token；`navigate` 与 hash 同步；`pushToast` 支持 action 撤销；默认遵循系统配色与 reduced-motion。
  - `routes.ts`：纯函数解析/生成 `#/hub/<route>` 与 `#/spaces/<pluginId>`；Hub 路由：today/explore/goals/schedule/execute/review/memory/system；未知路由回到 today。测试覆盖。
- [ ] **Task 3：AppShell**
  - `AppShell`：应用外观（data-theme/data-motion）、初始化 SSE、hashchange 监听、快捷键 Cmd/Ctrl+K（本切片打开占位命令面板入口，完整搜索在 2.4）。
  - `Sidebar`：品牌、WorkspaceSwitcher、Hub 导航（7 个模块 + 系统状态）与真实空间信息；活动项可键盘访问；不伪造数据。
  - `WorkspaceSwitcher`：Hub + 来自 `/api/v1/plugins` 的真实 Spoke；加载/错误态；切换后路由到 Hub 或 Spoke；无插件时只显示 Hub。
  - `Topbar`：面包屑；健康状态（Core/Worker 来自真实 health）；SSE 状态；主题切换；动效三档；通知入口（2.4 接入真实数据）；认证令牌入口仅在 `authRequired` 或命令中显示。
  - `PointerField`：Canvas 仅在指针移动/尺寸变化时按需绘制一帧，静止停止；motion off / reduced-motion 不绘制；颜色从 `--dot` token 读取。
  - `AuthTokenDialog`：仅在需要远程访问时设置 Bearer token，不实现假多用户登录；保存后重连 SSE。
  - `ToastRegion`：接入 store 与撤销按钮。
  - 真实 `health`/`plugins` 查询，错误用 Toast/内联错误；不显示 Mock 数据。
- [ ] **Task 4：页面支架与验证**
  - `OverviewPage`：系统状态、插件列表、模块入口；全部来自真实 API，加载用 Skeleton，错误显式展示。
  - `ModulePlaceholder`/`SpokePlaceholder`：明确“Phase 3/4 接入”，不填充假计数；Spoke 显示真实 manifest 名称/描述。
  - `npm run verify` ALL GREEN；提交 `refactor(phase2): rebuild loop app shell`。
- [ ] **Task 5：文档回写**
  - 需求 README 更新本切片实施记录与测试证据。

## Acceptance

- [ ] 顶部与侧栏在明暗主题下完整显示，数据均为真实 API；
- [ ] 空间切换来自真实插件 manifest；未知/失败状态明确；
- [ ] SSE 通过 fetch 流与 Bearer 头连接，无 query token；缓存失效正确；
- [ ] Canvas 静止不持续重绘；
- [ ] 本切片提交干净。
