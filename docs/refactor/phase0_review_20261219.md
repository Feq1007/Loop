# Phase 0 二次复核报告（2026-12-19）

> 复核依据：本目录 [`phase0_spec.md`](phase0_spec.md) 与 [`refactoring_master_plan.md`](refactoring_master_plan.md)，以及 `AGENTS.md`。复核时主线为 `refactor/v3.5-unified`，四个切片提交保持不变。

## 结论

**Phase 0 通过（PASS）**。5 项 Exit Gate 均成立，4 个切片均有独立提交与证据；未发现 P0 安全防线缺口。复核发现并修复了 3 类**非阻断问题**：Loop 前端启动/CORS 兼容回归、守卫扫描未覆盖 `apps/web/js`、SSRF 自动化测试未直接覆盖 `parse/runner.py` 的独立重定向实现。修复与复核报告作为 Phase 0 之后的独立提交，不回写四个切片提交。

## 一、Exit Gate 复核

| Exit Gate | 结论 | 复核证据 |
|---|---|---|
| 1. Git 清晰可回溯 | PASS | `backup/pre-phase0-20261218` 指向 `64dd790`；当前分支 `refactor/v3.5-unified`；四个切片提交为 `d934f6b`、`9c78931`、`8c06de7`、`b1cb7cf`；复核变更单独提交后工作区干净。 |
| 2. 铁笼就位 | PASS | 根目录 `AGENTS.md`、`packages/shared/`、`scripts/guardrails.mjs`、`docs/DESIGN_SYSTEM.md`、`docs/PRODUCT_V4.md` 均存在；`docs/archive/` 收口 29 个旧文档；`runtime/` 无 `smoke_*` / `_nfpi` 文件。 |
| 3. 空库必过 | PASS | Vitest 在全新 0 字节临时 SQLite 上执行 `initDatabase()`、`createCategoryTask()` 与 `domain_events` 写入，验证任务行与 `task.created` 事件存在且 `aggregate_type` DDL 正常。 |
| 4. 安全防线实测通过 | PASS | TS Vitest 12 个 Phase 0 用例 + 2 个基线用例；Python 7 个解析器旧用例 + 7 个 Phase 0 用例，全部通过。9 项规格测试均有对应证据（见下表）。 |
| 5. 一键门禁绿灯 | PASS | 根目录 `npm run verify` 退出码 `0`：shared 构建 → guardrails → server tsc → Vitest → Python compileall/unittest。 |

## 二、四个切片复核

### Slice 0.1 · Git 备份、清仓与文档去噪

- 备份分支、当前分支与四个切片提交存在且可回溯。
- `runtime/` 4 个冒烟文件已删除；`docs/` 旧过程文档归档至 `docs/archive/`（29 个文件）；`DESIGN_SYSTEM.md` 与 `PRODUCT_V4.md` 已入库。
- `.env.example` 已清除个人盘符路径；新增内部密钥、CapabilityToken 密钥与 Harness 配置项。
- README 与实际实现的一致性在本次复核中进一步修正（见「四、复核发现与修复」）。

### Slice 0.2 · AI 防跑偏工程铁笼

- `AGENTS.md` 八条硬禁令、产品北极星、技术路线与安全不变量已落盘。
- `packages/shared` 已提供统一错误码、状态枚举与严格 Zod 插件 Manifest。
- `scripts/guardrails.mjs` 已覆盖 runtime 冒烟、`.env.example` 盘符路径、假适配器注册、`req.body as any`、硬编码 accept、CORS 反射、查询参数 token、插件 Manifest 与审批死锁；白名单只有 4 个存量文件/基线，未新增。
- `npm run verify` 串行执行守卫、TS 编译/测试与 Python 检查；测试 helper 使用独立临时 SQLite + Vault。

### Slice 0.3 · TS Core P0

逐项核对结果：

1. `domain_events` DDL 为 `aggregate_type`，空库测试通过。
2. 默认执行器只注册 `PythonBuiltinAdapter` 与 `DeepSeekCodingHarnessAdapter`；生产源码无 Mock/LocalProcess 适配器构造。
3. DeepSeek Harness：路径 realpath + 相对路径/分隔符校验、子进程最小环境剥离密钥、无 key 显式 `DEEPSEEK_API_KEY_REQUIRED`、超时强杀与完成态会话 TTL/LRU 清理均已实现并有测试覆盖前 3 项。
4. 已移除 `x-workspace-uid` 修改 `config.vaultRoot`、`*.ts.net` 无条件信任、`?token=` 鉴权与环回免密；`/api/v1/internal/*` 强制 `X-Internal-Secret`；内部密钥/能力令牌支持环境配置。
5. `loop-api.ts` 手动 CORS 反射已移除，统一走白名单集中 CORS。
6. CapabilityToken 密钥改为随机配置并恒定时间比较；ToolGateway 反转成只读白名单；MCP 写工具对 CapabilityToken 调用统一走 ToolGateway 转 Proposal。
7. migration scan 自定义 vaultRoot、REST `shell_template` 注册、Git 分支/参数、会话路径穿越、vault 文件 5MB 上限均已在代码中阻断。

### Slice 0.4 · Python Worker P0

- 除 `/health` 外所有 FastAPI 端点强制 `hmac.compare_digest` 校验 `X-Internal-Secret`；TS→Worker 全部 fetch 均带内部密钥；Worker `mcp_client` 调用 TS Core 的 internal/MCP 也带密钥。
- `/runtime/runs` 将 `metadata` 实际传入统一运行时；`RuntimeToolExecutor` 按 `allowed_tools` 严格收窄工具集。
- 禁用自定义工具自动挂载与 `shell_template` 执行；Vault 边界收紧到当前任务/会话 base dir。
- HTTP 抓取关闭自动重定向并手动逐跳校验（最多 5 跳）；parse/media 各自实现 SSRF 校验；`yt-dlp` 参数加入 `--` 并校验 URL/vault。
- 两个插件 Agent 的审批死锁 `interrupt_before` 已移除。
- Python 安全测试 7 个覆盖 Worker 401、metadata 透传、工具收窄、任务越权、runtime 重定向与 parse 重定向、shell_template 禁用。

## 三、规格的 9 项自动化测试覆盖

| # | 规格要求 | 证据 |
|---|---|---|
| ① | 全新 0 字节临时 DB 初始化并写 `domain_events` | TS `initializes a fresh zero-byte database and writes domain_events`（含任务创建与事件） |
| ② | 默认 ExecutorRegistry 不含 MockExternalAdapter | TS `registers only real executors by default` |
| ③ | Harness 路径逃逸、子进程密钥剥离、无 key 不造假 | TS `Phase 0 DeepSeek Harness safety` 3 个用例 |
| ④ | internal API 与 Python `/runtime/runs` 无密钥 401 | TS internal-secret 用例 + Python `test_worker_endpoints_require_internal_secret_except_health` |
| ⑤ | REST 注册 shell_template 返回 403 | TS `rejects shell_template registration through REST` |
| ⑥ | migration/scan 自定义 vaultRoot 被拒 | TS `rejects custom vaultRoot in migration/scan` |
| ⑦ | session-workspace 路径穿越被拒 | TS `blocks session/task workspace traversal` |
| ⑧ | ToolGateway 拦截 merge_main 转 Proposal | TS `intercepts workbench.dev.merge_main...` |
| ⑨ | Python 302 跳转 127.0.0.1 被 SSRF 守卫拦截 | Python runtime helper 用例 + 本次新增的 parse runner 302 用例 |

## 四、复核发现与修复

### F1 · Loop 前端启动入口与 CORS 兼容回归（已修）

**发现**：`apps/web` 实际保留了 Loop 静态前端，但 Phase 0 清理时移除了 `dev:web`；新 CORS 白名单的 `Access-Control-Allow-Headers` 未包含该前端会发送的 `X-Workspace-Uid`，默认 Origin 也没有 `8766/8765`，与「不重写前端页面、保留当前界面可用」冲突。

**修复**：
- 恢复 `npm run dev:web`（`python -m http.server 8766 --bind 127.0.0.1 --directory apps/web`），并在 `start-dev.bat/.sh` 中同时启动 Loop UI；
- CORS 允许头增加 `X-Workspace-Uid`（服务端不读取/不信任该头，仅兼容旧前端），默认/模板 Origin 补回本地 Loop/测试端口；
- README/AGENTS 区分「当前 Loop 静态前端」与「Phase 2 React 19 目标」，并记录 8766 入口。

**验证**：临时启动 `npm run dev:web` 得到 HTTP 200（标题 `Loop · AI 个人工作台`）；新增 TS 预检测试验证 `8766` + `x-workspace-uid` 放行、未知 Origin 拒绝。

### F2 · 守卫扫描未覆盖 `apps/web/js`（已修）

**发现**：规格列举 `apps/web/js/app.js` 作为应受 `LEGACY_ALLOWLIST` 约束的旧前端文件，但原守卫只扫描 `apps/server/src`。

**修复**：将 `apps/web/js` 纳入四类红线扫描（`reqBodyAsAny`、`verdictAccept`、`corsReflection`、`queryTokenAuth`）。扫描结果 0 命中，未新增白名单。

### F3 · API 文档/评审基线不在仓库内（已修）

**发现**：原始重构目标与第一阶段规格只在外部 brain 目录，未来 AI 无法稳定读取；复核修复前 README/AGENTS 还把 `apps/web` 描述为未来 React 目录。

**修复**：`docs/refactor/` 原样入库两份原始文档（附 SHA-256），新增本目录索引与复核报告；`AGENTS.md` 文档权威顺序与 README 已同步。

### F4 · SSRF 302 测试覆盖（已补强）

**发现**：规格第 ⑨ 项已有 runtime HTTP helper 测试，但 `parse/runner.py` 是另一套手动重定向实现，没有直接自动化覆盖。

**修复**：新增 Python 用例，模拟 `parse/runner.py` 收到 302 指向 `127.0.0.1:9`，断言在发往第二跳前以 `SSRF_BLOCKED` 终止且只请求了初始公网地址。

## 五、非阻断观察与保留事项

1. **`data/` 当前存在运行期产物**：复核时发现 `data/workbench.db*` 与 `data/workspace/feq/`（创建于 2026-12-19 00:51，gitignored）。Phase 0 清理完成时 `data/` 为空；当前文件不是测试写入（测试均隔离临时库）。如需严格恢复「清理后空目录」现场，应在确认无用途后另行备份并清理，本次复核不擅自删除。
2. **Phase 0 测试不包含测试态假适配器注册**：规格允许 `NODE_ENV=test && ENABLE_MOCK_EXECUTOR=1` 时的测试注册；本实现选择默认完全不注册，任何测试需要假执行器时须显式注入。这是更严格的选择，不影响默认构造器。
3. **通用 `mcp_tool_call` 提案不自动执行**：未映射写工具已被拦截为 `pending_approval`；其审批后的通用执行留待 Phase 1 统一提案执行器，已在需求文档风险项登记。
4. **服务状态**：复核时 3891/8001/8766/5173 均未监听。Loop 静态服务仅在复核中临时启动用于 HTTP 验证，验证后已停止；Core/Worker 未启动。
5. **静态前端定位**：Loop 静态前端仍是 Phase 0 保留的过渡实现，Phase 2 才按总计划迁入 React 19 SPA；Phase 0 不新增前端业务功能。

## 六、本次复核后的验证计数

- `npm run verify`：exit 0，ALL GREEN。
- TS：2 个测试文件、14 个测试通过（基线 2 + Phase 0 12）。
- Python：14 个测试通过（解析器 7 + Phase 0 安全 7）。
- 守卫：OK；无新增白名单项。
