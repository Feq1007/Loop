# REQ-20261225-08 优化切片 A：接入本机 `agy` 与 `codex` 成熟 CLI Harness 及标准 MCP 桥接

### 0. 元信息
| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261225-08 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `packages/shared`, `apps/server` (`mcp`, `ai-runtime/adapters`, `orchestrator`, `routes`), `apps/web` (`api/client.ts`, `ExternalAgentHandoffDialog.tsx`) |
| 提出日期 | 2026-12-25 |
| 来源 | 用户明确要求放弃玩具自研 Harness，接入本机成熟的 `agy` 与 `codex` CLI 并打通标准 MCP |

### 1. 需求背景
此前 `deepseek-coding-harness` 仅提供 3 个工具、最多 6 轮且被锁在空目录中，无法改动真实仓库；同时 `POST /mcp` 缺少标准 JSON-RPC 2.0 握手（`initialize`、`notifications/initialized`、`ping`、`resources/list`）与 stdio 桥接脚本，导致本机已安装的 **Antigravity CLI (`agy`)** 与 **OpenAI Codex CLI (`codex`)** 无法直接作为真实执行器接入 WorkPlatform，前端也仅停留在「复制 Prompt 弹窗」。

### 2. 场景
- **典型场景 1（标准 MCP 握手与桥接）**：外部 CLI 通过 `stdio-bridge.mjs` 或 HTTP `POST /mcp` 发起 `initialize`、`notifications/initialized`、`resources/list`、`tools/list`、`tools/call`、`resources/read`，携带短期 `CapabilityToken` 时只读放行、写工具拦截转 `Proposal`。
- **典型场景 2（自动发现并派发 `agy` / `codex`）**：系统自动发现本机 `agy.exe`（`%LOCALAPPDATA%\agy\bin\agy.exe` 等）与 `codex.exe`（`%LOCALAPPDATA%\OpenAI\Codex\bin\*\codex.exe` 等）；前端弹窗支持选择执行器并一键派发，子进程使用参数数组、剥离敏感密钥 env、注入真实工作目录与 `WORKPLATFORM_RUN_CONTEXT.md`。
- **典型场景 3（偏好持久化）**：默认外部执行器偏好持久化在 `memories`（`id='pref_default_harness'`, `scope='system_prefs'`）。
- **边界与失败场景**：
  - 未安装二进制时 `healthCheck()` 明确返回 `healthy: false` 与具体原因，绝不静默回退 Mock。
  - `agy` / `codex` 运行超时或被取消时依次发送 `SIGTERM` → `SIGKILL` 并回调收敛状态。
  - 测试环境通过 `setExternalCliCommandForTest()` 注入隔离的假 CLI 脚本，零真实外网 LLM 调用。

### 3. 约束
- 保持 `builtin-python-langgraph` 与 `deepseek-coding-harness` 继续注册，确保既有 Phase 0 测试兼容。
- 严禁使用 `shell: true` 拼接命令行；严禁把 `WORKBENCH_DB_PATH`、`WORKPLATFORM_INTERNAL_SECRET`、`WORKPLATFORM_AUTH_TOKEN`、`OPENAI_API_KEY`、`DEEPSEEK_API_KEY` 传给外部 CLI 子进程。
- 不修改 `scripts/guardrails.mjs` 白名单，不新增硬编码色值或原生 `<select>`。

### 4. 方案
1. **共享契约**：扩展 `ExecutorDescriptorSchema`（`detail`, `binaryPath`）、`StartOrchestratedRunInputSchema`（`workspaceDir`），新增 `HarnessPrefsSchema` / `UpdateHarnessPrefsInputSchema` / `HarnessPrefsResponseSchema`。
2. **标准 MCP 与 stdio 桥接**：
   - `apps/server/src/mcp/server.ts` 新增 `listMcpResources()`；
   - `apps/server/src/routes/mcp.ts` 补齐 `initialize`、`notifications/initialized`、`ping`、`resources/list`；
   - 新增 `apps/server/src/mcp/stdio-bridge.mjs`（支持换行 NDJSON 与 `Content-Length` 两种 framing）。
3. **外部 CLI 适配器**：新增 `apps/server/src/ai-runtime/adapters/external-cli-harness.adapter.ts` 实现 `agy-cli-harness` 与 `codex-cli-harness`，挂载进 `executor-registry.ts` 与 `orchestrator-service.ts`，新增 `GET/PUT /api/v1/orchestrator/harness-prefs`。
4. **Web 一键派发**：升级 `ExternalAgentHandoffDialog.tsx` 与 `apps/web/src/api/client.ts`，保留复制 MCP 指令，新增执行器选择（`SelectMenu`）与「直接派发 CLI 执行」按钮。

### 5. 测试用例
自动化测试：`apps/server/tests/opt-slice-a-cli-harness-mcp.test.ts`
1. `POST /mcp` 验证 `initialize`、`notifications/initialized`、`ping`、`resources/list`、`tools/list`。
2. 真实 `spawn` `stdio-bridge.mjs`，通过 `CapabilityToken` 完成 `initialize` → `tools/list` → 只读工具执行 → 写工具被 Firewall 拦截为 `pending_approval` 提案。
3. 使用 `setExternalCliCommandForTest` 分别验证 `agy-cli-harness` 与 `codex-cli-harness` 的参数构造、环境变量剥离、JSONL 流式事件归一化、`cancel()` 与结果回收。
4. 验证 `GET/PUT /api/v1/orchestrator/harness-prefs` 持久化与校验。

### 6. 验收标准
- [x] 标准 MCP 握手与 `stdio-bridge.mjs` 全通并保留 `CapabilityToken` 安全防火墙。
- [x] `agy-cli-harness` 与 `codex-cli-harness` 完成自动发现、安全 env 剥离、流式事件与取消。
- [x] `ExternalAgentHandoffDialog` 支持选择执行器一键派发。
- [x] `npm run verify` 全绿。

### 7. 实施记录与验证
- 分支：`refactor/v3.5-unified`
- 核心改动：
  - `packages/shared/src/contracts/orchestrator.ts`
  - `apps/server/src/mcp/{server.ts,stdio-bridge.mjs}`、`apps/server/src/routes/mcp.ts`
  - `apps/server/src/ai-runtime/adapters/{execution-adapter.ts,external-cli-harness.adapter.ts,executor-registry.ts}`
  - `apps/server/src/ai-control/orchestrator/orchestrator-service.ts`、`apps/server/src/routes/runtime-orchestrator.ts`
  - `apps/web/src/api/client.ts`、`apps/web/src/components/ExternalAgentHandoffDialog.tsx`、`apps/web/src/pages/hub-extra.css`
  - `apps/server/tests/opt-slice-a-cli-harness-mcp.test.ts`
- 验证结果：`npm run verify` 退出码 `0`（`[verify] ALL GREEN`）：
  - `guardrails OK`（`corsReflection: 1/1`）
  - Web：`19` 文件 / `69` 用例通过（构建通过）
  - Server：`50` 文件 / `140` 用例通过（含 `opt-slice-a-cli-harness-mcp.test.ts` 3/3）
  - Python：`36` 用例 `OK`
  - Mobile：`tsc --noEmit` 通过，`4/4` 通过
- 提交号：随本 README 一并提交至 `refactor/v3.5-unified`

### 8. 风险与未决
- `agy` CLI 无单次启动 `--mcp-config` 参数，需用户在终端一次性执行 `agy mcp add workplatform ...`（切片 B 控制台将提供一键复制命令）；`codex` 通过 `-c mcp_servers.workplatform...` 自动注入 stdio 桥接。
- 真实账号额度/登录状态由本机 CLI 自身管理。
