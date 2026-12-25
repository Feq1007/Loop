# REQ-20261225-09 优化切片 B：修通控制面断链与统一 AI Harness 运行控制台

### 0. 元信息
| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261225-09 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `packages/shared`, `apps/server` (`proposal-service`, `orchestrator-service`, `routes`), `apps/web` (`HarnessConsolePanel`, `SystemStatusPage`, `CopilotChat`, `api/client.ts`) |
| 提出日期 | 2026-12-25 |
| 来源 | 架构锐评中实锤的 2 处控制面硬 Bug 与运行黑盒问题 |

### 1. 需求背景
此前 AI 后台存在三条硬伤：
1. **审批死胡同**：Tool Gateway 把未映射的 MCP 写工具拦截生成 `operation: 'mcp_tool_call'` 提案，但 `proposal-service.ts` 未实现该执行分支，审批必抛 `UNSUPPORTED_PROPOSAL_OPERATION: mcp_tool_call`。
2. **LangGraph 线程永冻 Bug**：`approveProposal()` 处理 `approval.request` 时仅发送前端 SSE，未向 `domain_events` / `outbox_events` 写入 `approval.approved` / `approval.rejected`，导致 `outbox/worker.ts` 永远不会唤醒挂起的 `rt_*` 线程或触发 `git.merge_main`。
3. **双轨分裂与黑盒**：`startAgentRun` 与 `orchestrator-service` 彼此割裂；前端没有统一的地方能实时查看运行中的任务、工具调用时间线、中止或中途纠偏。

### 2. 场景
- **典型场景 1（`mcp_tool_call` 执行）**：Tool Gateway 拦截的写工具经用户批准后，真实调用 `invokeMcpTool()` 并写入执行记录。
- **典型场景 2（审批唤醒）**：用户批准或拒绝携带 `workerThreadId: 'rt_*'` 的 `approval.request` 提案后，原子写入 `domain_events` + `outbox_events`，驱动 `outbox/worker.ts` 恢复挂起线程。
- **典型场景 3（统一监控与干预）**：`GET /api/v1/orchestrator/runs` 与 `/timeline` 合并返回 `agentRuns`、`agentRunSteps` 与 `runEvents`；`cancel` / `steer` 自动桥接无 `executorHandles` 的内置 Runtime 运行。
- **典型场景 4（Web 控制台）**：在「个人中心与系统设置」与右侧「副驾驶抽屉（运行监控 tab）」实时查看执行器健康度、设置默认 CLI（`agy`/`codex`）、一键复制 `agy mcp add` 命令、展开工具时间线、执行中止与中途纠偏。

### 3. 约束
- 保持 `mcp_tool_call` 只能在用户显式审批通过后执行，严禁绕过 Proposal 防火墙。
- 不新增 `guardrails.mjs` 白名单项；新 CSS 仅使用 `tokens.css` 变量，零硬编码色值，零原生 `<select>`。
- 使用动态 `import()` 避免 `proposal-service` ↔ `mcp/server` 循环依赖。

### 4. 方案
1. **共享契约**：`packages/shared/src/contracts/orchestrator.ts` 新增 `UnifiedRunSummarySchema`、`UnifiedRunListResponseSchema`、`UnifiedRunTimelineItemSchema`、`UnifiedRunTimelineResponseSchema`。
2. **修复 `proposal-service.ts`**：
   - `executeDomainCommand` 改为 `async`，新增 `mcp_tool_call` 执行分支（自动补 `idempotencyKey`）。
   - `approveProposal` / `rejectProposal` 在事务内对 `approval.request` 追加 `approval.approved` / `approval.rejected` 领域事件（含 `workerThreadId` 与 `decisionNote`）。
3. **统一查询与控制桥接**：
   - `orchestrator-service.ts` 新增 `listUnifiedRuns()` 与 `getUnifiedRunTimeline()`；`cancelOrchestratedRun()` / `steerOrchestratedRun()` 在无 `executorHandles` 时桥接至 `interruptAgentRun()`。
   - `runtime-orchestrator.ts` 挂载 `GET /api/v1/orchestrator/runs` 与 `GET /api/v1/orchestrator/runs/:runId/timeline`。
4. **Web 控制台**：新增 `HarnessConsolePanel.tsx` 与 `harness-console.css`，接入 `SystemStatusPage.tsx` 与 `CopilotChat.tsx`（`对话` | `运行监控` 分段切换）。

### 5. 测试用例
自动化测试：`apps/server/tests/opt-slice-b-control-plane-closed-loop.test.ts`
1. 通过 Tool Gateway 拦截生成 `mcp_tool_call` 提案并审批通过 → 状态 `executed`，无 `UNSUPPORTED_PROPOSAL_OPERATION`。
2. 审批带 `workerThreadId: 'rt_test_123'` 的 `approval.request` 提案 → `domain_events` / `outbox_events` 产生 `approval.approved` 且载荷携带 `workerThreadId`。
3. 同时存在 Orchestrator Run 与 `startAgentRun` Run → `GET /api/v1/orchestrator/runs` 均可见、`/timeline` 返回合并时间线、`/cancel` 可统一中止。

### 6. 验收标准
- [x] `mcp_tool_call` 提案可正常审批执行。
- [x] `approval.request` 审批/驳回原子写入 Outbox 事件唤醒下游。
- [x] 统一运行列表、时间线与中止/纠偏桥接全通。
- [x] 系统页与副驾驶抽屉均挂载「AI 运行与 Harness 控制台」。
- [x] `npm run verify` 全绿。

### 7. 实施记录与验证
- 分支：`refactor/v3.5-unified`
- 基线提交：`b61c849`（优化切片 A）
- 实际改动：
  - `packages/shared/src/contracts/orchestrator.ts`：新增统一运行摘要与时间线契约。
  - `apps/server/src/ai-control/proposals/proposal-service.ts`：`executeDomainCommand` 改为异步并实现 `mcp_tool_call` 动态调用；`approveProposal`/`rejectProposal` 对 `approval.request` 原子写入 `approval.approved`/`approval.rejected` 领域事件（携带 `workerThreadId`、`decisionNote`）。
  - `apps/server/src/ai-control/orchestrator/orchestrator-service.ts` 与 `apps/server/src/routes/runtime-orchestrator.ts`：新增 `GET /api/v1/orchestrator/runs` 与 `/:runId/timeline`；无 `executorHandles` 的运行自动桥接至 `interruptAgentRun()`。
  - `apps/server/tests/opt-slice-b-control-plane-closed-loop.test.ts`：覆盖 3 个核心场景的隔离单测。
  - `apps/web/src/components/HarnessConsolePanel.tsx`、`harness-console.css`、`api/client.ts`、`SystemStatusPage.tsx`、`CopilotChat.tsx`：接入执行器健康、默认 CLI 切换、`agy mcp add` 命令复制、统一运行列表、时间线与中止/纠偏。
- 验证命令与结果：
  - 定向单测：`apps/server/tests/opt-slice-b-control-plane-closed-loop.test.ts` → `Test Files 1 passed (1)`、`Tests 1 passed (1)`。
  - 全量门禁：`npm run verify` → `[guardrails] OK`、Web `19 passed (19) / 69 passed (69)`、Server `51 passed (51) / 141 passed (141)`、Python `Ran 36 tests in 0.826s`、Mobile `# pass 4`（含 typecheck）、`[verify] ALL GREEN`。
  - 注：提交号在本次提交后以 git log 为准（`feat(control-plane): fix proposal resume/mcp_tool_call and add unified Harness run monitor (REQ-20261225-09)`）。

### 8. 风险与未决
- `agy` / `codex` 当前均以非交互单轮进程运行，不支持中途 `steer`；UI 对不支持的运行仅展示「中止」。
