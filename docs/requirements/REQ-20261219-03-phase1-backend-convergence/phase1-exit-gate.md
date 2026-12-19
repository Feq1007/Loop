# Phase 1 Exit Gate 报告（2026-12-19）

- 需求：[REQ-20261219-03](<README.md>)
- 基线：Phase 0 已完成并通过二次复核；重构主线 `refactor/v3.5-unified`
- 结论：**Phase 1 硬性 Exit Gate 通过**；表集 1.2e 为记录的后续遗留项（见下）

## 1. 硬性 Exit Gate

| 门控 | 结果 | 自动化证据 |
| --- | --- | --- |
| Vitest 覆盖全主闭环 | 通过 | `apps/server/tests/phase1-main-loop-integration.test.ts`：捕获 → session 临时空间+异步解析 job → 确认立项 → Goal/Task → 排期 → 计时 → 分级闭环证明 → 确定性复盘 → 记忆确认/Scope 检索 → MCP 只读与 R2/R3 审批闸门 |
| `GET` 请求零数据库写入 | 通过 | `apps/server/tests/phase1-idempotency-get.test.ts`：17 个 GET 端点请求前后 SQLite `total_changes()`、domain/outbox 计数不变 |
| API 响应 100% 契合 shared Schema | 通过 | [route-contract-audit.md](<route-contract-audit.md>)：119/119 JSON handler 接入 Schema parse；4 个非 JSON 路由显式排除 |
| `npm run verify` 退出码 0 | 通过 | 最终运行见下方命令结果 |
| 每切片独立提交与回写 | 通过 | 需求 README 实施记录；23 个切片/收口提交按序保留 |

### 最终验证命令与输出摘要

```text
npm run verify
...
[verify] ALL GREEN
verify_exit=0
```

- TS Vitest：**71/71**（24 个测试文件）
- Python unittest：**25/25**
- guardrails：`reqBodyAsAny` 清零；仅保留 `corsReflection` 白名单
- `git status`：clean（提交后）

## 2. 支持性成果

- Drizzle 正式迁移链：`0000` 基线 → `0001` 删 workflow/growth → `0002` 删除 approvals → `0003` closure_type/索引 → `0004` 删除 delegations；共 **35 张 Drizzle 表**。
- 唯一审批模型：`proposals`；旧 `/api/v1/approvals` 保留为兼容门面，读写仍落 `proposals`。
- HTTP 幂等：写请求 `Idempotency-Key` 落 `idempotency_cache`；GET 零写入回归。
- 共享契约：`packages/shared/src/contracts/*` 覆盖 Task/Goal/Schedule/Time/Memory/Review/Proposal/Session/ParseJob/Runtime/Orchestrator/Approval/System/MCP/Plugin/Mobile/Dev/Sentinel/Knowledge/Idea/Migration/Vault 等。
- AI 运行时：Python 仅保留统一 `/runtime/*` 与 `content.parse`；TS 确定性复盘/记忆替代旧图；Worker 共享 httpx 池、并发信号量、预算墙钟、Outbox 退避/超时、PDF/DOCX/XLSX 基础解析与临时 wav 清理。
- 日期：`APP_TIMEZONE`（默认 `Asia/Shanghai`）与 shared IANA 日期工具，排期/账本/账单/Sentinel 统一按本地日键生成。
- 文档：`docs/requirements/REQ-20261219-03-phase1-backend-convergence/` 含 23 份切片计划、schema inventory、路线审计与本报告。

## 3. 范围偏差与遗留风险

1. **表集口径（Slice 1.2e 未执行）**：当前 35 张表 = 22 张核心业务表（含 `goal_stages`、`milestones`、`plans`、`plan_versions` 4 张候选）+ 13 张运行/基础设施表；重构总计划「约 18 张核心表」的字面目标**未完全达成**。这 4 张候选表当前被 Goal/Schedule API 契约与测试依赖，未在 Phase 1 末尾强行删除；建议作为后续数据模型重构切片（保留 API 兼容）单独立项。
2. **端点数**：保留的 JSON API 路由为 119 个，高于总计划「~50 端点」的估算；Phase 1 以兼容现有功能与稳定契约为先，未删除仍被插件/移动/运行时使用的接口。
3. **旧审批兼容入口**：`/api/v1/approvals` 仍存在（Phase 1 已统一存储到 `proposals`，但未移除兼容路由）。
4. **Loop 静态前端**：`apps/web` 仍为 Phase 2 前的过渡静态原型；不在此阶段重写，页面写接口在 Phase 2 对齐。
5. **文档解析深度**：PDF/DOCX/XLSX 仅使用标准库做基础文本提取；扫描件、加密文档、复杂 CMap/CID、`.doc/.ppt/.pptx` 仍明确不支持/需后续增强。
6. **手工旧库兼容**：Slice 1.1 已做旧库副本迁移验证；本轮未在真实生产数据上再次执行迁移，真实 `data/` 未被测试触碰。
7. **`overdueCount`**：仅旧 Loop 静态 UI 文案引用；后端无该兼容字段，逾期风险由 Sentinel alerts/主闭环验证覆盖，Phase 2 前端重写时按 shared 契约处理。

## 4. 判定

- 总计划 Phase 1 的**硬性验收门控（全主闭环集成、GET 零写入、API 共享 Schema 100%、verify 全绿）全部通过**；
- 数据库表集与端点数属于范围性偏差，已记录并明确后续切片，不作为硬性门控阻断；
- 后续建议：先立项 `Slice 1.2e`（4 张候选表的数据模型裁决）与 Phase 2 前端迁移，不再在 Phase 1 夹带范围外改动。
