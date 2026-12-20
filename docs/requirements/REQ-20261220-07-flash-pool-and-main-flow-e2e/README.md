# REQ-20261220-07 顶部闪念池弹窗（关键词/标签筛选 + 一键探索）与主流程 E2E 验收

### 0. 元信息
| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261220-07 |
| 状态 | 已完成（自动化门禁 + 隔离浏览器 E2E 全绿） |
| 优先级 | P0 |
| 涉及模块 | `apps/web/src/components/FlashPoolDialog.tsx`、`apps/web/src/components/flash-pool-utils.ts`、`apps/web/src/components/flash-pool.css`、`apps/web/src/app/Topbar.tsx`、`apps/web/src/app/AppShell.tsx` |
| 提出日期 | 2026-12-20 |
| 来源 | 用户主流程打通需求（顶部时间记录旁新增闪念池，支持关键词/标签筛选与一键探索） |

### 1. 需求背景
此前闪念仅在首页顶层流星弹幕中流动展示，缺少一个随时随地可打开的集中管理弹窗，无法按关键词或标签快速检索、收起或一键带入 `01 探索与设计`。

### 2. 场景
- **典型场景**：点击顶栏「时间记录」旁的「闪念池」按钮（含未转化闪念数量徽标）→ 弹出卡片化闪念池 → 支持按关键词（标题/备注/标签/编号）和标签胶囊（含频次）筛选 → 点击「一键探索」：若已有未归档关联会话则直接跳转继续探索，否则创建绑定该 `taskId` 的探索课题并将标题+备注预填到探索页输入框。
- **辅助场景**：支持「记一条闪念」快速打开 `QuickCaptureDialog`；支持「收起」闪念并带「撤销」Toast（恢复为 `inbox`）。
- **空态与失败场景**：无闪念或筛选无结果时给出清晰空态提示；Core 读取失败时显式报错。

### 3. 约束
- 复用既有真实 `GET /api/v1/tasks`（筛选 `status === 'inbox'`）与 `POST /api/v1/sessions`，零新增平行 API；
- 零新增未注册 `@keyframes`，零硬编码色值，零新增白名单项；
- 隔离测试与 E2E 必须使用 `%TEMP%` 下的 `WORKBENCH_DB_PATH` + `VAULT_ROOT`。

### 4. 方案
1. **纯函数工具**：`apps/web/src/components/flash-pool-utils.ts` 提供 `extractInboxFlashes`、`collectFlashTags`（`zh-CN` 稳定排序）、`filterFlashes`。
2. **弹窗组件**：`FlashPoolDialog.tsx` + `flash-pool.css` 实现卡片化工具栏、动态标签筛选行、2 列响应式 `.flash-card` 网格（含顶部色条、编号/时间、摘要、标签、关联会话徽标、「收起」与「一键探索」）。
3. **顶栏与外壳接线**：`Topbar.tsx` 在 `.loop-action--time` 旁新增 `.loop-action--flash`（含实时 `inboxFlashCount` 徽标）；`AppShell.tsx` 挂载 `<FlashPoolDialog />`。

### 5. 测试用例
| 编号 | 类型 | 输入/操作 | 预期结果 | 证据/结果 |
|---|---|---|---|---|
| T1 | 自动化（Web 单测） | `apps/web/tests/flash-pool.test.ts` | 倒序提取 `inbox`、标签去重计数排序、关键词与标签组合筛选 | 通过（2/2） |
| T2 | 自动化（全仓门禁） | 根目录 `npm run verify` | guardrails OK + Web 14 文件 55/55 + Server 32 文件 92/92 + Python 25/25 | 通过（退出码 0） |
| T3 | 真实浏览器 E2E | `e2e_main_flow.mjs`（临时 `%TEMP%` DB+Vault，端口 3899） | 1) 闪念池徽标/卡片/标签筛选/关键词筛选/一键探索预填；2) 主侧栏隐藏展开；3) 课题悬停卡/置顶/重命名/分组/归档/永久删除；4) `AutoGrowTextarea` `Shift+Enter` 换行撑高与 `Enter` 发送回弹 | 通过（`errors: []`） |

### 6. 验收标准
- [x] 顶部「时间记录」旁新增「闪念池」入口并展示真实数量徽标
- [x] 闪念池弹窗展示全部未转化闪念卡片，支持关键词与标签筛选
- [x] 支持「一键探索」（自动复用或创建绑定课题并预填输入框）与「收起/撤销」
- [x] 真实浏览器 E2E 全量通过（闪念池 + 侧栏折叠 + 课题全管理 + 自适应输入框），零控制台/页面错误

### 7. 实施记录与验证
- 主要改动：`apps/web/src/components/{FlashPoolDialog.tsx,flash-pool-utils.ts,flash-pool.css}`、`apps/web/src/app/{Topbar.tsx,AppShell.tsx}`、`apps/web/tests/flash-pool.test.ts`。
- `npm run verify`：退出码 0（2026-12-20，guardrails OK，Web 14 文件 55/55，Server 32 文件 92/92，Python 25/25）。
- Playwright CLI E2E 输出摘要：
  - `flashPool`: `flashBtnText="闪念池2"`, `initialCards=2`, `tagFilteredCards=1`, `keywordFilteredCards=1`, `prefilledContainsTitle=true`
  - `sidebar`: `mainWidthBefore=1192` → `mainWidthAfter=1440` (`expandedWidthGrew=true`), `hasCollapsedClass=true`, `restoredClass=true`
  - `topicManagement`: `hoverHasInfo=true`, `pinnedFirst=true`, `renameAndPinPersisted=true`, `pinnedGroupVisible=true`, `namedGroupVisible=true`, `inArchivedTab=true`, `goneAfterDelete=true`
  - `composer`: `hasNewlines=true`, `lineCount=4`, `h1=28` → `hMulti=86` (`grewOnMultiline=true`), `clearedOnEnter=true`, `shrankBackOnClear=true`
  - `errors`: `[]`

### 8. 风险与未决
- 移动端窄屏下顶栏操作按钮较多时，后续可按需把「闪念池」与「时间记录」折叠进更多菜单或仅保留图标。
- `QuickCapture` 与探索页卡片化以外的历史页面（如 `ReviewPage` / `SystemStatusPage`）仍保持原有布局，可按后续迭代渐进统一。
