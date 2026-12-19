# Phase 1 Exit Gate 报告（2026-12-19）

- 需求：[REQ-20261219-03](<README.md>)
- 基线：Phase 0 已完成并通过二次复核；重构主线 `refactor/v3.5-unified`
- 结论：**Phase 1 硬性 Exit Gate 通过**；表集 1.2e 为记录的后续遗留项（见下）

## 1. 硬性 Exit Gate

| 门控 | 结果 | 自动化证据 |
| --- | --- | --- |
| Vitest 覆盖全主闭环 | 通过 | `apps/server/tests/phase1-main-loop-integration.test.ts`：捕获 → session 临时空间+异步解析 job → 确认立项 → Goal/Task → 排期 → 计时 → 分级闭环证明 → 确定性复盘 → 记忆确认/Scope 检索 → MCP 只读与 R2/R3 审批闸门 |
| `GET` 请求零数据库写入 | 通过 | `apps/server/tests/phase1-idempotency-get.test.ts`：17 个 GET 端点请求前后 SQLite `total_changes()`、domain/outbox 计数不变 |
| API 响应 100% 契合 shared Schema | 通过 | [route-contract-audit.md](<route-contract-audit.md>)：117/117 JSON handler 接入 Schema parse；4 个非 JSON 路由显式排除 |
| `npm run verify` 退出码 0 | 通过 | 最终运行见下方命令结果 |
| 每切片独立提交与回写 | 通过 | 需求 README 实施记录；23 个切片/收口提交按序保留 |

### 最终验证命令与输出摘要

```text
npm run verify
...
[verify] ALL GREEN
verify_exit=0
```

- TS Vitest：**72/72**（24 个测试文件）
- Python unittest：**25/25**
- guardrails：`reqBodyAsAny` 清零；仅保留 `corsReflection` 白名单
- `git status`：clean（提交后）

## 2. 支持性成果

- Drizzle 正式迁移链：`0000` 基线 → `0001` 删 workflow/growth → `0002` 删除 approvals → `0003` closure_type/索引 → `0004` 删除 delegations → `0005` 删候选表并迁移数据；共 **31 张 Drizzle 表**（18 核心 + 13 运行/基础设施）。
- 唯一审批模型：`proposals`；旧 `/api/v1/approvals` 路由已移除，API 只保留 proposals。
- HTTP 幂等：写请求 `Idempotency-Key` 落 `idempotency_cache`；GET 零写入回归。
- 共享契约：`packages/shared/src/contracts/*` 覆盖 Task/Goal/Schedule/Time/Memory/Review/Proposal/Session/ParseJob/Runtime/Orchestrator/Approval/System/MCP/Plugin/Mobile/Dev/Sentinel/Knowledge/Idea/Migration/Vault 等。
- AI 运行时：Python 仅保留统一 `/runtime/*` 与 `content.parse`；TS 确定性复盘/记忆替代旧图；Worker 共享 httpx 池、并发信号量、预算墙钟、Outbox 退避/超时、PDF/DOCX/XLSX 基础解析与临时 wav 清理。
- 日期：`APP_TIMEZONE`（默认 `Asia/Shanghai`）与 shared IANA 日期工具，排期/账本/账单/Sentinel 统一按本地日键生成。
- 文档：`docs/requirements/REQ-20261219-03-phase1-backend-convergence/` 含 23 份切片计划、schema inventory、路线审计与本报告。

## 3. 范围偏差与遗留风险

1. **端点数口径（已裁决）**：保留的 JSON API 路由为 117 个；其中**核心业务端点 50 个**，runtime/控制面/插件 47 个，后续阶段/辅助域 20 个；用户确认按“核心业务约 50、控制面与后续阶段单列”执行，不删除现有功能端点，详见 [route-surface-audit.md](<route-surface-audit.md>)。
2. **Loop 静态前端**：`apps/web` 仍为 Phase 2 前的过渡静态原型；不在此阶段重写，页面写接口在 Phase 2 对齐。
3. **文档解析深度**：PDF/DOCX/XLSX 仅使用标准库做基础文本提取；扫描件、加密文档、复杂 CMap/CID、`.doc/.ppt/.pptx` 仍明确不支持/需后续增强。
4. **手工旧库兼容**：Slice 1.1 已做旧库副本迁移验证；本轮未在真实生产数据上再次执行迁移，真实 `data/` 未被测试触碰。
5. **`overdueCount`**：仅旧 Loop 静态 UI 文案引用；后端无该兼容字段，逾期风险由 Sentinel alerts/主闭环验证覆盖，Phase 2 前端重写时按 shared 契约处理。

## 4. 判定

- 总计划 Phase 1 的**硬性验收门控（全主闭环集成、GET 零写入、API 共享 Schema 100%、verify 全绿）全部通过**；
- 数据库表集已按 Slice 1.2e 收敛为 31 张（18 核心 + 13 运行/基础设施）；旧审批路由已移除；
- 端点口径已由用户裁决：核心业务 50 个（与总计划「约 50」一致）；runtime/控制面/插件与后续阶段共 67 个 JSON 端点单列保留；
- 后续建议：按总计划进入 Phase 2 前端迁移；不再在 Phase 1 夹带其他范围外改动。
