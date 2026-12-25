# REQ-20261225-04 `wechat-writer` 零核心代码接入验证与 Phase 4 Exit Gate（切片 4.4）

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261225-04 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `plugins/wechat-writer/`、`apps/server/tests/` |
| 提出日期 | 2026-12-25 |
| 来源 | 重构总计划 Phase 4 切片 4.4 / Exit Gate |

### 1. 需求背景

验证 Phase 4 的核心扩展性目标：新增一个完整的垂直工坊（公众号制作工坊 `wechat-writer`），**只依赖声明式 `manifest.json` + Agent YAML + Markdown Skills，对 `apps/server/src/` 和 `apps/web/src/` 零业务代码修改**，即可自动完成插件发现、运行时注册、通用 6 步流水线、产物登记、Goal 关联、唯一日历排期、`CONTEXT.md` 投影、移动端 SDUI 卡片与记忆候选沉淀。

### 2. 场景

- **典型场景**：
  - 核心自动发现 `plugins/wechat-writer/manifest.json`（总数 `>= 5`），自动注册 `wechat_editor_agent` 与 3 份 Skill；
  - Web 无需任何新路由或新组件，直接通过 `SpokeWorkspacePage` 渲染 6 步流水线、安全外部入口（打开公众平台 `https://mp.weixin.qq.com/`、复制文章目录、交给外部 Agent）与指标卡；
  - 创建一个 Goal 后，在 `wechat-writer` 建文章任务并绑定 Goal → 登记大纲/初稿 Markdown → 完成全部 6 步 → 推入唯一日历 → 核心任务、Goal、Calendar、`CONTEXT.md` 与 `wechat-writer` 作用域记忆全部贯通。

### 3. 约束

- **绝对硬红线**：本切片严禁修改 `apps/server/src/` 或 `apps/web/src/` 中的任何文件，交付前用 `git diff --name-only` 机器确认。
- 严禁把 `workbench.approvals.submit_proposal` 放入 `interrupt_before`。

### 4. 方案

1. 新增 `plugins/wechat-writer/manifest.json`（`viewMode: "generic_pipeline"`、`icon: "pen"`、`hueToken: "--c-review"`、`categoryDir: "09_其他"`、6 步流水线、3 个安全外部入口、SDUI 配置）。
2. 新增 `plugins/wechat-writer/agents/editor-agent.yaml` 与 3 份 Skills：`wechat-topic-outline.md`、`wechat-draft-polish.md`、`wechat-postmortem.md`。
3. 新增隔离库 Exit Gate 验收测试 `apps/server/tests/phase4-wechat-writer-exit-gate.test.ts`。

### 5. 测试用例

| 用例 | 类型 | 输入/步骤 | 预期结果 | 证据与结果 |
|---|---|---|---|---|
| 自动发现与运行时注册 | 自动化（Vitest 隔离库） | `GET /api/v1/plugins`、`listRuntimeAgents()`、`listRuntimeSkills()` | 含 `wechat-writer`（总数 `>= 5`）、`wechat_editor_agent` 与 3 份公众号技能 | 通过（server 47/134） |
| 6 步全闭环与 Hub 回流 | 自动化（Vitest 隔离库） | 建 Goal → 建文章任务绑定 Goal → 登记大纲/初稿 → 完成 6 步 → 推入日历 → 提议 `wechat-writer` 记忆 | `ownerPluginId`、`6/6` 进度、Goal 关联、日历无冲突、`CONTEXT.md` 6 个 `[x]`、记忆入库全通 | 通过（server 47/134） |
| 零核心代码改动证明 | 机器校验 | `git diff --name-only -- apps/server/src apps/web/src` | `CORE_CHANGED_COUNT=0` | 通过（输出 `CORE_CHANGED_COUNT=0`） |
| 全仓门禁 | 自动化 | `npm run verify` | 退出码 `0` | 通过（`[verify] ALL GREEN`） |

### 6. 验收标准

- [x] `apps/server/src/` 与 `apps/web/src/` 零改动。
- [x] `wechat-writer` 通过 `guardrails.mjs` 严格 Schema 校验并被自动发现。
- [x] 6 步流水线全链路回流 Hub（Goal/Task/Calendar/CONTEXT.md/Memory/Mobile SDUI）测试通过。
- [x] `npm run verify` 退出码 `0`。

### 7. 实施记录与验证

- **新增插件**：`plugins/wechat-writer/manifest.json`、`plugins/wechat-writer/agents/editor-agent.yaml`、`plugins/wechat-writer/skills/{wechat-topic-outline,wechat-draft-polish,wechat-postmortem}.md`。
- **Exit Gate 测试**：`apps/server/tests/phase4-wechat-writer-exit-gate.test.ts`（首轮断言误写 `goalDetail.linkedTasks`，对照 `GoalDetailSchema` 修正为 `goalDetail.tasks` 后全绿）。
- **零核心改动验证**：`CORE_CHANGED_COUNT=0`（`apps/server/src/` 与 `apps/web/src/` 无任何变动）。
- **最终门禁**：`npm run verify` 退出码 `0`（`[verify] ALL GREEN`）：guardrails OK，web 19/69，server 47/134，python 36 OK。

### 8. 风险与未决

- Phase 4 收官后，下一阶段为 Phase 5（主动式 AI 哨兵调优 & 唤醒重构 `apps/mobile/`）。
