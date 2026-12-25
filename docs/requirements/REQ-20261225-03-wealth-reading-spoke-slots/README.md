# REQ-20261225-03 `wealth-ledger` 与 `reading` 重交互工坊槽位（Phase 4 切片 4.3）

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261225-03 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `packages/shared`、`apps/web`、`apps/server/tests` |
| 提出日期 | 2026-12-25 |
| 来源 | 重构总计划 Phase 4 切片 4.3 |

### 1. 需求背景

`wealth-ledger` 与 `reading` 的后端 API（流水录入、冲正审计、支付宝/微信 CSV 导入、书库概览、FTS5 知识切片索引与检索、候选记忆沉淀）已在 Phase 1 就绪，但前端尚未挂载专属重交互视图。本切片将这两个工坊接入 `SpokeSlotRegistry`，零新增平行接口。

### 2. 场景

- **财富与账单管家（`wealth-ledger`）**：
  - 展示真实收支汇总（总支出、总收入、净结余、有效笔数）与消费分类占比条；
  - 支持自然语言速记（`rawText`）与结构化记账两种模式；
  - 支持上传支付宝/微信 `.csv/.txt` 账单或粘贴 CSV 文本，绑定当前选中工坊任务并自动登记产物与闭环证据；
  - 展示不可篡改流水与冲正审计列表，支持填原因执行反向冲正分录。
- **阅读与知识库工作台（`reading`）**：
  - 展示书库总数、FTS5 切片总数与近期书目列表；
  - 支持按关键词与来源类型（全部 / `book` / `article` / `note`）检索 FTS5 原文定位切片；
  - 每条命中切片可一键沉淀为 `scope: 'reading'` 候选记忆（送入 `06 记忆沉淀` 收件箱）；
  - 支持弹窗入库新书摘/笔记并自动按标题或空行切分 `locator` 切片，绑定当前阅读任务。

### 3. 约束

- 复用现有 `/api/v1/plugins/wealth-ledger/*`、`/api/v1/knowledge/*`、`/api/v1/memories/candidates` 接口。
- 前端严格遵循设计系统守卫：零硬编码十六进制色值、零原生 `<select>` / `type="date"` / `type="time"`、`<input type="file">` 严禁使用 `.loop-input` 或与其相邻。

### 4. 方案

1. **Shared**：导出 `CreateWealthLedgerRecordInput`、`ImportWealthBillsInput`、`IndexKnowledgeSourceInput` TS 类型。
2. **Web API & SSE**：`client.ts` 新增理财与知识库 5 个方法并扩展 `searchKnowledge(q, sourceType?)`；`sse-bridge.ts` 在插件记录/流水线更新事件中追加失效 `['knowledge-overview']`。
3. **Web 槽位**：新增纯函数工具 `spoke-slot-utils.ts`、`WealthLedgerSlot.tsx`、`ReadingSlot.tsx`，在 `SpokeSlotRegistry.ts` 完成全部 4 个内置工坊槽位注册。

### 5. 测试用例

| 用例 | 类型 | 输入/步骤 | 预期结果 | 证据与结果 |
|---|---|---|---|---|
| `wealth-ledger` 导入/速记/冲正闭环 | 自动化（Vitest 隔离库） | 建任务 → 导入支付宝 CSV（绑定 `taskId`）→ 速记 → 冲正 | 解析笔数、产物 Artifact 与验收证据落库；原记录 `reversed: true` 且新增 `ledger_reversal` | 通过（server 46/133） |
| `reading` 索引/检索/沉淀记忆闭环 | 自动化（Vitest 隔离库） | 建任务 → `POST /api/v1/knowledge/sources` → `overview`/`search` → `POST /api/v1/memories/candidates` | FTS5 命中原文定位切片，候选记忆以 `scope: 'reading'`、`inferred` 入库 | 通过（server 46/133） |
| 前端 4 槽位注册 + 账单统计 + 切片工具 | 自动化（Vitest） | `apps/web/tests/spoke-slots.test.ts` | 4 个槽位全部解析非空；冲正净额精确抵消；标题/空行切片准确 | 通过（web 19/69） |
| 全仓门禁 | 自动化 | `npm run verify` | 退出码 `0` | 通过（`[verify] ALL GREEN`） |

### 6. 验收标准

- [x] `WealthLedgerSlot` 与 `ReadingSlot` 挂载到 `SpokeSlotRegistry`，全部 4 个内置工坊槽位就绪。
- [x] 前端守卫与 `ui-controls-consistency.test.ts` 全部通过。
- [x] `npm run verify` 退出码 `0`。

### 7. 实施记录与验证

- **共享契约**：`packages/shared/src/contracts/plugins.ts`、`packages/shared/src/contracts/knowledge.ts`。
- **后端测试**：`apps/server/tests/phase4-wealth-reading-spokes.test.ts`。
- **前端**：`apps/web/src/api/client.ts`、`apps/web/src/api/sse-bridge.ts`、`apps/web/src/pages/spoke/spoke-slot-utils.ts`、`apps/web/src/pages/spoke/WealthLedgerSlot.tsx`、`apps/web/src/pages/spoke/ReadingSlot.tsx`、`apps/web/src/pages/spoke/SpokeSlotRegistry.ts`、`apps/web/tests/spoke-slots.test.ts`。
- **最终门禁**：`npm run verify` 退出码 `0`（`[verify] ALL GREEN`）：guardrails OK，web 19/69，server 46/133，python 36 OK。

### 8. 风险与未决

- 账单分类统计当前在客户端基于最近 200 条记录聚合；后续若历史流水超过万条，可按需在后端提供聚合端点。
