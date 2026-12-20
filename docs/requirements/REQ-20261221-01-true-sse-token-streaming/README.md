# REQ-20261221-01 端到端真流式 SSE 输出（Token-by-Token）

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261221-01 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `packages/shared`、`apps/ai-worker`、`apps/server`、`apps/web` |
| 提出日期 | 2026-12-21 |
| 来源 | 用户提出“AI 的回复，能否做到 sse”，并确认“先做 B，A，C 暂时不做” |

### 1. 需求背景

此前会话 SSE 传输层（`session-chat-stream.ts`）、前端 SSE 读取器（`session-stream.ts`）和流式 `MarkdownView` 均已就绪，但 Python AI Worker（`engine.py`）调用大模型时未开启 `stream=True`，导致用户必须等待完整生成结束后才一次性收到整段回复。需要打通 Worker → TS Core → Web 的端到端真流式分片推送，同时避免高频分片引发 React Query 失效风暴，并妥善处理工具调用前的过渡语句与后台触发运行（如解析完成后的补充探讨）。

### 2. 场景

- **用户主动发起对话（探索页 / Copilot）**：模型逐分片吐字，通过 `run.delta` → `event: delta` 实时渲染进流式气泡，全程走安全 `MarkdownView`。
- **工具调用前过渡语句清空**：模型在输出部分文本后决定调用工具时，Worker 抑制未发出的缓冲文本；若此前已推送过分片，则下发 `run.delta_reset`，前端清空当前流式气泡后再迎接最终答复。
- **后台触发运行实时流式**：如 URL 解析完成后由 `content_analyst_agent` 自动发起的补充探讨，虽无主动请求流，但全局 SSE 桥接会将 `run.delta` 写入 `ui-store.liveSessionDeltas`，探索页实时渲染补充探讨气泡并在助手 `session.message` 或终态 `run.*` 到达时自动清理。
- **高频分片防护与容错**：`sse-bridge.ts` 跳过 `run.delta` / `run.delta_reset` 的查询缓存失效；Worker 推送分片使用连接池短超时（3s），失败静默吞掉不阻断主推理流程。
- **子 Agent 隔离**：仅顶层会话运行（`session_id` 存在且无 `parent_run_id`）向会话推送流式分片，避免子 Agent 中间输出污染用户气泡。

### 3. 约束

- 本切片仅做 B（真流式 SSE）；A（GitHub 源码可选下载）与 C（多模型槽位配置）按用户明确指令暂缓。
- 复用既有 `POST /api/v1/internal/worker-event` 内部通道与 `X-Internal-Secret` 鉴权，不新增平行 API 或表。
- 严格遵循 `packages/shared` 唯一契约，新增 `delta_reset` 事件需先改共享 Schema。
- 严禁触发 `guardrails.mjs` 违规或新增 `LEGACY_ALLOWLIST`；不触碰 `data/workbench.db`、`vault_sandbox/`、`docs/archive/`、`legacy/`、`apps/mobile/`。

### 4. 方案

1. **共享契约 (`packages/shared/src/contracts/sessions.ts`)**：
   - 在 `SessionChatStreamEventSchema` 中新增 `z.object({ type: z.literal('delta_reset') }).strict()`。
2. **Python AI Worker (`apps/ai-worker`)**：
   - `app/mcp_client.py`：`emit_progress` 改用连接池，新增 `emit_run_delta(run_id, session_id, text)` 与 `emit_run_delta_reset(run_id, session_id)`（`http_client_scope(timeout=3.0, trust_env=False)`，吞掉网络异常）。
   - `app/runtime/engine.py`：
     - `_call_llm_step` 在 `LLM_MODE == "openai" and OPENAI_API_KEY` 时启用 `stream=True`，按 `len >= 12` 或 `>= 55ms` 合并推送 `on_delta`，兼容空 `choices` 的 usage chunk，按 `index` 重组增量 `tool_calls` 并抑制 tool call 前的缓冲文本。
     - `node_reason` 仅对顶层会话运行接线 `on_delta`；若已推送过分片后模型返回 `tool_calls`，则发送 `run.delta_reset`。
3. **TS Core (`apps/server/src/routes/session-chat-stream.ts`)**：
   - Runtime 模式 `handleEvent` 中优先拦截 `run.delta` / `run.delta_reset`（按 `runId` 过滤，不包装为 `step`），分别转发为 `event: delta` / `event: delta_reset`。
4. **前端 (`apps/web`)**：
   - `src/stores/ui-store.ts`：新增 `liveSessionDeltas` 及 `appendLiveSessionDelta` / `resetLiveSessionDelta` / `clearLiveSessionDelta`（按 `runId` 保护，防止旧事件覆盖新运行）。
   - `src/api/sse-bridge.ts`：`invalidationKeysForEvent` 对 `run.delta` / `run.delta_reset` 直接返回 `[]`；`handleFrame` 维护 `liveSessionDeltas` 并在助手 `session.message` 或 `run.*` 终态时清理。
   - `src/pages/ExplorePage.tsx` & `src/app/CopilotChat.tsx`：处理 `delta_reset` 清空流式文本；探索页在无主动 `streaming` 但存在 `liveDelta.text` 时以 `<MarkdownView />` 实时渲染后台补充探讨气泡并随内容自动滚动。

### 5. 测试用例

| 用例 | 类型 | 输入与预期 | 运行方式 | 结果 |
|---|---|---|---|---|
| Python 流式文本合并与空 chunk 容错 | 自动化 (Python unittest) | Mock `AsyncOpenAI` 流式返回多段文本与空 `choices` chunk；断言 `stream=True`、`on_delta` 合并推送、拼接结果完整 | `apps/ai-worker/tests/test_runtime_hardening.py` | PASS |
| Python 增量 `tool_calls` 重组与缓冲抑制 | 自动化 (Python unittest) | Mock 文本 `< 12` 字符后接多片 `tool_calls` 与尾随文本；断言 `emitted == []`、工具调用按 `index` 正确重组与反序列化 | `apps/ai-worker/tests/test_runtime_hardening.py` | PASS |
| Core `run.delta` / `run.delta_reset` 转发与隔离 | 自动化 (Server Vitest) | 确定性调用 `streamSessionChatTurn`，缓冲期内广播目标 `runId` 与无关 `runId` 分片、`delta_reset` 及 `session.message`；断言事件序列为 `['result','delta','delta_reset','delta','delta','message','done']` 且无无关文本 | `apps/server/tests/phase3-chat-stream.test.ts` | PASS |
| Web 高频分片免失效缓存 | 自动化 (Web Vitest) | `invalidationKeysForEvent('run.delta'|'run.delta_reset', ...)` 返回 `[]` | `apps/web/tests/sse.test.ts` | PASS |
| 全量门禁与实时服务健康 | 自动化 (`npm run verify` + HTTP) | 守卫、Web/Server 编译测试、Python compileall/unittest 全绿；重启后 `8001/health` 与 `3891/api/v1/health` 返回 200 且 `workerOnline: true` | `npm run verify` / `Invoke-WebRequest` | ALL GREEN |

### 6. 验收标准

- [x] `SessionChatStreamEventSchema` 新增 `delta_reset` 契约并通过构建
- [x] Python AI Worker 开启 `stream=True`，支持文本合并推送、增量 `tool_calls` 重组与过渡文本复位
- [x] TS Core 正确将 `run.delta` / `run.delta_reset` 转发为 `delta` / `delta_reset` 且不污染 `step`
- [x] 前端防缓存失效风暴，主动流与后台触发运行均支持实时 Markdown 流式展示
- [x] `npm run verify` 退出码 `0`（ALL GREEN），线上 Worker（8001）已重启并恢复 `workerOnline: true`
- [x] 未引入 A（GitHub 源码下载）与 C（多模型槽位配置）变更

### 7. 实施记录与验证

- 分支：`refactor/v3.5-unified`（基于 `9ddec12`）
- 变更文件（11 个代码与测试文件）：
  - `packages/shared/src/contracts/sessions.ts`
  - `apps/ai-worker/app/mcp_client.py`
  - `apps/ai-worker/app/runtime/engine.py`
  - `apps/ai-worker/tests/test_runtime_hardening.py`
  - `apps/server/src/routes/session-chat-stream.ts`
  - `apps/server/tests/phase3-chat-stream.test.ts`
  - `apps/web/src/stores/ui-store.ts`
  - `apps/web/src/api/sse-bridge.ts`
  - `apps/web/src/pages/ExplorePage.tsx`
  - `apps/web/src/app/CopilotChat.tsx`
  - `apps/web/tests/sse.test.ts`
- 验证中捕获并修复：
  - `phase3-chat-stream.test.ts` 初版通过 HTTP 打向不可达 Worker 存在异步 `error` 帧竞态，改为确定性调用 `streamSessionChatTurn` 并补全 `userMessage.metaJson: null` 后稳定通过（5/5）。
- `npm run verify` 实测结果（退出码 `0`，ALL GREEN）：
  - `guardrails.mjs`：`[guardrails] OK`（仅既有 `corsReflection` 1/1 白名单项）
  - `apps/web`：`tsc --noEmit && vite build` 通过；Vitest **16 files / 60 tests passed**
  - `apps/server`：`tsc` 通过；Vitest **35 files / 101 tests passed**
  - `apps/ai-worker`：`compileall` 通过；unittest **32 tests in 1.077s OK**
- 实时服务健康校验：
  - Worker `http://127.0.0.1:8001/health` → `200`（`llmMode: "openai"`, `unifiedRuntime: true`）
  - Core `http://127.0.0.1:3891/api/v1/health` → `200`（`workerOnline: true`）

### 8. 风险与未决

- `LLM_MODE != "openai"`（mock 模式）仍直接返回静态报告，不模拟逐字分片；不影响真实模型体验。
- 单切片完成 B 后已按指令停下；**A（GitHub 源码可选下载）**与 **C（多模型槽位配置）**待用户确认后再启动。
- 当前 Worker 通过进程内事件回调 `POST /api/v1/internal/worker-event` 推送分片，极端网络抖动时可能偶发丢帧，最终仍以 `session.message` 写回的完整文本为准。
