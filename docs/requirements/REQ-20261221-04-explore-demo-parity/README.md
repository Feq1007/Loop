# REQ-20261221-04 「01 探索与设计」工作台对齐 Loop Demo 重写

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261221-04 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `packages/shared`、`apps/server`（Drizzle 迁移 `0008_unusual_raider.sql`）、`apps/web` |
| 提出日期 | 2026-12-21 |
| 来源 | `/goal` 用户指出探索页的意图识别、临时空间展示、约束识别、多方案规划/预览/选择及立项档案与 Loop Demo 不一致，需要按 Demo 重写实现 |

### 1. 需求背景

此前探索页右栏 Tab 0 仅展示静态初始诉求与原始文件路径列表，Tab 1 仅为历史对话回复列表，Tab 2 缺少 Decision Log 与工坊跳转，也没有约束与命中记忆的独立确认机制。需要严格按 Loop Demo 信息架构与交互闭环重写探索工作台，并100% 接入真实 SQLite / Vault / 记忆库 / 目标库，不伪造任何演示数据。

### 2. 场景

- **意图画像与对话确认卡**：AI 基于真实对话与已解析关键词提炼候选意图（`real`/`scope`/`acceptance`/`outOfScope`），对话内渲染 `.intent-proposal-card`，右栏展示清晰度进度条与版本状态；修订已确认意图时归档历史版本并标记 `planStale: true` 阻断旧方案立项。
- **约束与命中记忆独立确认**：从对话提取约束与 `isNew` 新记忆候选，并检索真实记忆库匹配相关记忆；支持逐项确认/忽略及「全部确认」，确认 `isNew` 记忆时自动晋升写入 `memories` 表（`user_confirmed`）。
- **统一资料卡片与预览弹窗**：合并解析任务与临时空间文件为 `.cv-source.material-card`（支持置顶为依据、GitHub 源码包下载、重试、删除、添加链接），点击卡片打开 `MaterialPreviewDialog` 预览原图/解析正文/关键词并支持「引用到对话提问」。
- **多方案规划、预览与门控采纳**：支持 `均衡/省时/体验/低风险` 权重动态打分排序、`卡片/矩阵` 双视图切换、对话/输入框实时迭代生成 D/E 方案；点击方案打开 `OptionDetailDialog`（步骤增删、批注、风险接受、支撑证据）→ 意图未确认或方案过期时严禁立项 → 通过预览步骤选择目标归属（新建含方案阶段/里程碑的目标或归入已有目标）与专业工坊后一键立项。
- **立项档案 Decision Log**：展示采纳方案、时间、决策理由、「查看 02 目标规划」直达按钮、「基于原资料续聊 v2 方案」入口、已挂载工坊卡片及可点击预览的归档原始资料快照。

### 3. 约束

- 正式 Drizzle 迁移（`0008_unusual_raider.sql`），不改启动期表结构脚本。
- `SessionSchema` 保持 strict，`publicSession` 剥离内部 `exploreStateJson` 列。
- 复用既有 `hub-intent.css` 与 `tokens.css` 变量，零硬编码色值、零原始 HTML 注入、零新增 `@keyframes`。

### 4. 方案

1. **数据库与共享契约**：
   - `apps/server/src/db/schema.ts`：`aiSessions` 新增 `exploreStateJson`；生成 `drizzle/0008_unusual_raider.sql`。
   - `packages/shared/src/contracts/sessions.ts`：新增严格 Zod Schema（`ExploreVerifyItemSchema`、`ExploreIntentStateSchema`、`ExploreOptionSchema`、`ExploreArchiveSchema`、`ExploreWorkspaceStateSchema`、`PatchExploreStateInputSchema`、`SynthesizeExploreInputSchema`、`AdoptExploreOptionInputSchema`）。
2. **后端 (`apps/server`)**：
   - 新增 `src/domain/explore-state-service.ts`：提供状态归一化、补丁更新（含意图修订版本归档/`planStale`、`isNew` 记忆晋升）、基于真实会话/解析/记忆的合成与迭代、门控采纳（创建带阶段里程碑的目标 + 迁移资料 + 写入 `archive`）。
   - `src/domain/session-service.ts` & `src/routes/sessions-parse.ts`：`publicSession` 剥离内部列；`getSessionDetail` 返回 `exploreState`；新增 `PATCH /api/v1/sessions/:id/explore-state`、`POST /api/v1/sessions/:id/explore/synthesize`、`POST /api/v1/sessions/:id/explore/adopt`。
3. **前端 (`apps/web`)**：
   - `src/api/client.ts`：接入上述 3 个接口与 `getSessionSpaceTextFile`。
   - 新增 `src/pages/ExploreWorkspacePanels.tsx` 并接入 `src/pages/ExplorePage.tsx` 与 `src/pages/explore.css`（清理旧占位 `JobRow`/`CanvasIntent`/`CanvasOptions`）。

### 5. 测试用例

| 用例 | 类型 | 输入与预期 | 运行方式 | 结果 |
|---|---|---|---|---|
| 意图提炼、约束与新记忆晋升 | 自动化 (Server Vitest) | 含约束与“记住…”语句的会话调用 `synthesize(all)` 后确认 `isNew` 记忆；断言 `memories` 表新增 `user_confirmed` 记录 | `apps/server/tests/phase3-explore-workspace-flow.test.ts` | PASS |
| 意图门控与修订过期保护 | 自动化 (Server Vitest) | 未确认意图采纳返回 `400`；修订已确认意图写入 `history` 且 `planStale=true`，旧方案采纳返回 `400` | `apps/server/tests/phase3-explore-workspace-flow.test.ts` | PASS |
| 方案迭代与采纳创建目标/阶段 | 自动化 (Server Vitest) | `iterate` 生成 D 方案；`adopt(D, createGoal: true, studioId: 'dev-studio')` 生成带阶段/里程碑的目标并写入 `archive` | `apps/server/tests/phase3-explore-workspace-flow.test.ts` | PASS |
| 全量门禁 | 自动化 (`npm run verify`) | 守卫、Web/Server 构建测试、Python compileall/unittest 全绿 | `npm run verify` | ALL GREEN |

### 6. 验收标准

- [x] `ai_sessions.explore_state_json` 经 Drizzle 正式迁移 `0008` 落库
- [x] 对话内意图确认卡、右栏意图画像、约束/命中记忆独立确认全部真实持久化
- [x] 统一资料卡与 `MaterialPreviewDialog` 支持原图/正文预览、置顶与引用提问
- [x] 多方案规划支持权重排序、卡片/矩阵切换、步骤/风险编辑、迭代与门控采纳立项
- [x] 立项档案呈现 Decision Log、工坊跳转、目标直达与原始资料快照
- [x] `npm run verify` 退出码 `0`（ALL GREEN）

### 7. 实施记录与验证

- 分支：`refactor/v3.5-unified`（基于 `e640e10`）
- 变更文件（11 个主要文件）：
  - `packages/shared/src/contracts/sessions.ts`
  - `apps/server/src/db/schema.ts`、`apps/server/drizzle/0008_unusual_raider.sql`、`apps/server/drizzle/meta/{_journal.json,0008_snapshot.json}`
  - `apps/server/src/domain/explore-state-service.ts`（新增）
  - `apps/server/src/domain/session-service.ts`、`apps/server/src/routes/sessions-parse.ts`
  - `apps/server/tests/phase3-explore-workspace-flow.test.ts`（新增）
  - `apps/web/src/api/client.ts`、`apps/web/src/pages/ExploreWorkspacePanels.tsx`（新增）、`apps/web/src/pages/ExplorePage.tsx`、`apps/web/src/pages/explore.css`
- `npm run verify` 实测结果（退出码 `0`，ALL GREEN）：
  - `guardrails.mjs`：`[guardrails] OK`（仅既有 `corsReflection` 1/1）
  - `apps/web`：`tsc --noEmit && vite build` 通过；Vitest **16 files / 60 tests passed**
  - `apps/server`：`tsc` 通过；Vitest **38 files / 108 tests passed**
  - `apps/ai-worker`：`compileall` 通过；unittest **36 tests in 0.542s OK**

### 8. 风险与未决

- 当前探索页「提炼意图 / 生成多方案」采用基于真实对话、解析文档关键词与 SQLite 记忆检索的确定性结构化提炼，零幻觉、离线即时可用；后续如需接入大模型生成更细腻文案，可在不改前端与契约的前提下替换 `explore-state-service.ts` 合成器。
- 接着推进切片 3（修复时间安排全部 Bug 并新增日/周/月/年四视图）。
