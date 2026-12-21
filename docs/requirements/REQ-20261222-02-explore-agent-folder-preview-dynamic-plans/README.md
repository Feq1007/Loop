# REQ-20261222-02 探索 Agent 提示词优化、文件夹资料浏览与动态可变方案

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261222-02 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `runtime/`、`apps/server`、`apps/web` |
| 提出日期 | 2026-12-22 |
| 来源 | 用户实测反馈 #2、#3、#4 与会话诊断报告 `session-本周内完成电脑的工具整理-20261222-0043.md` |

### 1. 需求背景

1. 「01 探索与设计」在无 URL 升维对话时误路由给 `general_executor_agent`，导致首轮直接抢跑拆解待办与发起排期审批，违背「先讨论收敛再规划」的要求。
2. 右侧「意图与资料」无法浏览已生成的关联任务文件（如 `notes/需求探索_对话记录.md`、图片等），也缺乏文件夹树形预览，且 Markdown 文档仅以纯文本 `<pre>` 显示。
3. 推荐方案 A/B/C 此前固定写死 3 个模板化步骤，无法根据当前对话诉求动态产生不同数量、贴合上下文的可调任务步骤。

### 2. 场景

- **典型场景**：
  - 探索会话默认由 `idea_mentor_agent` 承接，严格按四要素（内容与边界、最终形式、约束与红线、时间与分工）逐轮追问，保留受沙箱限制的本地路径线索到 `notes/需求探索_对话记录.md`，信息充足后才发出「信息已经足够，可以开始规划方案」。
  - 「意图与资料」右下角新增可折叠「资料文件夹浏览」，按 `notes/`、`attachments/`、`parse/` 等文件夹归组，点击 `.md` 用 `MarkdownView` 富文本预览，图片内联预览。
  - 「多方案」按对话要点与助理表格动态生成数量可变、内容差异化的 A/B/C 与迭代方案，详情弹窗支持自由增删、编辑、上移/下移重排步骤。

### 3. 约束

- 不破坏 Vault 路径穿越防护（仅合并会话空间与已关联任务 Vault 目录文件）。
- 严格遵循 `tokens.css` 变量与 `MarkdownView` 零原始 HTML 注入规范。

### 4. 方案

1. **Agent Prompt / Skill 与路由**：
   - 更新 `runtime/agents/idea_mentor_agent.yaml` 与 `runtime/skills/idea-discovery-mentor.md` 固化四条探索铁律。
   - 修复 `apps/server/src/domain/session-service.ts` `handleUserChatTurn`：对 `explore` / `idea` / 空 `agentProfile` 默认路由至 `idea_mentor_agent`。
2. **文件夹预览与 Markdown 渲染**：
   - `getSessionSpaceInfo` 合并已关联任务 `vaultPath` 下的文件（去重、限 200）。
   - `apps/web/src/pages/ExploreWorkspacePanels.tsx` 与 `explore.css` 新增可折叠 `WorkspaceFolderBrowser`；`MaterialPreviewDialog` 对 `.md` 使用 `<MarkdownView />`。
3. **动态可变方案**：
   - `apps/server/src/domain/explore-state-service.ts` 新增 `extractDiscussionPoints`，提取用户要点与助理 Markdown 表格步骤，为 A/B/C/iterate 生成不同数量且贴合上下文的步骤列表。
   - `OptionDetailDialog` 新增上移/下移排序按钮并更新卡片步骤数文案。

### 5. 测试用例

| 用例 | 类型 | 输入/步骤 | 预期结果 | 证据与结果 |
|---|---|---|---|---|
| 关联任务 Vault 文件列举与安全预览 | 自动化（Vitest 隔离库） | `apps/server/tests/phase3-explore-prompt-files-dynamic-plans.test.ts` | `/space` 包含 `notes/需求探索_对话记录.md` 且 `/space/file` 正常读取 | `npm run verify` 通过（`ALL GREEN`） |
| 对话动态方案生成与步骤自由增删 | 自动化（Vitest 隔离库） | 同文件第 2 用例 | A 步骤数 < B <= C，且 B 含对话要点关键词；`PATCH /explore-state` 可缩减至 1 步 | `npm run verify` 通过（`ALL GREEN`） |
| Prompt / Skill 关键约束断言 | 自动化（Vitest） | 同文件第 3 用例 | YAML/MD 包含「严禁抢跑」「信息已经足够」「需求探索_对话记录.md」 | `npm run verify` 通过（`ALL GREEN`） |

### 6. 验收标准

- [x] 探索会话默认走 `idea_mentor_agent`，Prompt/Skill 严格执行先探索后规划与路径线索沉淀。
- [x] 右下角支持可折叠文件夹浏览，`.md` 使用 `MarkdownView` 预览，图片内联显示。
- [x] 多方案步骤数与内容随对话上下文动态变化，支持自由增删、编辑与上下排序。
- [x] `npm run verify` 退出码 `0`（`ALL GREEN`）。

### 7. 实施记录与验证

- **改动文件**：`runtime/agents/idea_mentor_agent.yaml`、`runtime/skills/idea-discovery-mentor.md`、`apps/server/src/domain/session-service.ts`、`apps/server/src/domain/explore-state-service.ts`、`apps/server/tests/phase3-explore-prompt-files-dynamic-plans.test.ts`、`apps/web/src/pages/ExploreWorkspacePanels.tsx`、`apps/web/src/pages/explore.css`。
- **修复过程**：首轮验证修复 `session` → `detail.session` 引用；次轮修复单测中 PATCH 路由 `/explore` → `/explore-state` 后一次性全绿。
- **最终门禁**：`npm run verify` 退出码 `0`（`ALL GREEN`）：guardrails OK，web 17/63，server 42/123，python 36 OK。

### 8. 风险与未决

- 需重启 Python AI Worker（`8001`）以重新加载更新后的 YAML/Skill 文件（将在 Slice C 完成后统一重启）。
