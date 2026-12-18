# WorkPlatform 重构总计划：目标收敛与 AI 防跑偏工程方案

> **核心定位**：融合 [WorkPlatform AI v3.0 完整架构与实施方案.md](file:///d:/WorkPlatform/docs/WorkPlatform%20AI%20v3.0%20完整架构与实施方案.md) 的**工程底座** + [DESIGN_SYSTEM.md](file:///d:/1.AINative/projects/WorkPlatformDesign/docs/DESIGN_SYSTEM.md) / [PRODUCT_V4.md](file:///d:/1.AINative/projects/WorkPlatformDesign/docs/PRODUCT_V4.md) 的**视觉与交互范式**，回归你唯一的产品北极星，并建立一套**让后续 AI 绝对无法跑偏的机器级工程护栏**。

---

## 一、北极星锁定：你真正要做的系统

> **一句话定义**：一个本地优先（Home-First）的**主动式 AI 个人工作台**——以**任务管理与全量记录**为唯一主干，通过 **Hub & Spoke（中枢 + 垂直工坊插件）** 固化各类专项流程，并开放 **MCP 协议**让外部 Agent 工具自由接力干活、回传结果，最终让 AI 基于真实数据持续主动分析、排期与建言。

### 唯一产品主闭环（所有代码只能服务这 6 步）

```mermaid
flowchart LR
  S1["1. 全渠道捕获 (App 闪念 / Web 快收集 / 链接与附件)"]
  S2["2. 01 探索与设计 (异步解析临时隔离 + 启发追问 -> 确认意图 -> 方案立项)"]
  S3["3. 02 目标规划 & 03 唯一时间安排 (Goal/Action/Task + 分级闭环标准 + 无冲突日历)"]
  S4["4. 04 执行跟踪 & Spoke 专业工坊 (专注计时 / 跳转垂直插件流水线 / 外部 Agent 经 MCP 接力)"]
  S5["5. 闭环验收与回流 (check/file/link/note 证明 + 进度工时回流唯一日历 + CONTEXT.md 投影)"]
  S6["6. 05 复盘评估 & 06 记忆沉淀 (SQL 真实聚合 -> 主动建议 Proposal -> 确认记忆按 Scope 生效)"]

  S1 --> S2 --> S3 --> S4 --> S5 --> S6
  S6 -. "主动式 AI 提案 (哨兵 / 副驾驶 / App 推送)" .-> S3
  S6 -. "按 Scope 注入历史偏好与经验" .-> S2
```

### 为什么之前 AI 强行对接会跑偏？（必须根治的 4 个诱因）

| 失控诱因 | 之前的灾难后果 | 本计划的根治手段 |
| :--- | :--- | :--- |
| **把“设计 Demo”当成“生产代码壳子”** | 照搬 6,203 行静态 `app.js`，写垫片 `data-bridge.js`，保留 50% 假数据和锁死日期 | **只取设计系统与交互规范，彻底弃用静态原型 JS**；在 React 19 + TS 底座上用正规组件还原 Loop UI |
| **为了迎合前端另起平行后端** | 新增 `loop-api.ts` + 2,936 行 `loop-workbench-service.ts` + `explore-flow-service.ts`，撕裂成两套系统 | **先统一后端领域模型与唯一契约**，严禁为页面造平行接口或旁路 AI 通道 |
| **只增不删，五代架构与 31 份旧文档共存** | 46 张表、182 个接口、8 套 AI 引擎、旧文档把新 AI 反复带沟里 | **先归档/删除再开发**；全仓只保留 1 份核心架构文档 + 根目录 `AGENTS.md` 硬宪法 |
| **无共享类型、无真库测试、允许 Mock 兜底** | `MM.DD` 日期解析恒 `NaN`、新 DB 启动即崩、403 静默回退假数据、冒烟自嗨绿灯 | **共享 Zod Schema + 独立临时 DB 测试 + 禁用静默 fallback + 自动化防跑偏检查脚本** |

---

## 二、目标统一架构（大瘦身：4 合 1，彻底消除两张皮）

```mermaid
flowchart TB
  subgraph Clients["终端层（全部共享 @workplatform/shared 契约）"]
    WEB["apps/web: React 19 + TS + Vite + TanStack Query (100% 遵循 Loop DESIGN_SYSTEM + Hub & Spoke)"]
    APP["apps/mobile: Expo App (Phase 5 恢复: 闪念捕获 / 审批卡片 / SDUI 卡片)"]
    EXT["外部 Agent / 工具 (Antigravity / Claude Code / 剪映 / IDE)"]
  end

  subgraph Core["TS Core: apps/server (唯一业务真相源 + 单一 /api/v1/* + MCP 网关)"]
    GW["API 网关 (统一 Zod 校验 + 全局 ErrorHandler + 单一 Bearer 鉴权 + 托管 apps/web/dist)"]
    DOM["精简核心领域 (~18 张表): Capture / Explore / Goal / Task / TimeEntry / Schedule / Proposal / Memory / Knowledge"]
    PLUG["Spoke 流程插件宿主 (Workflow-First Plugin: 流水线模板 + Skills + Web/SDUI 槽位)"]
    MCP["Workbench MCP Server (R0~R3 统一闸门: 供 Python Worker 与外部 Agent 共用)"]
    SENT["主动式 AI 引擎: 零成本规则哨兵 + Outbox 投递 + 统一 SSE"]
  end

  subgraph Worker["Python AI Worker: apps/ai-worker (仅保留 2 个清晰模块)"]
    AGENT["1. Unified Deep Agents / LangGraph Runtime (YAML Agent + MD Skill + SQLite Checkpointer)"]
    PARSE["2. Async Content Parse Queue (yt-dlp / ffmpeg / SenseVoice / Umi-OCR / 文档解析)"]
  end

  subgraph Store["本地存储层"]
    SQL["workbench.db (Drizzle 正式迁移 + FTS5) & ai_checkpoints.db"]
    VAULT["Workspace Vault (00~11 原地保留 + .session_space 临时隔离 + 单向投影 CONTEXT.md)"]
  end

  WEB -->|"REST + SSE (同源无 CORS)"| GW
  APP -->|"Tailscale HTTPS + Push"| GW
  EXT -->|"MCP 协议 (读上下文 / 领任务 / 回传结果与证据)"| MCP
  GW --> DOM
  DOM --> PLUG
  DOM --> SENT
  MCP --> DOM
  SENT -->|"内部密钥 HTTP"| AGENT
  SENT -->|"内部密钥 HTTP"| PARSE
  AGENT -->|"唯一通道: MCP"| MCP
  PARSE -->|"进度/结果回调"| GW
  DOM --> SQL
  DOM --> VAULT
  PARSE --> VAULT
```

### 关键融合点 1：把 Loop 的“专业工坊（Spoke）”与 v3“插件体系”合二为一
你的核心诉求是：**在任务管理与主动式 AI 底座上，通过插件快速固化开发、视频剪辑、公众号制作、理财等专项流程，并可跳转执行入口或交给外部 Agent 协作再回传结果。**

因此，我们把插件明确定义为 **Spoke 流程插件（Workflow-First Plugin）**，一个插件目录 `plugins/<id>/` 包含：
1. **`manifest.json`（严格 Zod 校验，0 幽灵字段）**：
   - 元数据：`id`、`name`、`icon`、`hueToken`（只能引用 `tokens.css` 语义色，禁止私写色值）、`categoryDir`；
   - **固定流水线定义 `pipeline.stages[]`**：每步定义 `stageId`、名称、默认闭环证明类型（`check | file | link | note`）、关联的 `skillId` / `agentId`、**外部执行入口模板**（例如打开本地目录、启动 IDE/剪映、打开外部链接、或一键生成外部 Agent MCP 任务指令）；
   - **数据同步契约**：所有工坊步骤天然对应或绑定核心 `tasks` / `artifacts` / `time_entries`，**宿主自动完成“一键推入唯一日历”与“进度回流主控台目标环”**，插件无需重复实现排期或计时；
   - **Mobile SDUI 声明**：仅声明 App 端标准卡片（指标行、快捷录入表单、审批卡），严禁在核心写 `if (pluginId === ...)`。
2. **`skills/*.md` & `agents/*.yaml`**：领域专属 SOP 与 AI 角色，改流程只改 Markdown/YAML。
3. **`web/`（可选高级视图）**：
   - **80% 新场景（如公众号制作工坊）零前端代码即可开箱运行**：宿主提供通用的「Spoke 流水线工坊壳子」，读 `manifest.json` 的 `pipeline.stages` 就能直接渲染步骤流、产出物登记、AI 筹备触发、外部 Agent 交接按钮、推入唯一日历；
   - **20% 重交互场景**（如视频拉片时间轴、理财 ECharts 账单、阅读器）按需通过 React 组件注册表挂载自定义 `SpokeHub` / `TaskWorkspaceSlot`。

### 关键融合点 2：外部 Agent 工具协作（Antigravity / Claude Code 等）作为一等公民
- 任何任务/工坊步骤均可一键触发 **「交给外部 Agent」**：
  - 自动更新该任务目录的 `CONTEXT.md`（汇总目标、约束、关联记忆、参考解析文档、当前流水线步骤与验收标准）；
  - 复制标准 MCP 交接指令（含 `taskId` + MCP 端点），外部 Agent 连接 **Workbench MCP Server** 后可：
    - `R0` 读取完整任务上下文、历史解析结果、领域记忆；
    - `R1` 上报中间进度、登记产物路径（`artifacts`）、记录耗时（`time_entries`）；
    - `R2/R3` 提交闭环证据与验收提案（`proposals`），由你在 Web/App 一键批准并沉淀记忆！

---

## 三、现有资产去留裁决表（先减法，再重建）

| 类别 | 模块 / 文件 | 处置决议 | 理由 |
| :--- | :--- | :---: | :--- |
| **必须保留并升级** | `apps/server/src/domain/{task,goal,scheduler,memory,knowledge,asset,job,parse-job,session-workspace,sentinel,review,vault-projector}-service.ts` | **保留重构** | 构成 v3.0 真正的业务核心；需补 Zod、修事务/并发锁与 FTS5 内存扫描 Bug |
| **必须保留并升级** | `apps/server/src/mcp/server.ts` + `outbox/worker.ts` | **保留加固** | 外部 Agent 与 Python Worker 的核心骨架；需补强鉴权、退避超时与全量写操作入闸 |
| **必须保留并升级** | `apps/ai-worker/app/runtime/*` + `app/parse/runner.py` | **保留加固** | 唯一的 AI 运行时与核心刚需 `content.parse`；需修 `metadata` 透传、`time.monotonic()`、同步阻塞与并发队列 |
| **必须保留并升级** | `legacy/v3-web-spa/` 工程骨架（React 19 + Vite + TS + TanStack Query + SSE） | **迁回 `apps/web/`** | 类型安全、SSE、React Query 基础设施完好，作为承接 Loop 设计系统的生产底座 |
| **必须保留并迁移** | [DESIGN_SYSTEM.md](file:///d:/1.AINative/projects/WorkPlatformDesign/docs/DESIGN_SYSTEM.md) 视觉令牌、Hub & Spoke 布局、28 项动效规范 | **迁入 `apps/web/src/design-system/`** | 审美与交互体验的核心资产；迁移时同步修复 WCAG 对比度、暗色白砖、`prefers-reduced-motion` 与 60fps 空转 Bug |
| **拆解吸收后删除** | `apps/server/src/routes/loop-api.ts`、`domain/loop-workbench-service.ts`（2,936 行） | **吸收概念后彻底删除** | 仅提取有价值的 3 个表/字段（`time_entries`、`explore_topics`、分级 `closureType`）正规并入核心域，删除双轨路由与前端耦合 HTML |
| **彻底删除** | `apps/web/` 当前静态原型（6,203 行 `app.js`、`data-bridge.js`、`login.js`）+ `apps/server/public/index.html` | **删除** | 50% 假数据原型 + 4 处 XSS + 不可维护；`apps/server` 改为直接托管 React 构建产物 `apps/web/dist` |
| **彻底删除** | `domain/workspace-auth-service.ts`（假多用户登录） | **删除** | 单人本地工作台不需要假登录，且其修改全局 `config.vaultRoot` 是严重并发竞态毒瘤 |
| **彻底删除** | `domain/explore-flow-service.ts`、`domain/fast-lane-service.ts`（正则伪装）、`ai-control/workflow/workflow-engine.ts`（6 秒假审批）、`ai-runtime/adapters/{mock-external,local-process}.adapter.ts`、`apps/ai-worker/app/graphs/*`、`media_runner.py` | **删除 / 合并** | 消除 8 套 AI 引擎互搏与生产 Mock 造假；媒体拉片并入 `parse/runner.py`，探索对话统一走单一 Runtime |
| **彻底删除 / 砍表** | `approvals` 重复表（统一到 `proposals`）、`growth_*` 4 表、`delegations`、`workflow_*` 3 表、`runtime/*/*_nfpi.*` 冒烟垃圾 | **瘦身删除** | 从 46 张表瘦身到 ~18 张高内聚核心表；**保留并加固 `capability_tokens` + `ToolGateway`** 以服务一等公民 DeepSeek Harness 与外部 Agent |
| **保留并加固（一等公民）** | `ai-runtime/adapters/deepseek-harness.adapter.ts` + `harnesses/deepseek-harness-cli.mjs` + `capability-token-service.ts` + `tool-gateway-service.ts` | **一等公民加固** | 主力外部编程执行器；修复路径前缀逃逸、测试子进程密钥剥离、取消静默 mock、收紧 Tool Gateway 为默认拒绝写操作 |
| **先冻结，后期对齐** | `apps/mobile/`（Expo App） | **冻结至 Phase 5** | 当前未安装且存在无限请求/毒丸队列/假 SDUI；待核心 API 契约与插件协议在 Phase 1–4 冻结后再一次性重构接入 |
| **归档清理** | `legacy/v2/`、31 份过期文档（除最新 3 份） | **归档至 `docs/archive/` 或移除** | 避免老文档继续污染后续 AI 的上下文导致跑偏 |

---

## 四、防 AI 跑偏机制：先立“工程铁笼”，再写一行代码

这是你最关心的问题。靠每次对话叮嘱“别跑偏”对 AI 几乎无效——**必须把约束变成仓库里的硬文件 + 自动化检查脚本 + 切片门控**。重构第 0 步就会先建好这 6 道铁闸：

1. **铁闸 1 · 根目录 `AGENTS.md`（架构宪法，每次会话自动生效）**
   - 明确写死 8 条不可违背红线（Single Source of Truth、唯一前端 React+TS、唯一后端 `/api/v1/*`、唯一 AI 运行时、零硬编码假数据/静默 fallback、零前端 HTML 拼接、设计令牌唯一来源、先删旧再建新）；
   - 明确列出「禁区目录」与「新增功能必须走的三步顺序：改共享 Schema → 写后端+真库单测 → 写前端组件」。
2. **铁闸 2 · 共享契约包 `packages/shared/`（消灭前后端脑裂）**
   - 所有请求体、响应体、状态枚举、错误码、插件 Manifest、SSE 事件、Proposal 载荷全部用 **Zod Schema** 定义在 `packages/shared/`；
   - 后端 Fastify 入口用它做运行时校验，前端 API Client 直接推导出 TS 类型——**改一个字段，前后端编译立刻联动报错，AI 无法偷偷改字段名或拼错 `MM.DD`**。
3. **铁闸 3 · 自动化反跑偏守卫脚本 `scripts/guardrails.mjs`（CI 级门禁）**
   每次 AI 宣称“任务完成”前必须跑 `npm run verify`，脚本自动扫描以下违规，**命中任意一条直接红灯失败**：
   - `tsc --noEmit`（server + shared + web）+ ESLint/Biome + Python `ruff`；
   - 禁止 `apps/web/src` 出现 `dangerouslySetInnerHTML`（除非过统一 DOMPurify 组件）、禁止硬编码十六进制色值（必须在 `tokens.css` 内）、禁止 `catch { return mockData }`；
   - 禁止 `apps/server/src` 出现 `req.body as any`、禁止写死 `var(--c-...)` 或 HTML 标签、禁止非测试目录出现 `MockExternalAdapter` / `verdict: 'accept'`；
   - 校验所有 `plugins/*/manifest.json` 严格通过 `PluginManifestSchema.parse()`（零幽灵字段）。
4. **铁闸 4 · 独立临时 SQLite 的真实测试（彻底告别“冒烟污染活库 + 虚假绿灯”）**
   - 后端用 **Vitest**，每个测试套件从 **0 字节全新临时 DB** 跑正式 Drizzle 迁移启动（永远不会再出现 `aggregateType` 新库必崩）；
   - Python Worker 用 **Pytest**，覆盖 `parse/runner.py`、`runtime/engine.py`（含中断重启恢复、非 `time.monotonic()` 验证）、SSRF 302 拦截；
   - 所有测试禁止写入 `data/workbench.db` 或 `runtime/` 目录。
5. **铁闸 5 · 严格的原子切片任务单（Spec-Before-Code）**
   - 每个 Phase 再拆为 2–4 个单次对话可闭环的切片（每个切片改动不超过 10–15 个文件）；
   - 每次只交给 AI **1 个切片**，附带明确的【目标 / 允许改动文件 / 必须删除文件 / 验收命令】，验收通过即提交一个干净的 `git commit`。
6. **铁闸 6 · 上下文保洁**
   - 把 `docs/` 下 30 份历史过程文档移入 `docs/archive/`（并在 `AGENTS.md` 声明禁止将其作为现行实现依据）；根目录只留最新的 `README.md`、`AGENTS.md`、`docs/ARCHITECTURE.md`（合并定稿）、`docs/DESIGN_SYSTEM.md`（同步自设计仓）、`docs/REQUIREMENTS.md`。

---

## 五、分阶段可执行重构路线图（6 个 Phase，每步可验收可回滚）

### Phase 0 · 止血、清仓与立铁笼（预计 1–2 天）
**目标**：解决当前 git 烂尾状态、封堵所有 P0 安全洞与崩溃项、建立防跑偏工程底座。

- **核心动作**：
  1. 整理当前 `refactor` 分支的 265 处未提交变更：将当前状态安全打标签/备份分支（如 `backup/pre-clean-20261218`），然后切出干净主干重构分支 `refactor/v3.5-unified`；
  2. 立即修复 P0 阻断与安全项：
     - 删除 `runtime/*/*_nfpi.*`；清理 `.env.example` 个人盘符；
     - 修复 `domain_events.aggregate_type` DDL；
     - 移除 `MockExternalAdapter`、`LocalProcessHarnessAdapter`、禁用 `shell_template` R1 自动执行、移除 `POST /api/v1/migration/scan` 客户端任意 `vaultRoot`、删除 `workspace-auth-service.ts` 假多用户全局 `config.vaultRoot` 切换、强制 Python Worker 与 `/api/v1/internal/*` 内部密钥鉴权、修复 SSRF 302 与 `yt-dlp --` 注入；
  3. 归档旧文档到 `docs/archive/`，同步拷贝 [DESIGN_SYSTEM.md](file:///d:/1.AINative/projects/WorkPlatformDesign/docs/DESIGN_SYSTEM.md) 到本仓 `docs/DESIGN_SYSTEM.md`，建立 `AGENTS.md` 宪法、`packages/shared/` 契约包、`eslint`/`vitest`/`pytest` 与 `scripts/guardrails.mjs`；
- **硬性验收门控（Exit Gate）**：
  - `git status` 干净清晰；
  - `npm run verify`（含空库启动 + 守卫扫描）全绿；
  - 全部 P0 安全项有对应自动化负向测试用例（如未带内部密钥调 Worker 返回 401、SSRF 302 到回环地址被拒、越界路径被拒）。

---

### Phase 1 · 后端领域大收敛与唯一契约落地（预计 3–5 天）
**目标**：把 46 表 / 182 接口 / 8 引擎瘦身成干净、单一、类型安全的 **TS Core + Python Worker** 底座。

- **核心动作**：
  1. **数据库收敛与正式迁移（Drizzle Kit）**：
     - 合并精简至 ~18 张核心表，正规纳入 `time_entries`（专注计时事实）、`explore_topics`（探索课题与意图/方案状态）、任务分级闭环字段（`closure_type: check|file|link|note`）、以及**全链路外键引用**（`topic_id ⇄ goal_id ⇄ task_id ⇄ schedule_allocation_id`）；
     - 统一审批模型为唯一 `proposals` 表（废除重复 `approvals`）；
     - 彻底移除启动期 24 条 `ALTER TABLE ... catch {}` 拼凑迁移，补齐所有缺失索引与外键；编写一次性数据迁移脚本平滑保留你现有 `data/workbench.db` 里的真实个人数据（过滤掉冒烟测试垃圾）。
  2. **REST API 统一与瘦身（182 → ~50 端点）**：
     - 删除 `loop-api.ts`、`loop-workbench-service.ts`、`explore-flow-service.ts`、`fast-lane-service.ts`、`workflow-engine.ts`；
     - 按领域拆分干净路由：`auth/health`、`capture`、`explore`、`goals`、`tasks`、`schedule`、`time-entries`、`review`、`memories`、`parse-jobs`、`proposals`、`plugins`、`runtime`、`vault`、`events (SSE)`；
     - 100% 接入 `packages/shared` Zod Schema + 统一全局 `ErrorHandler` + 真正可用的 `Idempotency-Key` 去重 + 正确的 UTC/IANA 本地日期处理（根治东八区 -1 天与 `overdueCount=0`）+ 修复 FTS5 全表扫与 `rejected` 泄漏。
  3. **AI 运行时 8 合 1 + 异步解析加固**：
     - Python 侧删除 `graphs/*` 与 `media_runner.py`，统一收敛到 `runtime/engine.py`（真正消费 `metadata` 冻结快照/工具权限、修复 `time.monotonic()` 持久化、池化 `httpx`、按版本号缓存配置）+ `parse/runner.py`（移出同步 `ffmpeg`/IO 到线程池、加并发信号量、补齐 PDF/DOCX/Excel 解析与临时空间清理策略）；
     - 统一 Outbox 退避重试与超时保护；加固 **Workbench MCP Server**（所有 R2/R3 写操作统一过 Tool Gateway → 生成 `Proposal`）。
- **硬性验收门控（Exit Gate）**：
  - Vitest 后端集成测试覆盖全主闭环（闪念 → 探索+异步解析临时隔离 → 确认立项建 Goal/Task → 排期 → 计时 → 分级闭环证明 → 确定性复盘 → 记忆沉淀与按 Scope 检索 → 外部 MCP 读写与 R2 审批门控）；
  - `GET` 请求零数据库写入；API 响应 100% 契合 `packages/shared` Schema。

---

### Phase 2 · Loop 设计系统工程化与 React 底座重铸（预计 3–4 天）
**目标**：用现代 React 19 + TS 工程质量，**100% 忠实还原**你的 Loop 设计美感与动效手感，同时彻底修掉原 Demo 的对比度、无障碍与性能缺陷。

- **核心动作**：
  1. 将 `legacy/v3-web-spa/` 迁回 `apps/web/`，删除静态原型与 `apps/server/public/index.html`，让 `apps/server` 在 `GET /` 直接同源托管 `apps/web/dist`（彻底消灭双端口与 CORS 403 问题）；
  2. 在 `apps/web/src/design-system/` 按 [DESIGN_SYSTEM.md](file:///d:/1.AINative/projects/WorkPlatformDesign/docs/DESIGN_SYSTEM.md) 建立严格的设计令牌层与动效库：
     - **完整保留**纸感浅色与夜间工作室深色质感、字体阶梯（本地化字体或可降级策略以保持 Local-First）、4px 间距、圆角/阴影、7 模块识别色与 28 项标准动效能力；
     - **顺手根治设计系统隐疾**：微调 `--ink-3`/`--ink-4`/`--accent`/`--ok`/`--warn` 使其满足 WCAG AA 4.5:1 对比度；修正暗色模式下反转横幅刺眼白砖；删除 `cursor: none !important`（或改为默认关闭的可选增强且不隐藏系统光标）；补齐 `@media (prefers-reduced-motion: reduce)`；改造点阵 Canvas 为**仅指针移动时按需渲染、静止即停帧**（省电降噪）；封装受控 React 组件版 Portal 下拉、居中快收集、闭环证明弹层、右侧非阻断副驾驶浮板、FLIP 列表过渡、Toast 撤销、Skeleton 骨架屏。
  3. 搭建 **Hub & Spoke 应用外壳（AppShell）**：左侧 `.ws-switch` 空间切换器（个人主控台 Hub ⇄ 动态发现的 Spoke 插件工坊）+ 顶栏面包屑/真全库搜索 `Cmd+K`/动效档位/明暗主题/通知中心 + 全局统一 SSE Bridge（实时刷新 TanStack Query 缓存）。
- **硬性验收门控（Exit Gate）**：
  - 明暗双主题、1440px / 1200px / ≤780px 三档响应式巡检零溢出、零遮挡；
  - 动效三档（完整 / 克制 / 关闭）与系统 `prefers-reduced-motion` 切换丝滑且静止 CPU 占用 < 1%；
  - `guardrails.mjs` 扫描确认无硬编码色值、无未消毒 `innerHTML`。

---

### Phase 3 · 个人主控台（Hub）6 大核心闭环全真接入（预计 5–7 天）
**目标**：将 `PRODUCT_V4.md` 的全部 Hub 页面逐页用真实 API 跑通，**零假数据、刷新 100% 不丢、实操体验每天可用**。

按依赖顺序逐页垂直切片交付（每页独立验收 + commit）：
1. **切片 3.1 · `01 探索与设计` + 居中快收集（`Alt+N`）**：
   - 真正融合 `REQ-20261216` 异步内容解析：拖拽/上传图片/视频/音频/文档或贴链接 → 写入 `.session_space` → 实时展示 `parseJobs` 进度与解析结果（真实 Umi-OCR / SenseVoice / 字幕时间戳）→ 走单一 Python Runtime 连续启发对话（流式 SSE）→ 历史课题检索与续聊 → 右栏三态画布（意图与资料 → 方案对比与对话迭代 → 立项档案 Decision Log，支持选择挂载目标或 Spoke 工坊）。
2. **切片 3.2 · `今日` + `04 执行跟踪` + 实时专注计时 + 分级闭环证明**：
   - `今日` 展示真实待办、AI 排序建议、可折叠的真实 AI 建议横幅、实时专注计时条（自动落库 `time_entries` 并累加任务工时）；
   - 分级闭环证明弹窗（`check/file/link/note`），强校验落库并同步目标进度；
   - 全链路双向互跳胶囊（`目标 ↗` / `原会话 ↗` / `日程 ↗` / `进入工坊 ↗` / `交给外部 Agent (复制 MCP 指令) ↗`）。
3. **切片 3.3 · `02 目标规划` + `03 唯一时间安排`**：
   - 多目标横向拖拽栏 + 就地编辑 + 回 `01` 续聊；
   - 真实周切换日历（支持任意日程点击编辑、冲突检测、拖回待排期、确定性一键无冲突排期并走乐观锁版本，绝不双写）。
4. **切片 3.4 · `05 复盘评估` + `06 记忆沉淀` + 全局 AI 副驾驶（`Ctrl+J`）**：
   - 基于真实 `time_entries` 与闭环事实的 16 周热力图与偏差归因（带任务 ID 证据）；
   - 记忆收件箱（真实 `inferred` 候选记忆单条/批量确认、排序、卡片/列表切换、撤销）；
   - 全局副驾驶接入真实统一 Runtime 与 `proposals` 审批流（批准/拒绝 100% 原子执行并广播 SSE），彻底告别关键词 `if/else` 假回复。
- **硬性验收门控（Exit Gate）**：
  - 真实浏览器 E2E 走通完整链路（贴真实视频/图片链接解析 → 对话立项 → 排期 → 计时执行 → 提交闭环证明 → 复盘热力图与记忆更新），全程刷新页面验证数据零丢失。

---

### Phase 4 · Spoke 流程插件体系与垂直工坊落地（预计 4–5 天）
**目标**：实现你设想的“快速把垂直场景流程固定下来”的插件机制，并交付首批 4 个核心工坊 + 1 个新场景验证扩展速度。

- **核心动作**：
  1. 实现标准 **Spoke 流程插件契约**（`packages/shared` 定义 `PluginManifestSchema`）与宿主内置的**通用流水线工坊引擎**（读 `manifest.json` 的 `stages[]` 自动渲染流程看板、产出物登记、AI 筹备按钮、一键推入主控台唯一日历、一键交接外部 Agent）；
  2. 统一插件 ID，按新契约迁入并打通首批 4 个核心插件：
     - **`video-studio`（视频工作室）**：6 步流水线 + 异步拉片解析 + 选题提案挂起恢复 + 剪映/素材目录一键跳转；
     - **`dev-studio`（开发工坊）**：4 步流水线（规格对齐 → 沙箱/外部 Agent 编码 → 测试证据 → R3 合并审批）+ Antigravity/Claude Code MCP 无缝接力（彻底修复假沙箱 RCE，明确外部工具或容器隔离边界）；
     - **`wealth-ledger`（理财账本）** & **`reading`（阅读书房）**：保留真实账单导入/分析与书库/知识库 FTS5 能力；
  3. **扩展性实战验证——新增 `wechat-writer`（公众号制作工坊）**：只靠声明 `manifest.json` + Markdown Skills + Agent YAML，**零修改核心代码**，验证半天内即可跑通“选题 → 素材解析 → 大纲 → 成稿 → 排版发布 → 复盘”完整流程并回流主控台日历与记忆！
- **硬性验收门控（Exit Gate）**：
  - `wechat-writer` 插件接入时 `apps/server/src` 与 `apps/web/src/core` 零业务硬编码修改；
  - 任一工坊内勾选子步骤/推入日历，主控台 `今日`、`02 目标规划`、`03 唯一日历` 经 SSE 毫秒级双向同步。

---

### Phase 5 · 主动式 AI 闭环增强 & Mobile App 唤醒对齐（预计 3–5 天）
**目标**：完成“App 随手发念头 → 对话立项 → 锁屏审批建议 → 桌面/外部工具执行”的跨端主动式体验。

- **核心动作**：
  1. **主动式 AI 哨兵调优**：完善零成本规则哨兵（连续延期、日程撞期、审批超时、临期未排期）→ 触发单一运行时生成克制、高信噪比的 `Proposal` → 经 Expo Push / Bark 推送到手机；
  2. **唤醒并重构 `apps/mobile`**：
     - 修复全部已知缺陷（打破 `approvals.tsx` 无限请求循环、Token 迁入 `expo-secure-store`、离线队列加死信/最大重试与文件 URI 存储、移除无用录音/相机权限）；
     - 视觉令牌同步 `DESIGN_SYSTEM.md`（支持纸感浅色 + 夜间工作室深色）；
     - 聚焦 App 端真正的 4 个高频刚需场景：**① 随手捕获（念头/链接/照片 → `content.parse`）② 与 AI 对话定目标 ③ 锁屏直达审批提案（同意重排/确认方案/确认记忆）④ 真实可用的插件 SDUI 快捷卡**。
- **硬性验收门控（Exit Gate）**：
  - Tailscale 远程真机跑通“手机发念头/链接 → AI 探讨出规划 → 批准排期 → 桌面/外部 Agent 执行回传 → 手机收到闭环与复盘建议”。

---

## 六、每次启动新 AI 会话时的标准防跑偏操作流

为了让之后的每一步协作都稳如磐石，建议你后续与任何 AI 协作都固定执行以下 4 步：
1. **每次只派发 1 个切片**（例如：“按总计划执行 Phase 0 切片 1：止血安全项与建立 `AGENTS.md` + `guardrails.mjs`”），绝不一次塞入跨 Phase 需求；
2. **要求 AI 开工前先复述边界**：本次改哪些文件、删哪些文件、不动哪些禁区、完成后跑什么验收命令；
3. **只信机器输出，不信口头承诺**：必须看到 `npm run verify`（类型检查 + 守卫扫描 + 空库 Vitest/Pytest）真实退出码 `0` 与真实端到端验证结果；
4. **任何新想法先记入 `docs/REQUIREMENTS.md` 排期**，绝不在重构中途临时插入一个新架构或新原型壳子。

---

## 七、已确认决策记录（2026-12-18 锁定）

1. **数据库策略**：当前无真实个人数据，处于开发阶段 → **Phase 1 直接通过 Drizzle 正式迁移干净重建数据库**，零历史脏数据迁移负担。
2. **一等公民外部执行工具**：**DeepSeek Harness + VS Code（主力）+ Antigravity（MCP）**。因此保留并安全加固 `DeepSeekCodingHarnessAdapter`、`capability_tokens`、`ToolGateway` 与 `Workbench MCP Server`，同时为 VS Code / Antigravity 提供原生一键跳转与 `CONTEXT.md` 交接入口。
3. **当前阶段**：先严格锁定并执行 **Phase 0**（详见专项执行规格 [phase0_spec.md](file:///C:/Users/admin/.gemini/antigravity/brain/deb6baab-791f-4254-93cd-2069775fdd8b/phase0_spec.md)）。
