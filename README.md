# WorkPlatform v3.5

本地优先（Local-First）的 AI 个人工作台：**任务/目标管理主干 + Hub & Spoke 流程插件 + 一等公民外部执行器（DeepSeek Harness / VS Code / Antigravity MCP）**。

> 本文档是当前仓库唯一 README。旧 v1/v2 说明、旧 M0–M4 验收报告、旧蓝图与历史过程文档已归档到 `docs/archive/`，**仅作历史追溯，不作为现行实现依据**。

## 当前开发状态

- 主线分支：`refactor/v3.5-unified`
- 重构前快照：`backup/pre-phase0-20261218`（只读回溯）
- 当前里程碑：`Phase 0`（止血、清仓与工程铁笼）已完成并通过二次复核；重构长期目标见 [重构总计划](<docs/refactor/refactoring_master_plan.md>)，第一阶段执行规格见 [Phase 0 执行规格](<docs/refactor/phase0_spec.md>)
- 当前阶段：`Phase 1`（后端领域大收敛与唯一契约落地）进行中，Slice 1.1（Drizzle 迁移底座）、Slice 1.2a（旧工作流/成长引擎与 7 表清理）、Slice 1.2b（审批统一到 proposals）、Slice 1.2c（closure_type 与核心索引）、Slice 1.2d（删除 delegations）、Slice 1.3a（共享任务契约与 API 校验）、Slice 1.3b（删除 Loop 平行后端并保留 time/closure 核心能力）、Slice 1.4a（删除 Python graphs/media_runner 并改为 TS 确定性 review/memory）、Slice 1.4b（runtime 预算持久化、registry TTL 缓存、Outbox 退避超时与解析并发）、Slice 1.3c（HTTP 幂等与 GET 零写入回归）、Slice 1.3d（Goal/Schedule 共享契约）、Slice 1.3e（Memory/Review 共享契约）、Slice 1.3f（Proposal 共享契约）、Slice 1.3g（Session/ParseJob 共享契约）、Slice 1.3h（Runtime Registry 共享契约与隔离测试）、Slice 1.5a（主闭环后端集成测试）、Slice 1.3i（Runtime Runs 与 Internal 回调契约）、Slice 1.3j（Orchestrator 控制面契约）、Slice 1.3k（Task 读/依赖/Approval/系统接口契约）、Slice 1.3l（MCP/ToolGateway 契约）、Slice 1.3m（Plugins/Mobile/Dev Sandbox/Sentinel 契约）、Slice 1.3n（Knowledge/Ideas/Migration/Vault/Chat 契约）、Slice 1.4c（Worker HTTP 池/文档解析/清理）、Slice 1.4d（IANA 日期与时区修正）已完成，需求记录见 [REQ-20261219-03](<docs/requirements/REQ-20261219-03-phase1-backend-convergence/README.md>)
- 现行技术底座：TypeScript Core（Fastify + Drizzle + SQLite WAL）+ Python AI Worker（FastAPI + LangGraph）+ 当前 Loop 静态前端（目标 Phase 2 迁入 React 19 Web SPA）

> 设计规范与需求规则的唯一入口见文末「文档」；禁止从 `docs/archive/` 或 `legacy/` 读取旧实现作为现行依据。

## 快速启动

环境要求：

- Node.js >= 20（实测 v22）
- Python 3.11+（建议使用 `apps/ai-worker/.venv`）
- 可选：ffmpeg、yt-dlp、Umi-OCR、SenseVoice（内容解析能力按环境启用）

1. 准备配置：

   ```bash
   cp .env.example .env
   ```

   按本机环境填写 `OPENAI_API_KEY`、可选的 ASR/OCR 路径；**不要提交 `.env`**。
   多进程运行时让 Core 与 Worker 使用相同的 `WORKPLATFORM_INTERNAL_SECRET`（建议在 `.env` 中显式设置；`start-dev` 脚本也会在未设置时为两个进程生成同一随机值）。

2. 安装依赖（根 workspaces：`apps/server` + `packages/*`）：

   ```bash
   npm install
   cd apps/ai-worker
   python -m venv .venv
   # Windows:
   .venv\Scripts\pip install -r requirements.txt
   # Linux/macOS:
   # .venv/bin/pip install -r requirements.txt
   ```

   若 npm 默认源不可达，可显式使用可用源，例如 `npm install --registry=https://registry.npmjs.org`。

3. 启动（开三个终端）：

   ```bash
   # TS Core，默认 http://127.0.0.1:3891
   npm run dev:server

   # Python AI Worker，默认 http://127.0.0.1:8001
   cd apps/ai-worker
   .venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8001

   # 当前 Loop 静态前端，默认 http://127.0.0.1:8766
   npm run dev:web
   ```

   Windows 也可使用根目录的 [`start-dev.bat`](<start-dev.bat>)（Linux/macOS：`start-dev.sh`）；脚本会同时启动 Core、Worker 与 Loop 静态前端。

4. 健康检查与页面：

   - Core：`GET http://127.0.0.1:3891/api/v1/health`
   - Worker：`GET http://127.0.0.1:8001/health`
   - Loop 前端：`http://127.0.0.1:8766`（由 `npm run dev:web` 提供；`apps/web` 当前仍为 Phase 0 保留的静态原型）
   - Core 根路径 `http://127.0.0.1:3891`：未发现构建后的 `apps/web/dist` 时提供旧 M1-B 联调页面

## 目录职责

| 路径 | 职责 |
|---|---|
| `apps/server/` | TypeScript Core：Fastify API、Drizzle/SQLite、Outbox、Agent Runtime 调度、MCP、SSE、测试 |
| `apps/ai-worker/` | Python AI Worker：FastAPI、LangGraph 统一运行时、内容解析（yt-dlp/ffmpeg/ASR/OCR） |
| `apps/web/` | 当前为 Loop 静态前端（`npm run dev:web`，8766）；目标 Phase 2 从 `legacy/v3-web-spa` 迁回 React 19 + TypeScript Web SPA |
| `apps/mobile/` | Expo 移动端（冻结，Phase 5 对齐） |
| `packages/shared/` | 前后端共享契约：错误码、状态枚举、插件 Manifest Zod Schema |
| `plugins/` | Hub & Spoke 流程插件（dev-studio / reading / video-studio / wealth-ledger） |
| `runtime/` | Agent、Skill、Team 运行时注册表（Live Registry） |
| `scripts/` | 守卫扫描、验证门禁与开发期脚本 |
| `docs/` | 现行文档入口；历史过程文档在 `docs/archive/` |
| `legacy/` | 旧实现（`v2/`、`v3-web-spa/`），只读保留，禁止作为现行依据 |
| `data/` | 运行时 SQLite 数据（gitignored，禁止提交）；测试必须使用独立临时目录 |
| `vault_sandbox/` | 本地 Vault（gitignored） |

**禁区**：不得从 `docs/archive/`、`legacy/` 复制过时实现或文档进入现行代码；任何 AI/开发者修改前先读 [`AGENTS.md`](<AGENTS.md>)。

## 验证与门禁

Phase 0 起唯一手动门禁：

```bash
npm run verify
```

它串行执行：`scripts/guardrails.mjs` → TS Core `tsc` → Vitest（独立临时 SQLite/Vault）→ Python `compileall` + unittest/pytest。任何一步失败都不能宣称完成。

- 安全负向测试：`apps/server/tests/phase0-security-and-boot.test.ts`、`apps/ai-worker/tests/test_phase0_security.py`
- 测试**禁止**读写 `data/workbench.db` 或污染 `vault_sandbox/`
- 后续 Phase 将补全更严格的共享契约/领域测试；本阶段先锁定 P0 红线。

## 文档

- [`docs/refactor/refactoring_master_plan.md`](<docs/refactor/refactoring_master_plan.md>) — 重构总计划（目标、架构收敛与阶段路线）
- [`docs/refactor/phase0_spec.md`](<docs/refactor/phase0_spec.md>) — Phase 0 / 第一阶段执行规格（原始文档原样入库）
- [`docs/refactor/phase0_review_20261219.md`](<docs/refactor/phase0_review_20261219.md>) — Phase 0 二次复核报告
- [`docs/requirements/README.md`](<docs/requirements/README.md>) — 需求文件夹规范、索引与模板（**新需求完整记录存放处**）
- [`docs/需求文档.md`](<docs/需求文档.md>) — 需求索引与历史需求全文（新需求不再追加全文）
- [`docs/WorkPlatform AI v3.0 完整架构与实施方案.md`](<docs/WorkPlatform AI v3.0 完整架构与实施方案.md>) — 基础工程参考
- [`docs/DESIGN_SYSTEM.md`](<docs/DESIGN_SYSTEM.md>) — 唯一 UI/交互规范
- [`docs/PRODUCT_V4.md`](<docs/PRODUCT_V4.md>) — 唯一产品规范
- [`docs/archive/`](<docs/archive/>) — 历史归档（只读，禁止作为现行依据）

## 安全基线（摘要）

- `.env`、API Key、Cookie、能力令牌不得提交；`vault_sandbox/` 与 `data/` 默认忽略
- Core 的 `/api/v1/internal/*`、MCP 写工具、Python Worker（除 `/health`）都必须有内部密钥/能力令牌校验
- 生产不注册 Mock/LocalProcess 假适配器；DeepSeek Harness 最小化环境变量并禁止无 key 静默造假
- 网络抓取按跳校验 SSRF；`yt-dlp` 命令追加 `--` 并用安全参数；工具写操作走 Proposal/ToolGateway
- 具体实现与测试以代码、[`AGENTS.md`](<AGENTS.md>) 和 [需求文档](<docs/需求文档.md>) 为准
