# Phase 0 执行规格书：止血、清仓与建立 AI 防跑偏铁笼

> **阶段定位**：**不加任何业务新功能、不重写前端页面、不拆表重构**。本阶段只做三件事：① 整理失控的 Git 工作区与过期文档污染；② 立好让后续所有 AI 无法跑偏的“工程铁笼”；③ 封堵全部 P0 启动崩溃与宿主机高危安全洞（含加固一等公民 DeepSeek Harness）。
>
> **前置已确认输入**：无真实个人数据（允许清理开发脏库）；一等公民外部工具为 **DeepSeek Harness（主力）+ VS Code（主力）+ Antigravity（MCP）**。

---

## 0. Phase 0 严格边界（In Scope vs Out of Scope）

| 维度 | 本阶段必须完成（In Scope） | 明确延后到后续 Phase（Out of Scope，严禁夹带） |
| :--- | :--- | :--- |
| **Git & 仓库卫生** | 备份当前 265 处未提交变更；切干净工作分支；清 `runtime/*_nfpi*`、脏 `data/`、`docs/` 归档、`.env.example` 脱敏、同步设计规范进本仓 | 删除 `legacy/v3-web-spa`（Phase 2 要迁回 `apps/web`）；删除 `apps/mobile`（冻结至 Phase 5） |
| **防跑偏铁笼** | 落地根目录 `AGENTS.md`、`packages/shared` 最小契约骨架、`scripts/guardrails.mjs`、`vitest` 空库测试基础设施、`npm run verify` | 全面迁移 170 个接口到 Zod（Phase 1）；重写前端组件（Phase 2–3） |
| **P0 崩溃 & 安全止血** | 修复新库必崩 DDL；移除生产 `MockExternalAdapter`/`LocalProcessHarnessAdapter`；加固 DeepSeek Harness；封堵 `shell_template` RCE、`/migration/scan` 任意读、假多用户 `config.vaultRoot` 竞态、CORS 反射、Python Worker/Internal/MCP 鉴权、ToolGateway 白名单反转、SSRF 302、`yt-dlp --`、路径穿越、插件审批死锁 | 46 表瘦身与 Drizzle 正式迁移（Phase 1）；拆除 `loop-api.ts` 与 `loop-workbench-service.ts`（Phase 1）；重构 Loop 前端 UI（Phase 2–3） |

---

## 1. 四个原子切片任务单（每完成 1 个切片即跑检查 + `git commit`）

### Slice 0.1 · Git 安全备份、污染清理与文档去噪

**目的**：彻底消除 265 处未提交状态与 31 份冲突文档对后续 AI 的上下文污染，同时保证任何旧代码 100% 可回溯。

- **Git 操作**（不动已签出的 `main` 分支）：
  1. 在当前 `refactor` 上将现有工作区全部变更提交到安全备份分支 `backup/pre-phase0-20261218`（只留作只读历史快照）；
  2. 从该快照切出干净的开发分支 `refactor/v3.5-unified` 作为后续重构主线。
- **必须删除的污染文件**：
  - `runtime/agents/smoke_agent_nfpi.yaml`
  - `runtime/agents/smoke_gate_nfpi.yaml`
  - `runtime/skills/smoke_skill_nfpi.md`
  - `runtime/teams/smoke_team_nfpi.yaml`
  - `data/` 下所有测试脏库与导出测试产物（`workbench.db*`、`ai_checkpoints.db*`、`exports/`、`test-attachments/`、`workspace/`），仅保留干净空目录（且 `data/` 继续保持在 `.gitignore`）。
- **文档收口与去噪**：
  - 将 `docs/` 下全部过时/冲突的过程文档、旧版 M0–M4 验收报告、旧 HTML 蓝图、旧 v2 指南（共约 27 份）统一移至 `docs/archive/`；
  - 从 `D:\1.AINative\projects\WorkPlatformDesign\docs\` 拷贝 [DESIGN_SYSTEM.md](file:///d:/1.AINative/projects/WorkPlatformDesign/docs/DESIGN_SYSTEM.md) 和 [PRODUCT_V4.md](file:///d:/1.AINative/projects/WorkPlatformDesign/docs/PRODUCT_V4.md) 至本仓 `docs/DESIGN_SYSTEM.md` 与 `docs/PRODUCT_V4.md`（从此设计规范自包含在仓库内，不跨盘外部依赖）；
  - 保留本仓唯一现行文档目录结构：
    - `README.md`（重写为准确反映当前 v3.5 重构状态、真实端口、启动方式与目录职责，彻底清除 v1/v2 过时说明）
    - `docs/WorkPlatform AI v3.0 完整架构与实施方案.md`（基础工程参考）
    - `docs/DESIGN_SYSTEM.md` & `docs/PRODUCT_V4.md`（唯一 UI 与交互规范）
    - `docs/需求文档.md`（唯一需求台账）
    - `docs/archive/`（只读历史存档，宪法禁止 AI 读取作为现行依据）
- **配置脱敏**：
  - 修改 `.env.example`：清空个人 Windows 路径 `SENSEVOICE_CLI_PATH=` / `SENSEVOICE_MODEL_PATH=`；新增 `WORKPLATFORM_INTERNAL_SECRET=`、`WORKPLATFORM_CAP_TOKEN_SECRET=`、`DEEPSEEK_HARNESS_CMD=` 配置项说明；修正 `ALLOWED_ORIGINS`。
- **切片验收**：`git status` 干净；`runtime/` 零 `smoke_*` 文件；`.env.example` 零个人盘符路径。

---

### Slice 0.2 · 立“AI 防跑偏铁笼”工程底座

**目的**：在动手改核心代码之前，先把规则写成机器会报错的红线。

- **新增文件**：
  1. 根目录 `AGENTS.md`（所有 AI 会话自动读取的仓库宪法）：
     - 锁定产品北极星（主动式 AI 个人工作台：任务管理主干 + Hub & Spoke 流程插件 + 一等公民 DeepSeek Harness / VS Code / Antigravity MCP）；
     - 锁定唯一技术路线（TS Core Fastify + Python Unified Runtime/Parse + React 19 TS Web SPA，严格遵循 `docs/DESIGN_SYSTEM.md`）；
     - 写死 **8 条硬禁令**：① 严禁参考 `docs/archive/` 和 `legacy/v2/`；② 严禁绕过 `packages/shared` 私自新增前后端字段；③ 严禁为单页面另起平行 API/平行表/旁路 AI 通道；④ 严禁生产环境静默回退 Mock/硬编码 Demo 数据；⑤ 严禁后端返回 HTML 或 CSS 变量；⑥ 严禁新增 `shell_template` 无白名单执行或未转义 `innerHTML`；⑦ 严禁将测试脏数据写入 `data/workbench.db` 或 `runtime/`；⑧ 每次任务必须单切片执行并跑通 `npm run verify`。
  2. `packages/shared/` 最小共享契约包（先接入根 `package.json` workspaces 或 TS path）：
     - `packages/shared/package.json` & `tsconfig.json`
     - `packages/shared/src/errors.ts`（统一错误码枚举 + HTTP 状态映射表）
     - `packages/shared/src/enums.ts`（唯一 Task/Closure/Run/Proposal 状态枚举，终结 `completed/succeeded` 词表冲突）
     - `packages/shared/src/plugin-manifest.ts`（严格 Zod `PluginManifestSchema`，杜绝幽灵字段）
  3. `scripts/guardrails.mjs`（自动化防跑偏扫描器）：
     - 静态检查规则（Phase 0 先以 **blocking error** 拦截 P0 红线，对 Phase 1/2 才清理的旧文件如 `loop-workbench-service.ts`/`apps/web/js/app.js` 标注显式 `LEGACY_ALLOWLIST` 且禁止新增条目，Phase 1/2 清理完即删白名单）：
       - 禁止 `runtime/` 出现 `smoke_*` 测试文件；
       - 禁止 `.env.example` 出现 Windows 盘符绝对路径（`[A-Za-z]:/`）；
       - 禁止生产源码注册 `MockExternalAdapter` / `LocalProcessHarnessAdapter`；
       - 禁止非白名单代码出现 `req.body as any`、硬编码 `verdict: 'accept'`、`Access-Control-Allow-Origin.*origin` 反射、`?token=` 查询参数鉴权；
       - 校验 `plugins/*/manifest.json` 合法性（且禁止出现已废弃的 `interrupt_before: [workbench.approvals.submit_proposal]` 死锁配置）。
  4. 测试与验证底座：
     - 在 `apps/server/package.json` 安装 `vitest` 并配置 `vitest.config.ts` + `apps/server/tests/helpers/test-env.ts`（每个测试在 `os.tmpdir()` 创建独立临时 SQLite + 临时 Vault，测试结束自动清理，100% 隔离活库）；
     - 清理根 `package.json` 失效脚本（移除坏掉的 `install:web` 等），新增统一门禁命令 `npm run verify`（串行执行 `guardrails` → `server tsc` → `server vitest` → `python compileall + unittest/pytest`）。
- **切片验收**：`npm run verify` 可执行且明确通过当前基线检查。

---

### Slice 0.3 · TS Core P0 崩溃修复、安全止血与 DeepSeek Harness 加固

**目的**：堵死全部服务端 P0 漏洞，确保全新空库启动可用，并把主力一等公民 **DeepSeek Harness** 的安全边界做硬。

| 序号 | 目标文件 | 精确修改内容 | 对应风险 |
| :-: | :--- | :--- | :--- |
| 1 | `apps/server/src/db/index.ts:278` | `aggregateType TEXT NOT NULL` → `aggregate_type TEXT NOT NULL` | 全新 DB 首次写入即崩溃 |
| 2 | `apps/server/src/ai-runtime/adapters/executor-registry.ts` | 生产构造器移除 `MockExternalAdapter` 与 `LocalProcessHarnessAdapter`（仅在 `NODE_ENV === 'test'` 且显式开启 `ENABLE_MOCK_EXECUTOR=1` 时才允许测试注册）；**默认仅注册 `PythonBuiltinAdapter` 与 `DeepSeekCodingHarnessAdapter`** | 生产路由被假适配器抢占 |
| 3 | `apps/server/src/ai-runtime/harnesses/deepseek-harness-cli.mjs` & `deepseek-harness.adapter.ts` | ① `safeWorkspacePath` 改为 `path.relative` + 尾分隔符 + `fs.realpathSync` 检查，杜绝同级目录前缀逃逸；② `runLocalNodeTest` 传精简 `env`（**明确剥离 `DEEPSEEK_API_KEY` 与 `WORKPLATFORM_CAP_TOKEN`**，防止 LLM 代码偷密钥）；③ 禁用无 key 时的静默 `runDeterministicSandbox` 造假（仅当 `process.env.ALLOW_HARNESS_MOCK === '1'` 时允许测试使用，否则明确报错 `DEEPSEEK_API_KEY_REQUIRED`）；④ 适配器增加 `maxRuntimeMs` 超时强杀与完成态会话 LRU/TTL 清理，防止孤儿进程和 Map 内存泄漏 | 一等公民 DeepSeek Harness 路径逃逸、密钥泄漏、静默造假、内存泄漏 |
| 4 | `apps/server/src/config.ts` & `apps/server/src/index.ts` | ① 删除 `index.ts:47-50` 在鉴权前读取 `x-workspace-uid` 并修改全局 `config.vaultRoot` 的危险代码；② `isOriginAllowed` 移除无条件信任所有 `*.ts.net`（改为显式 env 白名单）；③ 删除 `?token=` URL 鉴权（仅允许 `Authorization: Bearer` + `crypto.timingSafeEqual`）；④ 新增 `config.internalSecret`（缺省启动时生成进程内随机 32B secret 并由 env 透传给 Worker），对 `/api/v1/internal/*` 强制校验 `X-Internal-Secret`；⑤ 对非白名单路径不再无条件对 `127.0.0.1` 绕过内部密钥校验 | 假多用户全局竞态劫持、CORS 宽松、Token 泄漏、内部回调伪造 |
| 5 | `apps/server/src/routes/loop-api.ts:366-374` | 删除手动反射 `req.headers.origin` + `Access-Control-Allow-Credentials: true`，改用全局 `isOriginAllowed` 白名单校验 | 任意 Origin 带凭证 CORS 漏洞 |
| 6 | `apps/server/src/ai-control/orchestrator/capability-token-service.ts` & `ai-control/gateway/tool-gateway-service.ts` & `routes/api.ts:1687-1730` | ① `capability-token-service.ts` 消除固定硬编码默认密钥（未配置时启动生成随机 secret）并改用 `crypto.timingSafeEqual`；② 反转 `tool-gateway-service.ts` 为**显式只读白名单**，所有 R2/R3 写工具（包括 `workbench.dev.merge_main`、`tasks.complete_closure`、`schedule.commit_plan`、`memory.confirm`、`assets.archive`、以及已有的任务/目标写工具）一律强制拦截转 `Proposal`；③ `/mcp/tools/:name` 与 `/mcp` JSON-RPC 统一要求有效鉴权（内部密钥或合法 `X-Capability-Token`），带 CapabilityToken 调用写工具统一走 ToolGateway | CapabilityToken 伪造与 MCP 写防火墙绕过 |
| 7 | `apps/server/src/routes/api.ts:595-603` & `domain/runtime-registry-service.ts:943-975` & `domain/dev-sandbox-service.ts` & `domain/session-workspace-service.ts` | ① `POST /api/v1/migration/scan` 拒绝客户端传自定义 `vaultRoot`（只允许默认受控路径或返回 403 提示改用 CLI）；② 禁止通过 REST 注册 `toolType: 'shell_template'`（直接返回 403 `SHELL_TEMPLATE_DISABLED`）；③ `dev-sandbox-service.ts` 严格正则校验 `baseBranch` 并加 `--` 防 Git 参数注入；④ `session-workspace-service.ts` 的 `isInsideSessionSpace` / `isInsideTaskSpace` 改用 `path.resolve` + `isInsideDir` 防 `..` 穿越；⑤ `GET /api/v1/vault/file` 增加 `statSync().isFile()` 与 5MB 体积上限 | 任意目录读、R1 RCE、Git 注入、会话目录穿越、OOM |

- **切片验收**：`apps/server` 编译 0 错误；新库初始化 + 写事件不再报 `aggregate_type` 错误。

---

### Slice 0.4 · Python AI Worker P0 安全止血 + Phase 0 自动化验收套件

**目的**：堵死 Python 侧 RCE、SSRF、未鉴权与 `metadata` 静默丢弃漏洞，并用真实负向测试用例锁死所有 P0 修复。

| 序号 | 目标文件 | 精确修改内容 | 对应风险 |
| :-: | :--- | :--- | :--- |
| 1 | `apps/ai-worker/app/config.py` & `main.py` & `mcp_client.py` & TS `outbox/worker.ts` / `runtime-run-service.ts` / `python-builtin.adapter.ts` | ① Python FastAPI 增加中间件：除 `/health` 外所有端点强制校验 `X-Internal-Secret`（使用 `hmac.compare_digest`）；② TS Core 发往 Python Worker 的所有请求统一携带 `X-Internal-Secret`；③ Python `mcp_client.py` 发往 TS Core `/api/v1/internal/*` 与 `/mcp/*` 统一携带 `X-Internal-Secret` | Python Worker 完全裸奔无鉴权 |
| 2 | `apps/ai-worker/app/main.py:235-258` & `runtime/engine.py` | 将 `req.metadata`（含 `snapshot_id`、`allowed_tools`、`capability_token_jti`）真实传给 `execute_unified_run()`，并在工具装配时按 `allowed_tools` 收窄可用工具集 | TS→Python 安全边界静默丢弃 |
| 3 | `apps/ai-worker/app/runtime/tools.py` | ① 移除 `shell_template` 执行逻辑（返回禁用错误）并禁止把自定义工具自动挂载到 `general_executor_agent`；② `_is_inside` 校验收紧到 `self._base_vault_dir()`（防跨任务/跨会话越权读写）；③ `httpx` 请求关闭 `follow_redirects=True`，改为受控手动逐跳（最多 5 跳）且每跳先过 `_assert_safe_url()` | Prompt Injection → RCE、跨任务越权读、SSRF 302 绕过 |
| 4 | `apps/ai-worker/app/parse/runner.py` & `media_runner.py` | ① `runner.py` 同样改为手动逐跳 SSRF 校验；② `media_runner.py` 调用 `yt-dlp` 前强制过 `_assert_safe_url()` 并添加 `--` 参数分隔符，校验 `vault_path` 在 `VAULT_ROOT` 内 | SSRF 302 绕过、`yt-dlp --exec` 参数注入 RCE |
| 5 | `plugins/dev-studio/agents/dev-agent.yaml` & `plugins/video-studio/agents/prep-agent.yaml` | 移除 `interrupt_before` 中的 `workbench.approvals.submit_proposal`（修复“提审批前要先审批”的死锁） | 插件 Agent 确定性死锁 |
| 6 | 新增 `apps/server/tests/phase0-security-and-boot.test.ts` & `apps/ai-worker/tests/test_phase0_security.py` | 覆盖全部 P0 负向与正交测试：① 全新 0 字节临时 DB 初始化并写 `domain_events` 成功；② `ExecutorRegistry` 默认不含 `MockExternalAdapter`；③ DeepSeek Harness 路径逃逸 `../xxx_evil` 拦截 + 测试子进程拿不到 `DEEPSEEK_API_KEY` + 无 key 时不静默造假；④ 无 `X-Internal-Secret` 调 `/api/v1/internal/*` 与 Python `/runtime/runs` 均 401；⑤ `shell_template` 注册被拒 403；⑥ `/migration/scan` 传自定义 `vaultRoot` 被拒；⑦ `session-workspace` `..` 穿越被拒；⑧ ToolGateway 拦截 `workbench.dev.merge_main` 转 Proposal；⑨ Python 302 跳转 `127.0.0.1` 被 SSRF 守卫拦截 | 用真自动化测试永久锁死 P0 防线 |

---

## 2. Phase 0 总验收门控（Exit Gate）

只有以下 **5 项全部真实跑绿**，Phase 0 才算完成，方可进入 Phase 1：

1. **Git 清晰可回溯**：存在备份分支 `backup/pre-phase0-20261218`，当前在 `refactor/v3.5-unified` 分支，4 个切片对应 4 个干净 `commit`，`git status` 干净。
2. **铁笼就位**：根目录 `AGENTS.md`、`packages/shared/`、`scripts/guardrails.mjs` 与 `docs/DESIGN_SYSTEM.md` 均已落盘；`docs/archive/` 收口全部过时冲突文档；`runtime/` 零冒烟脏文件。
3. **空库必过**：Vitest 在全新空目录建库启动、执行任务创建与事件写入 100% 通过。
4. **安全防线实测通过**：TS Vitest + Python Unittest/Pytest 全部 P0 安全负向用例 100% PASS。
5. **一键门禁绿灯**：根目录运行 `npm run verify` 退出码 `0`。
