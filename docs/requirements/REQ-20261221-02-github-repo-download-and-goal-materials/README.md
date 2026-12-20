# REQ-20261221-02 GitHub 仓库可选源码包下载与目标资料自动归档

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261221-02 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `packages/shared`、`apps/ai-worker`、`apps/server`、`apps/web` |
| 提出日期 | 2026-12-21 |
| 来源 | 用户确认继 B 之后继续实施 A（GitHub 源码可选下载、会话临时空间暂存、立项/关联目标时自动归入目标资料、任务列表与对话意图双入口） |

### 1. 需求背景

此前解析 GitHub 仓库时，系统仅抓取元信息、顶层目录、README（或入口文件预览），不会下载完整源码压缩包。用户希望能够**按需选择**是否下载仓库源码：
- 若选择下载，先保存在当前会话的临时空间（`.session_space/<sessionId>/parse/<jobId>/source/`）；
- 触发方式同时支持**任务列表按钮点击**与**对话自然语言意图识别**；
- 最终生成/关联目标时，源码包及解析资料自动迁移并归入对应**目标资料**中。

### 2. 场景

- **默认解析（不下载源码）**：用户输入 GitHub 链接且未提及下载源码时，仍保持轻量元信息/README 解析，`downloadRepo: false`。
- **对话意图触发下载**：
  - 首次输入带链接且包含下载源码表达（如“顺便下载源码看看”），自动附加 `download_repo` 动作并设 `downloadRepo: true`；
  - 会话已有 GitHub 解析任务时追问“把源码压缩包下载下来”，命中规则意图 `parse_download_repo`，自动发起带 `downloadRepo: true` 的新任务（若包含“不用下载源码/只看简介”等否定表达则不触发）。
- **任务列表点击触发下载**：探索页右侧 `JobRow` 对 GitHub 仓库任务提供「下载源码包 / 重下源码包」按钮，调用 `POST /api/v1/parse-jobs/:id/retry`（`{ downloadRepo: true }`），并在下载中/完成后展示文件数与压缩包体积。
- **生成/关联目标自动归入资料**：探索页「立项档案」支持选择“仅生成 Idea 任务 / 新建同名目标并归入资料 / 归入已有目标”；`confirm-idea` 迁移 `.zip` 到任务空间并登记为 `artifactType='repo_archive'`，在 `GoalsPage` 的「目标资料」区域汇总展示（同时覆盖通过 `sourceTaskId` 转正的正式任务）。
- **安全与边界**：`codeload.github.com` 优先 + `api.github.com/zipball` 回退，逐跳 manual redirect SSRF 校验，默认单包上限 100 MB（可经 `PARSE_MAX_GITHUB_ARCHIVE_MB` 配置），超限或非法 ZIP 自动清理临时文件并明确报错。

### 3. 约束

- 本切片仅实施 A；**C（多模型槽位配置）**暂缓。
- 严格遵循 `packages/shared` 唯一契约，先改共享 Schema，再改后端/Worker，最后接前端。
- 不新增数据库表，复用既有 `jobs`、`goals`、`goal_tasks`、`artifacts` 表与 `session_temp` → `task` 迁移链路。
- 严禁触发 `guardrails.mjs` 违规（零原始 HTML、零硬编码色值、零未登记 `@keyframes`、不新增 `LEGACY_ALLOWLIST`）。

### 4. 方案

1. **共享契约 (`packages/shared`)**：
   - `parse-jobs.ts`：`ParseJobSummarySchema` 增加 `isGithubRepo`、`downloadRepo`、`repoArchivePath`、`repoArchiveBytes`、`repoArchiveFileCount`；`CreateParseJobInputSchema` 增加 `downloadRepo`；新增 `RetryParseJobInputSchema`。
   - `sessions.ts`：`ChatIntentKindSchema` 新增 `'parse_download_repo'`；`ConfirmIdeaInputSchema` 新增 `goalId`、`createGoal`；`ConfirmIdeaResponseSchema` 新增 `goalId`。
   - `goals.ts`：新增 `GoalMaterialSchema`，`GoalDetailSchema` 增加 `materials: GoalMaterial[]`。
2. **Python AI Worker (`apps/ai-worker/app/parse/runner.py`)**：
   - 新增 `_inspect_github_zip` 与 `_download_github_archive`（逐跳 SSRF 校验、流式写盘、100 MB 限额与超限删档、ZIP 有效性校验并提取文件数及前 60 个相对路径）。
   - `_try_download_github_repo` 支持 `download_repo: bool = False`，在 API 与 HTML 回退双路径上均按需下载源码包；`_parse_github_repo` 在 `result.md` 输出源码包元信息与 `### 已下载源码包文件清单`。
   - `_download_url` 与 `_execute_content_parse_job_impl` 透传 `download_repo` 并写入 `result_json`。
3. **TS Core (`apps/server`)**：
   - `chat-intent-classifier.ts`：新增 `isDownloadRepoRequest`（含否定词过滤），`classifyChatTurnIntent` 支持 `hasGithubParseJob` 并识别 `parse_download_repo`。
   - `parse-job-service.ts`：新增 `isGithubRepoUrl`；`extractRequestedActions` / `createParseJobForSource` / `createParseJobsFromRequest` / `retryParseJob` 贯通 `downloadRepo`；`parseJobSummary` 输出仓库与源码包字段。
   - `session-service.ts`：识别 `.zip` 为 `repo_archive` 产物并登记标题 `代码仓源码包 · <filename>`；处理 `parse_download_repo` 对话意图；`confirmIdeaFromSession` 支持 `goalId` / `createGoal` 自动关联或新建目标并返回 `goalId`。
   - `goal-service.ts`：`getGoalDetail` 汇总关联任务及其 `sourceTaskId` 的 `artifacts` 返回 `materials`。
   - `sessions-parse.ts`：透传 `downloadRepo`、`RetryParseJobInputSchema` 及 `goalId`/`createGoal`。
4. **Web 前端 (`apps/web`)**：
   - `api/client.ts`：`retryParseJob` 支持可选 `RetryParseJobInput` JSON body。
   - `ExplorePage.tsx` & `explore.css`：`JobRow` 为 GitHub 仓库增加「下载源码包 / 重下源码包」按钮及源码包状态提示；`CanvasArchive` 增加可选目标归属 `SelectMenu`；`refreshSession` 联动失效 `['goals']`/`['goal']` 与 `['session-space', sessionId]`。
   - `GoalsPage.tsx` & `hub-pages.css`：新增「目标资料」卡片区，按类型徽章展示源码包、解析报告、分析报告与附件。

### 5. 测试用例

| 用例 | 类型 | 输入与预期 | 运行方式 | 结果 |
|---|---|---|---|---|
| GitHub 源码包下载与清单渲染 | 自动化 (Python unittest) | Mock API + ZIP 流调用 `_try_download_github_repo(..., download_repo=True)`；校验落盘、文件数、`repoArchivePath` 与 `result.md` 清单 | `apps/ai-worker/tests/test_parse_runner.py` | PASS |
| SSRF 跳转拦截与超限清理 | 自动化 (Python unittest) | 302 跳转 `127.0.0.1` 抛 `SSRF_BLOCKED`；超 `MAX_GITHUB_ARCHIVE_BYTES` 抛 `FILE_TOO_LARGE` 并清理半成品文件 | `apps/ai-worker/tests/test_parse_runner.py` | PASS |
| 对话下载意图与否定过滤 | 自动化 (Server Vitest) | 含下载源码语义设 `downloadRepo: true`，含“不用下载源码”返回 `false`，追问识别 `parse_download_repo` 并创建带 `downloadRepo: true` 的新任务 | `apps/server/tests/phase3-github-repo-download-and-goal-materials.test.ts` | PASS |
| 任务列表重试触发源码下载 | 自动化 (Server Vitest) | `POST /api/v1/parse-jobs/:id/retry` 传 `{ downloadRepo: true }` 生成新任务且 `downloadRepo: true` | `apps/server/tests/phase3-github-repo-download-and-goal-materials.test.ts` | PASS |
| 会话临时空间源码包归入目标资料 | 自动化 (Server Vitest) | 临时空间写入 `.zip` 与 `result.md` 后调用 `confirm-idea`（`createGoal: true`）；文件迁入任务空间、登记为 `repo_archive` 且出现在 `GET /api/v1/goals/:id` 的 `data.materials` | `apps/server/tests/phase3-github-repo-download-and-goal-materials.test.ts` | PASS |
| 全量门禁与线上健康 | 自动化 (`npm run verify` + HTTP) | 守卫、Web/Server 构建测试、Python compileall/unittest 全绿；8001/3891 健康检查 200 且 `workerOnline: true` | `npm run verify` / `Invoke-WebRequest` | ALL GREEN |

### 6. 验收标准

- [x] GitHub 解析默认不下载源码包，可通过任务列表按钮或对话意图按需触发下载
- [x] 源码包先保存到 `.session_space/<sessionId>/parse/<jobId>/source/`，带 SSRF 防护与体积上限清理
- [x] 立项确认支持新建目标或归入已有目标，源码包及解析资料自动迁移登记并在「目标资料」展示
- [x] `npm run verify` 退出码 `0`（ALL GREEN），线上 Worker（8001）已重启并保持 `workerOnline: true`
- [x] 未引入 C（多模型槽位配置）变更

### 7. 实施记录与验证

- 分支：`refactor/v3.5-unified`（基于 `421aafa`）
- 变更文件（16 个代码与测试文件）：
  - `packages/shared/src/contracts/parse-jobs.ts`
  - `packages/shared/src/contracts/sessions.ts`
  - `packages/shared/src/contracts/goals.ts`
  - `apps/ai-worker/app/parse/runner.py`
  - `apps/ai-worker/tests/test_parse_runner.py`
  - `apps/server/src/domain/chat-intent-classifier.ts`
  - `apps/server/src/domain/parse-job-service.ts`
  - `apps/server/src/domain/session-service.ts`
  - `apps/server/src/domain/goal-service.ts`
  - `apps/server/src/routes/sessions-parse.ts`
  - `apps/server/tests/phase3-github-repo-download-and-goal-materials.test.ts`（新增）
  - `apps/web/src/api/client.ts`
  - `apps/web/src/pages/ExplorePage.tsx`
  - `apps/web/src/pages/explore.css`
  - `apps/web/src/pages/GoalsPage.tsx`
  - `apps/web/src/pages/hub-pages.css`
- `npm run verify` 实测结果（退出码 `0`，ALL GREEN）：
  - `guardrails.mjs`：`[guardrails] OK`（仅既有 `corsReflection` 1/1 白名单项）
  - `apps/web`：`tsc --noEmit && vite build` 通过；Vitest **16 files / 60 tests passed**
  - `apps/server`：`tsc` 通过；Vitest **36 files / 104 tests passed**
  - `apps/ai-worker`：`compileall` 通过；unittest **34 tests in 0.581s OK**
- 实时服务健康校验：
  - Worker `http://127.0.0.1:8001/health` → `200`（`llmMode: "openai"`, `unifiedRuntime: true`）
  - Core `http://127.0.0.1:3891/api/v1/health` → `200`（`workerOnline: true`）

### 8. 风险与未决

- 源码包目前以 `.zip` 原包保存并写入文件清单，不在服务器上自动全量解压（避免恶意 zip bomb / 过多小文件拖慢 Vault）；如需在 UI 中在线下载/解压浏览文件树，可作为后续小迭代扩展。
- 私有仓库仍需配置 `GITHUB_TOKEN` 环境变量方可下载源码包。
- **C（多模型槽位配置，如意图识别小模型）**按指令暂未实施，待用户确认后再启动。
