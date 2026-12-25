# REQ-20261225-07 Phase 5 切片 5.3：重构移动端 4 大核心闭环页面与 Phase 5 Exit Gate

### 0. 元信息
| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261225-07 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `apps/mobile` (全部 6 页面 + `SduiRenderer.tsx` + `client.ts` + `mobile-core.test.mjs`), `apps/server/tests/phase5-mobile-e2e-exit-gate.test.ts`, `scripts/verify.mjs` |
| 提出日期 | 2026-12-25 |
| 来源 | Phase 5 既定重构计划（端到端移动端体验重铸与全重构总门禁收口） |

### 1. 需求背景
底座升级完成后，移动端 UI 层仍存在 6 个关键问题：
1. 全部页面锁定旧 `Colors` 常量，未接入 `LoopThemeProvider` / `useLoopTheme()` 浅深双主题与动态 `StatusBar`。
2. `approvals.tsx` 存在严重死循环缺陷：`loadApprovals` 的 `useCallback` 依赖 `selectedOptions` 并回调更新它，且仍请求已废弃的 `/api/v1/approvals`。
3. `capture.tsx` 硬编码仅支持转化为 `03_视频制作`，直接将图片 base64 写入离线队列，异步轮询未设上限且未在卸载时清理。
4. `plugins.tsx` 除 `/capture` 外全部快捷动作都是假的 `Alert.alert` 弹窗，缺少真实记账/知识检索/插件任务创建与工作台推入排期能力。
5. `index.tsx` 未展示主动哨兵预警卡片、统一 `pendingProposals` 数量与死信队列状态。
6. `settings.tsx` 回显明文令牌，缺少主题切换与死信重试/清理入口。

### 2. 场景
- **典型场景 1（今日总览）**：展示连接延迟、待补传/死信数量胶囊、主动哨兵预警（`SCHEDULE_CONFLICT` / `DUE_SOON_UNSCHEDULED` 等）、统一待审批提案横幅（`max(pendingProposals, pendingApprovals)`）、运行中算力任务、今日焦点与行内记忆确认/忽略。
- **典型场景 2（秒捕获）**：支持接收来自 `video-studio` 的 `categoryDir` 路由参数；文字灵感走 `POST /api/v1/tasks/idea`（`referenceUrl` 字段，支持离线兜底）；图片捕获走 `uploadAttachmentWithOfflineFallback`（`triggerParse: true`，文件 URI 离线兜底）；AI 深聊采用有界轮询（最多 5 次、卸载清理 + 手动刷新）；多目标分类/工坊选择器调用 `confirm-idea` / `promote`。
- **典型场景 3（审批中心）**：修复死循环，三分段（待审批提案 / 待确认记忆 / 历史记录），统一走 `/api/v1/proposals` 审批/驳回与 `/api/v1/memories/:id/confirm`。
- **典型场景 4（插件工坊卡片）**：全部 5 张 SDUI 卡片（含 `wechat-writer`）均支持真实快捷动作：跳转捕获并带分类、`wealth-ledger` 速记弹窗、`reading` FTS5 检索弹窗、通用工坊新建任务弹窗（`dev-studio`/`wechat-writer`），以及卡片展开查看任务并一键「推入排期」。
- **典型场景 5（设置）**：Tailscale/LAN 地址、SecureStore 令牌（不回显明文）、主题切换（`system` / `light` / `dark`）、Expo Push 注册、待补传/死信重试与清空。

### 3. 约束
- 严禁在 `client.ts` 与 `approvals.tsx` 中出现 `/api/v1/approvals` 调用。
- 严禁在 `plugins.tsx` 保留伪 `Alert.alert` 快捷动作桩。
- `POST /api/v1/tasks/idea` 严格使用 `referenceUrl` 字段（符合 `CreateIdeaTaskInputSchema`）。
- Phase 5 Exit Gate 端到端测试在加载 `app.js` 前显式设置 `WORKPLATFORM_AUTH_TOKEN`，并 mock 推送通道，零外网请求、零污染生产库。
- `scripts/verify.mjs` 仅在 `apps/mobile/node_modules` 存在时串联移动端 `typecheck` 与 `test`。

### 4. 方案
1. 重写 `apps/mobile/app/_layout.tsx`、`apps/mobile/app/(tabs)/_layout.tsx`、`apps/mobile/app/(tabs)/index.tsx`、`apps/mobile/app/(tabs)/capture.tsx`、`apps/mobile/app/(tabs)/approvals.tsx`、`apps/mobile/app/(tabs)/plugins.tsx`、`apps/mobile/app/settings.tsx` 及 `apps/mobile/src/components/SduiRenderer.tsx`。
2. 移除 `apps/mobile/src/api/client.ts` 中的临时 `fetchApprovals` 包装；扩展 `apps/mobile/tests/mobile-core.test.mjs` 覆盖 `approvals.tsx` 无旧路径、无死循环依赖、`plugins.tsx` 真实弹窗与 `settings.tsx` 无明文回显。
3. 新增 `apps/server/tests/phase5-mobile-e2e-exit-gate.test.ts` 验证移动端完整闭环。
4. 更新 `scripts/verify.mjs` 将移动端 `typecheck` + `test` 纳入总门禁。

### 5. 测试用例
- `apps/mobile/tests/mobile-core.test.mjs`：底座策略 + 主题对齐 + 无 `/api/v1/approvals`（`client.ts` 与 `approvals.tsx`）。
- `apps/server/tests/phase5-mobile-e2e-exit-gate.test.ts`：
  1. 未带 Token 访问 `GET /api/v1/mobile/home` 返回 `401`；带 Bearer Token 返回 `200`。
  2. 注册推送设备 → 上传附件（`triggerParse: true`）→ 生成 Idea 与真实 `content.parse` 任务。
  3. 创建会话 → `confirm-idea`（`createGoal: true`）→ 创建临期未排期任务并挂目标。
  4. 触发哨兵扫频（`force: true, notifyMobile: true`）→ 检出 `DUE_SOON_UNSCHEDULED` 并生成 `schedule.lock` 提案 → mock push 收到 `workplatform://approvals`。
  5. `mobile/home` 返回哨兵提案与 `>= 5` 张插件 SDUI 卡片（含 `wechat-writer`）→ 审批通过提案 → 校验锁定态 `schedule_allocations`。
  6. 提交任务闭环证据并提名复盘记忆（`POST /api/v1/memories/candidates`）→ `mobile/home` 返回待确认记忆 → 确认记忆。
  7. SDUI 快捷动作全通：`wechat-writer` 新建任务、`wealth-ledger` 速记入账、`reading` 索引 + FTS5 检索。
- 总门禁：`npm --prefix apps/mobile run typecheck && npm --prefix apps/mobile run test && npm run verify`。

### 6. 验收标准
- [x] 全部 6 个移动端页面与 `SduiRenderer.tsx` 接入 `useLoopTheme()` 双主题。
- [x] `approvals.tsx` 修复死循环并全面切换 `/api/v1/proposals`，`client.ts` 清除临时包装。
- [x] `plugins.tsx` 全部 5 张插件卡片快捷动作与工作台推入排期均接真实接口。
- [x] `settings.tsx` 不回显明文令牌，支持主题切换与死信管理。
- [x] Phase 5 Exit Gate 全流程隔离 E2E 测试通过。
- [x] `scripts/verify.mjs` 纳入 `apps/mobile` 检查，`npm run verify` 全绿。

### 7. 实施记录与验证
- 分支：`refactor/v3.5-unified`
- 核心改动：
  - `apps/mobile/app/{_layout.tsx,settings.tsx,(tabs)/_layout.tsx,(tabs)/index.tsx,(tabs)/capture.tsx,(tabs)/approvals.tsx,(tabs)/plugins.tsx}`
  - `apps/mobile/src/{components/SduiRenderer.tsx,api/client.ts}`
  - `apps/mobile/tests/mobile-core.test.mjs`
  - `apps/server/tests/phase5-mobile-e2e-exit-gate.test.ts`
  - `scripts/verify.mjs`（条件挂载移动端 `typecheck` + `test`）
- 修复记录：`phase5-mobile-e2e-exit-gate.test.ts` 初始传入 `categoryDir: '05_开发计划'` 被 `confirmIdeaFromSession` 契约拒绝（`400`），修正为 `'01_idea记录'`（`capture.tsx` 已是正确值）。
- 验证命令：`npm --prefix apps/mobile run typecheck && npm --prefix apps/mobile run test && npm --prefix apps/server run test -- tests/phase5-mobile-e2e-exit-gate.test.ts && npm run verify`（退出码 `0`，`[verify] ALL GREEN`）：
  - `guardrails OK`（`corsReflection: 1/1`）
  - Web：`19` 文件 / `69` 用例通过
  - Server：`49` 文件 / `137` 用例通过（含 `phase5-mobile-e2e-exit-gate.test.ts` 1/1）
  - Python：`36` 用例 `OK`
  - Mobile：`tsc --noEmit` 通过，`tests/mobile-core.test.mjs` `4/4` 通过
- 提交号：随本 README 一并提交至 `refactor/v3.5-unified`

### 8. 风险与未决
- 真机 Expo Go / Android / iOS 打包与锁屏推送仍需在目标设备上按 `Tailscale + EXPO_PROJECT_ID` 完成实机验收。
