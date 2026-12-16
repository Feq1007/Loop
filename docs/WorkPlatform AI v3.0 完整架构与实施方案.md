# WorkPlatform AI v3.0 · 完整架构与实施方案

> **文档类型**：系统架构设计、技术选型与 MVP 实施基线  
> **版本**：v3.0（收敛定稿）  
> **部署形态**：家里常开 · 单机双进程（TS Core Server + Python AI Worker）  
> **终端支持**：Web（深度生产工作台） + App（高频捕获与决策终端） + 外部 CLI（MCP 客户端）  
> **设计基线**：继承第一代离线工作台的 9 大分类与插件生态，融合 AI Workbench v2.0 的目标—规划—排期—执行—验收—记忆闭环。

---

## 0. 执行摘要与核心定位

**WorkPlatform AI v3.0** 的核心目标，是将「贴合真实生活与创作场景的个人工作台」升级为「**AI 深度参与、支持 Web 与 App 跨端协同、但业务真相与安全边界完全可控**」的个人智能操作系统。

### 0.1 融合策略：保留什么、重构什么、新增什么

| 架构维度 | 继承自现状工作台（保留优势） | 融合自 AI v2.0（补齐大脑） | v3.0 最终收敛设计 |
| :--- | :--- | :--- | :--- |
| **业务与组织** | 9 大分类目录心智、Idea 孵化转化、工具库、素材中心、个人看板 | Goal / Stage / Milestone / Dependency、PlanVersion、日程与精力预算 | **分类 × 目标正交模型**：分类管「领域与插件能力」，目标管「跨分类的阶段推进」 |
| **AI 参与度** | 6 槽位多模态总线（LLM / Vision / ASR / TTS / Image / Video） | Agent Runtime、7 层上下文、Memory 与 Knowledge 分离、审批状态机 | **快慢双通道 + 开源 Harness**：TS 侧极薄快通道（<2s）+ Python 独立 `Deep Agents` 慢通道；大厂 CLI 降级为外部 MCP 客户端 |
| **插件体系** | 自动发现、懒加载、`hub / taskWorkspace / personalTab` 三层槽位 | Capability 权限边界、只读核心域、命令写入、同进程可信起步 | **AI-Native v3 插件契约**：统一 Web 槽位 + App 声明式 SDUI 卡片 + Agent Profile / Markdown Skills |
| **数据与存储** | 文件直观可读、`CONTEXT.md` 供外部 Agent 协作、强闭环验收 | SQLite WAL / Drizzle 单事务、Domain Events + Outbox、Criteria 与 Evidence 分离 | **控制面进 SQLite + 工作面留 Vault**：原 `00~11` 目录不动，Outbox 异步单向投影 `README.md` 与 `CONTEXT.md` |
| **部署与算力** | 本机 GPU / ffmpeg / SenseVoice ASR / 零外部依赖 | Localhost 安全防线、SSE 断线续传、A0~A2 与 R0~R3 审批 | **家里常开单机双进程**：Tailscale 加密穿透 + 单向出站推送，砍掉云本同步与离线排队层 |

### 0.2 六条不可妥协的架构红线

1. **唯一真相源（Single Source of Truth）**：TS Core 的 SQLite 业务表是唯一权威状态。Agent、插件、外部 CLI 与 UI 严禁直写业务数据库，一切变更必须通过命令接口与 **Workbench MCP Server** 闸门。
2. **快慢双通道（Fast & Deep Lanes）**：高频微交互（语音捕获、账单打标、快速问答）走 TS 侧 <2s 快通道；复杂拆解、拉片与多步编排交由 Python `Deep Agents` 慢通道异步执行。
3. **控制面 / 工作面分离**：结构化元数据进 SQLite WAL，大文件与媒体留在原有 `00~11` Vault 目录，由 Outbox 异步单向投影 `README.md` / `CONTEXT.md`。
4. **无状态挂起（Stateless HITL）**：绝不让进程空等人类审批。到达拍板节点时，LangGraph 触发 `interrupt()` 将推理现场存入 Checkpointer 后退出，App 点确认后秒级原地恢复。
5. **沙箱熔断与 R3 门禁**：自动开发仅限独立 Git Worktree 沙箱运行，强绑定最大步数、时长与费用预算；合并主干、删除数据与外部发布锁定 **R3 逐次人工审批**。
6. **家里常开、零云端依赖（Home-First）**：家里常开主机承载全部核心与算力，Tailscale 加密穿透 + 单向出站推送，零云服务器固定费用，个人隐私资产 100% 留本地。

---

## 1. 系统全景架构（单机双进程 + MCP 控制反转）

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                       1. 终端与外部接入层                                │
│  ┌──────────────────┐   ┌────────────────────┐   ┌───────────────────┐  │
│  │ 💻 Web 端        │   │ 📱 App 端          │   │ ⌨️ 外部重型 CLI   │  │
│  │ React + Vite     │   │ Expo / RN + SQLite │   │ Claude/Antigravity│  │
│  │ 全功能插件工作台  │   │ 捕获/审批/SDUI卡片  │   │ 桌面编码 MCP 接入  │  │
│  └────────┬─────────┘   └─────────┬──────────┘   └─────────┬─────────┘  │
└───────────┼───────────────────────┼────────────────────────┼────────────┘
            │ HTTPS / SSE (Tailscale)│ HTTPS / SSE / Push     │ MCP 协议
            ▼                       ▼                        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│             2. 家里常开主机 · TS Core Server (127.0.0.1:3890)            │
│                      [Fastify + TS · 唯一业务真相源]                     │
│  ┌────────────────┐ ┌────────────────┐ ┌──────────────┐ ┌────────────┐  │
│  │ API网关/SSE/鉴权│ │ 领域模型与排期 │ │ 安全与审批   │ │ 记忆与知识 │  │
│  │ Host/CSRF/Token│ │ 9分类×Goal×Task│ │ A0~A2 / R0~R3│ │ 4类Memory  │  │
│  └────────────────┘ └────────────────┘ └──────────────┘ └────────────┘  │
│  ┌──────────────────────────────┐  ┌─────────────────────────────────┐  │
│  │ 快通道 Fast Lane (Vercel SDK) │  │ v3 插件宿主 (Web/SDUI/Outbox)   │  │
│  └──────────────────────────────┘  └─────────────────────────────────┘  │
│  ┌───────────────────────────────────────────────────────────────────┐  │
│  │ 🔌 Workbench MCP Server (向 Python Worker 与外部 CLI 暴露受控能力) │  │
│  └───────────────────────────────────────────────────────────────────┘  │
└───────────────┬──────────────────────▲────────────────────▲─────────────┘
                │ ① POST /runs         │ ② SSE 事件流        │ ③ MCP 调用
                │ (127.0.0.1 回环 <1ms) │ (Token/进度/卡片)  │ (受控读写)
                ▼                      │                    │
┌──────────────────────────────────────┴────────────────────┴─────────────┐
│           3. 家里常开主机 · Python AI Worker (127.0.0.1:8100)            │
│                   [FastAPI + Deep Agents · 慢通道大脑]                   │
│  ┌──────────────────┐  ┌─────────────────────┐  ┌────────────────────┐  │
│  │ Agent Factory    │  │ Deep Agents/LangGraph│ │ 本机多模态与重算力  │  │
│  │ YAML Profile +   │─▶│ 子Agent/上下文压缩   │◀▶│ 本地LLM/SenseVoice │  │
│  │ Markdown Skills  │  │ interrupt() 挂起恢复 │  │ ffmpeg/OR-Tools    │  │
│  └──────────────────┘  └─────────────────────┘  └────────────────────┘  │
└───────────────────────────────┬──────────────────────────┬──────────────┘
                                │ 仅写 Checkpointer         │ 零拷贝直连路径
                                ▼                          ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                     4. 本机统一存储与工作面                              │
│  ┌─────────────────────────────────┐  ┌──────────────────────────────┐  │
│  │ 🗄️ SQLite WAL (控制面)          │  │ 📁 Workspace Vault (工作面)  │  │
│  │ workbench.db (业务/FTS5/Outbox) │  │ 原 00_个人看板~11_素材中心   │  │
│  │ checkpoints.db (跨天挂起现场)   │  │ 大文件本体 + 投影 README/CTX │  │
│  └─────────────────────────────────┘  └──────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
```

### 为什么选择「TS Core + Python AI Worker」独立双进程？
* **AI 与多模态一手生态**：`deepagents` / `LangGraph`、本地模型、`SenseVoice` ASR、`ffmpeg`/Pillow、排期求解器 `OR-Tools` 全部原生运行在 Python 生态，无需在 Node 中笨拙地拼凑子进程。
* **故障隔离**：即使 AI 推理内存暴涨或某个重任务 OOM 重启，TS Core 主服务依然稳如泰山，App 与 Web 照常记账、查日程与捕获灵感。
* **通信极简不重**：不引入 Kafka/RabbitMQ/gRPC，两进程间仅通过 `127.0.0.1` 的 3 条最朴素通道交互（`POST /runs`、SSE 流、MCP 协议），延迟 <1ms，大文件仅传 `vault_path` 指针。

---

## 2. 物理部署与网络边界（家里常开模式）

采用家里常开主机承载全部服务，彻底砍掉云本文件同步、对象存储（S3/MinIO）和离线算力排队层：

* **远程加密访问**：
  * **首选 Tailscale**：家里主机、手机 App、外出电脑安装 Tailscale，走 WireGuard 点对点加密组网，路由器零端口映射，自带 MagicDNS + HTTPS 证书。
  * **备选 Cloudflare Tunnel + Access**：若不希望手机常驻 VPN 客户端，可通过 Cloudflare Tunnel 零信任接入。
* **App 主动推送（无公网 IP 方案）**：
  * 当 TS Core 生成 R2/R3 审批卡片或命中阻塞预警时，由主机发起**单向出站 HTTPS 请求**调用 **Expo Push API**（正式 App）或 **Bark / ntfy**（MVP 阶段秒接入），点击锁屏通知通过 Deep Link 直达对应审批页。
* **Localhost 安全防线**：
  * `127.0.0.1` 不等于免安全：TS Core 强制校验 `Host` 与 `Origin` 防范 DNS Rebinding，写操作启用 CSRF 防护与随机 Bearer Token，默认关闭任意 CORS；Python Worker（`:8100`）仅监听 `127.0.0.1`，严禁对外暴露。
* **容灾与热备**：
  * SQLite 开启 WAL 模式，每日定时执行 `sqlite3 .backup`（或接入 Litestream 流式备份），连同 Vault 中的 Markdown 笔记、账单与配置加密异地同步，自动忽略 GB 级原始视频素材。

---

## 3. 核心业务与领域模型

### 3.1 「分类 × 目标」正交模型
* **Category（9 大业务分类 + 3 大共享中心）**：保留现状工作台的心智，决定任务默认挂载的插件槽位、领域 Context 与默认闭环模板：
  * `01_idea记录`：升级为 **Inbox & 灵感孵化域**，承接所有端侧碎片（`captured → classified → awaiting_confirmation → promoted/archived`），一键转化为正式任务并保留 `sourceTaskId / promotedToTaskId` 双向溯源。
  * `02_阅读计划`、`03_视频制作`、`04_游戏制作`、`05_开发计划`、`06_个人成长`、`07_金融学习`、`08_财富记录`、`09_其他`。
  * 共享中心：`00_个人看板`（状态/评估/记忆审阅/3D展厅）、`10_工具目录`（Capability & MCP Registry）、`11_素材中心`（多模态资产与语义检索库）。
* **Goal / Stage / Milestone（跨分类长期主线）**：Goal 与 Task 为多对多关系。一个长期目标（如「年度开源项目与影响力建设」）可同时聚合 `05_开发计划` 的代码任务、`02_阅读计划` 的精读任务与 `03_视频制作` 的演示视频任务。

### 3.2 任务闭环与确定性排期
* **执行状态与验收状态分离**：Task Status（`inbox / todo / doing / done / canceled`）与 Closure Status（`not_required / pending_evidence / verifying / verified / rejected`）解耦；关键任务必须满足 `AcceptanceCriteria` 并绑定具体 `AcceptanceEvidence` 才允许置为 `done`。
* **LLM 与确定性排期分工**：LLM 负责拆解阶段任务、估算工时、解释取舍；**确定性排期引擎**（MVP 启发式 → 后续按需接入 `OR-Tools CP-SAT`）负责校验固定日程、依赖 DAG 无环、截止日期与精力预算。已确认的 `PlanVersion` 严禁被模型静默改写。

---

## 4. AI 核心引擎：快慢双通道与动态装配

### 4.1 快慢双通道分工
* **快通道（Fast Lane · TS 侧）**：基于 Vercel AI SDK + Zod Structured Output，无状态、<2s 返回严格 JSON，覆盖 App 语音转待办、Inbox 粗分类、账单速记打标。
* **慢通道（Deep Lane · Python Worker）**：基于开源 `Deep Agents` / `LangGraph`，原生支持长程规划、子 Agent 派发、长上下文压缩与 `interrupt()` 跨天挂起恢复。

### 4.2 声明式动态装配（1 套底座 + 4 块乐高）
系统里永远只有 1 个 `Deep Agents` 运行时引擎，不同任务通过 **Agent Factory** 动态拼装：
1. **Tool Pool**：基于 Workbench MCP Server 暴露的原子工具，带 `R0~R3` 风险标签。
2. **Skill Library**：纯 Markdown 编写的 SOP 文件（如 `video-breakdown.md`、`spec-first-dev.md`），改流程只改文档不改代码。
3. **Agent Profile（YAML）**：声明角色使用的模型（云端强推理 / 本地量化模型）、预算上限（`max_steps`、`max_runtime_sec`）、加载的 Skills、挂载的 Tools 与 `interrupt_before` 审批节点。
4. **Checkpointer**：以 `thread_id = task_id` 将挂起现场持久化到 `checkpoints.db`，释放进程内存。

---

## 5. 五大核心业务场景端到端运行流

### 场景 1：创建普通任务（从 Idea 闪念到最终闭环）
1. **App 语音秒捕获（Fast Lane <2s）**：提取标题与截止时间，直接建 `01_idea记录` 卡片落库。
2. **转化与排期（Deep Agents + 确定性引擎）**：点击「转为正式任务」→ 单事务 `promote` 并触发 `general_planner_agent` → 读偏好记忆拆出 `todos` 与验收标准 → 确定性排期引擎产出无冲突时间块 → `interrupt()` 挂起发 R2 审批卡片。
3. **确认与强闭环**：App 一键确认锁定 `PlanVersion`；执行中拍照/语音上传 `AcceptanceEvidence`；点闭环校验通过后自动生成 `closureSummary`、投影 `README/CONTEXT.md` 并提炼候选记忆。

### 场景 2：对话定灵感 → 视频制作全自动筹备（拉片、查资料、出剧本）
1. **弹性升维**：App 追问同类视频切入点，自动从快通道升维至 `idea_brainstorm_agent` 联网调研。
2. **事件点火与并行筹备**：贴入参考链接点击「转为视频任务」→ Outbox 唤醒 `video_prep_agent`，并行执行：① 本机下载参考片 + `ffmpeg` 抽帧 + `SenseVoice` ASR 拉片写入 `studio.json`；② `research_subagent` 查外部资料与内部知识库；③ 读取 `scope="video-studio"` 的历史剪辑记忆。
3. **挂起审批与原地恢复**：提交 3 个差异化选题卡片并 `interrupt()` 挂起推 App 通知；用户几小时后勾选方案并补修改意见，Worker 秒级恢复产出带时间轴分镜剧本并登记 `Artifact`；成片闭环后自动归档素材至 `11_素材中心` 并沉淀新剪辑经验。

### 场景 3：创建开发任务（规格前置 → 自动开发测试 → R3 验收）
1. **规格前置**：`dev_architect_agent` 拉取历史设计与 `CONTEXT.md`，先与用户对齐业务场景、架构图、接口契约与可执行测试用例，作为 R2 审批提交。
2. **独立沙箱自动开发**：批准后在本地 **独立 Git Worktree 沙箱** 启动编码子 Agent（或受控调用 Claude/Antigravity CLI），优先打通 MVP 并循环运行单测与契约测试，受 `max_steps` / 时长 / 费用硬熔断保护。
3. **R3 验收门禁**：全部测试通过后将 Git Diff 与测试报告登记为 `AcceptanceEvidence` 推送通知；合入主干/发布锁定 **R3 审批**，必须人工检视批准后才执行合并与闭环。

### 场景 4：AI 月度复盘总结与行动分析
1. **确定性事实聚合**：月末定时由 TS Core 用 SQL 精准汇总 9 分类完成/延期率、工时偏差、目标里程碑与阅读切片数，杜绝模型编造数据。
2. **带证据归因**：`review_analyst_agent` 交叉分析聚合报表、关键事件与历史记忆，每条诊断附带具体任务 ID 证据；数据不足维度标“待观察”，绝不强行打分。
3. **参数校准**：输出可勾选的下月调优提案（如调整开发工时倍率、重设精力预算、确认新习惯记忆），用户勾选采纳后正式写入下月排期参数与记忆库。

### 场景 5：AI 主动提醒与动态优化
1. **零成本规则哨兵**：TS Core 通过 Outbox 实时监听（连续改期 $\ge 2$ 次、审批超 24h、新会议撞期）+ 早间/周末定时扫描，未命中信号不调用 LLM。
2. **阻塞诊断与硬约束重排**：命中异常时唤醒 `chief_of_staff_agent`，联合确定性排期优化器算出严格满足硬约束的重排 Diff 方案（平移低优任务、拆分 20 分钟启动子任务）。
3. **降噪推送一键生效**：经免打扰过滤后推 App 决策卡片（「采纳重排 / 仅调今天 / 暂忽略」），点击确认后校验乐观锁生成新 `PlanVersion` 并经 SSE 刷新双端时间轴。

---

## 6. 新一代 AI-Native 插件架构（v3 Plugin Contract）

彻底消除主壳硬编码与 v1/v2 双轨分裂：主壳路由统一**先查插件注册表，未命中再降级通用视图**。插件以 `manifest.json` v3 统一声明 Web 槽位、Mobile SDUI 卡片与 AI 能力包：

* **Web 端三层槽位**：`hub`（分类指挥台）、`taskWorkspace`（单任务专属工作区）、`personalTab`（个人看板内 Tab），ESM 懒加载 + SWR 秒开。
* **App 端低成本适配（Server-Driven UI）**：App 内置标准声明式组件库（`MetricRow`、`Checklist`、`Timeline`、`AudioPlayer`、`QuickActionForm`、`ApprovalCard`、`MarkdownView`）。插件后端只需返回符合 Zod Schema 的 JSON 卡片描述，无需编写原生 App 代码。
* **AI 能力自动装配**：插件声明 `contextProvider`、`tools`、`skills`、`evidenceVerifiers` 与 `events` 触发器（如 `onTaskPromoted`、`onTaskCompleted`），进入任务或触发事件时自动注入上下文与能力。

---

## 7. 数据架构与存量无损迁移

采用 **「控制面进数据库 + 工作面留文件系统 + 单向可读投影」** 三层协作：

| 层级 | 载体 | 职责 |
| :--- | :--- | :--- |
| **控制面** | `workbench.db`（SQLite WAL + Drizzle） | 唯一结构化真相源：Goal、Task、Dependency、PlanVersion、Approval、Memory、FTS5、DomainEvents、Outbox；每条任务存 `vault_path` 指针 |
| **工作面** | Workspace Vault（原 `00~11` 目录） | 视频原片、剪辑工程、代码仓库、电子书、音频本体原地保留，供剪辑软件/IDE 零摩擦直读；App 端走 Range 206 流媒体与 `480px` `.thumbs/` 预览 |
| **可读投影层** | 任务目录下 `README.md` / `CONTEXT.md` | 监听 Outbox 异步单向刷新，保留人类可读性与外部编码工具上下文，彻底杜绝多端并发覆盖 `task.json` |

### 存量数据无损迁移 3 步法
1. **原地扫描校验**：运行一次性导入脚本扫描现有 `00~11` 下的 `task.json`、`profile.json`、`_ledger/`、`_library/` 与 `assets-meta.json`，执行 Zod Schema 校验。
2. **灌库绑指针**：将结构化字段写入 SQLite WAL，物理目录与文件一动不动，仅在数据库记录写入 `vault_path`。
3. **切换投影接管**：TS Core 接管写操作，Outbox 自动维护后续 `README.md` / `CONTEXT.md` 投影。

---

## 8. 分层记忆系统与 Workbench MCP 工具清单

### 8.1 薄表自建 + 每次闭环自动沉淀
* **4 类记忆**：`Working`（存 Checkpointer）、`Episodic`（重要经历）、`Semantic`（稳定偏好与事实）、`Procedural`（领域方法与习惯，按 `scope` 如 `video-studio` 隔离）。
* **沉淀闭环**：每次任务/剪辑点击闭环 → Outbox 抛出 `task.completed` → Python Worker 加载 `post-mortem-distiller.md` Skill 读取本次修改意见与 `studio.json` → 提炼 1~3 条候选经验（`status: "inferred"`）→ App/Web 弹出「是否记住？」一键确认 → 转为 `user_confirmed`（冲突则建 `supersedes` 修订链）→ 下次同领域 Agent 启动按 `scope` 自动注入。

### 8.2 Workbench MCP Server 4 大工具分组

| MCP 分组 | 风险等级 | 典型 Resources / Tools | TS Core 底层权限护栏 |
| :--- | :--- | :--- | :--- |
| **1. 上下文与记忆** | `R0` 只读 | `workbench://tasks/{id}/context`<br>`workbench.memory.search(query, scope)`<br>`workbench.knowledge.search(query)` | 过滤过期/未确认记忆，标注置信度与来源，防文档 Prompt Injection 越权 |
| **2. 任务与提案** | `R1 / R2` | `workbench.tasks.create_idea(...)`<br>`workbench.tasks.promote(ideaId, cat)`<br>`workbench.approvals.submit_proposal(...)` | R1 草案直接落库；R2 提案强制生成 Approval、挂起 Agent 并推送 App 卡片 |
| **3. 插件与本机算力** | Async Job | `plugin.video.update_studio(taskId, patch)`<br>`local.video.download_asr(url)`<br>`local.dev.run_sandbox_tests(branch)` | 校验插件 `permissions` 与 `dataScope`；长耗时任务走异步 Job + SSE 进度 |
| **4. 产物归档与闭环** | `R2 / R3` | `workbench.artifacts.register(taskId, ref)`<br>`workbench.assets.archive(id, cat, tags)`<br>`workbench.tasks.complete_closure(...)` | 强制 `validateClosure` 证据校验；合并主干/外部发布（R3）锁死逐次审批 |

---

## 9. 推荐 Monorepo 结构与依赖守则

```text
workplatform-v3/
├── apps/
│   ├── server/          # TS Core Server (Fastify · :3890 · API/SSE/FastLane/MCP/Outbox)
│   ├── ai-worker/       # Python AI Worker (FastAPI · :8100 · Deep Agents/Checkpointer/ASR/ffmpeg)
│   ├── web/             # Web 深度生产工作台 (React + Vite + TanStack Query + Zustand)
│   └── mobile/          # App 伴侣 (Expo / RN + 本地 SQLite 离线队列 + SDUI 渲染器)
├── packages/
│   ├── domain/          # 纯 TS 领域模型、状态机、闭环校验 (零外部框架依赖)
│   ├── application/     # 用例命令、确定性排期求解器、A0~A2 授权守卫
│   ├── infrastructure/  # Drizzle + SQLite WAL、Outbox、JobRunner、Vault 投影
│   ├── plugin-sdk/      # v3 插件契约 (Manifest / Web Slot / Mobile SDUI / AI SDK)
│   └── shared/          # 跨端共享 Zod Schema、错误码、UTC/IANA 时区工具、API Client
├── plugins/             # 领域插件 (video-studio / reading / wealth-ledger / dev-workbench / 3d)
├── migrations/          # SQLite DDL 迁移脚本
├── tests/               # 契约测试、状态机/故障恢复测试、AI 离线评估集
└── vault/               # 原地挂载的 00_个人看板 ~ 11_素材中心 工作面目录
```

**依赖红线**：`apps → application → domain`；`domain` 零框架依赖；`apps/ai-worker` 严禁直连业务数据库，所有业务读写必须经由 `Workbench MCP Server`。

---

## 10. 分阶段 MVP 落地路线与验收门控

1. **M0 · 核心底座与无损迁库（第 1 周）**
   * 搭建 `apps/server`（Fastify + Drizzle + SQLite WAL）与最小 5 张核心表（`tasks`、`memories`、`approvals`、`domain_events`、`outbox_events`）。
   * 实现 `Workbench MCP Server` 首批 6 个核心工具，并运行导入脚本将现有 `task.json` 原地扫入库中。
   * **验收**：历史任务与文件零破坏；单事务写入 + 幂等防重测试通过。
2. **M1 · AI Worker 与跨天中断审批（第 2 周）**
   * 搭建 `apps/ai-worker`（FastAPI + Deep Agents + SQLite Checkpointer）。
   * 跑通黄金闭环：输入灵感 → 联网深聊 → 转 `VID` 任务 → 本机拉片 → `interrupt()` 吐出选题卡片 → 点击确认后原地恢复出剧本。
   * **验收**：Worker 重启后可从 Checkpointer 恢复；R2 审批乐观锁冲突拦截有效。
3. **M2 · Tailscale 远程接入与移动端闭环（第 3 周）**
   * 接入 Tailscale 私网穿透与 Expo Push / Bark 推送，上线首版 App（语音/图文离线捕获、今日面板、审批卡片、SDUI 基础组件）。
   * **验收**：外网 5G 环境下真机跑通场景 1（Idea→闭环）、场景 2（选题审批）与场景 5（主动提醒）。
4. **M3 · 领域插件全面收口（第 4~6 周）**
   * 按 v3 契约依次迁入 `video-studio`、`wealth-ledger`、`reading`（含 Knowledge FTS5）与 `dev-workbench`（含独立 Git Worktree 沙箱与 R3 合并门禁），同步退役旧版硬编码分支。
   * **验收**：主壳零硬编码分类分支；闭环后剪辑记忆沉淀与按 `scope` 自动注入生效。
5. **M4 · 评估门禁与深度自动化（持续演进）**
   * 建立核心 AI 链路离线评估集（任务提取准确率、排期硬约束 0 违规、未授权越权 0 次）作为 Prompt/模型升级门禁；按实际负载决定是否接入 `OR-Tools CP-SAT` 或向量检索。