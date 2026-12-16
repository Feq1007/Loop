# Agent Orchestrator 详细技术方案

> 版本：v2.0  
> 所属模块：`packages/ai-control/orchestrator/`  
> 依赖架构：AI Workbench — Agent Operating System v2.0（Hybrid Execution / 模块化单体）  
> 文档状态：详细设计 / 待评审

---

## 1. 定位、职责边界与内部架构

### 1.1 系统定位与依赖方向

Agent Orchestrator 位于 **AI Control Plane**，上承 Conversation Service 与 Workflow Engine，下接 Execution Adapter（Built-in Runtime 与 External Harness）及 Governance/Policy 基础设施。

| 维度 | Orchestrator 的职责（DO） | 明确的非职责（DON'T） |
|---|---|---|
| **运行生命周期** | 创建/冻结 Run Snapshot，驱动 `AgentRun` 状态机、取消、转向（steer）、超时与故障对账 | 不执行具体的 LLM Token 生成循环（由 Built-in Runtime / External Harness 负责） |
| **路由与调度** | 按策略、能力声明与负载选择执行器；管理并发槽位、队列优先级与预算准入 | 不直接绑定特定模型厂商或外部 Harness 内部状态结构 |
| **多 Agent 委派** | 校验委派契约、执行权限单调递减、切片预留预算、派发并汇总子 Run 产物 | 不允许子 Agent 自由网状互调或自行提权 |
| **数据与写入边界** | 校验结构化输出，将变更建议转交 Proposal/Approval Service，并挂起等待审批事件 | 不直接访问领域数据库 Repository，不负责业务领域数据合法性校验 |
| **业务流程** | 托管单次 Agent 执行及动态 Supervisor 委派 | 不替代 Workflow Engine 维护跨阶段的长业务状态图 |

### 1.2 内部模块架构

```text
+-----------------------------------------------------------------------------+
|                        AI Control Plane / Orchestrator                      |
|                                                                             |
|  +-----------------------+    +----------------------+   +---------------+  |
|  |   Run Coordinator     |--->|  Run Snapshot &      |   | Policy &      |  |
|  | (Lifecycle / FSM API) |    |  Context Manifest    |-->| Capability    |  |
|  +-----------+-----------+    +----------------------+   | Token Issuer  |  |
|              |                                           +---------------+  |
|      +-------+-------------------+-----------------------+                  |
|      v                           v                       v                  |
|  +-----------------------+  +--------------------+  +--------------------+  |
|  | Scheduler & Execution |  | Delegation Manager |  | Budget & Quota     |  |
|  | Router (L1/L2 Engine) |  | (Fan-out / Join)   |  | Enforcer (Reserve) |  |
|  +-----------+-----------+  +---------+----------+  +--------------------+  |
|              |                        |                                     |
|              v                        v                                     |
|  +-----------------------+  +--------------------+  +--------------------+  |
|  | Event Projector &     |  | Output Validator & |  | Reconciler &       |  |
|  | Persistent Event Log  |  | Proposal Bridge    |  | Recovery Worker    |  |
|  +-----------+-----------+  +---------+----------+  +---------+----------+  |
+--------------|------------------------|-----------------------|-------------+
               v                        v                       v
      ExecutionAdapter          Proposal / Approval     External / Built-in
   (Built-in / External)            Service              Health & Handles
```

---

## 2. 调度算法设计（Scheduling & Routing Algorithm）

Orchestrator 采用 **两级调度（L1 协作决策 + L2 执行器路由与队列调度）**，贯彻“默认单 Agent + Skill，仅在收益明确时启用多 Agent 与外部 Harness”的原则。

### 2.1 L1：Agent 与协作模式选择算法

当请求进入 Orchestrator（来自对话入口或 Workflow 节点）时，按以下确定性优先级决策：

1. **Workflow 显式绑定优先**：若调用方为 `WorkflowEngine`（如 `Goal-to-Plan` 的 `agent`/`review`/`parallel` 节点），直接使用节点绑定的 `agentRef` 与模式，不经过动态意图分类。
2. **默认单 Agent + Skill 收敛**：对于自由对话任务，默认路由至主 Agent（`Personal Assistant / Supervisor`）并按意图加载对应 Skill（如 `idea-clarification`、`task-decomposition`）。
3. **多 Agent 升级准入条件（Escalation Gate）**：仅当满足以下任一显式条件且未超预算/深度上限时，才允许 Supervisor 触发委派：
   - **独立复核（Executor/Reviewer）**：输出涉及高风险提案（R2/R3）或关键计划验收，必须隔离执行者上下文进行独立审查。
   - **强隔离专业执行（Supervisor/Worker）**：任务需要独立工具集（如代码仓库修改、长时间网页研究），避免污染主对话上下文与权限边界。
   - **可并行子问题（Parallel Research）**：存在 $k \ge 2$ 个无数据依赖的子问题，且总剩余预算 $\ge \sum \text{minBudget}_i$，并发数受 $\min(k,\ \text{maxParallelChildren},\ \text{globalSlotLimit})$ 约束。

### 2.2 L2：执行器路由算法（Execution Router）

同一逻辑 Agent 可以由 Built-in Runtime 或 External Harness 执行，路由依据是 **任务需求 + `ExecutorCapabilities` + 运行时健康度**，而不是硬编码厂商名称。

#### 第一步：硬约束过滤（Hard Filtering）

给定待调度任务 $T$（含所需能力集合 $R_{\text{cap}}$、最低隔离等级 $R_{\text{iso}}$、所需工具集合 $R_{\text{tools}}$）与候选执行器集合 $E$：

$$E_{\text{valid}} = \{ e \in E \mid \text{Healthy}(e) \land \text{CapMatch}(e, R_{\text{cap}}) \land \text{IsoRank}(e) \ge R_{\text{iso}} \land \text{ToolSupport}(e, R_{\text{tools}}) \land \text{SlotAvailable}(e) \}$$

其中：
- **隔离等级排序**：`none (0) < process (1) < container (2) < remote (3)`。
- **安全降级规则**：若某外部 Harness 不支持 `cancel`、`collectResult` 或事件游标，标记 `automation_eligible = false`，**严禁进入自动路由候选集**（仅允许人工显式触发）。
- 若 `agent.executionPolicy.preferredExecutor === "builtin"`，直接将 $E$ 缩减为内置 Runtime；若为 `"external"` 但 $E_{\text{valid}} = \emptyset$：
  - 若任务允许降级（`fallbackToBuiltin = true` 且无强容器隔离要求），则回退内置 Runtime 并记录告警事件；
  - 否则进入 `queued` 等待或直接以 `NO_ELIGIBLE_EXECUTOR` 失败。

#### 第二步：多维加权打分（Multi-Factor Scoring）

对所有通过硬约束的执行器 $e \in E_{\text{valid}}$ 计算归一化综合得分（范围 $[0, 1]$）：

$$\text{Score}(e, T) = w_p \cdot S_{\text{pref}}(e, T) + w_c \cdot S_{\text{cap}}(e, T) + w_l \cdot S_{\text{load}}(e) + w_r \cdot S_{\text{rel}}(e) + w_k \cdot S_{\text{cost}}(e, T)$$

推荐默认权重（可通过配置热更新）：$w_p=0.30,\ w_c=0.25,\ w_l=0.20,\ w_r=0.15,\ w_k=0.10$。

| 分项 | 计算逻辑 | 设计意图 |
|---|---|---|
| **偏好匹配 $S_{\text{pref}}$** | 命中 `preferredExecutor` 记 `1.0`；`auto` 模式下轻量交互任务偏向 Built-in（`0.9` vs `0.5`），长时研究/代码任务偏向 External（`0.9` vs `0.4`） | 保持低延迟交互默认走 Built-in，重执行走 External |
| **能力贴合度 $S_{\text{cap}}$** | 具备加分能力（`streaming`, `resumable`, `steerable`, `supportsArtifacts`）的加权覆盖率 | 优先选择可恢复、可转向的稳健执行器 |
| **负载余量 $S_{\text{load}}$** | $1 - \frac{\text{activeRuns}(e)}{\text{maxConcurrency}(e)}$ | 防止单个 Harness 实例过载 |
| **近期可靠性 $S_{\text{rel}}$** | 滑动窗口（最近 50 次 Run）内的非基础设施故障成功率，结合心跳延迟惩罚 | 自动回避频繁 `executor_lost` 的不稳定外部引擎 |
| **成本/延迟效率 $S_{\text{cost}}$** | $1 - \text{norm}(\text{estimatedStartupLatency} + \alpha \cdot \text{unitOverheadCost})$ | 避免杀鸡用牛刀（如简单问答启动容器 Harness） |

**Tie-breaking 规则**：分差在 `0.03` 以内时，优先选择 **Built-in Runtime**（减少跨进程序列化与对账复杂度），其次按 `activeRuns` 最少者选出。

### 2.3 队列调度、优先级与并发控制算法

针对第一阶段 SQLite WAL 单实例单体架构，采用 **持久化队列表 + 内存事件驱动调度循环（Event-driven Ticker）**：

1. **基础优先级分级（Base Priority）**：
   - `P0 (100)`：恢复/对账中的 Run（`recovering`）、审批通过后恢复执行的 Run（避免用户确认后二次卡顿）。
   - `P1 (80)`：前台交互式主 Run（用户输入触发）。
   - `P2 (60)`：交互式主 Run 派生的子 Run（Delegation）。
   - `P3 (30)`：后台周期任务（如 `Weekly-Review`、定时 `Memory-Curation`）。
2. **动态老化防饥饿（Aging）**：
   $$\text{EffectivePriority}(r) = \text{BasePriority}(r) + \min\left(40,\ \left\lfloor \frac{\text{now} - r.\text{enqueuedAt}}{15\text{s}} \right\rfloor \times 2\right)$$
3. **三级并发闸门（Admission Control）**：
   - **全局并发上限**（如个人单机默认 `MAX_GLOBAL_ACTIVE_RUNS = 8`）。
   - **执行器并发上限**（`executor.maxConcurrency`，例如本地编码 Harness 设为 `2`）。
   - **父 Run 子任务扇出上限**（`parent.snapshot.executionPolicy.maxParallelChildren`，默认 `3`）。
4. **调度循环伪代码（TypeScript）**：

```ts
async function scheduleTick(): Promise<void> {
  // 1. 拉取 queued 状态的候选 Run，按有效优先级降序
  const candidates = await runRepo.findQueuedOrderByEffectivePriority({ limit: 20 });
  if (candidates.length === 0) return;

  for (const run of candidates) {
    // 2. 截止时间前置检查
    if (run.deadlineAt && Date.now() >= Date.parse(run.deadlineAt)) {
      await transitionRun(run.id, 'TIMEOUT', { reason: 'expired_in_queue' });
      continue;
    }

    // 3. 并发闸门检查（全局 + 父级扇出）
    if (!(await concurrencyGate.canAdmit(run))) continue;

    // 4. 执行器路由（硬过滤 + 加权打分）
    const selected = await executionRouter.selectExecutor(run);
    if (!selected) {
      if (run.requiresImmediateFailureOnNoExecutor) {
        await transitionRun(run.id, 'FAIL', { code: 'NO_ELIGIBLE_EXECUTOR' });
      }
      continue; // 留在队列等待槽位释放
    }

    // 5. 原子抢占（SQLite 乐观锁 version 校验：queued -> preparing）
    const claimed = await transitionRun(run.id, 'PREPARE', {
      expectedVersion: run.version,
      executorId: selected.id,
    });
    if (!claimed) continue;

    // 6. 异步启动执行（不阻塞调度循环）
    void launchPreparedRun(claimed, selected).catch((err) =>
      handleLaunchError(claimed.id, err)
    );
  }
}
```

---

## 3. 状态机设计（State Machine）

### 3.1 `AgentRun` 主状态机与正交连接状态

沿用总体架构的 Run 状态集合，同时将 `executor_lost` 与 `reconciling` 设计为**正交的 `executorSyncState` 字段**（取值 `idle | attached | executor_lost | reconciling | detached`），避免当 Run 处于 `running` 或 `waiting_for_approval` 时因断连导致状态组合爆炸。

```mermaid
stateDiagram-v2
    [*] --> queued : run.created
    queued --> preparing : scheduler.claim
    queued --> cancelled : user/parent.cancel
    queued --> timed_out : deadline.exceeded

    preparing --> running : adapter.started
    preparing --> failed : prepare_error / policy_denied
    preparing --> cancelled : user/parent.cancel

    running --> waiting_for_user : need_user_input
    running --> waiting_for_child : delegate_blocking
    running --> waiting_for_approval : proposal.approval_required
    running --> recovering : executor_lost / crash_detected
    running --> succeeded : output_validated
    running --> failed : fatal_error / budget_exceeded
    running --> cancelled : user/parent.cancel
    running --> timed_out : deadline.exceeded

    waiting_for_user --> running : user.replied / steered
    waiting_for_user --> cancelled : user/parent.cancel
    waiting_for_user --> timed_out : wait_timeout

    waiting_for_child --> running : children_settled
    waiting_for_child --> cancelled : user/parent.cancel
    waiting_for_child --> timed_out : deadline.exceeded

    waiting_for_approval --> running : approval.decided
    waiting_for_approval --> cancelled : user/parent.cancel
    waiting_for_approval --> timed_out : approval_expired

    recovering --> running : reconcile_resumed
    recovering --> succeeded : reconcile_found_succeeded
    recovering --> failed : reconcile_unrecoverable / found_failed
    recovering --> cancelled : user/parent.cancel
    recovering --> timed_out : deadline.exceeded

    succeeded --> [*]
    failed --> [*]
    cancelled --> [*]
    timed_out --> [*]
```

### 3.2 状态迁移守卫与副作用表（核心迁移）

所有状态迁移必须通过单一入口 `RunStateMachine.transition()` 在 **单个 SQLite 事务** 内完成：`更新 agent_runs.status & version` + `追加 run_events`（确保事件日志与状态强一致，杜绝幽灵状态）。

| 当前状态 | 触发事件 | 守卫条件（Guard） | 目标状态 | 必做副作用（Side Effects） |
|---|---|---|---|---|
| `queued` | `PREPARE` | `version` 匹配且并发槽位可用 | `preparing` | 占用并发槽位、写入 `executor_id` |
| `preparing` | `START` | Snapshot 已冻结、Token 已签发、Adapter 返回 `ExecutionHandle` | `running` | 持久化 `executor_handles`、设置 `executorSyncState=attached`、发 `run.started` |
| `running` | `DELEGATE_WAIT` | 至少 1 个阻塞型子委派已创建 | `waiting_for_child` | 落盘 Checkpoint、发 `agent.delegated` |
| `running` | `REQUIRE_APPROVAL` | Proposal 已过 Schema 与策略校验 | `waiting_for_approval` | 落盘 Checkpoint、通知外部 Harness 暂停（若支持）、发 `approval.required` |
| `waiting_for_approval` | `APPROVAL_DECIDED` | 对应 Proposal 处于终态（`approved/rejected`） | `running` | 若 `approved` 先经 Domain Command Gateway 执行并回注结果；调用 `adapter.resume()` |
| `running` | `EXECUTOR_LOST` | 心跳超时 / 流异常断开且无法立即重连 | `recovering` | 置 `executorSyncState=executor_lost`、登记 Reconcile 任务（**不直接判定失败**） |
| `recovering` | `RECONCILE_RESUMED` | 外部状态仍活跃或通过 Checkpoint/Resume 恢复 | `running` | 置 `executorSyncState=attached`、同步事件游标、发 `run.recovered` |
| 任意非终态 | `CANCEL` | 收到用户取消或父 Run 级联取消 | `cancelled` | 启动级联收敛：取消子 Run、调 `adapter.cancel()`、吊销 Token、失效未决 Approval、释放预算 |
| `running` | `COMPLETE` | 输出通过 `outputSchema` 校验、无未决阻塞子 Run | `succeeded` | 回收剩余预留预算、吊销 Token、发 `run.completed` |

### 3.3 `Delegation` 子状态机

每个委派记录在 `delegations` 表中维护独立生命周期，保证父 Run 即使重启也能精确追踪子任务收敛情况：

`requested → admitted → running → collecting → validated → completed | failed | cancelled | timed_out`

- `admitted`：已通过权限单调递减校验、深度校验，并完成父 Run 预算预留（Reservation）。
- `collecting`：子 Run 已终结，正在拉取并核验 `artifacts`、`evidence`、`proposedChanges` 及结构化输出 Schema。
- `validated`：输出合法且已触发预算结算（Settlement），准备唤醒父 Run。

### 3.4 断连对账与取消级联机制

1. **外部 Harness 断连对账（Reconciliation）**：
   - 当 SSE/Event Stream 断开或超过 `heartbeatTimeout`（默认 30s）未收到进展事件，标 `executorSyncState = executor_lost`，Run 进入 `recovering`。
   - `Reconciler Worker` 以指数退避（2s → 5s → 15s → 30s，最多 5 次）切入 `reconciling`，调用 `adapter.getStatus(handle)` 与 `adapter.getEvents(handle, lastCursor)`：
     - **远端仍运行**：重新附着事件流，切回 `running`。
     - **远端已完成**：拉取漏掉的事件与 `collectResult(handle)`，校验后直接收口为 `succeeded` 或 `failed`。
     - **远端丢失且支持 `resumable`**：基于最近 Checkpoint 调 `adapter.resume(handle)`。
     - **远端丢失且不支持 `resumable`**：检查该 Run 已执行的工具是否全部幂等（`idempotency === "required"` 且无已提交副作用）；若是且重试次数未耗尽，可自动新建重跑；否则标记 `failed (RECONCILE_NEEDS_MANUAL_INTERVENTION)`，**严禁盲目重复执行非幂等动作**。
2. **父 Run 取消的级联收敛（Cascade Cancellation）**：
   - 收到父 Run 取消指令后，立即在事务内将父 Run 置为 `cancelled`，同时把所有关联的 `pending_approval` 状态 Proposal 标记为 `stale`（防止取消后用户误点审批生效）。
   - 立即将父 Run 及所有后代 Run 的 `capability_tokens` 置为 `revoked`（Tool Gateway 毫秒级拦截后续外部调用）。
   - 广度优先向所有未终结的子 Run 写入 `CANCEL` 指令，并对绑定外部 `executor_handles` 的 Run 并发调用 `adapter.cancel(handle)`。
   - 若外部 `adapter.cancel()` 因网络失败，写入 `orphan_cleanup_queue` 异步重试直至远端确认终止或过期，不阻塞主流程向用户返回取消确认。

---

## 4. 委派协议（Delegation Protocol）

### 4.1 协议契约定义

在总体架构 `DelegationRequest` / `DelegationResult` 的基础上，补齐幂等键、深度控制、上下文清单、预算切片与度量字段：

```ts
export interface DelegationRequest {
  delegationId: string;                 // 全局唯一委派 ID
  idempotencyKey: string;               // 防止父 Run 重试/恢复时重复派发
  parentRunId: string;
  rootRunId: string;
  workflowRunId?: string;
  depth: number;                        // parent.depth + 1，受 maxDelegationDepth 限制
  mode: "worker" | "reviewer" | "parallel_branch";
  childTaskId: string;
  agentRef: { id: string; version: string };
  skillRefs?: string[];                 // 必须是子 Agent 允许的 Skill 子集
  objective: string;
  input: unknown;
  acceptanceCriteria: string[];
  allowedTools: string[];               // 请求的工具集合（仍需与父/子白名单求交）
  memoryScope: string[];                // 严格限定的记忆域
  contextManifest: ContextManifestRef;  // 明确允许读取的 Artifact/对象清单，防隐式全量继承
  deadlineAt: string;                   // ISO8601，必须早于父 Run deadlineAt - safetyBuffer
  budgetReservation: {
    maxTokens?: number;
    maxCost?: number;
    maxSteps: number;
  };
  joinPolicy?: "wait_all" | "wait_quorum" | "best_effort_by_deadline";
}

export interface DelegationResult {
  delegationId: string;
  childRunId: string;
  status: "succeeded" | "failed" | "cancelled" | "needs_input" | "timed_out";
  summary: string;
  structuredOutput?: unknown;           // 必须通过子 Agent outputSchema 校验
  reviewVerdict?: "accept" | "revise" | "reject" | "needs_user_input"; // Reviewer 专用
  artifacts: ArtifactRef[];
  evidence: EvidenceRef[];
  proposedChanges: ProposalRef[];       // 子 Agent 产出的提案，由父 Run/Workflow 决定是否呈现审批
  usage: {
    promptTokens: number;
    completionTokens: number;
    estimatedCost: number;
    stepsUsed: number;
    durationMs: number;
  };
  error?: { code: string; message: string; retryable: boolean };
}
```

### 4.2 四项强制安全与治理不变量（Protocol Invariants）

1. **权限与工具单调递减（Monotonic Attenuation）**：
   $$\text{EffectiveTools}(\text{Child}) = \text{Request.allowedTools} \cap \text{ChildAgent.toolAllowlist} \cap \text{Parent.effectiveTools}$$
   子 Run 绝对不能获得父 Run 本身不具备的工具权限；Skill 文本不能作为权限来源。
2. **上下文最小化与审查隔离**：
   - $\text{Child.memoryScope} \subseteq \text{Parent.memoryScope}$。
   - 当 `mode === "reviewer"` 时，Orchestrator 强制构造隔离的 `ContextManifest`：只注入**原始目标、验收标准、执行证据与产出 Artifact**，**剥离 Executor 的推理链与自我评价**，避免 Reviewer 被 Executor 的乐观自评误导。
3. **深度与扇出硬熔断**：
   - 第一阶段硬编码默认上限：`MAX_DELEGATION_DEPTH = 2`（Supervisor → Specialist → 最多一级辅助），`MAX_TOTAL_CHILDREN_PER_ROOT = 12`，防止递归委派失控烧光预算。
4. **预算双阶段账本（Reserve → Settle）**：
   - **Reserve（预扣）**：委派准入时，从父 Run `remainingBudget` 中扣除 `budgetReservation`；若剩余不足，拒绝委派并返回 `BUDGET_INSUFFICIENT`（供 Supervisor 降级为单步完成或缩减范围）。
   - **Settle（结算）**：子 Run 进入终态后，按 `actualUsage` 真实核销，并将 `reservation - actualUsage` 实时返还父 Run 可用池。

### 4.3 外部 Harness Capability Token 协议

委派给外部 Harness 执行的 Run，必须由 Orchestrator 签发短期、最小权限的 Capability Token：

```ts
interface CapabilityTokenClaims {
  jti: string;               // 持久化在 capability_tokens 表，用于即时吊销校验
  runId: string;
  parentRunId?: string;
  ownerId: string;
  executorId: string;
  allowedTools: string[];    // 经过单调递减后的精确工具白名单
  workspaceDir: string;      // 仅限该 Run 的沙箱/工作目录
  artifactWritePrefix: string;
  iat: number;
  exp: number;               // min(now + 15m, deadlineAt)，支持心跳续期
}
```

外部 Harness 每次调用 Workbench Tool Gateway 时携带该 Token：Tool Gateway 校验签名、有效期、`jti` 未被吊销、$\text{toolId} \in \text{allowedTools}$ 及参数 Schema；外部 Harness 永远拿不到数据库凭证，也无法绕过 Proposal/Approval 直接修改正式业务状态。

### 4.4 四类协作模式的委派收敛策略

| 协作模式 | 派发方式 | 汇聚规则（Join） | 异常处理 |
|---|---|---|---|
| **Supervisor / Worker** | 同步阻塞单子任务 | 子任务终结后回注 `DelegationResult` | 失败后由 Supervisor 决定重试、切换策略或转告用户 |
| **Executor / Reviewer** | 串行两阶段 | Reviewer 输出 `accept / revise / reject / needs_user_input` | `revise` 最多循环 2 轮，超限强制转 `needs_user_input` 防死循环 |
| **Parallel Research** | 批量并行扇出 | 按 `joinPolicy`：`wait_all` / `wait_quorum(m/n)` / `best_effort_by_deadline` | 超时后自动取消长尾分支，基于已完成分支进入汇总节点 |
| **Workflow 节点托管** | Workflow 驱动单/多子 Run | 产出的结构化结果回传 `workflow_node_runs` | 节点重试复用 `idempotencyKey` 防止重复生成 Proposal |

---

## 5. 核心接口与持久化设计

### 5.1 Orchestrator 核心服务接口（Control Plane API）

```ts
export interface AgentOrchestratorService {
  /** 启动顶层 Run（由 Conversation 或 Workflow Engine 调用） */
  startRun(cmd: StartRunCommand): Promise<RunHandle>;

  /** 在运行中发起单次或批量委派（由 Built-in Runtime 工具或外部 Tool Gateway 回调触发） */
  delegate(cmd: DelegateCommand): Promise<DelegationAccepted>;

  /** 接收用户补充输入或转向指令（Steer） */
  steerRun(runId: string, input: { message: string; actorId: string }): Promise<void>;

  /** 接收 Approval Service 的审批结果回调，恢复挂起的 Run */
  onApprovalDecided(event: ApprovalDecidedEvent): Promise<void>;

  /** 取消 Run 并触发级联收敛 */
  cancelRun(runId: string, reason: string, actorId: string): Promise<void>;

  /** 主动触发断连 Run 的状态对账与恢复 */
  reconcileRun(runId: string): Promise<ReconcileOutcome>;

  /** 查询 Run 树状状态（含子 Run、预算消耗、产物与 Proposal） */
  getRunTree(runId: string): Promise<RunTreeView>;

  /** 按游标订阅持久化事件流（供 Fastify SSE 端点使用） */
  streamEvents(runId: string, cursor?: number): AsyncIterable<RunEvent>;
}
```

### 5.2 关键内部协作接口

1. **ExecutionAdapter（明确游标与幂等语义）**：
   - `start(input: ExecutionInput)`：要求携带 `runId` 作为幂等键；若同一 `runId` 重复调用，适配器应返回既有 `ExecutionHandle` 而非创建重复进程。
   - `getEvents(handle, cursor?)`：外部游标映射并单调持久化到 `executor_handles.last_external_cursor`，避免断线重连重复投递。
2. **RunSnapshotBuilder**：
   - 在 Run 创建瞬间，将 `AgentDefinition(version)`、解析后的 `SystemPrompt(hash)`、引用的 `Skill(version)`、`ModelPolicy`、`ToolAllowlist` 与 `ContextManifest` 序列化为不可变 JSON 写入 `agent_run_snapshots`，确保后续配置热更新不影响运行中任务且历史 Run 100% 可复现。
3. **OutputValidator & ProposalBridge**：
   - 对照 `snapshot.outputSchema` 使用 AJV/Zod 做强校验；若校验失败，在未超步数预算时回注结构化错误给执行器自修复（最多 2 次）。
   - 将输出中的 `proposedChanges` 交给 `ProposalService` 计算 `payloadHash`、绑定 `baseVersion` 与风险等级（R1/R2/R3）。

### 5.3 HTTP / SSE 边界映射（Fastify）

由 Fastify 路由层薄封装到 `AgentOrchestratorService`：

- `POST /api/conversations/:id/messages` → 创建或唤醒会话主 Run，返回 `runId`。
- `POST /api/workflows/:id/runs` → 由 Workflow Engine 创建 WorkflowRun 并按节点调用 `orchestrator.startRun()`。
- `GET /api/runs/:runId` → 调用 `getRunTree(runId)`。
- `GET /api/runs/:runId/events?cursor=<seq>` → 读取 `run_events` 历史回放 + 订阅实时增量，通过 SSE 推送（SSE 仅为传输层，断线重连凭 `cursor` 无损续传）。
- `POST /api/runs/:runId/steer` / `POST /api/runs/:runId/cancel` → 分别映射 `steerRun` / `cancelRun`。
- `POST /api/proposals/:id/approve` / `reject` → 由 Approval Service 落库后发布内部事件触发 `orchestrator.onApprovalDecided()`（审批接口仅接受决策与备注，禁止客户端篡改参数）。

### 5.4 核心数据表设计要点（SQLite WAL + Drizzle）

聚焦 Orchestrator 依赖的 6 张核心表及其关键约束：

| 表名 | 核心字段 | 索引与并发约束 |
|---|---|---|
| `agent_runs` | `id`, `owner_id`, `root_run_id`, `parent_run_id`, `workflow_run_id`, `snapshot_id`, `status`, `executor_sync_state`, `executor_id`, `priority`, `depth`, `budget_limit_json`, `budget_reserved_json`, `budget_used_json`, `deadline_at`, `version`, `idempotency_key`, `trace_id` | `UNIQUE(owner_id, idempotency_key)`；索引 `(status, priority, created_at)` 支撑快速调度；`version` 用于乐观锁 CAS |
| `agent_run_snapshots` | `id`, `run_id`, `agent_id`, `agent_version`, `prompt_hash`, `skills_json`, `tools_json`, `model_policy_json`, `output_schema_json`, `context_manifest_json` | 只追加不可修改（Append-only），保障可复现性 |
| `delegations` | `id`, `parent_run_id`, `child_run_id`, `idempotency_key`, `mode`, `status`, `request_json`, `result_json`, `reserved_budget_json`, `settled_budget_json`, `join_group_id` | `UNIQUE(parent_run_id, idempotency_key)`；索引 `(parent_run_id, status)` 快速判断汇聚完成 |
| `executor_handles` | `id`, `run_id`, `executor_id`, `external_ref_id`, `last_external_cursor`, `last_heartbeat_at`, `status` | `UNIQUE(run_id, executor_id)`；索引 `(status, last_heartbeat_at)` 供 Reconciler 扫描超时 |
| `run_events` | `seq` (AUTOINCREMENT), `event_id`, `run_id`, `root_run_id`, `type`, `payload_json`, `created_at` | 索引 `(run_id, seq)` 与 `(root_run_id, seq)`，保证 SSE 游标严格单调递增 |
| `capability_tokens` | `jti`, `run_id`, `executor_id`, `scopes_json`, `expires_at`, `revoked_at` | 主键 `jti`；索引 `(run_id, revoked_at)` 支撑级联取消一键吊销 |

---

## 6. 核心时序图（Sequence Diagrams）

### 6.1 混合路由执行 + Proposal 审批闭环

```mermaid
sequenceDiagram
    autonumber
    participant U as User / Workflow
    participant O as Agent Orchestrator
    participant R as Execution Router
    participant A as ExecutionAdapter<br/>(Built-in / External)
    participant G as Tool Gateway
    participant P as Proposal & Approval
    participant D as Domain Command Gateway

    U->>O: startRun(intent / workflowNode)
    O->>O: 冻结 AgentRunSnapshot & 写 agent_runs(queued)
    O->>R: selectExecutor(run, capabilities)
    R-->>O: selectedExecutor (Built-in 或 External)
    O->>O: CAS(queued -> preparing) & 签发 CapabilityToken
    O->>A: start(ExecutionInput + Token + ContextManifest)
    A-->>O: ExecutionHandle
    O->>O: 写 executor_handles & 状态置为 running

    loop 流式事件消费
        A-->>O: ExecutionEvent (progress / tool.requested)
        O->>O: 持久化 run_events & 推送 SSE
        A->>G: invokeTool(toolId, args, CapabilityToken)
        G->>G: 校验 Token/白名单/Schema/风险等级
        alt R0 只读工具
            G-->>A: 返回查询数据
        else R2/R3 写入类工具
            G->>P: createProposal(payload, payloadHash, baseVersion)
            P-->>G: Proposal(pending_approval)
            G-->>A: 返回 pending_approval 占位回执
            P-->>O: Event(approval.required)
            O->>O: 落盘 Checkpoint & 状态置为 waiting_for_approval
            O-->>U: SSE(approval.required, proposalId)
        end
    end

    U->>P: POST /api/proposals/:id/approve
    P->>D: executeDomainCommand(校验 hash/version/幂等键)
    D-->>P: DomainEvent + ExecutionRecord
    P-->>O: onApprovalDecided(approved, executionRecord)
    O->>O: 状态 waiting_for_approval -> running
    O->>A: resume(handle, approvalResult)
    A-->>O: ExecutionResult (artifacts + structuredOutput)
    O->>O: OutputValidator 校验 & 吊销 Token & 状态 -> succeeded
    O-->>U: SSE(run.completed)
```

### 6.2 Supervisor 并行委派 + Reviewer 独立复核

```mermaid
sequenceDiagram
    autonumber
    participant Sup as Supervisor Run
    participant O as Agent Orchestrator
    participant B as Budget Enforcer
    participant W1 as Child Run: Research
    participant W2 as Child Run: Planner
    participant Rev as Child Run: Reviewer

    Sup->>O: delegate(parallel_branch: [Research, Planner])
    O->>O: 校验 depth/fanout & 权限单调递减
    O->>B: reserve(parentRunId, [budget1, budget2])
    B-->>O: 预扣成功
    O->>O: Supervisor 置为 waiting_for_child & 落盘 Checkpoint

    par 并行调度子 Run
        O->>W1: startRun(子 Snapshot + 裁剪 MemoryScope)
        W1-->>O: DelegationResult(evidence, usage1)
        O->>B: settle(W1, usage1) 返还余量
    and
        O->>W2: startRun(子 Snapshot + 裁剪 MemoryScope)
        W2-->>O: DelegationResult(planProposal, usage2)
        O->>B: settle(W2, usage2) 返还余量
    end

    O->>O: Join 满足(wait_all) -> 唤醒 Supervisor(running)
    Sup->>O: delegate(mode: "reviewer", target: planProposal)
    Note over O,Rev: 强制上下文隔离：<br/>仅注入目标、验收标准、证据与计划，<br/>剥离 Planner 的推理与自评文本
    O->>Rev: startRun(Reviewer Snapshot)
    Rev-->>O: DelegationResult(verdict: "revise", findings)
    O->>Sup: 回注 Review Report (若 revise<=2 次则修订，否则转用户确认)
```

### 6.3 外部 Harness 断连、对账（Reconciliation）与恢复

```mermaid
sequenceDiagram
    autonumber
    participant O as Agent Orchestrator
    participant Rec as Reconciler Worker
    participant A as External Harness Adapter
    participant DB as SQLite (Control Plane)

    Note over O,A: 事件流中断或心跳超时 (>30s)
    O->>DB: 事务更新: status=recovering, executorSyncState=executor_lost
    O->>Rec: 投递 reconcileJob(runId, handle, lastCursor)

    loop 指数退避重试 (2s / 5s / 15s / 30s)
        Rec->>DB: executorSyncState = reconciling
        Rec->>A: getStatus(handle)
        alt 外部仍运行
            A-->>Rec: status = running
            Rec->>A: getEvents(handle, lastCursor)
            A-->>Rec: 增量事件补齐
            Rec->>DB: status=running, executorSyncState=attached, 写 run.recovered
            Note over Rec: 重新挂载事件流消费
        else 外部已终结
            A-->>Rec: status = completed
            Rec->>A: collectResult(handle)
            A-->>Rec: ExecutionResult + Artifacts
            Rec->>DB: 校验输出 -> status=succeeded / failed
        else 外部实例彻底丢失
            A-->>Rec: 404 / handle_not_found
            Rec->>Rec: 检查能力声明(resumable)与已调工具幂等性
            alt 支持 resumable 且有 Checkpoint
                Rec->>A: resume(handle, checkpoint)
                Rec->>DB: status=running, 写 run.recovered
            else 存在非幂等外部调用
                Rec->>DB: status=failed (RECONCILE_NEEDS_MANUAL_INTERVENTION)
                Note over Rec: 禁止盲目重跑，等待用户核验
            end
        end
    end
```

### 6.4 父 Run 取消的级联收敛

```mermaid
sequenceDiagram
    autonumber
    participant U as User
    participant O as Agent Orchestrator
    participant DB as SQLite (Control Plane)
    participant T as Capability Token Store
    participant P as Proposal Service
    participant C as Child Runs
    participant A as External Adapter

    U->>O: POST /api/runs/:rootRunId/cancel
    O->>DB: 事务: rootRun -> cancelled, 查出所有未终结后代 Runs
    par 瞬时安全收口（防取消后产生新副作用）
        O->>T: revokeByRootRunId(rootRunId)
        Note over T: Tool Gateway 立即拒绝后续调用
    and
        O->>P: markPendingProposalsStale(rootRunId)
        Note over P: 失效未决审批，防止误点生效
    end

    loop 对每个未终结 Child Run
        O->>C: transition(childRunId, CANCEL)
        opt 绑定外部 Harness
            O->>A: cancel(childHandle)
            alt 外部取消超时/失败
                O->>DB: 写入 orphan_cleanup_queue 异步重试
            else 取消确认
                A-->>O: cancelled
            end
        end
    end

    O->>DB: 归还所有预留预算 & 写 run.cancelled 事件
    O-->>U: 200 OK (含级联收敛摘要)
```

---

## 7. 关键工程落地要点与演进顺序

### 7.1 SQLite WAL 单体下的可靠性设计

- **短事务原则**：绝不在数据库事务内等待网络 IO（LLM 推理、`adapter.start()`、外部 HTTP 调用）。标准写法为 **“事务内 CAS 改状态（`queued → preparing`）→ 事务外调 Adapter → 事务内写 Handle 与事件（`preparing → running`）”**。
- **单写锁与顺序游标**：开启 `PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;`，利用 `run_events.seq` 自增主键作为全局有序游标，解决 SSE 断线重放乱序问题。
- **幂等键贯穿全链路**：每次 Workflow 节点重跑、父 Run 恢复重新委派、Tool Gateway 重试写入 Proposal，均携带确定性 `idempotencyKey`（例如 `sha256(parentRunId + stepIndex + toolCallId)`），杜绝重复创建任务或重复发起外部调用。

### 7.2 分阶段实施切分

| 阶段 | Orchestrator 交付范围 | 核心验收标准 |
|---|---|---|
| **Phase 0（骨架协议）** | `RunStateMachine`、`RunSnapshotBuilder`、`ExecutionAdapter` 接口 + `Built-in Adapter` + `Mock External Adapter`、事件日志与 SSE 游标 | 同一 Orchestrator 可驱动 Built-in 与 Mock External 运行，产出一致事件流与可复现 Snapshot |
| **Phase 1（单机核心闭环）** | L1 默认单 Agent+Skill 调度、`Supervisor → Specialist → Reviewer` 基础委派、预算预留/结算、`Proposal/Approval` 挂起与恢复、级联取消 | 支持 `Idea → Goal → Plan → Schedule` 完整流转；取消能收敛子 Run 与未决审批；崩溃重启可基于 Checkpoint 恢复 |
| **Phase 2（混合执行完备化）** | L2 能力探测与加权路由、短期 `CapabilityToken` 签发与吊销、`Reconciler Worker` 断连对账与 `orphan_cleanup_queue`、并行扇出（`Parallel Research`） | 同一逻辑 Agent 无感切换内置与真实外部 Harness；外部进程断连/崩溃后不重复执行非幂等动作且不越权 |