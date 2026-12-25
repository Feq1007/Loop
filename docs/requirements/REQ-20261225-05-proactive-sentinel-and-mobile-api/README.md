# REQ-20261225-05 Phase 5 切片 5.1：主动哨兵升级、克制提案与移动端聚合同步

### 0. 元信息
| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261225-05 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `packages/shared`, `apps/server` (`sentinel-service`, `push-service`, `mobile-service`, tests) |
| 提出日期 | 2026-12-25 |
| 来源 | Phase 5 既定重构计划（主动 AI 哨兵调优 + 移动端 API 对齐） |

### 1. 需求背景
现有主动哨兵仅覆盖 4 类风险规则（`DEADLINE_AT_RISK`、`CHRONIC_RESCHEDULE`、`DEPENDENCY_BLOCKED`、`APPROVAL_STALE`），静默时段硬编码 UTC+8，且只能广播预警而不会主动生成可一键审批的排期/拆分提案。同时，`push-service.ts` 在测试环境下缺少可注入传输钩子存在误发外部请求风险；`GET /api/v1/mobile/home` 尚未聚合统一 `proposals` 队列与哨兵预警，`POST /api/v1/mobile/attachments` 也不支持直接触发 `content.parse` 解析任务。

### 2. 场景
- **典型场景 1（日程冲突）**：未来 7 天内两条 `schedule_allocations` 时间区间重叠 → 产出 `SCHEDULE_CONFLICT`（`critical`）预警，按有序 ID 对日去重，并克制生成重排 `approval.request` 提案。
- **典型场景 2（临期未排期）**：距截止 0～72 小时内、未排期（无 `plannedStartAt` 且无未来 `schedule_allocations`）的非灵感活跃任务 → 产出 `DUE_SOON_UNSCHEDULED`（`warning`）预警，并基于 `proposeDeterministicSchedule` 生成 `capability: 'schedule.lock'` 的待审批提案；用户审批后直接落盘锁定时间块。
- **典型场景 3（频繁改期拆分）**：`rescheduleCount >= 3` 任务 → 生成 `operation: 'task.create'` 提案，建议拆分 30 分钟最小验证子任务。
- **典型场景 4（移动端首屏聚合与附件解析）**：`GET /api/v1/mobile/home` 一次返回 `pendingProposals`、`sentinelAlerts` 及插件 SDUI 卡片（含 `wechat-writer`）；`POST /api/v1/mobile/attachments` 携带 `triggerParse: true` 时创建真实 `content.parse` 解析任务并返回 `parseJobId`。
- **边界与失败场景**：
  - 单次扫频克制上限 `MAX_PROPOSALS_PER_SWEEP = 3`，同日重复扫频（即使 `force: true`）通过 `sentinel_prop::${dedupeKey}` 幂等去重，不刷屏。
  - 若 `proposeDeterministicSchedule` 无法排入空档或抛出异常，降级生成 `sentinel.reschedule_advice` 建议卡，不阻断扫频。
  - 测试环境（`NODE_ENV === 'test'`）未注入 mock transport 时跳过真实 Expo/Bark 外部 `fetch`。

### 3. 约束
- 严禁绕过 `packages/shared` 私自新增响应字段或规则枚举。
- 不修改 `scripts/guardrails.mjs` 白名单。
- 哨兵生成的提案一律停留在 `pending_approval`，绝不未经用户确认直接改写正式日程或创建任务。
- 测试全程使用隔离临时 SQLite/Vault，禁止向真实 Expo/Bark 发请求。

### 4. 方案
1. **共享契约**：
   - `packages/shared/src/contracts/sentinel.ts`：新增规则枚举 `SCHEDULE_CONFLICT`、`DUE_SOON_UNSCHEDULED`；`SentinelSweepInputSchema` 新增 `generateProposals?: boolean`；`SentinelSweepResultSchema` 新增 `createdProposalsCount?: number`、`createdProposalIds?: string[]`。
   - `packages/shared/src/contracts/mobile.ts`：`MobileHomePayloadSchema` 新增 `pendingProposals?: Proposal[]`、`sentinelAlerts?: SentinelAlert[]`；`UploadMobileAttachmentInputSchema` 新增 `triggerParse?: boolean`；响应新增 `parseJobId?: string | null`。
2. **推送隔离钩子**（`apps/server/src/domain/push-service.ts`）：导出 `setPushTransportForTest(fn)`，测试环境默认屏蔽真实外部 `fetch`。
3. **哨兵升级**（`apps/server/src/domain/sentinel-service.ts`）：
   - `isQuietHoursInAppTimeZone()` 替换硬编码 `isQuietHoursUtc8()`，读取 `config.appTimezone`。
   - 新增规则 5 `SCHEDULE_CONFLICT` 与规则 6 `DUE_SOON_UNSCHEDULED`。
   - `runSentinelSweep` 支持 `generateProposals`（默认开启），按严重度优先挑选最多 3 条、每任务每轮最多 1 条生成克制提案；有新提案或 `APPROVAL_STALE` 时推送 `deepLink: 'workplatform://approvals'`，否则 `'workplatform://today'`。
4. **移动端聚合与解析触发**（`apps/server/src/domain/mobile-service.ts`）：
   - `getMobileHomePayload()` 返回 `pendingProposals`（`limit: 30`）与 `sentinelAlerts`（前 10 条）。
   - `uploadMobileAttachment()` 在 `triggerParse: true` 且存在关联任务/新建灵感时调用 `createParseJobsFromRequest` 并返回 `parseJobId`。

### 5. 测试用例
自动化测试文件：`apps/server/tests/phase5-sentinel-and-mobile-api.test.ts`（隔离临时 DB/Vault + mock push transport）：
1. 覆盖全部 6 条规则（`DEADLINE_AT_RISK`、`CHRONIC_RESCHEDULE`、`DEPENDENCY_BLOCKED`、`APPROVAL_STALE`、`SCHEDULE_CONFLICT`、`DUE_SOON_UNSCHEDULED`）检测与字段契约校验。
2. 验证克制上限：构造超过 3 条风险任务，单次扫频 `createdProposalsCount <= 3`。
3. 验证同日幂等：再次触发扫频（含 `force: true`），`createdProposalsCount === 0`，不重复建提案。
4. 验证 mock push 收到 `deepLink === 'workplatform://approvals'` 且 `data.proposalIds` 非空。
5. 验证审批哨兵生成的 `schedule.lock` 提案后，正式写入锁定态 `schedule_allocations`。
6. 验证 `GET /api/v1/mobile/home` 返回 `pendingProposals`、`sentinelAlerts` 及包含 `wechat-writer` 的 `pluginCards`。
7. 验证 `POST /api/v1/mobile/attachments` 传入 `triggerParse: true` + `createIdeaTitle` 返回真实 `parseJobId` 且 `jobs` 表落库 `content.parse` 任务。

### 6. 验收标准
- [x] `packages/shared` 契约已更新并通过编译。
- [x] 6 条哨兵规则、克制提案、幂等去重、时区免打扰与审批闭环通过隔离单测。
- [x] `push-service` 测试环境下零真实外网推送。
- [x] 移动端首屏聚合与附件解析触发通过隔离单测。
- [x] `npm run verify` 全绿（含 guardrails、web、server、python）。

### 7. 实施记录与验证
- 分支：`refactor/v3.5-unified`
- 核心改动：
  - `packages/shared/src/contracts/{sentinel.ts,mobile.ts}`
  - `apps/server/src/domain/{push-service.ts,sentinel-service.ts,mobile-service.ts}`
  - `apps/server/tests/phase5-sentinel-and-mobile-api.test.ts`
- 修复记录：单测发现 `sweep1` 满 3 条后，`force: true` 触发的 `sweep2` 跳过已去重项又为第 4～6 条风险建了 3 条提案；已改为按当日 `sentinel_prop::sentinel::<YYYY-MM-DD>::` 计数执行每日上限 3 条，并在调用 `proposeDeterministicSchedule` 前检查幂等键（避免产生孤立 `schedule.plan` 草案）。
- 验证命令：`npm run verify`（退出码 `0`，`[verify] ALL GREEN`）：
  - `guardrails OK`（`corsReflection: 1/1`）
  - Web：`19` 文件 / `69` 用例通过
  - Server：`48` 文件 / `136` 用例通过（含 `phase5-sentinel-and-mobile-api.test.ts` 2/2）
  - Python：`36` 用例 `OK`
- 提交号：本需求提交（随本 README 一并提交至 `refactor/v3.5-unified`）

### 8. 风险与未决
- 若某任务在 7 天窗口内所有可用时段均已占满，哨兵自动降级产出 `sentinel.reschedule_advice` 建议卡，由用户在移动端/桌面端人工调整窗口。
