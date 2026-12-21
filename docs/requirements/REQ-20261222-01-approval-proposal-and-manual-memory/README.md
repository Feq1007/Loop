# REQ-20261222-01 副驾驶 `approval.request` 执行修复与手动录入记忆

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261222-01 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `packages/shared`、`apps/server`（提案执行网关、记忆服务）、`apps/web`（副驾驶、记忆沉淀页） |
| 提出日期 | 2026-12-22 |
| 来源 | 用户实测反馈 #1 与 #6 |

### 1. 需求背景

1. 用户在 AI 副驾驶中点击批准 AI 提议的审批卡片时，后端返回 `UNSUPPORTED_PROPOSAL_OPERATION: approval.request` 导致流程阻断。
2. 「06 记忆沉淀」页面仅支持确认/纠正/删除 AI 提议的记忆候选，缺少手动直接录入长期记忆的入口。

### 2. 场景

- **典型场景**：
  - 副驾驶展示 `approval.request` 类型审批卡片（含只读权限申请、`schedule.lock` 排期锁定审批），显示友好标题，点击「批准执行」可成功执行并更新相关排期/状态；拒绝时同步广播 `approval.rejected`。
  - 在「06 记忆沉淀」点击「+ 录入记忆」，选择类型（语义/程序/工作/情景）与适用范围后保存，直接入库为 `user_confirmed` 并可被立即检索。
- **边界场景**：
  - 同一内容重复手动录入时自动去重或将既有 `inferred` 候选直接晋升为 `user_confirmed`。
  - `confirmationStatus = 'system_pref'` 内部系统偏好记录被严格排除在用户记忆列表与搜索之外（为 Slice C 个人可支配时间设置做隔离）。

### 3. 约束

- 严禁绕过 `packages/shared` 契约；不修改 `data/workbench.db` 与 `vault_sandbox/`。
- `schedule.lock` 审批读取 `paramsSnapshot.planVersionId`（兼容顶层 `planVersionId`），复用 `commitPlanVersion` 提交排期。

### 4. 方案

1. **共享契约**：`packages/shared/src/contracts/memory.ts` 新增 `CreateManualMemoryInputSchema`。
2. **后端**：
   - `apps/server/src/ai-control/proposals/proposal-service.ts`：补充 `approval.request` 执行分支（处理 `schedule.lock` 与通用权限审批），同步广播 `approval.approved` / `approval.rejected`。
   - `apps/server/src/domain/memory-service.ts` & `apps/server/src/routes/review-memory.ts`：排除 `system_pref`，新增 `createManualMemory` 与 `POST /api/v1/memories`。
3. **前端**：
   - `apps/web/src/app/CopilotChat.tsx`：审批卡片展示友好标题（`payload.title` 或中文操作标签）。
   - `apps/web/src/api/client.ts` & `apps/web/src/pages/MemoryPage.tsx`：新增 `createMemory`、`+ 录入记忆` 按钮与录入弹窗。

### 5. 测试用例

| 用例 | 类型 | 输入/步骤 | 预期结果 | 证据与结果 |
|---|---|---|---|---|
| `approval.request`（只读权限 & `schedule.lock`）批准执行 | 自动化（Vitest 隔离库） | `apps/server/tests/phase3-approval-and-manual-memory.test.ts` | 返回 200、`status === 'executed'`、`schedule.lock` 落盘 `allocatedCount === 1` | `npm run verify` 通过（`ALL GREEN`） |
| 手动录入记忆与即时检索 | 自动化（Vitest 隔离库） | 同文件第 2 用例 | `POST /api/v1/memories` 返回 `user_confirmed` / `manual` / `confidence: 1`，关键词立即可查 | `npm run verify` 通过（`ALL GREEN`） |

### 6. 验收标准

- [x] 副驾驶点击批准 `approval.request` 不再报错 `UNSUPPORTED_PROPOSAL_OPERATION`。
- [x] `schedule.lock` 审批通过后正确提交并锁定排期。
- [x] 记忆沉淀页支持手动录入长期记忆并立即生效。
- [x] `npm run verify` 退出码 `0`（`ALL GREEN`）。

### 7. 实施记录与验证

- **改动文件**：`packages/shared/src/contracts/memory.ts`、`apps/server/src/ai-control/proposals/proposal-service.ts`、`apps/server/src/domain/memory-service.ts`、`apps/server/src/routes/review-memory.ts`、`apps/server/tests/phase3-approval-and-manual-memory.test.ts`、`apps/web/src/api/client.ts`、`apps/web/src/app/CopilotChat.tsx`、`apps/web/src/pages/MemoryPage.tsx`。
- **修复过程**：首轮验证发现 `approval-service.ts` 的 `createPendingApproval` 将 `planVersionId` 存在 `payload.paramsSnapshot` 中，已同步兼容读取 `p.planVersionId ?? p.paramsSnapshot?.planVersionId` 后一次性通过。
- **最终门禁**：`npm run verify` 退出码 `0`（`ALL GREEN`）：guardrails OK，web 17/63，server 41/120，python 36 OK。

### 8. 风险与未决

- 外部目录只读权限审批（`fs.read_external`）当前仅完成决策落盘与事件广播，未自动放宽 Vault 路径穿越沙箱，具体外部读取仍需显式白名单策略。
