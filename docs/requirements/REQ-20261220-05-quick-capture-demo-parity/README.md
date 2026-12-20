# REQ-20261220-05 快速记录（Quick Capture）完全对齐 Demo（闪念灵感 + 临时任务）

### 0. 元信息
| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261220-05 |
| 状态 | 已完成（全仓 `npm run verify` 与隔离浏览器 E2E 全绿） |
| 优先级 | P0 |
| 涉及模块 | `packages/shared/src/contracts/schedule.ts`、`apps/server/src/domain/scheduler-service.ts`、`apps/server/src/routes/goals-schedule.ts`、`apps/web/src/design-system/QuickCaptureDialog.tsx`、`apps/web/src/design-system/quick-capture-utils.ts`、`apps/web/src/api/client.ts`、`apps/web/src/app/AppShell.tsx` |
| 提出日期 | 2026-12-20 |
| 来源 | 用户反馈快速记录与 canonical demo（`WorkPlatformDesign/_compare/new-demo/新工作台demo/demo`）严重不一致，且文件选择按钮错误使用了 `class="loop-input"` |

### 1. 需求背景
原 `QuickCaptureDialog.tsx` 为单模式简陋表单，使用 `.loop-input` 渲染原生 `<input type="file">`，提交后强制创建探索会话并跳转 `#/hub/explore`，与 demo 的双模式「快速记录」（闪念灵感 / 临时任务）完全不一致。

### 2. 场景
- **闪念灵感（`flash`）**：输入一句话 → 添加常用/自定义 `#` 标签 → 可选展开备注 → 可选 `.mm-chip` 附件。无附件点「发射到弹幕」写入真实 `01_idea记录`（`POST /api/v1/tasks/idea`），留在当前页并在首页顶层流星弹幕 `.dm-comet` 循环展示；带附件或点击「直接进 01 深度探索」时创建会话并上传附件进入探索页。
- **临时任务（`task`）**：使用统一 `<TimeField />` 配置截止日期、预计时长、今日时段（实时标注今日忙碌小时）、重复规则（展开 `.qc-cron-panel` 含星期多选与 Cron 中文语义预览）、闭环方式、所属分类；选定今日时段后与真实 `calendar/window` 做重叠冲突检测并给出最多 3 个一键空闲替代时段；提交后写入真实任务（`POST /api/v1/tasks`），选了今日时段时同步写入真实排期块（`POST /api/v1/schedule/allocations`）。
- **边界与失败场景**：空标题阻断并提示；非法 Cron 阻断并提示；缺失任务排期返回 404，起止时间非法返回 400；在快收集内打开 `TimeField` 按 `Escape` 仅关闭选择器，不误关快收集弹窗。

### 3. 约束
- 不恢复旧的平行 `/api/v1/flashes` 或 `/api/v1/loop/*` 接口，全部复用唯一 Core 领域 API；
- 先改 `packages/shared` → 后端 + 隔离真库单测 → 前端；
- 零数据库 Schema 迁移（现有 `tasks` / `schedule_allocations` 已完整支持全部字段）；
- 零新增未注册 `@keyframes`、零硬编码色值、零新增白名单项；
- 隔离测试与 E2E 必须使用 `%TEMP%` 下的 `WORKBENCH_DB_PATH` + `VAULT_ROOT`，绝不污染 `data/` 或 `vault_sandbox/`。

### 4. 方案
1. **共享契约**：`packages/shared/src/contracts/schedule.ts` 新增 `CreateScheduleAllocationInputSchema`、`CreateScheduleAllocationResponseSchema` 与类型 `CreateScheduleAllocationInput`。
2. **后端服务与路由**：`apps/server/src/domain/scheduler-service.ts` 新增 `createScheduleAllocation`（校验任务存在与时间区间、检测重叠冲突、事务落盘 `schedule_allocations` 并更新 `tasks.plannedStartAt`、写领域事件并广播 SSE `schedule.allocation_created`）；`apps/server/src/routes/goals-schedule.ts` 注册 `POST /api/v1/schedule/allocations`。
3. **前端实现**：
   - `apps/web/src/api/client.ts` 新增 `createScheduleAllocation`；
   - `apps/web/src/design-system/quick-capture-utils.ts` 封装忙碌小时提取、冲突检测、空闲时段推荐、Cron 构建/校验/中文描述与标签归一化；
   - `apps/web/src/design-system/QuickCaptureDialog.tsx` 完整按 demo `.qc-layer` / `.qc` 重建双模式弹窗，文件选择器改用 `.mm-chip` + 隐藏 `<input type="file">`，标签区复用 `.tag-chip`，任务属性全部接入 `<TimeField />`；
   - `apps/web/src/app/AppShell.tsx` 接入 `submitFlashIdea`、`exploreFlashIdea`、`submitQuickTask` 三条真实链路。

### 5. 测试用例
| 编号 | 类型 | 输入/操作 | 预期结果 | 证据/结果 |
|---|---|---|---|---|
| T1 | 自动化（Server 隔离库） | `apps/server/tests/phase3-quick-capture-schedule.test.ts` | 临时任务+排期落库出现在 `calendar/window`；重叠时段返回 `conflicts`；缺失任务 404 / 非法区间 400 | 通过（3/3） |
| T2 | 自动化（Web 单测） | `apps/web/tests/quick-capture.test.ts` | 忙碌小时提取、冲突检测、空闲时段推荐、Cron 生成/描述与标签清洗全部准确 | 通过（3/3） |
| T3 | 自动化（静态守卫） | `apps/web/tests/ui-controls-consistency.test.ts` | 新增校验禁止 `type="file"` 搭配 `.loop-input` | 通过（5/5） |
| T4 | 自动化（全仓门禁） | 根目录 `npm run verify` | guardrails OK + Web 12 文件 51/51 + Server 31 文件 90/90 + Python 25/25 | 通过（退出码 0） |
| T5 | 真实浏览器 E2E | `e2e_ui_and_quick_capture.mjs`（临时 `%TEMP%` DB+Vault，端口 3899） | A 动效图谱 #31 跨年/选时/Esc；B 四页零 `<select>`/`.exec-sel` 且 Portal 视口内无裁切；C 目标新建/编辑弹窗 + 嵌套浮层 z-index 与 Esc；D `Alt+N` 闪念（`.mm-chip`、标签、弹幕持久化）与临时任务（空闲提示、Cron 预览、重叠冲突 + 一键改期、执行/日程页持久化）；零 console/page error | 通过（`errors: []`） |

### 6. 验收标准
- [x] 快速记录包含 `闪念灵感` 与 `临时任务` 双模式切换，DOM/样式与 demo 一致
- [x] 文件选择按钮使用 `.mm-chip`，彻底移除 `class="loop-input"` 文件框
- [x] 临时任务日期/时长/今日时段/重复/闭环/分类全部使用统一 `<TimeField />`
- [x] 真实冲突检测与空闲时段推荐可用，提交后同步落盘 `schedule_allocations`
- [x] `npm run verify` 全绿且隔离浏览器 E2E 全量通过、零报错

### 7. 实施记录与验证
- 改动文件：
  - `packages/shared/src/contracts/schedule.ts`
  - `apps/server/src/domain/scheduler-service.ts`
  - `apps/server/src/routes/goals-schedule.ts`
  - `apps/server/tests/phase3-quick-capture-schedule.test.ts`（新增）
  - `apps/web/src/api/client.ts`
  - `apps/web/src/design-system/quick-capture-utils.ts`（新增）
  - `apps/web/src/design-system/QuickCaptureDialog.tsx`
  - `apps/web/src/app/AppShell.tsx`
  - `apps/web/tests/quick-capture.test.ts`（新增）
  - `apps/web/tests/ui-controls-consistency.test.ts`
- `npm run verify`：退出码 0（2026-12-20，guardrails OK，Web 51/51，Server 90/90，Python 25/25）。
- Playwright CLI E2E 关键输出摘要：
  - `A_motionAtlas`: `nativeDateOrTimeInAtlas=0`, `tfTriggers=3`, `periodBefore="2026 年 12 月"` → `periodAfterYear="2027 年 12 月"`, `timeLabelAfter="16:30"`
  - `B_selectMenu`: `execute/memory/goals/explore` 全部 `nativeSelectCount=0, execSelCount=0`, `insideViewport=true`, `selectedLabel="高优先"`
  - `C_goalsModal`: `inlineArchiveBefore=0`, `tfpZAbove=true`, `selZAbove=true`, `dialogStillOpenAfterTfpEsc=true`, `dialogStillOpenAfterSelEsc=true`, `editTitlePrefill="E2E 弹窗新建目标"`, `goalPersisted=true`
  - `D_quickCapture`: `hasMmChip=true`, `hasBadFileInput=false`, `tagCount=2`, `flashVisible=true`, `flashPersisted=true`, `okConflictBanner="今日 15:00–15:30 空闲，可直接写入 03 时间安排"`, `cronPreview="每周一、周二、周三 15:00 触发"`, `altBtnCount=4`, `resolvedOk=true`, `tasksInExecute=true`, `calCount=2`, `errors=[]`

### 8. 风险与未决
- 冲突提示横幅中，当已有排期块的 `allocation.title` 为 `null`（未设自定义标题）时，目前回退显示 `"已排期任务"`，后续可从 `tasks` 缓存映射显示实际任务标题作为小体验优化。
- 手机端底部弹出式 `.tfp-panel` 与暗色主题对比度未在本轮桌面 1440×960 E2E 中覆盖，建议后续视觉巡检补充。
