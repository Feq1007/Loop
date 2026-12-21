# REQ-20261222-03 个人中心「个人可支配时间」配置与自动排期联动

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261222-03 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `packages/shared`、`apps/server`、`apps/web` |
| 提出日期 | 2026-12-22 |
| 来源 | 用户实测反馈 #5：在个人中心增加个人可支配时间，时间安排参考该配置重新排期 |

### 1. 需求背景

此前自动排期使用硬编码的固定时间窗口（`09:00–22:30`），无法反映用户工作日与周末实际可用的时间段及每日专注/精力上限。

### 2. 场景

- **典型场景**：
  - 点击右上角头像菜单 → 「个人中心与系统设置」，配置工作日（周一至周五）和周末（周六至周日）的多个可用时段、每日最大专注时长与每日精力预算。
  - 在「03 时间安排」左侧「个人可支配时间与约束」区域直接查看当前生效的时段摘要，并支持一键跳转「配置 ↗」。
  - 点击「无冲突排期」后，后端严格只在当日（工作日/周末）配置的可支配时段内寻找空档。
- **边界场景**：
  - 未自定义配置时提供默认时段（`09:00–12:00`、`14:00–18:00`、`19:00–22:30`，每日专注 180m、精力 8），兼容现有周六 `09:00` 时区单测。
  - 偏好持久化在 `memories` 表中并标记 `confirmationStatus = 'system_pref'`，绝不污染用户长期记忆列表或搜索。
- **失败场景**：
  - 时段结束时间早于或等于开始时间时前后端均显式报错并阻断保存。

### 3. 约束

- 严禁绕过 `packages/shared` 私自定义字段；仅使用 `tokens.css` 变量与既有 `TimeField` 控件。
- 不修改 `data/workbench.db` 与 `vault_sandbox/`。

### 4. 方案

1. **共享契约**：`packages/shared/src/contracts/schedule.ts` 新增 `AvailableTimeSlotSchema`、`PersonalSchedulePrefsSchema`、`PersonalSchedulePrefsResponseSchema`。
2. **后端**：
   - `apps/server/src/domain/scheduler-service.ts`：新增 `DEFAULT_PERSONAL_SCHEDULE_PREFS`、`getPersonalSchedulePrefs`、`updatePersonalSchedulePrefs`；`proposeDeterministicSchedule` 按工作日/周末切换可用时段并读取默认专注/精力上限。
   - `apps/server/src/routes/goals-schedule.ts`：新增 `GET`/`PUT /api/v1/preferences/schedule`。
3. **前端**：
   - 新增 `apps/web/src/components/PersonalSchedulePrefsCard.tsx`，挂载于 `SystemStatusPage.tsx`（`ProfileMenu` 入口文案同步更新为「个人中心与系统设置」）。
   - `SchedulePage.tsx` 展示生效时段摘要与「配置 ↗」快捷跳转。

### 5. 测试用例

| 用例 | 类型 | 输入/步骤 | 预期结果 | 证据与结果 |
|---|---|---|---|---|
| 默认读取、自定义保存、记忆列表隔离、工作日/周末严格落入可用时段 | 自动化（Vitest 隔离库） | `apps/server/tests/phase3-personal-available-time.test.ts` | `GET /api/v1/memories` 不含偏好项；周一任务落在 `19:30+08:00`（`11:30Z`），周六任务落在 `10:00+08:00`（`02:00Z`） | `npm run verify` 通过（`ALL GREEN`） |

### 6. 验收标准

- [x] 个人中心支持配置工作日/周末多时段、每日专注上限与精力预算。
- [x] 「03 时间安排」展示生效配置且「无冲突排期」严格遵守配置时段。
- [x] 偏好存储不污染用户记忆列表。
- [x] `npm run verify` 退出码 `0`（`ALL GREEN`）。

### 7. 实施记录与验证

- **改动文件**：`packages/shared/src/contracts/schedule.ts`、`apps/server/src/domain/scheduler-service.ts`、`apps/server/src/routes/goals-schedule.ts`、`apps/server/tests/phase3-personal-available-time.test.ts`、`apps/web/src/api/client.ts`、`apps/web/src/components/PersonalSchedulePrefsCard.tsx`、`apps/web/src/app/ProfileMenu.tsx`、`apps/web/src/pages/SystemStatusPage.tsx`、`apps/web/src/pages/SchedulePage.tsx`、`apps/web/src/pages/hub-extra.css`。
- **最终门禁**：`npm run verify` 退出码 `0`（`ALL GREEN`）：guardrails OK，web 17/63，server 43/124，python 36 OK。

### 8. 风险与未决

- 后续如需要按星期一至星期日单独设置不同时段，可平滑扩展 `PersonalSchedulePrefsSchema` 的可选 `byDay` 映射。
