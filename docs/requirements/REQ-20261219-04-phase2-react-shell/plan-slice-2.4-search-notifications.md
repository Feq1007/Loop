# Phase 2 Slice 2.4：全局搜索、通知中心与 Shell 页面 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 本阶段内联执行；步骤使用 checkbox（`- [ ]`）跟踪。

**Goal:** 完成 `Cmd/Ctrl+K` 真全库搜索、真实待决策 Proposal 通知中心、健康/插件/模块总览与占位页，形成可验收的 Hub & Spoke Shell。

**Architecture:** 搜索并行调用既有只读 API（tasks/goals/memories/sessions/knowledge），每源独立失败并在面板中显式显示；不新增后端搜索表或平行 API。通知中心读取 `/api/v1/proposals?status=pending_approval` 真实数据。总览页只展示真实状态与导航，不填充业务假数据。

> 实施时的实际顺序：通知中心与 Proposal 预览在 Slice 2.3 已随 AppShell 提前落地；本切片聚焦全局搜索、CJK 记忆子串修复与最终验证。`memory-service.searchMemories` 增加 FTS + `instr` OR 回退，并新增后端测试。

**Tech Stack:** React 19、TanStack Query、shared 契约类型、Command Palette 自研键盘交互。

---

## Files

- Create: `apps/web/src/app/CommandPalette.tsx`
- Create: `apps/web/src/app/search.ts`
- Create: `apps/web/src/app/NotificationsMenu.tsx`
- Create: `apps/web/src/app/ProposalPreviewDialog.tsx`
- Create: `apps/web/src/pages/OverviewPage.tsx`
- Create: `apps/web/src/pages/ModulePlaceholder.tsx`
- Create: `apps/web/src/pages/SpokePlaceholder.tsx`
- Create: `apps/web/tests/search.test.ts`
- Modify: `apps/web/src/api/client.ts`（搜索读取）
- Modify: `apps/web/src/app/AppShell.tsx`、`Topbar.tsx`、`NotificationsMenu.tsx`
- Modify: `apps/web/src/stores/ui-store.ts`（paletteOpen、通知）
- Modify: 需求 README

## Tasks

- [x] **Task 1：真实搜索**
  - `client.ts` 增加 `listTasks()`（TaskListResponseSchema）、`listGoals()`（GoalListResponseSchema）、`listMemories(query)`（MemoryListResponseSchema）、`searchSessions(q)`（SessionHistoryListResponseSchema）、`searchKnowledge(q)`（KnowledgeSearchResponseSchema）。
  - `search.ts`：`searchGlobal(q)` 并行 Promise.allSettled；tasks/goals 在客户端按标题/说明过滤，memories/sessions/knowledge 带 q 调用；返回带 `source`/`id`/`title`/`subtitle`/`href` 的统一结果与每个源的错误状态；无 q 时只返回导航命令。
  - 去重、上限（每源最多 5 条）与排序稳定；不 mock、不 fallback。
  - `search.test.ts`：纯函数测试查询过滤/分类/错误聚合/空查询。
- [x] **Task 2：命令面板**
  - `CommandPalette`：Portal 顶层；`Cmd/Ctrl+K` 切换；输入防抖 200ms 调用真实搜索；键盘上下/Enter/Esc；`role=combobox/listbox`；加载 Skeleton；无结果空态；失败显式提示。
  - 结果分组（任务/目标/记忆/会话/知识库），点击通过 hash 路由跳转对应 Hub 模块；导航命令可去 6 大模块/系统状态。
  - 在 Topbar 搜索入口显示平台快捷键（Ctrl/⌘ K）；无外部快捷键。
- [x] **Task 3：通知中心与 Proposal 预览**
  - `NotificationsMenu` 读取 `['proposals','pending']`；显示待决策数量；空态明确“暂无待决策”；加载/失败状态；点击 Proposal 打开只读预览弹层（operation/target/rationale/risk/createdAt）。
  - 批准/拒绝交互不在 Phase 2 实现，预览中明确指向 Phase 3；不调用不存在的旧 `/approvals`。
  - SSE 事件 `proposal.created/executed/rejected` 触发缓存失效（2.3 已定义的事件映射复用）。
- [x] **Task 4：总览与占位页**
  - `OverviewPage`：真实健康状态（Core/Worker/版本/插件数）、待决策 Proposal、Spoke 插件面板、6 大模块入口；加载用 Skeleton，错误显式。
  - `ModulePlaceholder`：显示真实模块名、Phase 3 接入说明、返回 Hub；不得显示假数量或假任务。
  - `SpokePlaceholder`：显示真实 manifest 名称/描述与 Phase 4 接入说明；未知插件显示明确 404 状态。
  - 更新 `AppShell` 路由渲染。
- [x] **Task 5：验证与提交**
  - `npm run verify` ALL GREEN；浏览器手工验证 Cmd+K 搜索真实数据（在隔离临时库中造任务/记忆）。
  - 提交 `refactor(phase2): add global search and proposal preview`。
- [x] **Task 6：文档回写**
  - 需求 README 回填本切片测试证据与风险。

## Acceptance

- [x] Cmd/Ctrl+K 可检索真实任务/目标/记忆/会话/知识库，且失败状态可见；
- [x] 通知中心显示真实 pending proposals，SSE 更新缓存；
- [x] 总览页无假数据；模块/Spoke 占位明确；
- [x] 本切片提交干净。
