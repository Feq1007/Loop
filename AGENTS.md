# AGENTS.md — WorkPlatform 仓库宪法

> 本文件对所有进入本仓库的 AI 会话具有最高工程约束力。动手前先读本文件；与任何旧文档、旧截图、对话记忆冲突时，以本文件与 `docs/` 现行文档为准。

## 0. 产品北极星

WorkPlatform 是一个**本地优先、主动式的 AI 个人工作台**：任务/目标/日程管理为主干，Hub & Spoke 流程插件为扩展，**DeepSeek Harness / VS Code / Antigravity MCP 为一等公民外部执行器**。不是聊天套壳，不是多页面 demo 集合，不是微服务大杂烩。

## 1. 唯一技术路线与目录

- **TS Core**：`apps/server` — Fastify + Drizzle + SQLite WAL + Outbox/SSE + MCP；唯一业务 API 前缀 `/api/v1/*`，默认端口 `3891`。
- **Python AI Worker**：`apps/ai-worker` — FastAPI + LangGraph 统一运行时与内容解析；默认端口 `8001`。
- **Web（Phase 2 已完成）**：`apps/web` 为 React 19 + TypeScript + Vite + TanStack Query + Zustand SPA（`npm run dev:web` 在 `5173` 提供）；Core `GET /` 同源托管 `apps/web/dist`。设计系统在 `apps/web/src/design-system/`；旧 Loop 静态原型与 `apps/server/public/index.html` 已删除，不得恢复。
- **Shared Contracts**：`packages/shared` — 错误码、状态枚举、插件 Manifest 与未来请求/响应 Schema 的唯一来源；前后端不得绕过它私自造字段。
- **Plugins**：`plugins/*` — Hub & Spoke 插件，必须通过严格 Manifest 校验并声明权限。
- **Runtime Registry**：`runtime/agents`、`runtime/skills`、`runtime/teams` — 只允许被正式加载器消费的注册表文件，禁止测试垃圾。
- **本地数据**：`data/`（SQLite，gitignored，禁止提交）、`vault_sandbox/`（Vault，gitignored）。测试必须使用独立临时 SQLite/Vault，绝不污染这两个目录。

## 2. 禁区（只读）

- `docs/archive/`：历史过程文档归档，**禁止作为现行实现依据**，禁止让 AI 从中复制代码/接口/约束。
- `legacy/`：旧实现（`v2/`、`v3-web-spa/`），只读保留；除明确指定的 Phase 2 迁移外，禁止引用其实现到现行代码。
- `apps/mobile/`：冻结至 Phase 5，不得顺手改。
- `_nfpi` / 冒烟文件、临时脚本、导出测试目录不得进入 `runtime/` 或 `data/` 的正式路径。

## 3. 八条硬禁令

1. **严禁参考 `docs/archive/` 和 `legacy/v2/` 作为现行实现依据。**
2. **严禁绕过 `packages/shared` 私自新增前后端字段、错误码或状态枚举。**
3. **严禁为单个页面另起平行 API、平行表或旁路 AI 通道。**
4. **严禁生产环境静默回退到 Mock、硬编码 Demo 数据或假执行器；无 key/无能力时必须显式报错。**
5. **严禁后端返回 HTML 或 CSS 变量；业务 API 只返回 JSON/SSE。**
6. **严禁新增 `shell_template` 无白名单执行，以及未转义的 `innerHTML`。**
7. **严禁把测试脏数据写入 `data/workbench.db`、`data/ai_checkpoints.db` 或 `runtime/` 正式注册表。**
8. **每次任务必须单切片执行，并跑通 `npm run verify`；未通过不得宣称完成。**

## 4. 新增功能的标准顺序（Single Slice）

1. **改共享契约**：先在 `packages/shared` 定义/修改 Zod Schema 与枚举；
2. **写后端 + 真库单测**：在 `apps/server` 实现并补充隔离的 Vitest/Python 测试；
3. **写前端组件**：最后再接 `apps/web`，不得先在前端拼假数据。

一次只做一个切片；一个切片 = 一组相关改动 + 验证 + 一个干净 commit。不得跨 Phase 夹带需求。

## 5. 验证与测试

- 唯一手动门禁：根目录 `npm run verify`（守卫扫描 → TS 编译/测试 → Python compileall/测试）。
- 后端单测使用临时 SQLite 与临时 Vault；禁止用生产库做测试。
- 禁止为了过测试而放宽安全断言；负向用例必须保持负向。
- `scripts/guardrails.mjs` 的 `LEGACY_ALLOWLIST` **只减不增**；新增白名单项视为红线违规，必须在对应 Phase 清理代码而不是豁免。

## 6. 安全不变量

- Core ↔ Worker、Core internal API、MCP 必须校验 `X-Internal-Secret` / `X-Capability-Token`；禁止 `?token=` 鉴权。
- 禁止用 `x-workspace-uid` 之类请求头在鉴权前修改进程级 `config.vaultRoot`。
- 对外 `Origin` 只允许显式白名单；禁止反射任意 `Origin`。
- 外部 Harness 的写工具必须走 ToolGateway → Proposal；Capability Token 不得有硬编码默认密钥。
- 抓取 URL 必须逐跳做 SSRF 校验；外部命令必须用参数数组并加 `--` 隔离。
- 测试子进程必须剥离 `DEEPSEEK_API_KEY`、`WORKPLATFORM_CAP_TOKEN` 等敏感环境变量。

## 7. 分支与提交纪律

- 当前重构主线：`refactor/v3.5-unified`；只读备份：`backup/pre-phase0-20261218`。
- 禁止直接改 `main`；禁止用 `--force` 重写公共历史。
- 提交前：`git status` 干净、`npm run verify` 通过、需求文件夹与需求索引已创建/更新。
- 迁移/清理操作前先确认目标路径；不得误删 `docs/DESIGN_SYSTEM.md`、`docs/PRODUCT_V4.md`、`docs/需求文档.md` 等现行文档。

## 8. 文档权威顺序

1. 本文件（工程宪法）
2. [`docs/refactor/refactoring_master_plan.md`](<docs/refactor/refactoring_master_plan.md>)（重构目标与阶段计划）、[`docs/refactor/phase0_spec.md`](<docs/refactor/phase0_spec.md>)（第一阶段/Phase 0 执行规格；原始文档原样入库）
3. [`docs/requirements/`](<docs/requirements/README.md>)（新需求独立文件夹：背景、场景、约束、方案、测试用例等）与 [`docs/需求文档.md`](<docs/需求文档.md>)（需求索引与历史需求全文）
4. [`docs/DESIGN_SYSTEM.md`](<docs/DESIGN_SYSTEM.md>)、[`docs/PRODUCT_V4.md`](<docs/PRODUCT_V4.md>)（UI/产品规范）
5. [`docs/WorkPlatform AI v3.0 完整架构与实施方案.md`](<docs/WorkPlatform AI v3.0 完整架构与实施方案.md>)（基础工程参考）
6. 代码与测试（实现事实）
7. `docs/archive/`、`legacy/`（仅历史，不得作为现行依据）

## 9. 需求文件夹规范（自 2026-12-19 起）

- 每个新需求必须单独存放在 `docs/requirements/<REQ-ID>-<slug>/`，至少包含 `README.md`；可附加 `specs/`、`artifacts/`、`tests/` 等，但禁止存放 `.env`、真实密钥、`data/` 运行时数据库或个人数据。
- 需求 README 必填章节：**0 元信息、1 需求背景、2 场景、3 约束、4 方案、5 测试用例、6 验收标准、7 实施记录与验证、8 风险与未决**。
- 测试用例必须写明自动化/手工验证、输入与预期、运行方式、证据与结果；不能只写口头“已验证”。
- `docs/需求文档.md` 不再是新需求的完整正文存放处，只保留需求索引与历史需求全文；新需求在其索引表中登记一行并链接到需求文件夹。
- 规范、索引与模板的唯一入口：[`docs/requirements/README.md`](<docs/requirements/README.md>)。
- 历史需求不补迁；本轮已完成迁移：`REQ-20261218-01`、`REQ-20261219-01`，以及本规范需求 `REQ-20261219-02`。
- 需求完成后必须回填实际测试证据、验收结果、提交号与风险，保持状态与实际一致。
