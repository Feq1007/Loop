# Phase 1 数据库表清单与冻结口径（2026-12-19）

> 当前 Drizzle schema：**31 张表**（18 张核心业务表 + 13 张运行/基础设施表）；另有 2 张 FTS5 虚拟表（`memories_fts`、`document_chunks_fts`）与迁移日志表（`__drizzle_migrations`），不计入业务表计数。
> 迁移历史：`0000` 基线（44 表）→ `0001` 删 workflow/growth 7 表 → `0002` 删 approvals → `0003` 加 closure_type/索引 → `0004` 删 delegations → `0005` 删 goal_stages/milestones/plans/plan_versions（数据迁移到 goals.meta_json / proposals）。
> 本清单用于冻结 Phase 1 表集；任何进一步删表都必须在本文件与切片计划中先登记。

## 口径说明

重构总计划提出「从 46 张表瘦身到约 18 张核心表」，同时明确保留 `capability_tokens`、DeepSeek Harness 与 Agent Runtime 控制面。两者口径需要区分：

- **核心业务表目标：约 18 张**（对应任务/目标/排期/计时/探索/会话/记忆/知识/资产/Proposal/Job 等产品主闭环）；
- **运行与基础设施表：13 张**（Agent/Executor 运行、能力令牌、事件/Outbox、幂等缓存、插件记录、推送设备等），为 Phase 0 保留的 DeepSeek Harness / MCP / Outbox 与后续插件能力所必需；
- 因此**采纳口径**为：18 张核心业务表 + 13 张运行/基础设施表 = 31 张总量；总计划字面「~18 张总量」按“~18 张核心表”执行，运行控制面作为 Phase 0/1 已确认的保留能力单列。若要求总量 18，需要另行合并运行控制面，不能通过删运行表破坏已保留能力。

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

## 2. 候选表已移除：4 张（Slice 1.2e 已完成）

| 表 | 迁移去向 | 处理 |
|---|---|---|
| goal_stages | `goals.meta_json.stages` | 阶段 ID、标题、产出、排序、目标日期、创建时间迁入 JSON；`goal_tasks.stage_id` 去 FK 保留文本 |
| milestones | `goals.meta_json.stages[].milestones` | 里程碑 ID、状态、日期迁入 JSON |
| plans | 无独立承载 | 计划元数据并入 proposal 行（`operation=schedule.plan`、`target_id=planId`） |
| plan_versions | `proposals` | 每版为 `proposals` 行（`base_version=versionNo`、`payload_json=proposalJson`）；API 过滤内部计划版本 |

**结果**：核心业务表从 22 → 18，总计从 35 → 31。`/plans/versions` 仍保持原响应契约；`/proposals` 不泄漏内部计划版本。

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

## 4. 已删除表（13 张）

- workflow_definitions / workflow_runs / workflow_node_runs（1.2a）
- growth_dimensions / growth_indicators / growth_evidence / growth_assessments（1.2a）
- approvals（1.2b，统一到 proposals）
- delegations（1.2d）
- goal_stages / milestones / plans / plan_versions（1.2e，见上）

## 5. 表集动作完成情况

1. Slice 1.3 已完成路由/服务收敛与共享契约；
2. Slice 1.2e 已删除 4 张候选表，核心业务表冻结为 18 张；
3. 迁移 `0005_equal_hobgoblin.sql` 已通过 Drizzle Kit 生成并补充数据回填/重建 FK 逻辑；旧数据兼容测试通过。

> 本文件是 Phase 1 表集的现行盘点；原始重构总计划仍是目标来源，若「核心表」计数口径有异议，应先回写本文件与需求台账再改代码。

## 6. Phase 1 收口裁决（2026-12-19）

- Slice 1.2e 已完成：`goal_stages`、`milestones`、`plans`、`plan_versions` 已删除；数据迁入 `goals.meta_json` 与 `proposals`；
- Phase 1 终态为 **31 张 Drizzle 表 = 18 张核心业务表 + 13 张运行/基础设施表**；
- 与总计划「约 18 张核心表」目标一致；总计划字面「~18 张总量」按运行控制面保留口径处理；
- 旧引擎、平行服务与已裁决旧表均已删除。
