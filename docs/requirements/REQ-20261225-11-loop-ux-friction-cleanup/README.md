# REQ-20261225-11 优化切片 D：保留 Loop 美感，消除日常高频摩擦与默认视觉噪声

### 0. 元信息
| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261225-11 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `apps/web` (`ui-store`, `Sidebar`, `ProfileMenu`, `AppearanceMenu`, `TodayPage`, `today.css`, `ExecutePage`, `tests/friction-and-brief.test.ts`) |
| 提出日期 | 2026-12-25 |
| 来源 | 用户核心反馈：界面好看很重要但不要喧宾夺主，日常加任务和勾选完成必须极简顺手 |

### 1. 需求背景
此前虽然 Loop 视觉设计精致，但日常使用存在三处明显摩擦：
1. **默认动效偏重**：自定义光标、光标拖尾与闪念流星弹幕默认全部开启，首次打开页面视觉干扰较强。
2. **「动效图谱」占据主导航位**：开发规范性质的 33 项动效图谱长期占用左侧主控台侧栏，稀释日常高频入口。
3. **加任务与完成任务路径太绕**：今日页只能记录闪念而不能直接添加今日待办；勾选类（`check`）任务每次都要弹出闭环证明弹窗。

### 2. 场景
- **典型场景 1（克制默认动效）**：新用户首次打开仅保留柔和的指针响应背景，其余 3 项（自定义光标、光标拖尾、闪念弹幕）默认关闭，仍可在「外观 / 动效设置」随时开启。
- **典型场景 2（精简侧栏导航）**：左侧主控台侧栏移除「设计系统 / 动效图谱」，收归右上角「个人头像菜单」和「动效设置菜单」；`MotionAtlasPage.tsx`、路由 `'motion'` 与 33 项治理单测保持完整。
- **典型场景 3（今日页极简闭环）**：在「今日全部待办」内提供一行内联快速添加（回车即生成今日截止的 `check` 任务），任务左侧复选框可直接一键完成 `check` 类任务（非 `check` 类打开闭环证明弹窗）。
- **典型场景 4（执行页一键勾选）**：`ExecutePage` 对 `check` 类任务主按钮改为「一键完成」，保留次级按钮「填证明」用于需要留痕的情况。

### 3. 约束
- 不删除或缩减 `MotionAtlasPage.tsx` 与 `MOTION_CATALOG`（保持 `motion-catalog.test.ts` 33 项全绿）。
- 不新增任何 CSS `@keyframes`、硬编码色值（仅使用 `tokens.css` 变量）或原生 `<select>` / 日期时间输入。
- 不修改 `apps/server` 与 `packages/shared`，复用既有 `api.createTask` 与 `api.submitClosureProof`。

### 4. 方案
1. `apps/web/src/stores/ui-store.ts`：导出 `DEFAULT_MOTION_EFFECTS`（仅 `pointerBackground: true`）与纯函数 `parseMotionEffects(raw)`，逐键回退默认值。
2. `apps/web/src/app/Sidebar.tsx`、`ProfileMenu.tsx`、`AppearanceMenu.tsx`：移除侧栏 `motion` 入口，迁移至两个设置菜单。
3. `apps/web/src/pages/TodayPage.tsx`、`today.css`：新增内联今日待办输入框、可点击完成复选框及非 `check` 类任务的 `ClosureProofDialog`。
4. `apps/web/src/pages/ExecutePage.tsx`：新增 `quickCompleteCheckTask`，`check` 类任务展示「一键完成」+「填证明」。
5. `apps/web/tests/friction-and-brief.test.ts`：验证默认动效、解析回退与导航/一键闭环静态约束。

### 5. 测试用例
自动化测试：`apps/web/tests/friction-and-brief.test.ts`
1. `DEFAULT_MOTION_EFFECTS` 等于 `{ cursor: false, pointerBackground: true, trail: false, danmaku: false }`。
2. `parseMotionEffects(null)` 返回默认值；`parseMotionEffects('{"cursor":true}')` 仅开启 `cursor`；畸形 JSON 安全回退默认值。
3. 源码断言：`Sidebar.tsx` 不再包含 `route="motion"`，`ProfileMenu.tsx` 与 `AppearanceMenu.tsx` 均包含 `navigateHub('motion')`；`TodayPage.tsx` 与 `ExecutePage.tsx` 均调用 `submitClosureProof`；`MotionAtlasPage.tsx` 完好保留。

### 6. 验收标准
- [x] 默认动效仅保留 `pointerBackground: true`，其他三项默认关闭。
- [x] 侧栏移除「动效图谱」，收归个人菜单与动效设置菜单。
- [x] 今日页支持一行添加今日待办与复选框一键完成。
- [x] 执行页 `check` 任务支持一键完成并保留可选证明弹窗。
- [x] `npm run verify` 全绿。

### 7. 实施记录与验证
- 分支：`refactor/v3.5-unified`
- 基线提交：`3e92295`（优化切片 C）
- 实际改动：
  - `apps/web/src/stores/ui-store.ts`：导出 `DEFAULT_MOTION_EFFECTS`（仅 `pointerBackground: true`）与逐键安全解析函数 `parseMotionEffects(raw)`。
  - `apps/web/src/app/Sidebar.tsx`、`ProfileMenu.tsx`、`AppearanceMenu.tsx`：移除侧栏 `motion` 入口，迁移至右上角个人菜单与动效设置菜单；完整保留 `MotionAtlasPage.tsx` 与 33 项治理单测。
  - `apps/web/src/pages/TodayPage.tsx`、`today.css`：新增「今日全部待办」内联快速添加栏与可点击完成复选框（`check` 任务一键闭环，非 `check` 打开 `ClosureProofDialog`）。
  - `apps/web/src/pages/ExecutePage.tsx`：新增 `quickCompleteCheckTask`，`check` 任务展示「一键完成」+「填证明」。
  - `apps/web/tests/friction-and-brief.test.ts`：验证默认动效、安全解析回退与导航/一键闭环静态约束。
- 验证命令与结果：
  - 全量门禁：`npm run verify` → `[guardrails] OK`、Web `20 passed (20) / 73 passed (73)`（含 `friction-and-brief.test.ts` 4/4 与 `motion-catalog.test.ts` 5/5）、Server `52 passed (52) / 142 passed (142)`、Python `Ran 36 tests in 0.533s`、Mobile `# pass 4`（含 typecheck）、`[verify] ALL GREEN`。
  - 注：提交号在本次提交后以 git log 为准（`feat(web): flatten daily task friction and streamline Loop navigation defaults (REQ-20261225-11)`）。

### 8. 风险与未决
- 若浏览器本地已写入旧版 `loop.motionSettings` JSON，将尊重用户既有开关选择；清理存储或新设备将生效新的克制默认值。
