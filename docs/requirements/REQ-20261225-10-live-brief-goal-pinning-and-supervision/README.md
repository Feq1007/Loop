# REQ-20261225-10 优化切片 C：个人全貌画像（Live Brief）、Top-3 置顶与目标跑偏主动监督

### 0. 元信息
| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261225-10 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `packages/shared`, `apps/server` (`sentinel-service`, `user-brief-service`, `review-memory`, `mcp/server`, `tool-gateway-service`, `orchestrator-service`), `apps/ai-worker` (`memory_context.py`), `apps/web` (`ChiefOfStaffCard`, `TodayPage`, `CopilotChat`, `MemoryPage`, `api/client.ts`) |
| 提出日期 | 2026-12-25 |
| 来源 | 用户核心诉求：AI 完全了解自己（习惯/爱好/雷区）、规划置顶今日目标、主动监督与及时纠偏 |

### 1. 需求背景
此前系统虽然具备任务、目标、记忆与哨兵基础表，但彼此孤立：
1. **外部 CLI / 内置 AI 看不到“你是谁”**：`agy` / `codex` / Python Worker 没有统一的个人全貌画像（`workbench://user/brief`），导致每次对话都要重新介绍习惯、爱好与原则。
2. **缺少主动规划与置顶**：今日页只按任务 `priority` 静态排序，缺少结合个人可用时间预算、目标优先级、逾期压力与“今日置顶”标签的 Top-3 参谋推荐与一键排期提案。
3. **哨兵只盯单任务不盯大方向**：主动哨兵仅覆盖 6 类单任务/审批规则，缺少对“停滞目标”和“优先级跑偏”的主动监督。

### 2. 场景
- **典型场景 1（Live Brief 全貌画像）**：`GET /api/v1/profile/live-brief`、`workbench://user/brief` 与只读工具 `workbench.profile.get_brief` 输出结构化画像及 `briefMarkdown`（≤2600 字）；每次派发外部 CLI 时自动写入 `.workplatform/WORKPLATFORM_USER_BRIEF.md`，Python Runtime 在 L1 之后注入该画像。
- **典型场景 2（Top-3 置顶与一键排期）**：在今日页「AI 参谋长」卡片点击「一键置顶并排期 Top-3」，调用 `POST /api/v1/profile/daily-plan` 为推荐任务打上 `今日置顶` 标签，并生成 1 条克制的 `schedule.lock` 待审批排期提案。
- **典型场景 3（目标停滞与跑偏监督）**：主动哨兵新增规则 7 `GOAL_STAGNANT`（活跃目标有未完成任务且 ≥5 天无活动）与规则 8 `PRIORITY_DRIFT`（今日做/排了 ≥3 条无目标或低优任务，而高优活跃目标未来 3 天 0 排期），并支持克制的 `goal.focus_realign` 建议提案。
- **典型场景 4（更懂你的副驾驶与记忆录入）**：Copilot 自动附带当前页面上下文并提供 3 条参谋快捷提问；记忆库录入弹窗提供 4 个画像预设标签（兴趣与爱好 / 工作节奏与习惯 / 原则与雷区 / 长期目标偏好）。

### 3. 约束
- 保持 Tool Gateway 只读白名单最小权限：仅放行 `workbench.profile.get_brief` 为 R0 直通。
- `briefMarkdown` 严格限制 ≤2600 字符，避免撑爆外部 CLI / Worker 上下文。
- 不新增 `guardrails.mjs` 白名单项；新 CSS 仅使用 `tokens.css` 变量，零硬编码色值，零原生 `<select>`。

### 4. 方案
1. **共享契约**：
   - 新增 `packages/shared/src/contracts/brief.ts` 并在 `index.ts` 导出。
   - 更新 `packages/shared/src/contracts/sentinel.ts`：新增规则 `GOAL_STAGNANT`、`PRIORITY_DRIFT`，`targetType` 扩展为 `'task' | 'approval' | 'goal'`。
2. **后端**：
   - `apps/server/src/domain/sentinel-service.ts`：新增规则 7、8 与 `goal` 类克制提案。
   - 新增 `apps/server/src/domain/user-brief-service.ts`：`buildUserLiveBrief()` 与 `generateDailyPinnedPlan()`。
   - `apps/server/src/routes/review-memory.ts`：挂载 `GET /api/v1/profile/live-brief` 与 `POST /api/v1/profile/daily-plan`。
   - `apps/server/src/mcp/server.ts` & `tool-gateway-service.ts`：接通 `workbench://user/brief` 与只读工具 `workbench.profile.get_brief`。
   - `apps/server/src/ai-control/orchestrator/orchestrator-service.ts`：外部执行器启动时自动注入 `metadata.userBriefMarkdown`。
3. **Python Worker**：
   - `apps/ai-worker/app/runtime/memory_context.py`：注入 `workbench://user/brief`，并升级 `compact_conversation_history`（保留最近 8 轮 / 单条 2400 字、早期摘要每条 240 字）。
4. **Web**：
   - 新增 `ChiefOfStaffCard.tsx` + `chief-of-staff.css`，挂载至 `TodayPage.tsx`。
   - 增强 `CopilotChat.tsx`（当前页面上下文前缀 + 3 条快捷提问胶囊）与 `MemoryPage.tsx`（4 个画像预设分类标签）。

### 5. 测试用例
自动化测试：`apps/server/tests/opt-slice-c-live-brief-and-supervision.test.ts`
1. 构造停滞目标（7 天未活动）与优先级跑偏（3 条今日低优/无目标任务 + 高优目标未来 3 天 0 排期）→ `GET /api/v1/sentinel/alerts` 检出 `GOAL_STAGNANT` 与 `PRIORITY_DRIFT`（`targetType: 'goal'`）。
2. 写入爱好、工作节奏、雷区三条已确认记忆 → `GET /api/v1/profile/live-brief` 正确分组，返回 Top-3 推荐与 `briefMarkdown.length <= 2600`。
3. 调用 `POST /api/v1/profile/daily-plan` → 推荐任务获得 `今日置顶` 标签并尝试生成排期锁定提案。
4. `readMcpResource('workbench://user/brief')` 与 Tool Gateway 调用 `workbench.profile.get_brief` 返回 HTTP 200 直通结果。

### 6. 验收标准
- [x] 哨兵支持 `GOAL_STAGNANT` 与 `PRIORITY_DRIFT` 检出与克制提案。
- [x] `live-brief`、`daily-plan`、MCP 资源与 R0 工具全通。
- [x] 外部 CLI 与 Python Worker 自动接收个人全貌画像。
- [x] 今日页「AI 参谋长」、副驾驶上下文与记忆预设标签就位。
- [x] `npm run verify` 全绿。

### 7. 实施记录与验证
- 分支：`refactor/v3.5-unified`
- 基线提交：`9b06347`（优化切片 B）
- 实际改动：
  - `packages/shared/src/contracts/brief.ts`、`index.ts`、`sentinel.ts`：新增 Live Brief 与每日 Top-3 置顶契约；哨兵规则扩展 `GOAL_STAGNANT`、`PRIORITY_DRIFT` 与 `targetType: 'goal'`。
  - `apps/server/src/domain/user-brief-service.ts`、`sentinel-service.ts`、`routes/review-memory.ts`：实现个人全貌画像分组、目标健康度、Top-3 推荐与 `今日置顶` 排期提案，挂载 `GET /api/v1/profile/live-brief` 与 `POST /api/v1/profile/daily-plan`。
  - `apps/server/src/mcp/server.ts`、`tool-gateway-service.ts`、`orchestrator-service.ts`：接通 `workbench://user/brief`、R0 工具 `workbench.profile.get_brief`，并在外部 CLI / Harness 启动时自动注入 `userBriefMarkdown`。
  - `apps/ai-worker/app/runtime/memory_context.py`：注入 `workbench://user/brief` 并升级 `compact_conversation_history`（保留最近 8 轮 / 单条 2400 字、摘要每条 240 字）。
  - `apps/web/src/components/ChiefOfStaffCard.tsx`、`chief-of-staff.css`、`api/client.ts`、`pages/TodayPage.tsx`、`app/CopilotChat.tsx`、`pages/MemoryPage.tsx`：挂载「AI 参谋长」卡片、副驾驶页面上下文前缀与 3 条快捷提问、记忆录入 4 个画像预设标签。
  - `apps/server/tests/opt-slice-c-live-brief-and-supervision.test.ts`：端到端隔离单测。
- 验证命令与结果：
  - 定向单测：`npm --prefix apps/server exec vitest run tests/opt-slice-c-live-brief-and-supervision.test.ts` → `Test Files 1 passed (1)`、`Tests 1 passed (1)`（修复夹具中使用 `createGoal().goal.id`）。
  - 全量门禁：`npm run verify` → `[guardrails] OK`、Web `19 passed (19) / 69 passed (69)`、Server `52 passed (52) / 142 passed (142)`、Python `Ran 36 tests in 0.568s`、Mobile `# pass 4`（含 typecheck）、`[verify] ALL GREEN`。
  - 注：提交号在本次提交后以 git log 为准（`feat(assistant): add personal live brief, Top-3 daily pinning and goal-drift supervision (REQ-20261225-10)`）。

### 8. 风险与未决
- 画像分组基于轻量中文关键词规则，后续可结合复盘与用户反馈继续演化或允许记忆实体显式打标签。
