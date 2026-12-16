# AI Workbench — Agent Operating System v2.0

> 版本：v2.0  
> 定位：Personal-first、Hybrid Execution 的个人 Agent Operating System  
> 架构策略：自研 Workbench Control Plane；内置轻量执行 Runtime；通过 Harness Adapter 接入外部执行引擎  
> 文档状态：架构方案 / 待 ADR 与实现验证

## 0. 执行摘要

AI Workbench 不应被设计成“聊天机器人 + 一组工具”，也不应试图从零复制 Codex、LangGraph、DeepSeek Harness 等成熟执行框架。

v2.0 采用 **Hybrid Agent Operating System**：

1. **Workbench 掌握控制面**：用户目标、项目、任务、日历、Agent 身份、权限、记忆、审批、工作流状态、执行审计。
2. **执行层混合运行**：简单任务由内置 Runtime 执行；复杂研究、代码开发、长流程任务可委派给外部 Harness。
3. **统一执行协议**：外部 Harness 是可替换执行器，不是产品事实来源。所有结果必须回到 Workbench，由 Workbench 校验、审批并写入正式业务状态。
4. **工作流优先，多 Agent 按需**：默认一个主 Agent；只有在专业分工、并行探索或独立复核有明确收益时才启用多 Agent。
5. **AI 提议，用户确认，领域服务落库**：模型不直接修改目标、任务、日历和个人档案；正式写入通过 Proposal → Approval → Domain Command。

一句话：**Workbench 管“做什么、为什么做、做到什么状态”；Harness 管“如何执行”；领域服务管“什么才算合法且真正生效”。**

## 1. 目标与非目标

### 1.1 第一阶段目标

第一阶段服务个人用户，围绕个人成长与生活/工作计划建立闭环：

- 对话探索：澄清想法、目标、约束和真实意图。
- 研究与设计：检索知识、分析选项、形成可执行方案。
- 目标规划：将目标拆为阶段、里程碑、行动和验收标准。
- 时间安排：读取日历和既有任务，提出无冲突的排期。
- 执行跟踪：推进任务、提醒阻塞、收集进展和证据。
- 复盘评估：判断目标进展、分析偏差、提出调整建议。
- 记忆沉淀：保存用户确认的偏好、决策、经验和长期事实。

### 1.2 第一阶段非目标

- 不建设 Agent 市场或 Agent 社交网络。
- 不做任意 Agent 自主互相调用的开放网络。
- 不允许 Agent 绕过审批直接修改正式业务数据。
- 不自研通用代码沙箱、浏览器自动化平台或完整 IDE。
- 不以微服务拆分作为第一阶段目标。
- 不把“多 Agent 数量”作为产品能力指标。

### 1.3 关键成功指标

| 维度 | 指标建议 | 说明 |
|---|---|---|
| 目标转化 | 对话到有效目标转化率 | 用户确认并保存的目标 / 发起目标讨论数 |
| 计划质量 | 计划一次确认率 | 无需大幅修改即被用户接受的计划比例 |
| 排期质量 | 冲突率、改期率 | 计划与现有日历/任务约束的匹配程度 |
| 执行效果 | 按期完成率、阻塞发现时延 | 衡量 Agent 是否真正推动事情完成 |
| 记忆质量 | 记忆纠错率、引用命中率 | 避免错误记忆污染后续决策 |
| 运行可靠性 | Run 成功率、恢复成功率 | 衡量执行系统稳定性 |
| 成本效率 | 单个闭环任务 Token/费用/耗时 | 避免无意义的多 Agent 开销 |

## 2. 核心架构决策

### ADR-001：Hybrid 运行模式

**决策**：Workbench 同时支持内置 Runtime 和外部 Harness，统一由 Orchestrator 调度。

- 内置 Runtime：对话澄清、简单分析、知识检索、任务拆解、提案生成、轻量工具调用。
- 外部 Harness：复杂代码执行、长时间研究、浏览器/终端操作、复杂多 Agent 工作。
- 不同任务可按 Agent Policy 路由到不同执行器；同一个 Agent 的身份和权限不因执行器变化而改变。

### ADR-002：Personal-first 产品范围

第一阶段只服务个人用户，但业务对象保留 `owner_id` / `workspace_id` 等归属字段，为未来团队化保留扩展点。暂不建设组织、团队、跨用户共享权限系统。

### ADR-003：Workflow 是业务主线，Agent 是执行角色

工作流描述业务阶段、状态、输入输出和验收条件；Agent 负责在某个阶段提供推理和执行能力。不能把整个产品流程隐藏在一个超长 System Prompt 里。

### ADR-004：Agent 不等于 Harness

Agent 是 Workbench 中的逻辑角色定义；Harness 是执行 Agent Loop 的技术引擎。一个 Agent 可以由不同 Harness 执行，一个 Harness 也可以承载多个 Agent。

### ADR-005：记忆分层且有来源

模型推断不能自动变成用户事实。长期记忆必须记录来源、置信度、时间和确认状态；用户纠正优先于模型推断。

## 3. 总体架构

```text
                    Web / PWA / Mobile
                            |
                      Workbench API
                            |
        +-------------------+--------------------+
        |                   |                    |
 Conversation          Workbench Core       Personal Data
 Service               Domain Services      Connectors
        |          Goals / Projects / Tasks   Calendar / Notes
        |          Schedule / Review          Knowledge Sources
        |                   |
        +------------- AI Control Plane -------------+
                      |       |        |
                Agent Registry |   Policy & Approval
                      |   Workflow Engine
                Skill Registry  |
                      |   Agent Orchestrator
                Memory Service  |
                      |   Execution Router
                      |       |
              +-------+-------+------------------+
              |                  |               |
       Built-in Runtime    Harness Adapter   Async Job Worker
              |                  |
       Provider Adapter    External Harnesses
       Context Builder     Codex / DeepSeek /
       Tool Executor       Other compatible engines
              |                  |
              +--------- Execution Contract --------+
                                |
                     Result / Artifact / Events
                                |
                      Output Validation
                                |
                    Proposal / Approval Service
                                |
                     Domain Command Gateway
                                |
                       Domain Services
                                |
                     Database / Event Log
```

### 3.1 五个平面

| 平面 | 主要职责 | 归属 |
|---|---|---|
| Product Plane | 对话、目标、项目、任务、日历、复盘、个人看板 | Workbench 自研 |
| Control Plane | Agent/Skill 注册、工作流、委派、权限、策略、审批 | Workbench 自研 |
| Execution Plane | Agent Loop、工具调用、子任务执行、上下文压缩 | 内置 Runtime + 外部 Harness |
| Knowledge Plane | 个人记忆、知识库、文件、外部数据连接 | Workbench 自研/集成 |
| Governance Plane | 预算、审计、评估、版本、风险控制 | Workbench 自研 |

### 3.2 依赖方向

```text
Product Domain
    ↑ 通过 Domain Command / Query Interface
AI Control Plane
    ↑
Execution Adapter Interface
    ↑
Built-in Runtime / External Harness
    ↑
Model Provider / MCP / External Tools
```

AI 执行层不能直接访问业务数据库 Repository。外部 Harness 也不能持有数据库凭证或直接写入正式业务表。

## 4. 核心概念与边界

| 概念 | 定义 | 例子 | 不是什么 |
|---|---|---|---|
| Agent | 有职责、策略、权限和输出契约的逻辑角色 | Planner Agent | 不是模型或进程 |
| Skill | 可复用的专业知识与操作流程 | 周计划制定 Skill | 不是独立运行时 |
| Tool | 可执行的原子能力 | `task.list`, `calendar.query` | 不是自然语言指令 |
| Workflow | 有状态、有节点、有条件分支的业务流程 | Goal-to-Plan Workflow | 不是一个 Prompt |
| Harness | 承载 Agent Loop、上下文、工具执行的执行引擎 | Codex Harness | 不是业务控制面 |
| Runtime | 管理 Run、事件、检查点、超时、取消和恢复的运行基础设施 | Built-in Runtime | 不是 Agent 的业务身份 |
| Orchestrator | 选择 Agent、分解任务、委派、汇总和终结 Run | Agent Orchestrator | 不负责领域数据合法性 |
| Memory | 有来源、范围和生命周期的持久化上下文 | 用户确认的长期偏好 | 不是完整聊天记录 |
| Proposal | AI 对正式业务变更的结构化建议 | 创建一组任务 | 不是已生效业务数据 |

## 5. Agent 系统

### 5.1 Agent Registry

Agent 定义必须版本化，不允许执行中的 Agent 因配置热更新而改变行为。

```ts
interface AgentDefinition {
  id: string;
  name: string;
  description: string;
  version: string;
  role: string;
  systemPromptRef: string;
  inputSchema: JsonSchema;
  outputSchema: JsonSchema;
  modelPolicy: {
    preferredProvider?: string;
    preferredModel?: string;
    fallbackPolicy?: string;
    temperature?: number;
  };
  skillRefs: string[];
  toolAllowlist: string[];
  memoryPolicy: MemoryPolicy;
  executionPolicy: {
    preferredExecutor: "builtin" | "external" | "auto";
    maxSteps: number;
    timeoutSeconds: number;
    maxDelegations: number;
    maxParallelChildren: number;
    tokenBudget?: number;
    costBudget?: number;
  };
  permissionPolicy: PermissionPolicy;
  status: "draft" | "active" | "deprecated";
}
```

约束：
- Agent 只能调用 allowlist 中的 Skill 和 Tool。
- Agent 不能自行扩大权限或修改自身策略。
- Agent 版本、Prompt 版本、Skill 版本和模型配置写入 Run Snapshot。
- `preferredExecutor` 是路由偏好，不是绕过安全策略的授权。

### 5.2 第一阶段内置 Agent

不要一开始创建几十个 Agent。先建立一个主 Agent 和少量职责清晰的 Specialist。

| Agent | 职责 | 主要输出 |
|---|---|---|
| Personal Assistant / Supervisor | 识别意图、选择工作流、协调任务 | 下一步建议、委派计划 |
| Discovery Agent | 澄清想法、识别目标和约束 | Problem Brief |
| Research Agent | 检索知识、比较方案、整理证据 | Research Brief |
| Planner Agent | 目标拆解、里程碑、行动与验收标准 | Goal/Plan Proposal |
| Execution Agent | 推进任务、调用工具、整理执行结果 | Execution Report |
| Reviewer Agent | 独立检查计划、结果和证据 | Review Report |
| Reflection Agent | 周期复盘、识别模式、提出调整 | Reflection Proposal |

初期一个 Agent 可以通过不同 Skill 承担多个轻量职责；只有在上下文隔离、专业能力差异或独立复核确有收益时才拆分。

### 5.3 Agent 协作模式

- **Supervisor / Worker**：主 Agent 将任务拆成有明确输入输出的子任务，派发给 Specialist。子 Agent 不直接修改共享业务状态，只返回结果或 Proposal。
- **Executor / Reviewer**：执行者与复核者分离。Reviewer 获得目标、验收标准和执行证据，不默认继承 Executor 的自我评价。结果为 `accept / revise / reject / needs_user_input`。
- **Workflow / Graph**：对目标制定、排期、周复盘等稳定流程使用显式节点和条件分支。节点可以是 Agent、Tool、用户确认或确定性业务函数。
- **Parallel Research**：仅当子问题相互独立且可并行时使用，并设置并发数、总预算、截止时间和汇总节点。

### 5.4 委派契约

```ts
interface DelegationRequest {
  parentRunId: string;
  childTaskId: string;
  agentRef: { id: string; version: string };
  objective: string;
  input: unknown;
  acceptanceCriteria: string[];
  allowedTools: string[];
  memoryScope: string[];
  deadlineAt: string;
  budget: { maxTokens?: number; maxCost?: number };
}

interface DelegationResult {
  childRunId: string;
  status: "succeeded" | "failed" | "cancelled" | "needs_input";
  summary: string;
  structuredOutput?: unknown;
  artifacts: ArtifactRef[];
  evidence: EvidenceRef[];
  proposedChanges: ProposalRef[];
}
```

父 Run 必须能看到子 Run 状态、成本、事件摘要和最终产物，不能只拿到一段无来源的自然语言总结。

## 6. Skill System

### 6.1 Skill 定义

Skill 是可复用的专业工作方法，不是 Agent，也不是工具集合的别名。

```text
skills/
  goal-discovery/
    SKILL.md
    workflow.yaml
    input.schema.json
    output.schema.json
    examples/
    evals/
  weekly-review/
  research-brief/
  task-decomposition/
  schedule-planning/
```

建议元数据：

```yaml
id: goal-discovery
name: Goal Discovery
version: 1.0.0
description: Clarify a vague intention into a testable goal.
inputs: [user_intent]
outputs: [problem_brief, goal_candidates]
allowed_tools: [knowledge.search, memory.search]
risk_level: low
```

生命周期：`draft → tested → published → deprecated`

- 每个 Skill 有版本、适用场景、输入输出 Schema、工具白名单和评估样例。
- Skill 可以被多个 Agent 引用。
- Skill 变更不影响正在运行的 Run；新 Run 使用新版本。
- Skill 文本不是权限来源，不能通过 Prompt 授权未注册工具。

### 6.2 第一批 Skills

1. `idea-clarification`：把模糊想法整理为问题定义。
2. `goal-decomposition`：目标→阶段→里程碑→行动→验收标准。
3. `research-synthesis`：检索、证据分级、方案比较。
4. `task-decomposition`：把项目工作拆成可执行任务。
5. `schedule-planning`：根据优先级、时长、截止时间和可用时间排期。
6. `execution-checkin`：收集进展、识别阻塞、提出下一步。
7. `weekly-review`：对照目标、计划、实际和证据进行复盘。
8. `memory-curation`：提取候选记忆并请求确认。

## 7. Harness Adapter：Hybrid 的关键

### 7.1 设计目标

Workbench 不为每一种外部 Harness 重写业务逻辑。定义稳定的 `ExecutionAdapter`，把不同执行引擎包装成统一接口。

```ts
interface ExecutionAdapter {
  capabilities(): Promise<ExecutorCapabilities>;
  start(input: ExecutionInput): Promise<ExecutionHandle>;
  resume(handle: ExecutionHandle, input?: ResumeInput): Promise<void>;
  steer(handle: ExecutionHandle, message: string): Promise<void>;
  cancel(handle: ExecutionHandle): Promise<void>;
  getStatus(handle: ExecutionHandle): Promise<ExecutionStatus>;
  getEvents(handle: ExecutionHandle, cursor?: string): AsyncIterable<ExecutionEvent>;
  collectResult(handle: ExecutionHandle): Promise<ExecutionResult>;
}
```

`ExecutionInput` 至少包含 `runId`、`parentRunId`、`agentSnapshot`、目标与验收标准、授权工具、Context Manifest、预算、输出 Schema。

### 7.2 执行器能力声明

```ts
interface ExecutorCapabilities {
  streaming: boolean;
  resumable: boolean;
  steerable: boolean;
  supportsSubagents: boolean;
  supportsMcp: boolean;
  supportsArtifacts: boolean;
  supportsHumanApprovalPause: boolean;
  isolation: "none" | "process" | "container" | "remote";
}
```

Orchestrator 根据任务需求和能力声明选执行器，而不是只根据厂商名称路由。

### 7.3 路由策略

| 任务类型 | 默认执行器 | 原因 |
|---|---|---|
| 日常对话、意图澄清 | Built-in Runtime | 低延迟、上下文可控 |
| 目标拆解、任务规划 | Built-in Runtime | 紧密调用 Workbench 领域能力 |
| 知识检索与总结 | Built-in Runtime | 复用统一知识与记忆上下文 |
| 长时间网页研究 | External Harness（具备浏览器能力时） | 长任务、浏览器工具和恢复 |
| 代码开发、仓库级修改 | Coding Harness | 复用成熟代码执行、文件操作和测试能力 |
| 复杂多 Agent 研究 | External Harness 或 Workflow 子 Run | 仅在有并行收益时使用 |
| 日历/任务正式写入 | Domain Command Gateway | Harness 不直接写库 |

### 7.4 外部 Harness 安全边界

- 外部 Harness 只能获得短期、最小权限的 Capability Token。
- Token 绑定 `run_id`、工具 allowlist、资源范围和过期时间。
- 默认只提供 Workbench Tool Gateway，不提供数据库凭证。
- 文件访问限定到该 Run 工作目录或明确授权文件。
- 外部产物先进入 Artifact Store / 暂存区。
- 写操作只能产生 Proposal 或调用受控命令；高风险动作仍需用户批准。
- 外部 Harness 断连时标记 `executor_lost` 或 `reconciling`，不能假定执行成功或失败。

### 7.5 第一阶段接入策略

先实现 Adapter Interface 和 Mock Adapter；再接入一个外部 Harness 作为试点，不要同时接多个引擎。先选代码/研究等边界清楚的任务做端到端验证。无法稳定提供事件、取消、恢复或结果收集能力的 Harness，先作为人工触发的外部工具，不进入自动化关键路径。

## 8. Workflow Engine：把 AI 融入每个业务环节

### 8.1 核心工作流

```text
Idea / User Intent
        |
   Discovery
        |
  Problem Brief
        |
  Research (optional)
        |
  Solution Design
        |
  User Confirmation
        |
  Goal & Milestone Planning
        |
  Schedule Proposal
        |
  User Confirmation
        |
  Execution / Check-in
        |
  Evidence Collection
        |
  Review & Reflection
        |
  Memory Curation
        |
  Goal / Plan Adjustment
```

不是每个流程都必须经过全部节点。简单问答不创建 Goal；用户已有明确目标时可以跳过 Discovery。

### 8.2 Workflow 定义

```ts
interface WorkflowDefinition {
  id: string;
  version: string;
  trigger: string;
  inputSchema: JsonSchema;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  completionPolicy: CompletionPolicy;
}

type WorkflowNode =
  | { type: "agent"; agentRef: AgentRef; outputSchema: JsonSchema }
  | { type: "tool"; toolId: string }
  | { type: "function"; handler: string }
  | { type: "approval"; approvalPolicy: string }
  | { type: "wait"; waitFor: "user" | "event" | "time" }
  | { type: "parallel"; branches: string[] }
  | { type: "review"; reviewerAgentRef: AgentRef };
```

每个节点必须定义输入、输出、超时、重试策略、失败分支和幂等语义。业务关键节点不依赖模型自由决定是否跳过。

### 8.3 第一批 Workflow

| Workflow | 触发 | 结果 |
|---|---|---|
| Idea-to-Goal | 用户提出想法 | 经确认的 Goal |
| Goal-to-Plan | 用户要求制定计划 | 里程碑、任务、验收标准 |
| Plan-to-Schedule | 用户要求安排时间 | 日历/任务排期 Proposal |
| Task-Execution | 任务开始或用户请求推进 | 执行记录、证据、状态提案 |
| Weekly-Review | 每周定时或用户触发 | 复盘报告与调整 Proposal |
| Memory-Curation | 会话结束或关键事件后 | 候选记忆及确认请求 |

## 9. Memory System：个人记忆与工作上下文

### 9.1 四类记忆

| 类型 | 内容 | 示例 | 生命周期 |
|---|---|---|---|
| Working Memory | 当前会话/任务上下文 | 当前正在制定的计划 | Run/Session |
| Episodic Memory | 发生过的事件和决策 | 上周用户将目标延期的原因 | 长期，可归档 |
| Semantic Memory | 稳定事实、偏好、关系 | 用户偏好的计划粒度 | 长期，需验证 |
| Procedural Memory | 被验证有效的方法 | 用户常用的周复盘流程 | 长期，版本化 |

### 9.2 记忆对象

```ts
interface MemoryItem {
  id: string;
  ownerId: string;
  type: "working" | "episodic" | "semantic" | "procedural";
  content: string;
  source: {
    type: "user_explicit" | "conversation" | "workflow" | "external";
    refId: string;
  };
  confidence: number;
  confirmation: "confirmed" | "candidate" | "rejected";
  scope: string[];
  validFrom?: string;
  validUntil?: string;
  createdAt: string;
  updatedAt: string;
  supersedes?: string;
}
```

### 9.3 记忆写入流程

```text
Conversation / Workflow Event
          |
    Memory Extractor
          |
   Candidate Memory
          |
  Deduplicate & Conflict Check
          |
  Policy / Confidence Filter
          |
  User Confirmation (when needed)
          |
    Memory Repository
```

规则：
- 用户明确表达的长期偏好可作为高可信候选；敏感信息遵循更严格的数据策略。
- 模型推断出的性格、能力、健康或财务判断不得直接写成确认事实。
- 冲突记忆不能简单覆盖；保留来源和时间，必要时询问用户。
- 每个 Agent 只获得当前任务所需的 Memory Scope。
- 支持用户查看、纠正、撤回和删除记忆，并同步处理派生索引。

### 9.4 个人成长评估的数据边界

个人能力评分不能由 LLM 凭印象直接生成。采用：

`Dimension → Indicator → Evidence → Assessment → Trend`

AI 可以提出指标、解释证据、发现变化和生成建议；评分规则、证据权重、时间窗口和用户确认应显式化。健康、财富等敏感领域需要更严格的权限、最小化和可解释性策略。

## 10. Tool & Capability System

### 10.1 工具分层

| 分类 | 示例 | 风险 |
|---|---|---|
| Read | 查询任务、日历、知识、记忆 | 低，但需权限过滤 |
| Analyze | 计算空闲时间、评估进度 | 低，输出需可追溯 |
| Propose | 生成任务、改期、记忆候选 | 中，不直接写正式状态 |
| Execute | 创建任务、修改日历、更新目标 | 高，走审批和领域校验 |
| External | 邮件、云盘、浏览器等连接器 | 按数据与副作用定级 |

### 10.2 Tool Contract

```ts
interface ToolDefinition {
  id: string;
  version: string;
  description: string;
  inputSchema: JsonSchema;
  outputSchema: JsonSchema;
  riskLevel: "low" | "medium" | "high";
  permission: PermissionRequirement;
  idempotency: "required" | "optional" | "none";
  timeoutSeconds: number;
  executor: string;
}
```

### 10.3 统一调用链

```text
Agent Tool Call
      |
Tool Gateway
      |
Schema Validation
      |
Identity / Scope / Permission Check
      |
Risk Policy
      |
Read Executor OR Proposal Service
      |
Domain Service (after approval)
      |
Execution Record + Domain Event
```

Agent 不能直接访问 `taskRepository`、`calendarRepository` 等内部对象。所有业务动作通过 Capability API。

## 11. Proposal / Approval / Domain Command

保留 v1.0 的 Proposal / Approval 机制，并升级为跨 Agent、跨 Harness 的统一写入边界。

### 11.1 风险等级建议

| 等级 | 行为 | 默认策略 |
|---|---|---|
| R0 | 只读查询、分析 | 授权范围内自动执行 |
| R1 | 创建草稿、候选记忆、临时计划 | 自动创建暂存对象，可撤销 |
| R2 | 创建/修改正式任务、目标、日历事件 | 用户确认后执行 |
| R3 | 对外发送、付款、删除重要数据、不可逆操作 | 每次显式确认，必要时二次验证 |

### 11.2 Proposal 数据

```ts
interface Proposal {
  id: string;
  ownerId: string;
  sourceRunId: string;
  operation: string;
  targetType: string;
  targetId?: string;
  payload: unknown;
  payloadHash: string;
  baseVersion?: number;
  rationale: string;
  evidenceRefs: string[];
  riskLevel: "R1" | "R2" | "R3";
  status: "draft" | "validated" | "pending_approval" |
          "approved" | "rejected" | "executed" | "expired" | "stale";
}
```

执行时重新检查权限、`payloadHash`、资源 `baseVersion`、业务约束、时间冲突和幂等键。参数变化必须生成新 Proposal 并重新确认。

## 12. Run、事件与恢复机制

v1.0 的 AgentRun 是基础；v2.0 增加父子 Run、Workflow Run、Executor Handle 和跨执行器恢复。

### 12.1 对象关系

```text
WorkflowRun
   |
   +--- AgentRun (Supervisor)
   |       |
   |       +--- AgentRun (Research Agent)
   |       +--- AgentRun (Planner Agent)
   |       +--- AgentRun (Reviewer Agent)
   |
   +--- Proposal
   +--- Approval
   +--- Domain Events
```

### 12.2 Run 状态

建议状态：

`queued → preparing → running → waiting_for_user / waiting_for_child / waiting_for_approval → recovering → succeeded / failed / cancelled / timed_out`

外部执行器丢失时增加内部状态标记：
- `executor_lost`：暂时无法联系外部执行器。
- `reconciling`：正在查询外部执行状态和产物。
- 连接断开不等于任务失败。

### 12.3 事件模型

统一事件：`run.created`, `run.started`, `run.progress`, `agent.delegated`, `child_run.completed`, `tool.requested`, `tool.completed`, `proposal.created`, `approval.required`, `approval.decided`, `artifact.created`, `run.checkpointed`, `run.recovered`, `run.completed`, `run.failed`。

事件采用持久化日志 + SSE 推送。SSE 是传输层，不是事实来源；客户端断线后按游标重放事件。

### 12.4 恢复策略

- 内置 Runtime：基于持久化 Checkpoint 和 RunStep 恢复。
- 外部 Harness：优先使用原 Harness 的 resume/steer 能力；不支持时进入人工恢复或重新执行策略。
- 所有外部动作需幂等键或执行前状态核验。
- 恢复前先 Reconcile，避免重复执行非幂等动作。

## 13. 数据模型建议

第一阶段采用模块化单体，关系型数据库作为业务事实源。

| 模块 | 表 |
|---|---|
| Conversation | `ai_sessions`, `ai_messages` |
| Runtime | `agent_runs`, `run_steps`, `run_events`, `run_checkpoints` |
| Agent | `agent_definitions`, `agent_versions`, `agent_run_snapshots` |
| Skill | `skills`, `skill_versions`, `skill_evaluations` |
| Workflow | `workflow_definitions`, `workflow_runs`, `workflow_node_runs` |
| Delegation | `delegations`, `delegation_results` |
| Harness | `executor_instances`, `executor_handles`, `executor_events` |
| Tool | `tool_definitions`, `tool_invocations`, `tool_permissions` |
| Memory | `memory_items`, `memory_sources`, `memory_links` |
| Proposal | `proposals`, `approvals`, `execution_records` |
| Artifact | `artifacts`, `artifact_versions` |
| Evaluation | `eval_datasets`, `eval_cases`, `eval_runs`, `eval_results` |

建议统一字段：`id`, `owner_id`, `created_at`, `updated_at`, `version`。重要执行对象增加 `correlation_id`、`trace_id`。

事实源原则：
- 目标、任务、日历、用户确认的记忆：Domain DB。
- Run、事件、检查点、审批：Runtime/Control Plane DB。
- 大文件和外部 Harness 产物：Artifact Store。
- 向量索引和全文索引：可重建的检索投影，不是唯一事实源。

## 14. API 边界建议

```text
POST   /api/conversations
POST   /api/conversations/:id/messages
GET    /api/runs/:runId
GET    /api/runs/:runId/events?cursor=
POST   /api/runs/:runId/cancel
POST   /api/runs/:runId/steer

GET    /api/agents
GET    /api/agents/:id/versions
GET    /api/workflows
POST   /api/workflows/:id/runs
GET    /api/workflow-runs/:id

GET    /api/proposals/:id
POST   /api/proposals/:id/approve
POST   /api/proposals/:id/reject

GET    /api/memories
POST   /api/memories/:id/confirm
POST   /api/memories/:id/correct
DELETE /api/memories/:id

GET    /api/artifacts/:id
```

审批 API 只接收决策和备注，不允许客户端在审批时替换执行参数。修改参数应修订 Proposal 并重新审批。

## 15. 个人场景端到端示例

用户说：“我想在三个月内提升自己的技术表达能力”。

1. Discovery Agent 澄清“技术表达”的具体场景、现状、目标和可投入时间。
2. Research Agent（可选）检索训练方法、建立指标候选，并区分证据与建议。
3. Planner Agent 输出 12 周阶段目标、每周练习、任务和验收标准。
4. Reviewer Agent 检查目标是否可测量、任务是否过载、验收是否有证据。
5. Workflow Engine 生成 Goal/Plan Proposal。
6. 用户确认目标、阶段和任务范围。
7. Schedule Planner 读取已有日历和任务，提出排期 Proposal。
8. 用户确认排期；Domain Command Gateway 写入正式任务/日历。
9. Execution Agent 每周收集练习记录、演讲稿、会议反馈等证据。
10. Reflection Agent 对照指标评估变化，提出下一阶段调整。
11. Memory Curation 沉淀用户确认的训练偏好和有效方法。

AI 可以提出能力维度和评分建议，但不能在没有证据的情况下直接断言用户能力分数。评分需绑定指标、证据、时间窗口和评估规则。

## 16. 技术选型与部署策略

| 层 | 建议 | 原因 |
|---|---|---|
| API / Backend | TypeScript + Fastify | 轻量，适合模块化单体 |
| Frontend | React / PWA | 先验证个人工作流和交互 |
| DB | SQLite WAL（个人单机/单实例阶段） | 降低部署复杂度，保留迁移能力 |
| ORM | Drizzle | 类型安全、迁移清晰 |
| Runtime | 自研轻量 Runtime | 掌握 Run、权限、审批、事件和业务状态 |
| Workflow | 先实现有限状态图/节点执行器；复杂后评估 LangGraph | 避免早期过多抽象 |
| External Harness | Adapter 接入一个成熟执行器 | 不重复建设代码/浏览器/终端 Harness |
| Model | Provider Adapter + Model Policy | 模型供应商可替换 |
| Tool Integration | 内部 Tool Gateway + MCP Adapter | 统一权限和审计 |
| Artifact | 本地对象目录起步，接口抽象 | 便于迁移对象存储 |

不建议把 LangGraph 或 DeepSeek Harness 当作整个系统：它们可承担执行图或 Agent Harness 的部分职责，但不能替代 Workbench 的个人目标、任务、日历、记忆治理、用户确认、业务审计和领域约束。Workbench 应依赖统一接口，而不是绑定某个框架的内部状态结构。

建议目录：

```text
apps/
  api/
  web/
packages/
  core/
    goals/
    projects/
    tasks/
    calendar/
    assessment/
  ai-control/
    agents/
    skills/
    orchestrator/
    workflow/
    policies/
    delegation/
  ai-runtime/
    runs/
    events/
    checkpoints/
    context/
    providers/
    tools/
    approvals/
    adapters/
      execution-adapter.ts
      builtin.adapter.ts
      external.adapter.ts
  memory/
  knowledge/
  artifacts/
  evaluation/
  integrations/
```

## 17. 分阶段实施路线

### Phase 0：架构收敛与基础协议

交付：Agent/Skill/Tool/Workflow/Harness 领域模型；`ExecutionAdapter` 与 Mock Adapter；统一 Run Event、Artifact、Delegation 契约；权限与风险等级；关键 ADR。

验收：内置 Runtime 和 Mock External Harness 可由同一 Orchestrator 启动；两种执行器返回统一事件和结果；Agent Snapshot 可复现一次执行所用配置。

### Phase 1：Personal Agent Foundation

交付：Personal Assistant 主 Agent；Discovery、Planner、Reviewer 三个 Specialist；Agent/Skill Registry；目标制定、目标拆解、周复盘 Workflow；Tool Gateway、Proposal/Approval、Memory Candidate；Run 持久化、SSE、Checkpoint、基础评估；Mock Harness Adapter。

验收：
- 用户可以从自然语言想法得到可确认的目标和计划。
- 计划可以生成任务 Proposal，经确认后写入领域数据。
- 计划生成过程可追踪、可取消、可恢复。
- 所有写入可追溯到用户意图、Run、Proposal 和 Approval。
- 未确认的推断不会成为已确认长期记忆。

### Phase 2：Hybrid Execution

交付：接入一个外部 Harness；执行器注册与能力探测；子 Run 委派、预算传播、事件汇总；Artifact 回传、取消和恢复/对账；Tool Gateway 短期授权凭证。

验收：同一逻辑 Agent 可切换内置与外部执行器；外部执行器不能越权或直接写业务库；断连后避免盲目重复执行；父 Run 可追踪子 Run 的状态、产物、费用和失败原因。

### Phase 3：Personal Growth Loop

交付：个人能力维度与证据模型；目标进展评估、周期复盘、趋势视图；记忆去重、冲突检测、确认/纠正/删除；主动提醒和事件触发工作流；评估数据集与回归机制。

验收：评估结论可追溯到指标和证据；Agent 能根据实际进展提出计划调整；主动触发有频率限制、静默时间和用户控制；用户可以理解、纠正和撤销关键记忆。

### Phase 4：Team-ready（暂不实施）

个人产品稳定后再考虑 Workspace/Team/Shared Agent、多用户权限与数据隔离、Agent 发布与版本审批、团队工作流、共享知识库、多租户计费与配额。

## 18. 必须提前防范的架构风险

| 风险 | 后果 | 控制措施 |
|---|---|---|
| Agent 过度拆分 | Token 成本高、上下文丢失、调度复杂 | 默认单 Agent + Skill，按收益拆分 |
| Workflow 全交给 LLM | 流程不可预测、状态难恢复 | 关键状态迁移由代码控制 |
| 外部 Harness 直接写库 | 越权、数据不一致、无法审计 | Tool Gateway + Proposal + Domain Command |
| 记忆自动固化 | 错误事实长期污染 | Candidate/Confirmed 分层、来源和纠错 |
| 外部执行器状态不透明 | 重复副作用、任务悬挂 | Reconcile、幂等键、Executor Handle |
| Skill Prompt 注入 | 工具越权或数据泄露 | Skill 不是权限来源，Tool Policy 独立校验 |
| 只看任务完成率 | Agent 可能降低验收标准 | 独立 Reviewer + 证据 + 用户反馈 |
| 过早微服务化 | 开发和运维成本上升 | 模块化单体，按瓶颈拆分 |
| 个人数据过度采集 | 隐私风险和用户不信任 | 数据最小化、明确授权、可查看和删除 |

## 19. v1.0 → v2.0 演进映射

| v1.0 能力 | v2.0 处理 | 变化 |
|---|---|---|
| Session / Message | 保留 | 增加 Workflow/Agent 关联 |
| AgentRun / RunStep | 保留并扩展 | 父子 Run、Executor Handle、Run Snapshot |
| Orchestrator | 升级 | Agent 选择、委派、路由和预算传播 |
| Provider Adapter | 保留 | 作为 Built-in Runtime 的模型适配层 |
| Context Builder | 升级 | Context Manifest、Memory Scope、Artifact 引用 |
| Tool Registry | 升级 | Capability Gateway、风险策略、短期授权 |
| Proposal / Approval | 保留并强化 | 跨 Harness 的统一写入边界 |
| SSE / Event Log | 保留并扩展 | Workflow、Delegation、Artifact 事件 |
| Checkpoint / Recovery | 升级 | 跨执行器恢复与 Reconciliation |
| Evaluation / Badcase | 扩展 | Agent、Skill、Workflow、Harness 分层评估 |

**不建议重写 v1.0。** 保留 Run、Proposal、Approval、Event、Checkpoint 等可靠性基础，在其上增加 Control Plane、Workflow、Registry 和 Adapter。

## 20. 首轮实现顺序

1. 统一核心对象：AgentDefinition、SkillDefinition、WorkflowDefinition、ExecutionAdapter、Run Snapshot。
2. 扩展 Run：父子关系、Executor Handle、事件关联、预算传播。
3. Tool Gateway：统一权限、风险、幂等和审计。
4. Agent Registry + Skill Registry：先静态配置，后管理界面。
5. Workflow Engine：先支持顺序、条件、等待用户、并行四种节点。
6. Proposal / Approval：与 Domain Command Gateway 打通。
7. Memory Candidate 流程：先候选和确认，不急于自动学习。
8. Mock Adapter → 一个 External Harness Adapter。
9. 评估集与端到端回归。

### 当前建议冻结的架构结论

- **自研**：Workbench Domain、Control Plane、Agent/Skill/Workflow Registry、权限、Proposal/Approval、Memory Governance、Run 事实记录。
- **复用**：模型 API、MCP 生态、成熟代码/浏览器执行 Harness，必要时复用图工作流执行引擎。
- **暂缓**：Agent 市场、任意 Agent 网络、复杂多租户、全自动记忆学习、全面自主执行。
- **默认模式**：一个 Supervisor + 一个 Specialist 或 Skill；需要并行或独立复核时才增加 Agent。
- **执行边界**：外部 Harness 产出结果和 Proposal，Workbench 校验并决定是否写入业务状态。

## 附录 A：架构评审时必须回答的问题

1. 外部 Harness 是否支持可靠取消、恢复、事件游标和产物回传？不支持时如何降级？
2. 哪些 Tool 可以自动执行，哪些只能生成 Proposal，哪些必须每次确认？
3. 用户删除一条 Memory 后，如何删除其向量索引、摘要和派生内容？
4. Workflow 节点重试时，如何保证副作用幂等？
5. 父 Run 取消时，子 Run、外部进程和未完成审批如何收敛？
6. Agent/Skill/Prompt 更新后，如何复现历史 Run？
7. 个人能力评估如何从证据推导，如何表达置信度和数据缺失？
8. 主动提醒如何避免过度打扰，并允许用户控制频率？

## 附录 B：术语约定

- **Control Plane**：定义和治理 Agent 执行的控制层。
- **Execution Plane**：实际运行模型、工具和 Agent Loop 的执行层。
- **Harness**：提供 Agent Loop、工具执行、上下文管理等能力的执行框架/环境。
- **Run**：一次可追踪、可恢复的执行实例。
- **WorkflowRun**：一次业务工作流实例。
- **Proposal**：等待校验/确认的业务变更提案。
- **Capability**：经授权、可审计的业务能力接口。
- **Artifact**：执行产生的文件、报告、代码补丁或其他产物。
- **Context Manifest**：本次执行允许读取的记忆、知识、文件和业务对象清单。
