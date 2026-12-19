# WorkPlatform v3.5

本地优先（Local-First）的 AI 个人工作台：**任务/目标管理主干 + Hub & Spoke 流程插件 + 一等公民外部执行器（DeepSeek Harness / VS Code / Antigravity MCP）**。

> 本文档是当前仓库唯一 README。旧 v1/v2 说明、旧 M0–M4 验收报告、旧蓝图与历史过程文档已归档到 `docs/archive/`，**仅作历史追溯，不作为现行实现依据**。

## 当前开发状态

- 主线分支：`refactor/v3.5-unified`
- 重构前快照：`backup/pre-phase0-20261218`（只读回溯）
- 当前里程碑：`Phase 1`（后端领域大收敛与唯一契约落地）与 `Phase 2`（Loop 设计系统工程化与 React 底座重铸）均已完成；Phase 2 已交付 React 19 + Vite Web SPA、Loop 设计系统、Hub & Spoke AppShell、全局搜索与同源 Core 托管；Phase 2 后用户验收指出的最新 Loop 设计偏差已由 [REQ-20261219-05](<docs/requirements/REQ-20261219-05-loop-latest-design-fidelity/README.md>) 纠偏，外壳与默认「今日」页按 12 月 18 日最新 demo 重做并接入真实 API；重构长期目标见 [重构总计划](<docs/refactor/refactoring_master_plan.md>)，第一阶段执行规格见 [Phase 0 执行规格](<docs/refactor/phase0_spec.md>)
- 当前阶段：`Phase 0`–`Phase 3` 已按 [重构总计划](<docs/refactor/refactoring_master_plan.md>) 完成。Phase 3（个人主控台 6 大核心闭环全真接入）见 [REQ-20261219-07](<docs/requirements/REQ-20261219-07-phase3-hub-closed-loops/README.md>)：六个 Hub 页面接入真实 API、会话消息支持 SSE 流式、全局快收集 `Alt+N`、专注计时与 Proposal 审批可用；动效规范图谱见 `#/hub/motion`（侧栏「设计系统 → 动效图谱」，33 项 · 11 分组，唯一清单 `motion-catalog.ts`）；Phase 2 与最新视觉基线证据见 [REQ-20261219-04](<docs/requirements/REQ-20261219-04-phase2-react-shell/README.md>) / [REQ-20261219-05](<docs/requirements/REQ-20261219-05-loop-latest-design-fidelity/README.md>)。下一步为 Phase 4（Spoke 流程插件体系与垂直工坊落地）。
- 现行技术底座：TypeScript Core（Fastify + Drizzle + SQLite WAL）+ Python AI Worker（FastAPI + LangGraph）+ React 19 Web SPA（Vite + TanStack Query + Zustand，Phase 2 与最新设计纠偏均已完成）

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

2. 安装依赖（根 workspaces：`apps/server` + `apps/web` + `packages/*`）：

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

   # React Web（Vite，开发期 5173；代理 /api 到 Core 3891）
   npm run dev:web
   ```

   Windows 也可使用根目录的 [`start-dev.bat`](<start-dev.bat>)（Linux/macOS：`start-dev.sh`）；脚本会同时启动 Core、Worker 与 React Web（Vite）。

4. 健康检查与页面：

   - Core：`GET http://127.0.0.1:3891/api/v1/health`
   - Worker：`GET http://127.0.0.1:8001/health`
   - Web 开发服务器：`http://127.0.0.1:5173`（`npm run dev:web`，Vite）
   - Core 同源 Web：先运行 `npm run build:web`，再访问 `http://127.0.0.1:3891`；未构建时返回显式 `WEB_UI_NOT_BUILT`，不再回退旧页面

## 目录职责

| 路径 | 职责 |
|---|---|
| `apps/server/` | TypeScript Core：Fastify API、Drizzle/SQLite、Outbox、Agent Runtime 调度、MCP、SSE、测试 |
| `apps/ai-worker/` | Python AI Worker：FastAPI、LangGraph 统一运行时、内容解析（yt-dlp/ffmpeg/ASR/OCR） |
| `apps/web/` | React 19 + TypeScript + Vite + TanStack Query + Zustand Web SPA（Phase 2 与最新设计纠偏均已完成）；`npm run dev:web` 在 5173 提供，`npm run build:web` 产出 `dist/` 由 Core 同源托管 |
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

它串行执行：共享契约构建 → `scripts/guardrails.mjs` → Web 类型检查/构建/Vitest → TS Core `tsc` → Vitest（独立临时 SQLite/Vault）→ Python `compileall` + unittest/pytest。任何一步失败都不能宣称完成。

- 安全负向测试：`apps/server/tests/phase0-security-and-boot.test.ts`、`apps/ai-worker/tests/test_phase0_security.py`
- 测试**禁止**读写 `data/workbench.db` 或污染 `vault_sandbox/`
- Phase 1/2/3 已补齐共享契约、Core 领域/迁移/主闭环测试与 Web Vitest；Phase 2 历史证据见 [Phase 2 Exit Gate](<docs/requirements/REQ-20261219-04-phase2-react-shell/phase2-exit-gate.md>)，最新 Loop 设计基线的排查、纠偏范围、截图与性能证据见 [REQ-20261219-05](<docs/requirements/REQ-20261219-05-loop-latest-design-fidelity/README.md>)，Phase 3 的六页截图、流式对话与门禁结果见 [REQ-20261219-07](<docs/requirements/REQ-20261219-07-phase3-hub-closed-loops/README.md>)。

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
