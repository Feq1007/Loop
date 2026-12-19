# REQ-20261218-01 Phase 0：止血、清仓与建立 AI 防跑偏铁笼

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261218-01 |
| 状态 | 已完成（四个切片提交完成；2026-12-19 二次复核 PASS） |
| 优先级 | P0 |
| 涉及模块 | Git/仓库卫生、`docs/`、`runtime/`、`data/`、`apps/server`、`apps/ai-worker`、`plugins/`、`packages/shared/`、`scripts/` |
| 提出日期 | 2026-12-18 |
| 来源 | 原始 Phase 0 执行规格（[phase0_spec.md](<../../refactor/phase0_spec.md>)，原样入库）与重构总计划（[refactoring_master_plan.md](<../../refactor/refactoring_master_plan.md>)） |
| 复核报告 | [phase0_review_20261219.md](<../../refactor/phase0_review_20261219.md>) |

### 1. 需求背景

项目从 v2 演化到 v3 的过程中，`refactor` 工作区长期堆积未提交变更、旧过程文档、冒烟脏数据与多套并行实现；同时存在新库启动即崩溃、生产环境注册假适配器、内部接口与 Python Worker 无鉴权、路径/命令注入等 P0 风险。继续开发新功能前，必须先止血、清仓，并把工程约束固化为机器可检查的“铁笼”。

本需求是重构总计划的第一阶段，对应专项规格书 [phase0_spec.md](<../../refactor/phase0_spec.md>)。它只做三件事：**整理失控的 Git 工作区与文档污染、立好 AI 防跑偏工程护栏、封堵 P0 崩溃与宿主机高危安全洞**，不进入业务功能开发或数据表重构。

### 2. 场景

1. **全新克隆 / 空库启动**：在临时 SQLite、临时 Vault 下启动 Core，建任务并写入事件不崩溃；
2. **外部 Agent / Harness 调用**：DeepSeek Harness 或 MCP 客户端尝试越权读写、路径逃逸、窃取密钥、绕过审批写业务表时必须被拦截；
3. **网络抓取 / 解析**：带 302 跳转或自定义命令参数的链接不得访问回环/内网，不得触发 `yt-dlp` 参数注入；
4. **AI 协作开发**：AI 修改代码前自动读取 `AGENTS.md`，执行 `npm run verify`，命中红线即失败；
5. **环境清理**：仓库根目录和 `docs/` 只保留现行入口，旧文档/旧测试数据全部归档或清理；
6. **保留当前过渡前端**：Phase 0 不改写 Loop 前端，但现有 Loop 静态页与 Core 之间的启动、CORS 兼容必须保持可用。

### 3. 约束

**范围边界**

- 不改业务新功能；不重写前端页面；不拆表/瘦身；不进入 Phase 1；
- 不删除 `legacy/v3-web-spa`（Phase 2 要迁回 `apps/web`）；不修改冻结的 `apps/mobile`；
- 不参考 `docs/archive/`、`legacy/v2/` 作为现行实现依据；旧过程文档只读归档；
- 不把测试脏数据写入 `data/workbench.db`、`data/ai_checkpoints.db` 或 `runtime/`；测试必须使用独立临时 SQLite/Vault；
- 测试失败时不得放宽安全断言或新增 `LEGACY_ALLOWLIST` 项来过关。

**交付纪律**

- 按四个原子切片分别验证、分别提交：0.1 清仓/文档、0.2 工程铁笼、0.3 TS Core P0、0.4 Python Worker P0 与验收测试；
- 保留 `backup/pre-phase0-20261218` 只读快照；开发主线为 `refactor/v3.5-unified`；不改写公共历史；
- Phase 0 完成前不得进入 Phase 1；完成后必须通过根目录 `npm run verify`。

**安全不变量**

- Core ↔ Worker、Core internal API、MCP 必须校验内部密钥或能力令牌；禁止 `?token=` 鉴权；
- 禁止用 `x-workspace-uid` 之类请求头在鉴权前修改全局 `config.vaultRoot`；
- 对外 `Origin` 只允许显式白名单；禁止反射任意 Origin；
- 外部 Harness 写工具必须走 ToolGateway → Proposal；CapabilityToken 不得有硬编码默认密钥；
- 抓取 URL 必须逐跳做 SSRF 校验；外部命令用参数数组并加 `--` 隔离；测试子进程剥离敏感环境变量。

**文档约束**

- 原始重构总计划与 Phase 0 规格必须保存在仓库设计文档中（已完成，见 `docs/refactor/`）；
- 本需求及相关的入库/复核需求按新规范迁入独立文件夹（见 [需求文件夹规范](../README.md)）；
- 新需求必须在自身文件夹中写明背景、场景、约束、方案、测试用例与验收证据。

### 4. 方案

#### Slice 0.1 · Git 备份、清仓与文档去噪

- 在 `backup/pre-phase0-20261218` 保留只读快照，从快照切出 `refactor/v3.5-unified`；
- 删除 `runtime/` 4 个冒烟文件；清空 `data/`（清理前数据另存到仓库外 `10_工具目录/phase0-backup/pre-phase0-data-20261218.zip`，不进 Git）；
- 29 个旧过程文档移至 `docs/archive/`；同步 `DESIGN_SYSTEM.md`、`PRODUCT_V4.md`；重写根 README；
- 清空 `.env.example` 中的个人 Windows 路径；新增内部密钥、CapabilityToken 密钥与 DeepSeek Harness 配置项。

#### Slice 0.2 · AI 防跑偏工程铁笼

- 新增根目录 `AGENTS.md`（产品北极星、技术路线、八条硬禁令、验证与分支纪律）；
- 新增 `packages/shared`：统一错误码、状态枚举、严格 Zod 插件 Manifest；
- 新增 `scripts/guardrails.mjs` 与 `scripts/verify.mjs`；守卫覆盖 runtime 冒烟、`.env.example` 盘符、假适配器、旧式 `req.body as any`、硬编码 accept、CORS 反射、查询参数 token、插件 Manifest 与审批死锁；
- 接入 Vitest 与独立临时 SQLite/Vault 测试 helper；根 `package.json` 增加串行 `npm run verify`；
- 后续复核进一步把 `apps/web/js` 纳入红线扫描，且未新增白名单。

#### Slice 0.3 · TS Core P0 崩溃修复、安全止血与 DeepSeek Harness 加固

- 修复 `domain_events.aggregate_type` DDL，确保空库初始化与写入可用；
- 生产执行器构造器仅注册 `PythonBuiltinAdapter` 与 `DeepSeekCodingHarnessAdapter`，移除 Mock/LocalProcess 假适配器；
- DeepSeek Harness：路径 realpath + 尾分隔符/相对路径校验；`runLocalNodeTest` 使用最小环境并剥离 `DEEPSEEK_API_KEY`、`WORKPLATFORM_CAP_TOKEN`；无 key 且未显式 `ALLOW_HARNESS_MOCK=1` 时抛出 `DEEPSEEK_API_KEY_REQUIRED`；增加 `maxRuntimeMs` 超时强杀与完成态会话 TTL/LRU 清理；
- 移除 `x-workspace-uid` 全局 vault 切换、`*.ts.net` 无条件信任、`?token=` 鉴权与环回免密；新增 `X-Internal-Secret` 强制校验；CORS 集中显式白名单；CapabilityToken 密钥随机化与恒定时间比较；
- ToolGateway 反转为**只读显式白名单**，其余已知写工具全部转 Proposal；`/mcp/tools/:name` 与 `/mcp` 对 CapabilityToken 调用统一走 ToolGateway；
- 限制 `/migration/scan` 自定义 vaultRoot、REST `shell_template` 注册、Git 分支/参数注入、会话路径穿越、vault 文件读取（仅普通文件且 ≤5MB）。

#### Slice 0.4 · Python Worker P0 安全止血与自动化验收

- FastAPI 增加中间件：除 `/health` 外所有端点使用 `hmac.compare_digest` 校验 `X-Internal-Secret`；
- TS Core 发往 Worker 的所有 fetch 与 Worker `mcp_client` 发往 Core internal/MCP 的调用统一携带内部密钥；
- `/runtime/runs` 将 `metadata`（含 `snapshot_id`、`allowed_tools`、`capability_token_jti`）实际传入统一运行时；工具装配按 `allowed_tools` 严格收窄；
- 禁用 `shell_template` 执行并取消自定义工具自动挂载；Vault 边界收紧到当前任务/会话 base dir；
- HTTP 抓取关闭自动重定向并手动逐跳校验（最多 5 跳）；parse/media 各自实现 SSRF 校验；`yt-dlp` 加 `--` 并校验 URL/vault；
- 移除 dev/video 两个插件 Agent 的审批死锁 `interrupt_before`。

### 5. 测试用例

测试文件：

- TS：[phase0-security-and-boot.test.ts](<../../../apps/server/tests/phase0-security-and-boot.test.ts>)
- Python：[test_phase0_security.py](<../../../apps/ai-worker/tests/test_phase0_security.py>)
- 目标工程数据库测试基线：[baseline.test.ts](<../../../apps/server/tests/baseline.test.ts>)

| 用例 | 内容 | 类型 | 预期 / 证据 |
|---|---|---|---|
| TC-01 | 全新 0 字节临时 SQLite 初始化、创建任务、执行领域事件写入 | 自动化 TS | 任务行与 `task.created` 事件存在；`aggregate_type` 可写 |
| TC-02 | 默认 `ExecutorRegistry` 仅含真实适配器 | 自动化 TS | 不含 Mock/LocalProcess 适配器 |
| TC-03 | DeepSeek Harness 路径逃逸 | 自动化 TS | `../xxx-evil`/`../../outside` 抛 `PATH_OUTSIDE_SANDBOX` |
| TC-04 | Harness 测试子进程环境剥离 | 自动化 TS | `node --test` 子进程看不到 `DEEPSEEK_API_KEY` 与 `WORKPLATFORM_CAP_TOKEN` |
| TC-05 | Harness 无 key 不静默造假 | 自动化 TS | 无 key 且无 `ALLOW_HARNESS_MOCK` 时以 `DEEPSEEK_API_KEY_REQUIRED` 失败 |
| TC-06 | `/api/v1/internal/*` 无/错内部密钥 | 自动化 TS | 无密钥 401；正确密钥 200 |
| TC-07 | Python `/runtime/runs` 无内部密钥 | 自动化 Python | 无密钥/错误密钥 401；`/health` 200 |
| TC-08 | REST 注册 `shell_template` | 自动化 TS | 403 `SHELL_TEMPLATE_DISABLED` |
| TC-09 | migration scan 传自定义 vaultRoot | 自动化 TS | 403 `MIGRATION_SCAN_VAULT_ROOT_FORBIDDEN` |
| TC-10 | session/task 工作区 `..` 穿越 | 自动化 TS | 越界路径被判 false |
| TC-11 | ToolGateway 拦截 `workbench.dev.merge_main` | 自动化 TS | 返回 202 `proposal_intercepted`，生成 R3 `pending_approval` 提案 |
| TC-12 | Python 302 跳转 `127.0.0.1` | 自动化 Python | runtime HTTP helper 与 parse runner 均在第二跳前以 `SSRF_BLOCKED` 终止 |
| TC-13 | Loop 静态前端 CORS 预检 | 自动化 TS（复核补充） | `8766` + `X-Workspace-Uid` 放行；未知 Origin 403 |
| TC-14 | 工具集收窄、自定义工具不自动挂载、任务越权路径、metadata 透传 | 自动化 Python | 对应 4 个安全用例通过 |
| TC-15 | 根门禁 | 命令 | `npm run verify` 退出码 0（shared 构建 → guardrails → tsc → Vitest → Python compileall/unittest） |

验证结果（2026-12-19 二次复核后）：

- TS Vitest：2 个文件、14 个测试通过（基线 2 + Phase 0 12）；
- Python unittest：14 个测试通过（解析器旧用例 7 + Phase 0 安全 7）；
- `npm run verify`：`ALL GREEN`，退出码 0；
- 守卫扫描通过且无新增白名单项。

### 6. 验收标准

| Exit Gate | 标准 | 结果 |
|---|---|---|
| 1. Git 清晰可回溯 | 备份分支存在；当前在 `refactor/v3.5-unified`；四个切片各有干净提交；工作区干净 | PASS |
| 2. 铁笼就位 | `AGENTS.md`、`packages/shared/`、`scripts/guardrails.mjs`、`docs/DESIGN_SYSTEM.md` 等落盘；`docs/archive/` 收口旧文档；`runtime/` 零冒烟文件 | PASS |
| 3. 空库必过 | Vitest 在全新空目录建库启动，执行任务创建与事件写入 100% 通过 | PASS |
| 4. 安全防线实测通过 | TS Vitest + Python 测试中全部 P0 安全负向用例 100% PASS | PASS |
| 5. 一键门禁绿灯 | 根目录 `npm run verify` 退出码 0 | PASS |

### 7. 实施记录与验证

- **分支与快照**：`refactor/v3.5-unified`；只读备份 `backup/pre-phase0-20261218`（`64dd790`）；旧 `refactor` 分支因引用命名冲突改名保留为 `backup/refactor-original`。
- **四个切片提交**（保持不变）：
  - `d934f6b` Slice 0.1 — 清仓/归档/README/环境模板
  - `9c78931` Slice 0.2 — 共享契约/守卫/Vitest/verify
  - `8c06de7` Slice 0.3 — TS Core P0
  - `b1cb7cf` Slice 0.4 — Python Worker P0 与验收测试
- **独立复核与修复**：`c1d4c0c` — 原始重构文档入库、二次复核报告、Loop 前端启动/CORS 兼容修复、守卫范围扩展与测试补强；后续按需求文件夹规范迁移的提交单独记录。
- **文档证据**：
  - 原始 Phase 0 执行规格：[phase0_spec.md](<../../refactor/phase0_spec.md>)
  - 原始重构总计划：[refactoring_master_plan.md](<../../refactor/refactoring_master_plan.md>)
  - 二次复核报告：[phase0_review_20261219.md](<../../refactor/phase0_review_20261219.md>)
  - 需求索引与规范：[docs/requirements/README.md](<../README.md>)
- **数据与测试隔离**：测试均使用独立临时 SQLite/Vault；Phase 0 清理与提交时 `data/` 为空。2026-12-19 00:51 后出现的 `data/workbench.db*` 与 `data/workspace/feq/` 为运行期产物（gitignored），非测试写入。

### 8. 风险与未决

- **通用提案执行**：未映射写工具以 `mcp_tool_call` 提案挂起；审批后的通用执行器留到 Phase 1 统一实现。
- **测试态假适配器**：本实现没有提供 `ENABLE_MOCK_EXECUTOR` 测试注册，默认完全不注册假执行器；这是更严格的选择，测试如需假执行器须显式注入。
- **Loop 静态前端**：仍是 Phase 0 过渡实现，Phase 2 按总计划替换为 React 19 SPA；Phase 0 不新增前端业务功能。
- **`data/` 运行期文件**：复核时存在后续运行产生的数据库与 workspace 目录；若需严格恢复为空目录，应先确认用途、备份后再清理。
- **常驻服务**：Phase 0 复核时 Core/Worker/Loop 静态服务未常驻启动；Loop 静态服务只在验证中临时启动并停止。
