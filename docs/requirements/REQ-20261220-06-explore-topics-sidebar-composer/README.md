# REQ-20261220-06 课题管理全能力、侧栏隐藏展开、自适应输入框与探索页卡片化

### 0. 元信息
| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261220-06 |
| 状态 | 已完成（自动化门禁 + 隔离浏览器 E2E 全绿） |
| 优先级 | P0 |
| 涉及模块 | `packages/shared/src/contracts/sessions.ts`、`apps/server/src/db/schema.ts`、`apps/server/drizzle/0007_simple_raider.sql`、`apps/server/src/domain/session-service.ts`、`apps/server/src/routes/sessions-parse.ts`、`apps/web/src/design-system/AutoGrowTextarea.tsx`、`apps/web/src/app/`、`apps/web/src/pages/ExplorePage.tsx` |
| 提出日期 | 2026-12-20 |
| 来源 | 用户主流程打通需求（探索页左侧主侧栏折叠、课题置顶/重命名/分组/归档/删除与悬停信息、Shift+Enter/Enter 自适应输入框与卡片化） |

### 1. 需求背景
打通探索与设计主流程前存在以下关键体验缺口：
- 探索与设计页左侧主导航栏（`.loop-sidebar`）桌面端无法隐藏/展开，小屏与多栏工作区横向拥挤；
- 课题列表（`.topic-list`）仅支持只读展示与点击切换，缺少置顶、重命名、分组、归档/恢复、永久删除以及悬停信息卡；
- 对话输入框仍为单行 `<input>`，不支持 `Shift+Enter` 换行、`Enter` 发送与随文本长度自适应撑高；
- 探索页输入区与画布区块尚未完全卡片化。

### 2. 场景
- **侧栏折叠**：在顶栏或侧栏顶部点击收起按钮隐藏主导航栏（持久化至 `localStorage['loop.sidebarCollapsed']`），点击顶栏展开按钮恢复。
- **课题管理**：在课题卡片右侧打开菜单：置顶/取消置顶（排到最前）、重命名（弹窗）、设置分组（弹窗 + 已有分组快捷胶囊 + 清除分组）、归档/恢复（「进行中 / 已归档」分段切换）、永久删除（二次确认弹窗，级联删除消息并清理临时空间）。
- **悬停信息卡**：鼠标悬停 `.topic-item` 时，在视口安全位置通过 Portal 展示完整标题、状态/置顶/分组徽章、关联任务、消息数、解析进度、消息预览及创建/更新时间。
- **自适应输入框**：`ExplorePage` 与 `CopilotChat` 均使用 `AutoGrowTextarea`，支持 `Enter` 发送（忽略 IME 组合态）、`Shift+Enter` 换行、自动撑高至上限后滚动并随清空回弹。

### 3. 约束
- 采用 Drizzle 正式增量迁移（`ALTER TABLE ai_sessions ADD ...`），不重建表、不丢失既有数据；
- 零新增未注册 `@keyframes`，零硬编码色值，零新增 `LEGACY_ALLOWLIST`；
- 隔离测试使用临时 SQLite + 临时 Vault。

### 4. 方案
1. **共享契约**：扩展 `SessionSchema`（`title`、`topicGroup`、`pinned`）与 `CreateSessionInputSchema`，新增 `UpdateSessionInputSchema` 与 `DeleteSessionResponseSchema`。
2. **数据库迁移**：`aiSessions` 新增 `title`、`topic_group`、`pinned`，由 `drizzle-kit generate` 生成增量迁移 `0007_simple_raider.sql`。
3. **后端服务与路由**：`session-service.ts` 扩展 `createSession`、`querySessionHistory`（置顶优先排序、关键词匹配标题与分组），新增 `updateSession`、`deleteSessionPermanently`；`sessions-parse.ts` 注册 `PATCH /api/v1/sessions/:id` 与 `DELETE /api/v1/sessions/:id`。
4. **前端实现**：
   - `ui-store.ts` 新增 `sidebarCollapsed`（持久化）、`flashPoolOpen`、`pendingExploreDraft`；
   - `AppShell.tsx` / `app-shell.css` / `Topbar.tsx` / `Sidebar.tsx` 支持桌面端主侧栏平滑隐藏/展开；
   - 新增通用组件 `AutoGrowTextarea.tsx` 并接入 `ExplorePage.tsx` 与 `CopilotChat.tsx`；
   - `ExplorePage.tsx` + `explore-topics-utils.ts` + `explore.css` 实现课题分组/置顶/归档视图、操作菜单与弹窗、Portal 悬停信息卡、卡片化输入容器 `.explore-composer-card` 与画布卡片 `.cv-card`。

### 5. 测试用例
| 编号 | 类型 | 输入/操作 | 预期结果 | 结果 |
|---|---|---|---|---|
| T1 | 自动化（Server 隔离库） | `apps/server/tests/phase3-session-management.test.ts` | 置顶排首位、重命名/分组/清除分组/归档/恢复持久化、永久删除级联删消息、缺失 session 返回 404 | 通过（2/2） |
| T2 | 自动化（Web 单测） | `apps/web/tests/explore-topics.test.ts` | 标题优先级解析、置顶优先、分组排序、归档隔离与关键词筛选 | 通过（2/2） |
| T3 | 自动化（全仓门禁） | 根目录 `npm run verify` | guardrails OK + Web 13 文件 53/53 + Server 32 文件 92/92 + Python 25/25 | 通过（退出码 0） |

### 6. 验收标准
- [x] `ai_sessions` 增量迁移 `0007_simple_raider.sql` 正常应用且既有迁移测试全绿
- [x] 课题支持置顶、重命名、分组、归档/恢复、永久删除与悬停基本信息卡
- [x] 桌面端左侧主导航栏支持隐藏与展开并持久化状态
- [x] 探索页与副驾驶输入框支持 `Enter` 发送、`Shift+Enter` 换行及高度自适应
- [x] `npm run verify` 全绿

### 7. 实施记录与验证
- 主要改动：`packages/shared/src/contracts/sessions.ts`、`apps/server/src/db/schema.ts`、`apps/server/drizzle/0007_simple_raider.sql`、`apps/server/src/domain/session-service.ts`、`apps/server/src/routes/sessions-parse.ts`、`apps/server/tests/phase3-session-management.test.ts`、`apps/web/src/design-system/AutoGrowTextarea.tsx`、`apps/web/src/stores/ui-store.ts`、`apps/web/src/api/client.ts`、`apps/web/src/app/{AppShell,Topbar,Sidebar,CopilotChat}.tsx`、`apps/web/src/app/app-shell.css`、`apps/web/src/pages/{ExplorePage.tsx,explore-topics-utils.ts,explore.css}`、`apps/web/tests/explore-topics.test.ts`。
- `npm run verify`：退出码 0（2026-12-20，guardrails OK，Web 53/53，Server 92/92，Python 25/25）。

### 8. 风险与未决
- 真实浏览器 E2E 验证已随切片 2（`REQ-20261220-07`）全部通过（`errors: []`）：主侧栏隐藏/展开（`1192px → 1440px` 恢复正常）、课题悬停信息卡、置顶/重命名/分组/归档/永久删除及刷新持久化、`AutoGrowTextarea` `Shift+Enter` 换行撑高（`28px → 86px`）与 `Enter` 发送清空回弹均符合预期。
