# REQ-20261225-13 切片 2：Web 去聊天化重构（闪念探索启动台、目标目录直达与审批面板）

### 0. 元信息
| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261225-13 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `apps/web` (`api/client.ts`, `ExplorePage`, `explore-launcher.css`, `CopilotChat`, `CopilotPanel`, `Topbar`, `AppShell`, `FlashPoolDialog`, `TodayPage`, `ChiefOfStaffCard`, `GoalsPage`, `ExternalAgentHandoffDialog`, `WorkspaceLauncherPrefsCard`, `SystemStatusPage`, `routes.ts`, `tests/workspace-launcher-flow.test.ts`) |
| 提出日期 | 2026-12-25 |
| 来源 | 用户明确决定彻底去掉网页内置 AI 聊天入口，让 Web 专注任务/目标/日程管理、一键拉起外部 AI Coding APP 与审批监控 |

### 1. 需求背景
后端已在 `REQ-20261225-12` 提供标准探索/目标 Skill、`_explore_tmp/` 与 `goals/` 目录体系及本机 AI Coding APP 启动器。前端需要同步完成：
1. 移除 `ExplorePage` 与右侧抽屉 `CopilotChat` 中的所有内置聊天代码、流式发送表单与对 Python Worker 的强制依赖。
2. 将「01 探索与设计」升级为 **「01 闪念与探索启动台」**：记闪念 → 选本机 AI App → 一键拉起临时探索目录（自动加载 Skill + `BRIEF.md`）。
3. 将目标页与任务交接弹窗升级为直达目标专属目录（支持「继续会话」「新开会话」「打开目录」）。
4. 将右侧抽屉改造为「审批与工具监控」（`待审批提案` | `外部连接与运行`），在「个人中心与系统设置」挂载启动器与目录规则配置卡，Python Worker 标为可选。

### 2. 场景
- **典型场景 1（闪念探索启动台）**：在 `01` 页顶部快速记录闪念，或在已有闪念卡上点击「在 AI App 中探索」，自动准备 `_explore_tmp/` 目录、拉起默认 AI Coding APP 并复制 `launchPrompt` 兜底。
- **典型场景 2（目标目录直达）**：在 `02 目标规划` 与 `01` 页底部「目标专属目录」列表，展示目标 `workspacePath`，一键「继续会话」「新开会话」或「打开目录」。
- **典型场景 3（审批与工具监控抽屉）**：点顶栏「审批与监控」或 `Ctrl+J`，处理待审批提案、查看哨兵预警或切到「外部连接与运行」查看控制台。
- **典型场景 4（启动器与 MCP 权限设置）**：在系统设置页自定义工作区根目录、切换默认 AI App、切换 MCP 写入模式（`交互直写` / `全量走审批提案`），一键复制 `agy mcp add` 命令；Python Worker 离线时呈中性可选提示。

### 3. 约束
- 不删除 `apps/web/src/pages/explore-topics-utils.ts`（保障 `explore-topics.test.ts` 通过）。
- 零硬编码色值（仅使用 `tokens.css` 变量）、零新增 `@keyframes`、零原生 `<select>` / 日期时间输入。
- `ExplorePage.tsx` 与 `CopilotChat.tsx` 不再引用 `streamSessionMessage` 或渲染聊天发送表单。

### 4. 方案
1. `apps/web/src/api/client.ts`：补齐启动器偏好、可用 App、探索工作区、目标立项与目录拉起方法。
2. 重写 `apps/web/src/pages/ExplorePage.tsx` + 新增 `explore-launcher.css`，并更新 `routes.ts`。
3. 重写 `apps/web/src/app/CopilotChat.tsx` 为「待审批提案 | 外部连接与运行」工作台面板；更新 `CopilotPanel.tsx`、`Topbar.tsx`、`AppShell.tsx`、`FlashPoolDialog.tsx`、`TodayPage.tsx`、`ChiefOfStaffCard.tsx`。
4. 更新 `GoalsPage.tsx` 与 `ExternalAgentHandoffDialog.tsx` 接入目标专属目录与任务焦点直开。
5. 新增 `WorkspaceLauncherPrefsCard.tsx`（含样式）挂载于 `SystemStatusPage.tsx`，并将 Python Worker 标记为可选。
6. 新增 `apps/web/tests/workspace-launcher-flow.test.ts` 固化去聊天化与启动器约束。

### 5. 测试用例
自动化测试：`apps/web/tests/workspace-launcher-flow.test.ts`
1. `ExplorePage.tsx` 与 `CopilotChat.tsx` 不再包含 `streamSessionMessage` 或聊天表单发送逻辑。
2. `ExplorePage.tsx` 调用 `prepareExploreWorkspace` 与 `launchWorkspace`。
3. `GoalsPage.tsx` 调用 `launchWorkspace` 并展示 `workspacePath`。
4. `SystemStatusPage.tsx` 挂载 `WorkspaceLauncherPrefsCard`。

### 6. 验收标准
- [x] `ExplorePage` 升级为闪念探索启动台与目标目录快捷入口。
- [x] 右侧抽屉去聊天化，转为「审批与工具监控」。
- [x] 快速记录「立即探索」与闪念池「一键探索」均直开外部 AI App，不依赖 Python Worker。
- [x] 目标页与交接弹窗支持继续/新开目标目录会话与打开目录。
- [x] 系统设置支持配置工作区根目录、默认 App 与 MCP 写入模式。
- [x] `npm run verify` 全绿。

### 7. 实施记录与验证
- 分支：`refactor/v3.5-unified`
- 基线提交：`74d56e2`（切片 1）
- 实际改动：
  - `apps/web/src/api/client.ts`：新增启动器偏好、可用 App、探索工作区、立项与目录拉起接口方法。
  - `apps/web/src/pages/ExplorePage.tsx`、`explore-launcher.css`、`app/routes.ts`：重写为「01 闪念与探索启动台」（移除全部内置聊天与 `streamSessionMessage`），下方列出已立项的目标专属目录快捷入口。
  - `apps/web/src/app/CopilotChat.tsx`、`design-system/CopilotPanel.tsx`、`app/Topbar.tsx`、`app/AppShell.tsx`、`components/FlashPoolDialog.tsx`、`pages/TodayPage.tsx`、`components/ChiefOfStaffCard.tsx`：右侧抽屉转为「待审批提案 | 外部连接与运行」；「立即探索」与「一键探索」直开外部 AI App，不再依赖 Python Worker。
  - `apps/web/src/pages/GoalsPage.tsx`、`components/ExternalAgentHandoffDialog.tsx`：展示目标专属目录 `workspacePath`，提供「继续会话」「新开会话」「打开目录」与含任务焦点的目录直开按钮。
  - `apps/web/src/components/WorkspaceLauncherPrefsCard.tsx`、`pages/SystemStatusPage.tsx`：挂载根目录、默认 App 与 MCP 写入权限配置卡，将 Python Worker 标记为可选。
  - `apps/web/tests/workspace-launcher-flow.test.ts`：固化去聊天化与启动器接线断言。
- 验证命令与结果：
  - 全量门禁：`npm run verify` → `[guardrails] OK`、Web `21 passed (21) / 75 passed (75)`（bundle JS 由 `851.43 kB` 降至 `785.08 kB`）、Server `53 passed (53) / 143 passed (143)`、Python `Ran 36 tests in 0.827s`、Mobile `# pass 4`（含 typecheck）、`[verify] ALL GREEN`。
  - 注：提交号在本次提交后以 git log 为准（`feat(web): remove built-in AI chat and turn WorkPlatform into a clean launcher & goal-workspace workbench (REQ-20261225-13)`）。

### 8. 风险与未决
- 浏览器仍需用户手动执行一次 `agy mcp add` 才能让任意终端目录全局加载 WorkPlatform MCP；自动生成的 `.mcp.json` 已覆盖由工作台拉起的所有 `_explore_tmp/` 与 `goals/` 目录。
