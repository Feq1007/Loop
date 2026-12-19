# Phase 1 数据库表清单与冻结口径（2026-12-19）

> 当前 Drizzle schema：**35 张表**；另有 2 张 FTS5 虚拟表（`memories_fts`、`document_chunks_fts`）与迁移日志表（`__drizzle_migrations`），不计入业务表计数。
> 迁移历史：`0000` 基线（44 表）→ `0001` 删 workflow/growth 7 表 → `0002` 删 approvals → `0003` 加 closure_type/索引 → `0004` 删 delegations。
> 本清单用于冻结 Phase 1 剩余表集；任何进一步删表都必须在本文件与切片计划中先登记。

## 口径说明

重构总计划提出「从 46 张表瘦身到约 18 张核心表」，同时明确保留 `capability_tokens`、DeepSeek Harness 与 Agent Runtime 控制面。两者口径需要区分：

- **核心业务表目标：约 18 张**（对应任务/目标/排期/计时/探索/会话/记忆/知识/资产/Proposal/Job 等产品主闭环）；
- **运行与基础设施表：13 张**（Agent/Executor 运行、能力令牌、事件/Outbox、幂等缓存、插件记录、推送设备等），为 Phase 0 保留的 DeepSeek Harness / MCP / Outbox 与后续插件能力所必需；
- 因此**建议口径**为：18 张核心业务表 + 13 张运行/基础设施表 = 31 张总量；该口径与总计划字面上的「~18 张总量」存在差异，**待确认**。若要求总量 18，需要单独立项合并运行控制面，不能通过删运行表破坏已保留能力。

## 1. 核心业务表：保留 18 张

| 表 | 归属 | 说明 |
|---|---|---|
| tasks | Task | 任务主实体（含 closure_type/closure_status） |
| task_dependencies | Task | 任务依赖 |
| acceptance_criteria | Task | 分级验收标准 |
| acceptance_evidence | Task | 闭环证据 |
| artifacts | Task | 产物登记 |
| goals | Goal | 长期目标 |
| goal_tasks | Goal | 目标↔任务关联 |
| schedule_allocations | Schedule | 唯一日历时间块 |
| time_entries | TimeEntry | 计时/工时事实 |
| explore_topics | Explore | 探索/设计课题空间 |
| ai_sessions | Explore | 会话主记录 |
| ai_messages | Explore | 会话消息 |
| memories | Memory | Memory + FTS |
| assets | Asset | 素材/附件事实 |
| knowledge_sources | Knowledge | 知识来源 |
| document_chunks | Knowledge | 知识分块 + FTS |
| proposals | Governance | 唯一审批/提案表（含 approval.request） |
| jobs | Runtime | 异步任务队列记录 |

## 2. 核心业务候选移除：4 张（需先重构调用方，待 Slice 1.2e 裁决）

| 表 | 当前调用 | 候选原因 |
|---|---|---|
| goal_stages | goal-service / loop-workbench | 阶段模型可由 goals + goal_tasks 表达，待评估 |
| milestones | goal-service / loop-workbench | 里程碑可由任务/目标日期表达，待评估 |
| plans | scheduler-service / loop-workbench | 排期版本旁路，待评估是否并入 schedule_allocations/Proposal |
| plan_versions | scheduler-service / loop-workbench | 同上 |

**本切片不擅自删除这 4 张**：它们当前仍被服务与测试引用，必须先完成服务重构与逐项测试。下一阶段目标是把核心业务表从 22 → 18。

## 3. 运行与基础设施表：保留 13 张

| 表 | 领域 | 保留原因 |
|---|---|---|
| plugin_records | Plugin | 工坊插件状态与兼容存储；Phase 4 再评估强类型化 |
| domain_events | Event/Outbox | 领域事件审计与 Outbox 源 |
| outbox_events | Event/Outbox | 异步投递/Worker 恢复 |
| idempotency_cache | API | 写请求幂等 |
| push_devices | Mobile | Phase 5 推送设备注册 |
| custom_tools | Tool Registry | 自定义工具注册（shell_template 已禁用） |
| agent_runs | Agent OS | 统一运行实例 |
| agent_run_steps | Agent OS | 运行步骤轨迹 |
| agent_run_snapshots | Agent OS | 快照/模型与工具策略 |
| run_events | Agent OS | 运行事件流 |
| executor_handles | Agent OS | 外部/内置执行器句柄 |
| capability_tokens | Security | DeepSeek Harness / MCP 能力令牌 |
| execution_records | Governance | Proposal 执行审计 |

## 4. 已删除表（9 张）

- workflow_definitions / workflow_runs / workflow_node_runs（1.2a）
- growth_dimensions / growth_indicators / growth_evidence / growth_assessments（1.2a）
- approvals（1.2b，统一到 proposals）
- delegations（1.2d）

## 5. 本切片之后的表集动作

1. 先进入 Slice 1.3 的路由/服务收敛，确认 goal_stages/milestones/plans/plan_versions 的真实调用；
2. 在单独的 1.2e 迁移中删除所述候选表，并把核心业务表冻结为 18 张；
3. 运行 `npm --prefix apps/server run db:generate` 生成新迁移前，先更新本文件与需求 README。

> 本文件是 Phase 1 表集的现行盘点与建议口径；原始重构总计划仍是目标来源，若「核心表」计数口径有异议，应先回写本文件与需求台账再改代码。

## 6. Phase 1 收口裁决（2026-12-19）

- Slice 1.2e 未在 Phase 1 末尾执行：`goal_stages`、`milestones`、`plans`、`plan_versions` 已被 Goal/Schedule API 契约、幂等与主闭环测试依赖，强行删除会破坏已验证能力；
- Phase 1 终态为 **35 张 Drizzle 表 = 22 张核心业务表（含上述 4 张候选）+ 13 张运行/基础设施表**；
- 与总计划「约 18 张核心表」的目标存在已记录偏差；后续若执行 1.2e，需单独立项并同步共享契约、迁移、服务与测试，不在本阶段强行处理；
- 旧引擎、平行服务与已裁决旧表（workflow/growth/approvals/delegations）均已删除，不在遗留范围内。
