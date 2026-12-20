# REQ-20261220-09 探索页输入/气泡对比度修复、Worker 派发修复与解析卡片去技术噪声

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261220-09 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `apps/server`、`apps/ai-worker`、`apps/web`、`start-dev.bat`、`start-dev.sh` |
| 提出日期 | 2026-12-20 |
| 来源 | 用户实测 `https://github.com/Feq1007/super-productivity` 反馈的 3 个问题 |

### 1. 需求背景

用户实测探索页双轨解析时发现三个直接影响可用性的问题：

1. **输入与用户气泡发黑且文字难以辨认**：
   - `hub-pages.css` 将 `.msg.user .bubble` 设为纯黑背景 `var(--ink)`，而 `base.css` 全局设置了 `p { color: var(--ink-2); }`，导致用户消息气泡中的 `<p className="bubble-text">` 出现深灰字叠纯黑底；Copilot 用户气泡有同样 `<p>` 对比度问题。
   - `.explore-composer-card` 使用偏灰 `--surface-2`，且空闲态 `.send-btn` 继承实心黑底 `var(--ink)`，输入框缺乏显式 `background: transparent` / `:disabled` 保护。
2. **「Python AI Worker 派发失败: fetch failed」**：
   - 8001 端口实际未监听。`start-dev.bat` 与 `start-dev.sh` 直接调用全局 `python`/`python3`，全局环境缺少 `langgraph`，留下 3 个无监听端口的异常 uvicorn 进程；而项目内置 `apps/ai-worker/.venv/Scripts/python.exe` 依赖齐全。
3. **解析卡片向用户暴露内部技术细节**：
   - `session-service.ts` 将 `job_01...`、`（url）`、`.session_space/ses_01...` 直接拼进 `system(started)`、`parse_only`、`system(ready)` 与失败消息正文。
   - `ExplorePage.tsx`（`SystemParseNoticeCard`、`JobRow`、`CanvasIntent`）也把原始 `.session_space/.../result.md` 路径暴露给了用户。

### 2. 场景

- **典型场景**：用户在探索页输入 GitHub 链接 + 提问，看到清晰浅色（或跟随主题）的用户气泡与白色卡片输入框，发送按钮在空态柔和、输入后转为探索蓝；解析启动/完成卡片只展示人类可读状态、标题、摘录和干净来源（URL 或文件名），不再出现 `job_*`、`ses_*` 或 `.session_space/*`。
- **Worker 派发场景**：使用 `start-dev.bat` / `start-dev.sh` 启动时自动优先使用 `apps/ai-worker/.venv`；当前本机 8001 端口已切到 `.venv` 正常运行，`Core /api/v1/health` 返回 `"workerOnline": true`；若 Worker 未启动，派发错误给出明确可操作提示。
- **上下文保留场景**：虽然 `system(ready)` 面向用户的 `content` 不再拼冗长摘录与 ID，但 `metaJson` 仍保留 `parseJobId`、`workspacePath`、`resultDocumentPath`、`parsedTitle`、`parsedExcerpt`；`compact_conversation_history` 自动把 `parsedTitle` 与 `parsedExcerpt` 拼入 `[后台解析已汇总]`，保证多轮追问不丢事实。

### 3. 约束

- 严禁在 `explore.css`、`app-shell.css` 使用硬编码 hex/rgb/hsl 色值，严禁新增未登记 `@keyframes`。
- `metaJson` 内的内部路径与任务 ID 必须保留（供 `confirmIdea` 路径重写和 `memory_context.py` 使用）。
- 仅终止匹配 `uvicorn app.main:app --host 127.0.0.1 --port 8001` 的异常全局 Python 进程，不得触碰其他无关进程（如 3900 端口服务）。
- 不修改 `data/workbench.db`、`vault_sandbox/`、`docs/archive/`、`legacy/`、`apps/mobile/`。

### 4. 方案

1. **后端文案净化与 Worker 连接报错优化**：
   - `apps/server/src/domain/session-service.ts`：新增 `friendlySourceLabel`，清理 `explore_with_source`、`parse_only`、`handleParseJobReady`（含缺失文档兜底）与 `handleParseJobFailed` 的用户可见正文，移除 `job_*`、`ses_*`、`.session_space/*` 与 `（url）`，保留 `metaJson` 完整字段。
   - `apps/server/src/domain/runtime-run-service.ts`：`dispatchRunToWorker` 捕获网络错误并给出指向 `apps/ai-worker/.venv` 的明确提示。
   - `apps/ai-worker/app/runtime/memory_context.py`：`compact_conversation_history` 从 `system(ready)` 的 `metaJson` 补拼 `parsedTitle` 与 `parsedExcerpt`。
2. **前端视觉修复与卡片净化**：
   - `apps/web/src/pages/explore.css`：重写 `.explore .msg.user .bubble` 为柔和探索蓝淡底卡片（高对比度文字 `--ink`）；`.explore-composer-card` 默认改用 `--surface`；显式保护 `.explore-composer-textarea` 与 `:disabled` 透明底色；空闲态 `.send-btn` 改为 `--surface-3` / `--ink-3`，就绪态为 `--c-explore` / `--on-color`。
   - `apps/web/src/app/app-shell.css`：修复 `.copilot-chat__msg.is-user .copilot-chat__bubble p { color: var(--bg); }`。
   - `apps/web/src/pages/ExplorePage.tsx`：新增 `cleanDisplaySource`；净化 `SystemParseNoticeCard`（去除结果路径 chip、文案改为 `后台解析中` / `后台解析完成` / `后台解析失败`）、`JobRow`（隐藏 `.session_space/...` 改为「解析结果已就绪」）与 `CanvasIntent`（「会话临时空间」副标题改为文件数量）。
3. **启动脚本与本机 Worker 恢复**：
   - `start-dev.bat` 与 `start-dev.sh` 自动检测并优先使用 `apps/ai-worker/.venv`。
   - 清理 3 个无监听端口的异常全局 Python 8001 进程，使用 `apps/ai-worker/.venv/Scripts/python.exe` 以 daemon 方式启动 8001 Worker 并校验健康检查。

### 5. 测试用例

| 用例 | 类型 | 输入与预期 | 运行方式 | 结果 |
|---|---|---|---|---|
| 解析消息正文不含内部 ID/路径 | 自动化 (Vitest) | `started` 与 `ready` 的 `content` 不含 `job_`、`ses_`、`.session_space`，且 `metaJson` 完整保留 `parseJobId`/`parsedTitle`/`parsedExcerpt`/`resultDocumentPath`/`sourceLabel` | `apps/server/tests/phase3-url-explore-flow.test.ts` | PASS |
| 记忆压缩从 `metaJson` 补拼摘要 | 自动化 (Python) | 简洁 `content` + `metaJson.{parsedTitle,parsedExcerpt}` 仍把标题与摘录保留在压缩历史中 | `apps/ai-worker/tests/test_parse_runner.py` | PASS |
| Worker 8001 与 Core 3891 连通性 | 实机验证 | `GET :8001/health` 返回 `200`，`GET :3891/api/v1/health` 返回 `200` 且 `"workerOnline": true` | PowerShell `Invoke-WebRequest` | PASS |
| 令牌与动效门禁及全量回归 | 自动化 (`npm run verify`) | 守卫、Web 构建与单测、Server 编译与单测、Python compileall 与 unittest 全部通过 | `npm run verify` | ALL GREEN |

### 6. 验收标准

- [x] 探索页用户气泡与输入框背景/文字清晰协调，发送按钮空态不再黑坨坨
- [x] Copilot 用户气泡 `<p>` 文字对比度修复
- [x] `start-dev.bat` / `start-dev.sh` 优先使用 `apps/ai-worker/.venv`
- [x] 本机 Python AI Worker 在 8001 正常监听，Core `/api/v1/health` 显示 `"workerOnline": true`
- [x] `SystemParseNoticeCard`、`JobRow`、`CanvasIntent` 与后端解析消息正文不再展示 `job_*` / `ses_*` / `.session_space/*`
- [x] `metaJson` 完整保留技术字段，`memory_context.py` 仍保留 `parsedExcerpt`
- [x] `npm run verify` 全绿通过

### 7. 实施记录与验证

- 分支：`refactor/v3.5-unified`（基于 `2422773`）
- 变更文件（10 个）：
  - `apps/server/src/domain/session-service.ts`
  - `apps/server/src/domain/runtime-run-service.ts`
  - `apps/server/tests/phase3-url-explore-flow.test.ts`
  - `apps/ai-worker/app/runtime/memory_context.py`
  - `apps/ai-worker/tests/test_parse_runner.py`
  - `apps/web/src/pages/explore.css`
  - `apps/web/src/app/app-shell.css`
  - `apps/web/src/pages/ExplorePage.tsx`
  - `start-dev.bat`
  - `start-dev.sh`
- 实机健康检查：
  - `http://127.0.0.1:8001/health` → `200` (`llmMode: "openai"`, `unifiedRuntime: true`)
  - `http://127.0.0.1:3891/api/v1/health` → `200` (`"workerOnline": true`)
- `npm run verify` 实测结果（退出码 `0`，ALL GREEN）：
  - `guardrails.mjs`：`[guardrails] OK`
  - `apps/web`：构建通过；Vitest **14 files / 55 tests passed**
  - `apps/server`：`tsc` 通过；Vitest **33 files / 95 tests passed**
  - `apps/ai-worker`：`compileall` 通过；unittest **28 tests in 1.183s OK**

### 8. 补充修复：Core ↔ Worker `HTTP 401 UNAUTHORIZED`

- **根因**：`start-dev.bat` 与 `start-dev.sh` 之前只检查 shell 环境变量 `WORKPLATFORM_INTERNAL_SECRET` 是否存在，未检查 `.env` 是否已配置该值；启动时随机生成的密钥覆盖了 `.env`（`dotenv` 不覆盖已有环境变量），导致旧 TS Core（`3891`）与新启动加载 `.env` 的 Python AI Worker（`8001`）密钥不一致。
- **修复**：
  - `start-dev.bat` / `start-dev.sh`：先检测 `.env` 是否存在非空 `WORKPLATFORM_INTERNAL_SECRET`，仅在 shell 与 `.env` 均未配置时才生成临时密钥。
  - `apps/server/src/domain/runtime-run-service.ts`：`dispatchRunToWorker` 对 `HTTP 401` 输出明确排查提示（两端 `WORKPLATFORM_INTERNAL_SECRET` 不一致，需重启加载同一份 `.env`）。
  - 清理 3 个重复的旧 `tsx watch src/index.ts` 实例，并在清空 shell `WORKPLATFORM_INTERNAL_SECRET` 后以 daemon 方式重启单一 TS Core（`3891`），与 Worker（`8001`）共同加载 `.env`。
- **验证**：
  - `ENV_HAS_SECRET=True`
  - `GET http://127.0.0.1:8001/openapi.json` 无请求头 → `401`，携带 `.env` 的 `X-Internal-Secret` → `200`（全程未打印密钥值）
  - `GET http://127.0.0.1:3891/api/v1/health` → `200`，`workerOnline=True`
  - `npm run verify`：退出码 `0`，**ALL GREEN**（Web **14 files / 55 tests**，Server **33 files / 95 tests**，Python **28 tests OK**，guardrails OK）

### 9. 风险与未决

- 历史已经落库的老消息（修复前发送的）仍保留当时写入的 `content`，刷新后新发消息与新解析卡片将全部使用净化后的文案。
- 当前本机 Worker 与 Core 均以 daemon 方式运行在会话后台；后续重启电脑或手动启动时直接运行 `start-dev.bat` / `start-dev.sh` 即可自动选用 `.venv` 并共享 `.env` 密钥。
- 如果页面仍显示黑色主题（深色模式），可在顶栏/外观设置切换浅色或深色主题确认偏好（本轮同时确保浅色和深色主题下气泡与输入框对比度均正常）。
