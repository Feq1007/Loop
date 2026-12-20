# REQ-20261220-02 Phase 3 收口切片 A：外部 Agent MCP 交接、全链路互跳胶囊与日程编辑

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261220-02 |
| 状态 | 已完成（2026-12-20） |
| 优先级 | P0 |
| 涉及模块 | `packages/shared`、`apps/server`、`apps/web`、`docs/` |
| 提出日期 | 2026-12-20 |
| 来源 | 根据 `docs/refactor/refactoring_master_plan.md` 核查报告，用户确认先执行收口切片 A/B |
| 依据 | [refactoring_master_plan.md](../../refactor/refactoring_master_plan.md)（关键融合点 2、切片 3.2、切片 3.3） |

### 1. 需求背景

Phase 3 主干已交付六个 Hub 核心页面与真实 API，但核查发现以下北极星与核心交互缺口：

1. **缺失外部 Agent 交接闭环**：后端虽有 `vault-projector.ts` 与 `mcp/server.ts`，但前端没有任何触发刷新 `CONTEXT.md` 并复制标准 MCP 交接指令的入口；
2. **缺失任务全链路双向互跳胶囊**：`TodayPage` / `ExecutePage` 仅有孤立的「工坊 ↗」按钮，缺少 `目标 ↗ / 原会话 ↗ / 日程 ↗ / 工坊 ↗ / 交给外部 Agent ↗`；
3. **日程页不支持点击编辑与移回待排期**：`SchedulePage` 仅支持周切换和一键 `propose`/`commit`，无法点击日程块修改时间/锁定状态/备注或移回待排期。

### 2. 场景

1. **交给外部 Agent（MCP 交接）**：用户在今日页或执行页点击任务的「交给外部 Agent」→ 后端强制刷新磁盘 `README.md` 与增强版 `CONTEXT.md`（含关联目标、验收标准、已确认记忆）→ 弹窗展示 `CONTEXT.md` 路径、MCP 端点与标准交接指令（无真实密钥）→ 一键复制剪贴板。
2. **全链路双向互跳胶囊**：任务卡片按真实关系动态渲染存在的关系胶囊：`目标 ↗`（跳 Goals 并自动选中目标）、`原会话 ↗`（跳 Explore 并自动选中原会话）、`日程 ↗`（跳 Schedule 并切换到对应周）、`工坊 ↗`（跳对应 Spoke 工坊）、`交给外部 Agent ↗`。无关联不显示假胶囊。
3. **日程点击编辑与移回待排期**：用户点击日历上的 `.cal-event`（支持键盘 Enter/Space）→ 打开「编辑日程安排」弹窗 → 修改日期、开始/结束时间、锁定、标题/备注 → 实时提示重叠冲突 → 保存（`PATCH /api/v1/schedule/allocations/:id`，时间变化递增 `rescheduleCount` 并广播 SSE），或点击「移回待排期」（`DELETE /api/v1/schedule/allocations/:id`）。
4. **失败与边界场景**：`endAt <= startAt` 返回 400；缺失任务/分配 ID 返回 404；前端实时检测重叠冲突但不阻止用户知情后保存。

### 3. 约束

- 严格按单切片顺序：先改 `packages/shared` → 再 `apps/server` + 隔离临时库单测 → 再 `apps/web` + 前端单测 → `npm run verify` + 隔离浏览器 E2E → 干净 commit；
- 禁止在 `handoffPrompt` 中嵌入任何真实密钥或 Token 值；
- 禁止在 `apps/web/src` 除 `tokens.css` 外出现 hex 色值；禁止新增未登记 `@keyframes`；
- 浏览器 E2E 与自动化测试全部使用系统临时目录的独立 SQLite 与 Vault，不触碰 `data/` 与 `vault_sandbox/`。

### 4. 方案

- **共享契约（`packages/shared`）**：
  - `goals.ts`：`GoalListItemSchema` 新增 `linkedTaskIds: string[]`；
  - `tasks.ts`：新增 `TaskHandoffSchema`、`TaskHandoffResponseSchema`、`TaskHandoff`；
  - `schedule.ts`：新增 `UpdateScheduleAllocationInputSchema`、`ScheduleAllocationConflictSchema`、`UpdateScheduleAllocationResponseSchema`、`DeleteScheduleAllocationResponseSchema`。
- **后端（`apps/server`）**：
  - `goal-service.ts`：`listGoals()` 返回过滤软删后的 `linkedTaskIds`；
  - `vault-projector.ts`：`CONTEXT.md` 补充关联目标、`closure_type`、验收标准与已确认记忆；新增 `buildExternalAgentHandoff(taskId)`；
  - `scheduler-service.ts`：新增 `updateScheduleAllocation`（事务更新 + 冲突检测 + `rescheduleCount` + 领域事件 + SSE）与 `deleteScheduleAllocation`（事务删除 + 领域事件 + SSE）；
  - `routes/api.ts`：新增 `POST /api/v1/tasks/:id/handoff`、`PATCH /api/v1/schedule/allocations/:id`、`DELETE /api/v1/schedule/allocations/:id`。
- **前端（`apps/web`）**：
  - `ui-store.ts`：新增 `activeGoalId`、`activeScheduleDate`；
  - `api/client.ts` & `api/sse-bridge.ts`：接入三个新接口并处理 `schedule.*` 事件刷新；
  - 新增 `ExternalAgentHandoffDialog.tsx` 与 `TaskJumpCapsules.tsx`（导出 `resolveTaskJumpTargets`）；
  - 接入 `TodayPage`、`ExecutePage`、`GoalsPage`、`SchedulePage`（导出 `computeWeekOffsetForDate`、`findLocalAllocationConflicts`）。

### 5. 测试用例

| 用例 | 内容 | 方式 | 预期 | 结果 |
|---|---|---|---|---|
| TC-A-01 | `POST /api/v1/tasks/:id/handoff` | 服务端 Vitest（临时库/Vault） | 刷新 `CONTEXT.md` 含目标/验收/记忆，响应契合 schema，无密钥泄露，不存在返回 404 | **通过**（`phase3-handoff-and-schedule-edit.test.ts`） |
| TC-A-02 | `GET /api/v1/goals` 含 `linkedTaskIds` | 服务端 Vitest | 未软删关联任务 ID 正确返回 | **通过**（`phase3-handoff-and-schedule-edit.test.ts`） |
| TC-A-03 | `PATCH /api/v1/schedule/allocations/:id` | 服务端 Vitest | 改期成功、递增 `rescheduleCount`、检测重叠冲突、`endAt <= startAt` 400、缺失 404 | **通过**（`phase3-handoff-and-schedule-edit.test.ts`） |
| TC-A-04 | `DELETE /api/v1/schedule/allocations/:id` | 服务端 Vitest | 删除成功、重复删除 404 | **通过**（`phase3-handoff-and-schedule-edit.test.ts`） |
| TC-A-05 | 胶囊解析/周偏移/本地冲突计算 | Web Vitest | 纯函数逻辑覆盖完整（含 `sourceTaskId` 回溯原会话） | **通过**（`phase3-closure.test.ts` 3/3） |
| TC-A-06 | 全量门禁 | `npm run verify` | ALL GREEN（exit 0） | **通过**：Web **43/43（10 文件）**、Server **87/87（30 文件）**、Python **25/25**、guardrails OK |
| TC-A-07 | 隔离环境浏览器点击验收 | Playwright CLI（临时库/Vault，端口 3894） | 互跳胶囊、MCP 交接生成 `CONTEXT.md`、日程编辑与移回待排期刷新持久、提交闭环 | **通过**：8/8 断言全通过，磁盘 `CONTEXT.md` 含关联目标与已确认记忆 |

### 6. 验收标准

- [x] `packages/shared` 新增契约编译通过并被前后端共享消费；
- [x] 服务端与前端新增单测全绿；
- [x] `npm run verify` exit 0；
- [x] 临时库浏览器实测完成上述点击验证且刷新持久；
- [x] 本 README 与索引已回填证据并独立 commit。

### 7. 实施记录与验证

- **共享契约**：
  - `packages/shared/src/contracts/goals.ts`：`GoalListItemSchema` 新增 `linkedTaskIds`；
  - `packages/shared/src/contracts/tasks.ts`：新增 `TaskHandoffSchema`、`TaskHandoffResponseSchema`、`TaskHandoff`；
  - `packages/shared/src/contracts/schedule.ts`：新增 `UpdateScheduleAllocationInputSchema`、`ScheduleAllocationConflictSchema`、`UpdateScheduleAllocationResponseSchema`、`DeleteScheduleAllocationResponseSchema` 及导出类型。
- **后端**：
  - `apps/server/src/domain/goal-service.ts`、`vault-projector.ts`、`scheduler-service.ts`、`routes/api.ts`；
  - 新增隔离单测 `apps/server/tests/phase3-handoff-and-schedule-edit.test.ts`（2/2）。
- **前端**：
  - `apps/web/src/stores/ui-store.ts`、`api/client.ts`、`api/sse-bridge.ts`、`pages/hub-extra.css`；
  - 新增 `components/ExternalAgentHandoffDialog.tsx`、`components/TaskJumpCapsules.tsx`（含 `sourceTaskId` 回溯原会话）；
  - 接入 `pages/GoalsPage.tsx`、`pages/ExecutePage.tsx`、`pages/TodayPage.tsx`、`pages/SchedulePage.tsx`；
  - 新增前端单测 `apps/web/tests/phase3-closure.test.ts`（3/3）。
- **门禁与 E2E 验证**：
  - `npm run verify` → **ALL GREEN**（guardrails OK 仅保留既有 `corsReflection 1/1`；Web 43/43；Server 87/87；Python 25/25）。
  - 隔离浏览器 E2E（临时 `WORKBENCH_DB_PATH` + 临时 `VAULT_ROOT`，Core `127.0.0.1:3894`，Playwright CLI）：
    - `capsules`: `["目标", "原会话", "日程", "交给外部 Agent"]`
    - `handoffContainsTaskId: true`, `handoffContainsMcp: true`, 临时 Vault `CONTEXT.md` 存在且含关联目标与已确认记忆
    - `goalJumpMatched: true`, `exploreUrl: .../explore`, `scheduleUrl: .../schedule`
    - 日程编辑备注「E2E 修改备注验证」与锁定状态刷新后保持持久（`persistedNote`、`persistedLocked: true`）
    - 移回待排期刷新后 `calEventCountAfterDelete: 0`、`backlogHasTask: true`
    - 执行页提交闭环证明刷新后 `taskClosedAfterReload: true`
  - 运维插曲如实记录：初次运行 E2E 脚本时误传环境变量 `DB_PATH` 而非 `WORKBENCH_DB_PATH`，导致 7 条 E2E 种子写入 `data/workbench.db`；已立即按精确时间戳与 ID 事务清理并核验 `created_at >= '2026-12-20T03:34:00.000Z'` 残留为 0，随后改用 `WORKBENCH_DB_PATH` 重跑全部通过。

### 8. 风险与未决

- 外部 Agent 鉴权依赖运行时 `X-Capability-Token` 或 `X-Internal-Secret`；交接指令只给出占位提示，不会暴露真实密钥。
- 日程块暂以点击弹窗编辑与「移回待排期」按钮覆盖闭环；拖拽手势留待后续体验增强切片评估。
