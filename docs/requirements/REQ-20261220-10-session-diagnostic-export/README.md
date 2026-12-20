# REQ-20261220-10 会话诊断导出（一键复制 / Markdown / JSON，自动脱敏）

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261220-10 |
| 状态 | 已完成 |
| 优先级 | P1 |
| 涉及模块 | `packages/shared`、`apps/server`、`apps/web` |
| 提出日期 | 2026-12-20 |
| 来源 | 用户需要将有问题的对话连同后台状态完整导出并发送给 AI 排查 |

### 1. 需求背景

调试探索页对话与异步解析闭环时，用户界面上已按产品规范隐藏了 `job_*`、`ses_*`、`.session_space/*` 与底层 Agent Step 详情。一旦某条对话出现异常（如解析失败、回答跑偏、工具报错），用户仅复制聊天气泡无法提供完整的排障上下文。因此需要一个**一键脱敏导出诊断包**的能力，支持直接复制或下载 Markdown / JSON 文件发给 AI 分析。

### 2. 场景

- **当前会话导出**：用户在探索页右侧聊天头部（状态胶囊旁）点击「导出会话」下拉按钮，可选：
  1. **复制诊断报告（直接粘贴发给 AI）**：复制脱敏后的 Markdown 报告到剪贴板并弹出提示。
  2. **导出 Markdown（.md）**：下载 Windows 安全命名的 `session-<title>-<YYYYMMDD-HHmm>.md`。
  3. **导出 JSON（.json）**：下载去除冗余 `markdown` 字段的结构化 JSON 文件，保留完整 `session`、`messages`、`parseJobs`、`runs`（含 `steps`）与 `sessionSpaceFiles`。
- **左侧历史课题导出**：在课题工作间任一课题的 `...` 更多菜单中，也提供上述三项快捷导出。
- **失败场景**：
  - 请求不存在的会话 ID 时，后端返回 `404 {"error":"SESSION_NOT_FOUND"}`。
  - 浏览器未授予剪贴板权限时，回退 `execCommand('copy')`；若仍失败，弹出明确错误提示引导改用导出 Markdown 文件。

### 3. 约束

- 业务 API 只返回 JSON（遵循 `AGENTS.md` 硬禁令 #5），文件下载与复制在前端完成。
- 导出内容必须自动脱敏：`Bearer <token>`、`sk-...`、`ghp_`/`gho_`/`github_pat_` 与键名/文本匹配 `/secret|token|password|api_?key|authorization/i` 的值统一替换为 `[REDACTED]`。
- 不修改 `data/workbench.db`、`vault_sandbox/`、`docs/archive/`、`legacy/`、`apps/mobile/`。
- 不新增硬编码色值或未登记 `@keyframes`。

### 4. 方案

1. **共享契约 (`packages/shared/src/contracts/sessions.ts`)**：
   - 新增 `SessionExportStepSchema`、`SessionExportRunSchema`、`SessionExportPayloadSchema` 与 `SessionExportResponseSchema`，并导出对应 TS 类型。
2. **TS Core 脱敏导出服务与路由**：
   - 新增 `apps/server/src/domain/session-export-service.ts`：实现 `redactSensitiveText`、`redactSensitiveValue`、`buildSessionExport`，汇总会话元信息、消息、解析任务、最近 40 次 Agent Run 及步骤明细与会话空间文件列表，生成 5 节结构化中文 Markdown 诊断报告与 Windows 安全文件名。
   - 修改 `apps/server/src/routes/sessions-parse.ts`：新增 `GET /api/v1/sessions/:id/export`，`WorkPlatformError.httpStatus === 404` 时返回 `404 {"error":"SESSION_NOT_FOUND"}`。
3. **前端接入**：
   - `apps/web/src/api/client.ts`：新增 `api.exportSession(id)`。
   - 新增 `apps/web/src/lib/export-download.ts`：封装 `formatSessionExportJson`、`downloadTextFile`、`copyTextToClipboard`（含 textarea 回退）。
   - 修改 `apps/web/src/pages/ExplorePage.tsx`：在 `.chat-head-actions` 增加「导出会话」`DropdownMenu`，并在 `buildTopicMenuItems` 增加快捷导出项。

### 5. 测试用例

| 用例 | 类型 | 输入与预期 | 运行方式 | 结果 |
|---|---|---|---|---|
| 不存在会话导出返回 404 | 自动化 (Vitest) | `GET /api/v1/sessions/ses_does_not_exist/export` → `404 {"error":"SESSION_NOT_FOUND"}` | `apps/server/tests/phase3-session-export.test.ts` | PASS |
| 完整脱敏导出与 Markdown 结构校验 | 自动化 (Vitest) | 含消息、`metaJson.apiKey/token`、`parseJob`、`agentRun`、`agentRunStep` 及模拟 `Bearer`/`sk-`；结构字段与 Markdown 均已脱敏为 `[REDACTED]` 且包含 5 节标题 | `apps/server/tests/phase3-session-export.test.ts` | PASS |
| JSON 导出剔除冗余 `markdown` | 自动化 (Web Vitest) | `formatSessionExportJson(payload)` 不含 `markdown` 键且保留 `session`/`messages`/`runs`/`sessionSpaceFiles` | `apps/web/tests/session-export-helper.test.ts` | PASS |
| 实时 Core 路由热重载校验 | 实机验证 | `GET http://127.0.0.1:3891/api/v1/sessions/nonexistent_test/export` → `404 {"error":"SESSION_NOT_FOUND"}` | PowerShell `Invoke-WebRequest` | PASS |
| 全站门禁回归 | 自动化 (`npm run verify`) | 守卫、Web 构建与单测、Server 编译与单测、Python compileall 与 unittest 全部通过 | `npm run verify` | ALL GREEN |

### 6. 验收标准

- [x] `packages/shared` 定义并导出 `SessionExport*` 契约与类型
- [x] `GET /api/v1/sessions/:id/export` 返回脱敏后的 JSON 与 5 节 Markdown 报告，不存在返回 `404 SESSION_NOT_FOUND`
- [x] 探索页聊天头部与左侧课题菜单均支持「复制诊断报告 / 导出 Markdown / 导出 JSON」
- [x] 自动化单测验证 `Bearer`/`sk-`/`metaJson` 密钥脱敏生效
- [x] 实时 Core `3891` 已加载新路由
- [x] `npm run verify` 全绿通过

### 7. 实施记录与验证

- 分支：`refactor/v3.5-unified`（基于 `b5fb424`）
- 变更文件（7 个）：
  - `packages/shared/src/contracts/sessions.ts`
  - `apps/server/src/domain/session-export-service.ts`（新增）
  - `apps/server/src/routes/sessions-parse.ts`
  - `apps/server/tests/phase3-session-export.test.ts`（新增）
  - `apps/web/src/api/client.ts`
  - `apps/web/src/lib/export-download.ts`（新增）
  - `apps/web/src/pages/ExplorePage.tsx`
  - `apps/web/tests/session-export-helper.test.ts`（新增）
- 验证中捕获并修复：
  1. `sessions-parse.ts` 初稿误判 `err.status === 404`，已对照 `app.ts` 改为 `err instanceof WorkPlatformError && err.httpStatus === 404`。
  2. `session-export-service.ts` 显式收窄 `parseJobs` 的可空字符串字段类型并一并脱敏。
- `npm run verify` 实测结果（退出码 `0`，ALL GREEN）：
  - `guardrails.mjs`：`[guardrails] OK`
  - `apps/web`：构建通过；Vitest **15 files / 56 tests passed**
  - `apps/server`：`tsc` 通过；Vitest **34 files / 97 tests passed**
  - `apps/ai-worker`：`compileall` 通过；unittest **28 tests in 2.691s OK**

### 8. 风险与未决

- 若单条会话消息极多或包含超长文本，导出文件体积可能较大（当前已对单个 Run 的 `prompt` 摘录做 800 字符截断，后续可按需支持时间范围筛选）。
- 正则脱敏可覆盖常见密钥形态，但不保证识别任意自定义格式的敏感业务字段，分享前建议仍快速浏览确认。
