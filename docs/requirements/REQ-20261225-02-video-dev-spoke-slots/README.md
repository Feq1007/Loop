# REQ-20261225-02 `video-studio` 与 `dev-studio` 深度工坊槽位与沙箱安全加固（Phase 4 切片 4.2）

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261225-02 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `packages/shared`、`apps/server`、`apps/web` |
| 提出日期 | 2026-12-25 |
| 来源 | 重构总计划 Phase 4 切片 4.2 |

### 1. 需求背景

切片 4.1 已交付通用 Spoke 流水线引擎与 `SpokeSlotRegistry`。切片 4.2 为首批 2 个高频创作与开发工坊挂载专属重交互视图，并根治开发沙箱执行单测时的敏感环境变量透传风险：

1. `dev-sandbox-service.ts` 在 Worktree 中执行 `node --test` 未剥离 API Key 与核心密钥环境变量，且缺乏明确的隔离边界声明；
2. 统一 `proposals` 表中用户批准 `approval.request` 后状态会流转为 `executed`，而 `executeApprovedDevMerge` 此前只校验 `status === 'approved'`，会导致批准后无法执行合并；
3. `video-studio` 缺少工坊内直连异步拉片 `content.parse` 队列与待决提案审批入口；
4. `dev-studio` 缺少隔离 Worktree 准备、单测/Diff 报告生成、R3 合并门控审批与合并操作面板。

### 2. 场景

- **典型场景**：
  - `video-studio`：选中视频项目后，输入参考链接（B站/抖音/YouTube/网页等）与拆解要求，提交异步拉片任务，实时查看进度/重试/删除，并在工坊内批准或拒绝关联的选题提案。
  - `dev-studio`：选中开发任务后，查看安全隔离边界说明，按「1. 准备隔离 Worktree → 2. 运行单测并生成 R3 审批 → 批准 R3 提案 → 3. 执行 R3 合并主干」完成闭环并查看 `test_report`、`git_diff` 与 `mergeCommit`。
- **边界/幂等场景**：
  - 已合并沙箱再次调用 `executeApprovedDevMerge` 幂等返回已有合并结果，不重复执行 `git merge`；
  - 未选中项目时 `video-studio` 展示最近解析任务，`dev-studio` 引导先选择项目。
- **失败/安全场景**：
  - Worktree 内测试子进程读取 `DEEPSEEK_API_KEY`、`OPENAI_API_KEY`、`WORKPLATFORM_INTERNAL_SECRET`、`WORKPLATFORM_AUTH_TOKEN`、`WORKPLATFORM_CAP_TOKEN_SECRET`、`WORKPLATFORM_CAP_TOKEN`、`WORKBENCH_DB_PATH`、`CHECKPOINT_DB_PATH`、`VAULT_ROOT` 等变量必须全部为 `undefined`；
  - R3 审批未批准（`pending`/`rejected`/`stale`）时调用 `POST /api/v1/dev-sandbox/merge` 必须返回 400 `R3_GATE_BLOCKED`。

### 3. 约束

- 复用现有 `/api/v1/dev-sandbox/*`、`/api/v1/parse-jobs`、`/api/v1/plugins/:id/records`、`/api/v1/proposals` API，严禁另起平行接口。
- 前端严禁硬编码十六进制色值、原生 `<select>`、`type="date"`/`type="time"` 与 `dangerouslySetInnerHTML`。
- 不改动 `apps/mobile/`、`legacy/`、`docs/archive/`、`data/workbench.db`、`vault_sandbox/`。

### 4. 方案

1. **Shared**：在 `parse-jobs.ts` 导出 `CreateParseJobInput`，在 `dev.ts` 导出 `DevPrepareInput`/`DevMergeInput`。
2. **Server**：在 `dev-sandbox-service.ts` 新增并导出 `buildSanitizedTestEnv()`、写入 `isolationBoundary: 'git_worktree_process_only'`、校验 `originRepoDir` 位于 `VAULT_ROOT` 内、兼容 `approved | executed` 合并门控与已合并幂等返回。
3. **Web**：
   - `client.ts` 增加 `createParseJob`、`listPluginRecords`、`prepareDevSandbox`、`runDevSandboxTests`、`executeDevSandboxMerge`；
   - 新增 `VideoStudioSlot.tsx`、`DevStudioSlot.tsx` 并在 `SpokeSlotRegistry.ts` 注册；
   - `spoke-workspace.css` 补充槽位卡片样式（仅用 `tokens.css` 变量）。

### 5. 测试用例

| 用例 | 类型 | 输入/步骤 | 预期结果 | 证据与结果 |
|---|---|---|---|---|
| 沙箱环境变量剥离负向验证 | 自动化（Vitest 隔离库） | 注入假密钥后在 Worktree 内写入 `env_leak.test.mjs` 并调 `run-tests` | 测试通过，敏感 env 全为 `undefined`，产出 `test_report`/`git_diff` 与 R3 提案 | 通过（server 45/131） |
| R3 合并门控负向与正向验证 | 自动化（Vitest 隔离库） | 批准前调 `merge`；经 `proposals/:id/approve` 后调 `merge`（及重复调 `merge`） | 批准前 400 `R3_GATE_BLOCKED`；批准后 `merged: true` 且任务 `done`；重复调用幂等返回 | 通过（server 45/131） |
| `video-studio` 解析与提案审批联调 | 自动化（Vitest 隔离库） | 建视频任务 → `POST /api/v1/parse-jobs` → 查列表 → 审批提案 | 解析任务关联 `taskId`，提案状态变为 `executed` | 通过（server 45/131） |
| 前端槽位注册 | 自动化（Vitest） | `apps/web/tests/spoke-slots.test.ts` | `video-studio`/`dev-studio` 解析非空，未知 ID 返回 `null` | 通过（web 19/67） |
| 全仓门禁 | 自动化 | `npm run verify` | 退出码 `0` | 通过（`[verify] ALL GREEN`） |

### 6. 验收标准

- [x] `dev-sandbox-service.ts` 剥离全部敏感/宿主机环境变量并显式声明 `git_worktree_process_only`。
- [x] R3 审批未批准拦截、批准后（含 `executed`）可合并、重复合并幂等。
- [x] `VideoStudioSlot` 与 `DevStudioSlot` 注册到 `SpokeSlotRegistry` 并复用既有 API 与设计系统控件。
- [x] `npm run verify` 退出码 `0`。

### 7. 实施记录与验证

- **共享契约**：`packages/shared/src/contracts/dev.ts`、`packages/shared/src/contracts/parse-jobs.ts`。
- **后端**：`apps/server/src/domain/dev-sandbox-service.ts`、`apps/server/tests/phase4-video-dev-spokes.test.ts`。
- **前端**：`apps/web/src/api/client.ts`、`apps/web/src/pages/spoke/VideoStudioSlot.tsx`、`apps/web/src/pages/spoke/DevStudioSlot.tsx`、`apps/web/src/pages/spoke/SpokeSlotRegistry.ts`、`apps/web/src/pages/spoke-workspace.css`、`apps/web/tests/spoke-slots.test.ts`。
- **最终门禁**：`npm run verify` 退出码 `0`（`[verify] ALL GREEN`）：guardrails OK，web 19/67，server 45/131，python 36 OK。

### 8. 风险与未决

- `dev-sandbox` 仅提供 Git Worktree 目录隔离与测试子进程环境变量剥离，不是 OS/容器级安全沙箱；不可信第三方代码需在独立容器或外部受控环境中运行。
