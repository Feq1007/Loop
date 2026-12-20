# REQ-20261220-11 GitHub HTML 回退解析、对话/UI 重试解析与解析任务删除清理

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261220-11 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `packages/shared`、`apps/server`、`apps/ai-worker`、`apps/web` |
| 提出日期 | 2026-12-20 |
| 来源 | 诊断报告 `session-ses_01MA913EHPTSQ8MVNGXJ7QTB5P-20261220-1423.md`（GitHub 私有转公开后解析失败、对话重试未重派解析、缺少解析任务删除能力） |

### 1. 需求背景

排查真实会话 `ses_01MA913EHPTSQ8MVNGXJ7QTB5P` 解析 `https://github.com/Feq1007/Loop` 的失败原因后，定位出三个根因：

1. **GitHub API 限流导致 HTML 粗暴剥离**：仓库从私有切换为公开后，初期遇到边缘缓存 404（请求缺少 `Cache-Control: no-cache`）；随后 `https://github.com/Feq1007/Loop` 已返回 `200 OK`，但 `api.github.com` 返回 `403 API rate limit exceeded`。旧实现在 API 403 时直接返回 `None` 并退化为通用 HTML 剥离，输出约 2.7KB GitHub 导航栏噪声，无法提取分支、目录树或入口文件。
2. **自然语言重试未触发重新解析**：用户输入「重试一下，我设置成public了」时，`classifyChatTurnIntent` 因消息不含 URL 且会话已有解析任务，将其误判为 `content_followup`，路由给无联网工具的 `content_analyst_agent`，未能重新发起解析任务。
3. **解析任务缺少重试与删除清理能力**：后端缺少 `POST /api/v1/parse-jobs/:id/retry` 与 `DELETE /api/v1/parse-jobs/:id`；前端 `ExplorePage.tsx` 的 `JobRow` 没有重新解析与删除（含关联文件永久删除确认弹窗）入口。

### 2. 场景

- **GitHub API 403 回退解析**：REST API 返回 403/429/异常时，Worker 自动通过 SSRF 安全校验的 `github.com/{owner}/{repo}` HTML 页面提取 `codeViewRepoRoute` 中的默认分支与顶层目录树，并过滤 GitHub 默认占位 description；若无 README，则拉取最多 2 个关键入口/清单文件预览（`package.json`、`pyproject.toml`、`Cargo.toml`、`go.mod`、`index.html`，单文件上限 32KB）。
- **GitHub 私有/未同步 404 显式报错**：API 与 HTML 均返回 404 时，抛出可重试的 `ParseJobError("REPO_NOT_FOUND_OR_PRIVATE", ..., retryable=True)`，明确提示仓库可能为私有、刚改为公开尚未同步或路径有误。
- **对话内重试解析**：会话已有解析任务且用户发送「重试一下，我设置成public了」「重新解析」等消息时，识别为 `parse_retry`，自动对最近一条 `failed`/`canceled`（无则最新）解析任务重新入队，并返回干净无内部 ID/路径噪声的确认消息。
- **UI 重新解析**：探索页右侧「意图与资料 → 解析任务」每行提供「重新解析」图标按钮，点击后调用 `POST /api/v1/parse-jobs/:id/retry`，刷新会话、空间、历史列表并弹出 Toast。
- **UI 删除解析任务及文件**：每行提供「删除解析任务及文件」图标按钮，点击后弹出设计系统 `<Dialog>` 明确警告将永久删除该任务下载的原始文件与解析结果文件且无法恢复；确认后调用 `DELETE /api/v1/parse-jobs/:id`，同时清理数据库记录与 `<workspacePath>/parse/<jobId>` 目录，保留同工作空间下的其他任务目录与附件。

### 3. 约束

- 严格遵守单切片顺序：`packages/shared` → `apps/server` + 测试 → `apps/ai-worker` + 测试 → `apps/web` → `npm run verify` → 文档 → 提交。
- 所有外网抓取均逐跳执行 `_safe_url_or_error` SSRF 校验并附带 `Cache-Control: no-cache` / `Pragma: no-cache`。
- 删除解析任务目录时严格校验 `isInsideDir(config.vaultRoot, absJobDir)` 且归一化路径以 `/parse/${jobId}` 结尾，绝不误删父级工作空间或兄弟文件。
- 面向用户的消息与卡片禁止暴露 `job_*`、`ses_*`、`.session_space/*` 内部噪声（保留在 `metaJson`）。
- 零硬编码色值（hex/rgb/hsl）与零新增 `@keyframes`；不修改 `data/workbench.db`、`vault_sandbox/`、`docs/archive/`、`legacy/`、`apps/mobile/`；不触碰 `LEGACY_ALLOWLIST`。

### 4. 方案

1. **共享契约 (`packages/shared`)**
   - `packages/shared/src/contracts/sessions.ts`：`ChatIntentKindSchema` 新增 `'parse_retry'`。
   - `packages/shared/src/contracts/parse-jobs.ts`：新增并导出 `DeleteParseJobResponseSchema` 与 `DeleteParseJobResponse`。
2. **TS Core (`apps/server`)**
   - `apps/server/src/domain/chat-intent-classifier.ts`：新增 `isRetryParseRequest(text)`，排除状态查询；在 `sources.length === 0 && existingParseJobsCount > 0` 分支命中时返回 `intent: 'parse_retry'`（`tier: 'rule_regex'`，`confidence: 0.93`）。
   - `apps/server/src/domain/parse-job-service.ts`：新增 `retryParseJob(jobId, extraInstruction?)`（复用 `createParseJobForSource` 并广播 `parse_job.created`）与 `deleteParseJob(jobId)`（安全统计并递归删除 `<workspacePath>/parse/<jobId>`，事务删除 `jobs` 记录并写入 `parse_job.deleted` 领域事件与 SSE 广播）。
   - `apps/server/src/domain/session-service.ts`：`handleUserChatTurn` 在 `intent.intent === 'parse_retry'` 时选取最新 `failed`/`canceled`（否则首条）任务重新发起解析，写入不含内部噪声的 `system` + `assistant` 消息并返回 `mode: 'parse_task'`。
   - `apps/server/src/routes/sessions-parse.ts`：新增 `POST /api/v1/parse-jobs/:id/retry` 与 `DELETE /api/v1/parse-jobs/:id`，不存在统一返回 `404 {"error":"PARSE_JOB_NOT_FOUND"}`。
   - `apps/server/tests/phase3-parse-retry-delete.test.ts`：覆盖意图分类与对话重试、重试 API 200/404、删除 API 清理目录并保留兄弟文件及准确返回 `deletedFilesCount`。
3. **Python AI Worker (`apps/ai-worker`)**
   - `apps/ai-worker/app/parse/runner.py`：
     - `_download_http_simple` 与 `_fetch_text_ssrf_safe` 增加 `Cache-Control: no-cache`、`Pragma: no-cache`。
     - 新增 `_extract_github_repo_from_html` 与 `_write_github_repo_files`，在 REST API 失败或非 200 时回退抓取 GitHub 仓库 HTML，解析 `codeViewRepoRoute` 的 `default_branch` / `top_contents`、过滤占位 `meta description`、按需抓取 README（`raw.githubusercontent.com` 或 `<article class="markdown-body">`）；无 README 时最多抓取 2 个关键入口文件预览（<= 32KB/个），输出 `downloadMode: "github_html_fallback"`。
     - HTML 返回 404 时显式抛出 `ParseJobError("REPO_NOT_FOUND_OR_PRIVATE", ..., retryable=True)`，且不在 `_try_download_github_repo` 内吞掉 `ParseJobError`。
     - `_execute_content_parse_job_impl` 将 `github_api` 与 `github_html_fallback` 统一路由到 `_parse_github_repo`；`_parse_github_repo` 在缺少 README 且存在 `entry_previews` 时渲染 `### 关键入口文件预览` 并更新警告文案。
   - `apps/ai-worker/tests/test_parse_runner.py`：新增 API 403 → HTML `codeViewRepoRoute` + `index.html` 入口预览用例，以及 API 404 + HTML 404 抛出 `REPO_NOT_FOUND_OR_PRIVATE`（`retryable=True`）用例。
4. **前端 (`apps/web`)**
   - `apps/web/src/api/client.ts`：新增 `retryParseJob(id)` 与 `deleteParseJob(id)`。
   - `apps/web/src/pages/ExplorePage.tsx` 与 `apps/web/src/pages/explore.css`：`JobRow` 新增「重新解析」（`RefreshCw`）与「删除解析任务及文件」（`Trash2`）图标按钮及危险态样式；新增删除确认 `<Dialog>` 明确警告会永久删除原始文件与解析结果文件；操作完成后刷新 `session`、`session-space`、`session-history`、`parse-jobs` 查询并弹出 Toast。

### 5. 测试用例

| 用例 | 类型 | 输入与预期 | 运行方式 | 结果 |
|---|---|---|---|---|
| 对话重试识别与入队 | 自动化 (Vitest) | 「重试一下，我设置成public了」→ `parse_retry`，创建新 `queued` `content.parse` 任务且消息不含 `job_`/`ses_`/`.session_space` | `apps/server/tests/phase3-parse-retry-delete.test.ts` | PASS |
| 状态查询不误判为重试 | 自动化 (Vitest) | `isRetryParseRequest('解析好了吗') === false` | `apps/server/tests/phase3-parse-retry-delete.test.ts` | PASS |
| 重试 API 200/404 | 自动化 (Vitest) | `POST /api/v1/parse-jobs/:id/retry` 返回新任务 `200`；未知 ID 返回 `404 PARSE_JOB_NOT_FOUND` | `apps/server/tests/phase3-parse-retry-delete.test.ts` | PASS |
| 删除 API 清理文件并保护兄弟文件 | 自动化 (Vitest) | `DELETE /api/v1/parse-jobs/:id` 删除 DB 记录与目标 `parse/<jobId>` 下 3 个文件，返回 `deletedFilesCount: 3`，保留兄弟任务与 `attachments/keep.txt`；未知 ID 返回 `404` | `apps/server/tests/phase3-parse-retry-delete.test.ts` | PASS |
| GitHub API 403 回退 HTML 结构化解析 | 自动化 (unittest) | API 403 + HTML 含 `codeViewRepoRoute` 与占位 description + `raw.githubusercontent.com/.../index.html` → `downloadMode='github_html_fallback'`，含目录树与入口预览且无导航噪声 | `apps/ai-worker/tests/test_parse_runner.py` | PASS |
| GitHub 双 404 抛可重试错误 | 自动化 (unittest) | API 404 + HTML 404 → `ParseJobError(code='REPO_NOT_FOUND_OR_PRIVATE', retryable=True)` | `apps/ai-worker/tests/test_parse_runner.py` | PASS |
| 全仓门禁验证 | 自动化 (`npm run verify`) | 守卫、Web 构建与单测、Server 编译与单测、Python compileall 与 unittest 全部通过 | `npm run verify` | ALL GREEN |

### 6. 验收标准

- [x] `packages/shared` 导出 `'parse_retry'` 与 `DeleteParseJobResponseSchema` / `DeleteParseJobResponse`
- [x] 对话发送重试请求自动创建新的后台解析任务且无内部路径/ID 噪声
- [x] `POST /api/v1/parse-jobs/:id/retry` 与 `DELETE /api/v1/parse-jobs/:id` 就绪并严格校验删除边界
- [x] Worker 在 GitHub API 403 时回退 HTML `codeViewRepoRoute` + 入口文件预览；双 404 抛出 `REPO_NOT_FOUND_OR_PRIVATE`
- [x] 探索页 `JobRow` 支持重试与带永久删文件警告弹窗的删除操作
- [x] `npm run verify` 退出码 `0`（ALL GREEN）

### 7. 实施记录与验证

- 分支：`refactor/v3.5-unified`（基于 `87f27b9`）
- 修改/新增文件：
  - `packages/shared/src/contracts/sessions.ts`
  - `packages/shared/src/contracts/parse-jobs.ts`
  - `apps/server/src/domain/chat-intent-classifier.ts`
  - `apps/server/src/domain/parse-job-service.ts`
  - `apps/server/src/domain/session-service.ts`
  - `apps/server/src/routes/sessions-parse.ts`
  - `apps/server/tests/phase3-parse-retry-delete.test.ts`（新增）
  - `apps/ai-worker/app/parse/runner.py`
  - `apps/ai-worker/tests/test_parse_runner.py`
  - `apps/web/src/api/client.ts`
  - `apps/web/src/pages/ExplorePage.tsx`
  - `apps/web/src/pages/explore.css`
- 验证中捕获并修复：
  - `parse-job-service.ts` 的 `workspaceKind` 局部变量缺少显式字面量联合类型标注导致 `tsc` TS2322，已标注 `'session_temp' | 'task' | undefined`。
- `npm run verify` 实测结果（退出码 `0`，`ALL GREEN`）：
  - `guardrails.mjs`：`[guardrails] OK`
  - `apps/web`：构建通过；Vitest **15 files / 56 tests passed**
  - `apps/server`：`tsc` 通过；Vitest **35 files / 100 tests passed**
  - `apps/ai-worker`：`compileall` 通过；unittest **30 tests in 0.499s OK**
- 运行态说明：需由主会话重启 Python AI Worker 守护进程（端口 `8001`，`.venv`）以加载最新 `runner.py`。

### 8. 风险与未决

- GitHub 页面内嵌 `codeViewRepoRoute` JSON 结构若未来变更，HTML 回退将无法提取目录树并退回普通 HTML 解析；已通过 `try/except` 保障安全降级。
- 正在运行中的 `content.parse` 任务若被用户手动删除，底层 Worker 后续进度上报会因任务记录已删除而忽略（需依赖幂等/忽略机制）。
- 实机重启 `8001` Worker 后建议用 `https://github.com/Feq1007/Loop` 做一次端到端重试验收。
