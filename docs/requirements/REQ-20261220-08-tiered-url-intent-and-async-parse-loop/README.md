# REQ-20261220-08 分级 URL 意图识别、双轨异步解析闭环与 GitHub/HTML 解析修复

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261220-08 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `packages/shared`、`apps/server`、`apps/ai-worker`、`apps/web` |
| 提出日期 | 2026-12-20 |
| 来源 | 用户调试网站解析时提出混合文本 + URL 的商用级处理流程需求（示例：`你给我看看这个项目都在干啥：https://github.com/Feq1007/super-productivity`） |

### 1. 需求背景

原有 URL 处理逻辑存在三个核心短板：

1. **一刀切拦截对话**：`handleUserChatTurn` 只要检测到消息含 URL，就跳过 LLM 直接返回静态 `mode: 'parse_task'` 文本，导致“自然语言提问 + 链接”的混合输入无法即时展开初步探索。
2. **HTML 预截断丢正文**：`apps/ai-worker/app/parse/runner.py` 的 `_parse_text_or_html` 先按 `30_000` 字符截断原始 HTML，再执行 `_strip_html`。现代网页与 GitHub 仓库页 `<head>` / `<script>` / `<svg>` 往往超过 100KB，正文与 README 会被完全截丢。
3. **解析回写未进入上下文与 UI**：解析完成后的 `system` 消息在 `compact_conversation_history` 中被丢弃，后续追问会丢失解析摘要；同时 `ExplorePage.tsx` 过滤掉了 `role === 'system'`，用户在对话流中看不到解析启动/完成/失败状态卡片。

### 2. 场景

- **典型场景（混合文本 + GitHub URL）**：用户输入“你给我看看这个项目都在干啥：https://github.com/Feq1007/super-productivity”：
  - 规则/正则层识别为 `explore_with_source`，提取 `userQuestion` 与零成本 `urlHints`（`github_repo`、`owner=Feq1007`、`repo=super-productivity`）；
  - 轨道 1（后台）：登记 `content.parse` 任务并写入临时会话空间，插入 `system`（`parseEvent: 'started'`）卡片；
  - 轨道 2（即时）：携带原始问题与 URL 推测线索启动 `idea_mentor_agent`（`maxSteps: 4`，工具集移除 `net.fetch_url` / `net.download_url`，禁止虚构未抓取内容）；
  - 解析完成回调：等待首轮 run 收尾（上限 6s，严格低于 `OUTBOX_EVENT_TIMEOUT_MS = 15_000`），读取 `result.md` / `result.json` 摘录并追加 `system`（`parseEvent: 'ready'`）卡片，推送 `content.parse_ready` SSE，然后自动启动 `content_analyst_agent` 结合此前对话上下文做实证核实与补充探讨。
- **边界场景（纯 URL / 显式纯解析指令）**：
  - 仅发送 URL，或中文/英文纯解析指令（如“解析一下”“只下载”“please parse <url>”），仍识别为 `parse_only` 并保持 `mode: 'parse_task'` 与兼容响应结构。
  - GitHub API 返回 403/429 或非 200 时，平滑回退到 `_download_http_simple` + 修复后的 HTML 清洗逻辑。
  - 含 60KB+ `<head>/<script>` 噪音的 HTML 页面，先完整读取（上限 `2_000_000` 字符）并 `_strip_html`，再对纯文本按 `30_000` 截断。
- **失败场景**：
  - 非法或内网重定向 URL 逐跳触发 `_safe_url_or_error` 拦截（SSRF 防护）；
  - 解析失败时 `ExplorePage` 渲染 `.explore-system-card.is-failed` 错误卡片；
  - 若 `result.md` 不存在，回写缺失提示而不启动空分析。

### 3. 约束

- 严格遵守单切片顺序：`packages/shared` → `apps/server` + 单测 → `apps/ai-worker` + 单测 → `apps/web` → `npm run verify` → 需求文档与索引 → 干净提交。
- `handleParseJobReady` 等待活跃 run 的超时上限设为 **6 秒**（300ms 轮询），严格低于 `OUTBOX_EVENT_TIMEOUT_MS = 15_000`。
- 全部外网抓取（含 GitHub API、`raw.githubusercontent.com` 及重定向）必须逐跳执行 SSRF 校验。
- 前端严禁硬编码 hex/rgb/hsl 色值，严禁新增未登记 `@keyframes`；样式仅使用 `tokens.css` 变量（`--c-explore` / `--ok` / `--err` 等）。
- 禁止修改 `data/workbench.db`、`vault_sandbox/`、`docs/archive/`、`legacy/`、`apps/mobile/`，禁止增加 `LEGACY_ALLOWLIST`。

### 4. 方案

1. **共享契约 (`packages/shared/src/contracts/sessions.ts`)**：
   - 新增 `UrlHintKindSchema`、`UrlHintSchema`、`ChatIntentKindSchema`、`ChatIntentClassificationSchema`；
   - `SessionChatResultSchema.intent` 收敛为 `ChatIntentClassificationSchema.nullable().optional()`；
   - 导出 `UrlHint`、`ChatIntentKind`、`ChatIntentClassification` 类型。
2. **TS Core 意图分类与双轨编排**：
   - 新增 `apps/server/src/domain/chat-intent-classifier.ts`：实现 `inferUrlHint`、`classifyChatTurnIntent`、`buildInitialExplorePrompt`、`buildParseSupplementPrompt`、`isStatusQuery`、`shouldEscalateToDeepWorker`；
   - 改造 `apps/server/src/domain/session-service.ts`：
     - `handleUserChatTurn` 使用分级分类器并将 `intent` 写入 `userMsg.metaJson.intent`；
     - `explore_with_source` 双轨启动后台 `content.parse` + `system(parseEvent='started')` + `idea_mentor_agent`（`allowed_tools` 排除 `net.fetch_url`/`net.download_url`）；
     - `parse_only`（含中英文纯解析指令）维持 `mode: 'parse_task'` 兼容；
     - `handleParseJobReady` 增加最多 6s 的 `waitForActiveRunSettlement`、读取 `result.md`/`result.json` 生成 `parsedTitle` / `parsedExcerpt` / `sourceLabel`、写入 `system(parseEvent='ready')`、广播 enriched `content.parse_ready` SSE、启动 `content_analyst_agent` 补充探讨。
3. **Python Worker 解析与上下文记忆修复**：
   - `apps/ai-worker/app/parse/runner.py`：
     - 新增 `HTML_RAW_READ_LIMIT = 2_000_000`，`_parse_text_or_html` 先去标签再截断纯文本；
     - 新增 SSRF 安全的 `_extract_github_repo`、`_fetch_text_ssrf_safe`、`_try_download_github_repo`、`_parse_github_repo`，抓取仓库元数据、README 与顶层目录（前 40 项），写入 `source/github_repo.json`、`source/README.md` 并输出结构化 `result.md`；403/失败自动回退 HTTP 流下载。
   - `apps/ai-worker/app/runtime/memory_context.py`：
     - `compact_conversation_history` 保留 `role == 'system'` 且 `metaJson.parseEvent == 'ready'` 的解析汇总消息（以 `[后台解析已汇总] ...` 注入），避免多轮追问丢失事实。
4. **前端解析生命周期卡片与 SSE 联动**：
   - `apps/web/src/api/sse-bridge.ts`：`parse_job.*` / `content.parse_*` 事件追加失效 `['session-space', sessionId]`；`content.parse_ready` toast 更新为「解析完成 · 正在结合对话上下文补充探讨」（含解析标题）；
   - `apps/web/src/pages/ExplorePage.tsx` & `apps/web/src/pages/explore.css`：新增 `SystemParseNoticeCard` 渲染 `system` 解析生命周期消息（`started` / `ready` / `failed`），支持 3 行摘录预览与来源/结果路径 chip。

### 5. 测试用例

| 用例 | 类型 | 输入与预期 | 运行方式 | 结果 |
|---|---|---|---|---|
| 意图分级与 URL 线索推测 | 自动化 (Vitest) | 混合 GitHub URL+提问→`explore_with_source`；纯 URL 及 `please parse <url>`→`parse_only`；状态查询→`parse_status_query`；后续提问→`content_followup` | `apps/server/tests/phase3-url-explore-flow.test.ts` | PASS |
| 双轨启动与 `parse_only` 兼容 | 自动化 (Vitest) | 混合消息返回 `mode: 'deep_worker'`、创建 `parseJob`、`system(started)` 与禁用联网工具的 `idea_mentor_agent` run；纯 URL 返回 `mode: 'parse_task'` | `apps/server/tests/phase3-url-explore-flow.test.ts` | PASS |
| `handleParseJobReady` 回调与补充探讨 | 自动化 (Vitest) | 写入隔离 Vault `result.md`/`result.json` 后触发回调，生成含 `parsedTitle`/`parsedExcerpt`/`sourceLabel` 的 `system(ready)`，并启动 `content_analyst_agent` 补充 run | `apps/server/tests/phase3-url-explore-flow.test.ts` | PASS |
| 60KB `<head>` 噪音 HTML 回归 | 自动化 (Python) | HTML 含 65KB `<script>` 噪音后跟正文，输出保留标题与正文且无误报截断警告 | `apps/ai-worker/tests/test_parse_runner.py` | PASS |
| GitHub API 解析与 403 回退 | 自动化 (Python) | Mock GitHub API 返回仓库元数据/README/目录并生成结构化 Markdown；403 时回退 `_download_http_simple` | `apps/ai-worker/tests/test_parse_runner.py` | PASS |
| 记忆压缩保留解析汇总 | 自动化 (Python) | `compact_conversation_history` 保留 `system(parseEvent='ready')` 并忽略 `started` | `apps/ai-worker/tests/test_parse_runner.py` | PASS |
| 全站兼容与契约回归 | 自动化 (`npm run verify`) | 守卫扫描、Web 构建与单测、Server 编译与单测、Python compileall 与 unittest 全部通过 | `npm run verify` | ALL GREEN |

### 6. 验收标准

- [x] `packages/shared` 定义并导出 `UrlHint` / `ChatIntentClassification`，`SessionChatResultSchema.intent` 使用强校验 schema
- [x] 混合文本 + URL 触发双轨流程（后台 `content.parse` + 首轮 `idea_mentor_agent` 且禁掉联网抓取工具）
- [x] 纯 URL 及中/英文纯解析指令保持 `mode: 'parse_task'` 向后兼容
- [x] `handleParseJobReady` 等待上限 <= 6s，向会话追加含摘录的 `system(ready)` 消息并触发 `content_analyst_agent` 补充探讨
- [x] HTML 先 `_strip_html` 再截断纯文本，GitHub 仓库支持 SSRF 安全 API 解析及 403 回退
- [x] `compact_conversation_history` 保留 `parseEvent='ready'` 摘要消息
- [x] 前端渲染 `started`/`ready`/`failed` 解析生命周期卡片并联动失效 `session-space` 查询
- [x] `npm run verify` 全绿通过（零新增白名单、零硬编码色值、零未登记动效）

### 7. 实施记录与验证

- 分支：`refactor/v3.5-unified`（基于 `44803d5`）
- 变更文件（10 个）：
  - `packages/shared/src/contracts/sessions.ts`
  - `apps/server/src/domain/chat-intent-classifier.ts`（新增）
  - `apps/server/src/domain/session-service.ts`
  - `apps/server/tests/phase3-url-explore-flow.test.ts`（新增）
  - `apps/ai-worker/app/parse/runner.py`
  - `apps/ai-worker/app/runtime/memory_context.py`
  - `apps/ai-worker/tests/test_parse_runner.py`
  - `apps/web/src/api/sse-bridge.ts`
  - `apps/web/src/pages/ExplorePage.tsx`
  - `apps/web/src/pages/explore.css`
- `npm run verify` 实测结果（退出码 `0`）：
  - `build:shared`：PASS
  - `guardrails.mjs`：`[guardrails] OK`（仅既有 1 项 `corsReflection` 允许项）
  - `apps/web`：`tsc --noEmit && vite build` PASS；Vitest **14 files / 55 tests passed**
  - `apps/server`：`tsc` PASS；Vitest **33 files / 95 tests passed**
  - `apps/ai-worker`：`compileall` PASS；unittest **28 tests in 0.563s OK**
- 验证中捕获并修复的问题：
  1. `explore.css` 初稿误用 `--danger`，已对照 `tokens.css` 改为 `--ok` / `--err` / `--c-explore`。
  2. `session-service.ts` 清理旧函数时误删 `extractUrls` 导入，已恢复。
  3. 既有契约测试 `phase1-knowledge-ideas-chat-contracts.test.ts` 发送 `'please parse https://example.com/contract.pdf'`，促使 `isParseOnlyInstruction` 补齐英文纯解析指令识别。
  4. 新增单测 `phase3-url-explore-flow.test.ts` 补调 `dbModule.initDatabase()` 初始化隔离测试库表结构。

### 8. 风险与未决

- 本轮仅验证了单元测试与契约/回归门禁；真实外网 GitHub API + 真实 LLM（DeepSeek）在运行态下的端到端双轨体验（含 `Outbox` 实际延迟与首轮回答质量）待启动 Core + Worker 后由用户在界面实测。
- 未配置 `GITHUB_TOKEN` 时匿名访问 GitHub API 有 60 次/小时限流；触发 403/429 时会自动回退 HTML 抓取。
- 后续若需支持非 GitHub 的现代 SPA 页面正文提取，可按需评估引入无头渲染或专用站点解析器插件。
