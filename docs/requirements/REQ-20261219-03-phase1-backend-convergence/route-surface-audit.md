# Phase 1 API 端点表面与表集口径审计（2026-12-19）

## 口径决定

用户于 2026-12-19 确认：**核心业务端点约 50 个；runtime/控制面/插件及后续阶段端点单列保留**，不为达到约 50 而删除现有功能。本审计记录该口径下的实际表面。

- 路由注册总数：**121**（api.ts 115 + auth 4 + time-entries 2）
- JSON API：**117**（全部接入 shared Schema，见 [route-contract-audit.md](<route-contract-audit.md>)）
- 非 JSON 路由：**4**（HTML `/`、静态 `/assets/*`、SSE `/api/v1/events/stream`、二进制 `/api/v1/vault/stream`）

## 端点分类

### A. 核心业务接口：50

| 域 | 端点数 |
| --- | ---: |
| auth + health | 5 |
| explore / sessions | 9 |
| goals | 4 |
| tasks（含 capture、依赖写入、闭环证明等） | 11 |
| schedule（propose/commit） | 2 |
| time-entries | 2 |
| review | 2 |
| memories | 5 |
| parse-jobs | 3 |
| proposals | 5 |
| vault/file | 1 |
| dependencies（GET） | 1 |
| **合计** | **50** |

### B. runtime / 控制面 / 插件平台：47

| 域 | 端点数 |
| --- | ---: |
| runtime（registry + runs + overview） | 21 |
| orchestrator | 9 |
| plugins | 8 |
| internal（Worker 回调） | 4 |
| MCP（`/mcp` 与兼容入口） | 4 |
| tool-gateway | 1 |
| **合计** | **47** |

### C. 后续阶段 / 辅助域：20

| 域 | 端点数 |
| --- | ---: |
| mobile | 4 |
| dev-sandbox | 3 |
| knowledge | 3 |
| sentinel | 2 |
| assets | 2 |
| jobs | 2 |
| plans / calendar | 2 |
| ideas | 1 |
| migration | 1 |
| **合计** | **20** |

### D. 非 JSON：4

`/`、`/assets/*`、`/api/v1/events/stream`、`/api/v1/vault/stream`。

## 数据库表集（Slice 1.2e 后）

**31 张 = 18 张核心业务 + 13 张运行/基础设施**

- 核心业务（18）：`tasks`、`task_dependencies`、`acceptance_criteria`、`acceptance_evidence`、`artifacts`、`goals`、`goal_tasks`、`schedule_allocations`、`time_entries`、`explore_topics`、`ai_sessions`、`ai_messages`、`memories`、`assets`、`knowledge_sources`、`document_chunks`、`proposals`、`jobs`。
- 运行/基础设施（13）：`plugin_records`、`domain_events`、`outbox_events`、`idempotency_cache`、`push_devices`、`custom_tools`、`agent_runs`、`agent_run_steps`、`agent_run_snapshots`、`run_events`、`executor_handles`、`capability_tokens`、`execution_records`。
- 另：2 张 FTS5 虚拟表与 `__drizzle_migrations` 不计入业务表数。

## 结论

- 核心业务接口 **50**，与总计划「约 50 端点」的核心口径一致；控制面 47 + 后续阶段 20 另行单列保留。
- 完整 JSON API **117/117** 已接入 shared Schema；表集已从 44（Phase 1 前）收敛到 **31**（18 核心 + 13 基础设施）。
