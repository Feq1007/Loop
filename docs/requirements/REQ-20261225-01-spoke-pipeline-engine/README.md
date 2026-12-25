# REQ-20261225-01 Spoke 流程插件契约与通用流水线工坊引擎（Phase 4 切片 4.1）

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261225-01 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `packages/shared`、`plugins/*`、`apps/server`、`apps/web` |
| 提出日期 | 2026-12-25 |
| 来源 | 重构总计划 Phase 4 切片 4.1 |

### 1. 需求背景

Phase 3（个人主控台 Hub 6 大闭环）已全部收官，但垂直工坊（Spoke）仍停留在占位页 `SpokePlaceholder.tsx`：

1. `PluginManifestSchema` 仍是 v3.0 形态，缺少 `icon`、`hueToken`、`pipeline.stages[]`、`externalEntries` 与声明式 SDUI 指标配置；
2. `plugin-host.ts` 的 `buildMobileHubCard` 与前端 `Sidebar.tsx` 仍存在按 `pluginId` 的硬编码分支；
3. 缺少「工坊步骤勾选 / 产出物登记 / AI 筹备 / 一键推入唯一日历」并实时经 SSE 双向回流 Hub 的通用流水线引擎；
4. 尚未在 `CONTEXT.md` 投影工坊流水线状态，也未打通 `ownerPluginId` 自动绑定。

### 2. 场景

- **典型场景**：
  - 用户从侧栏或空间切换器进入任意 Spoke 工坊，看到由 `manifest.json` 驱动的阶段流水线、指标卡、项目列表、产出物清单与安全外部入口按钮；
  - 新建工坊项目自动写入 `ownerPluginId` 并初始化 `pipeline_state`；勾选阶段（`check` 直接切换，`file/link/note` 走 `ClosureProofDialog`）实时回流核心任务 `progress`、`status`、`conclusionsJson` 与磁盘 `CONTEXT.md`；
  - 一键将项目/阶段按个人可支配时段自动无冲突推入唯一日历，或手动选时段；
  - 阶段内一键登记 Markdown/Vault 产出物、触发 `ai-prep` 生成关联任务与阶段 `agentId` 的探索会话、或打开外部 Agent MCP 交接弹窗；
  - 后续新增纯声明式插件（如 `wechat-writer`）无需修改 `apps/server/src` 或 `apps/web/src` 即可运行完整流水线与移动端 SDUI 卡片。
- **边界场景**：
  - `categoryDir` 不在 `CATEGORY_MAP` 的新插件建任务时统一落入 `09_其他` 并保留 `ownerPluginId = plugin.id`；
  - 从「01 探索与设计」挂载 `studioId` 立项后，任务自动写入 `ownerPluginId = studioId`；
  - 自动推入唯一日历在 14 天可支配时段内找不到空档时显式报错 `NO_AVAILABLE_SCHEDULE_SLOT`，绝不静默重叠。
- **失败/安全场景**：
  - `PluginManifestSchema` 拒绝幽灵字段、硬编码色值 `hueToken: "#ff0000"`、`http://`/`javascript:`/`data:`/`file:` 外部链接与重复 `stageId`；
  - 阶段 `link` 完成证明校验 `http(s)://`，`file` 完成证明要求非空引用；
  - 产出物登记拦截路径穿越与非法文件名；
  - `command_template` 与 `vault_dir` 仅作前端一键复制模板，绝不在后端执行。

### 3. 约束

- 严格遵循 `AGENTS.md` 单切片顺序：Shared 契约 → Server + 隔离库单测 → Web + 前端单测 → `npm run verify`。
- 不改动 `apps/mobile/`、`legacy/`、`docs/archive/`、`data/workbench.db`、`vault_sandbox/`。
- 不新增 `scripts/guardrails.mjs` 的 `LEGACY_ALLOWLIST`。
- 前端禁止硬编码色值（只用 `tokens.css` 变量）、禁止原生 `<select>` / `type="date"` / `type="time"`、禁止 `dangerouslySetInnerHTML`。

### 4. 方案

1. **Shared 契约**：升级 `packages/shared/src/plugin-manifest.ts`（图标/色令牌/外部入口/流水线阶段/SDUI Schema）与 `packages/shared/src/contracts/plugins.ts`（通用 Spoke 流水线 API 契约）。
2. **Plugin Manifest 升级**：补齐 `video-studio`、`dev-studio`、`wealth-ledger`、`reading` 四个插件的 `icon`、`hueToken`、`pipeline`、`ui.web.viewMode`/`slotId`、`ui.mobile.sdui`。
3. **Server**：
   - 拆分无环注册表 `apps/server/src/plugins/plugin-registry.ts`，重构 `plugin-host.ts` 的 `buildMobileHubCard` 消除全部 `if (pluginId === ...)` 硬编码；
   - 在 `task-service.ts`、`explore-state-service.ts`、`vault-projector.ts` 打通 `ownerPluginId` 与 `CONTEXT.md` `## Spoke Pipeline` 投影；
   - 新增 `apps/server/src/domain/spoke-pipeline-service.ts` 并在 `apps/server/src/routes/plugins-extensions.ts` 暴露 6 个 REST 路由。
4. **Web**：
   - 新增 `spoke-meta.ts`（图标/色令牌/安全外部入口解析）与 `SpokeSlotRegistry.ts`（自定义槽位扩展点）；
   - 新增通用工坊工作台 `SpokeWorkspacePage.tsx` + `spoke-workspace.css`，替换并删除 `SpokePlaceholder.tsx`；
   - 改造 `Sidebar.tsx`（动态图标/色令牌 + Spoke 阶段导航）与 `sse-bridge.ts`（Hub ⇄ Spoke 双向实时失效刷新）。

### 5. 测试用例

| 用例 | 类型 | 输入/步骤 | 预期结果 | 证据与结果 |
|---|---|---|---|---|
| 4 个仓库插件 manifest + 负向安全校验 | 自动化（Vitest 隔离库） | `apps/server/tests/phase4-spoke-pipeline.test.ts` | 4 个 manifest 校验通过；拒绝 `#ff0000`、`javascript:`、`http://`、重复 `stageId` 与幽灵字段 | 通过（server 44/129） |
| 去硬编码 `buildMobileHubCard` | 自动化（Vitest 隔离库） | 4 个现有插件 + 虚拟 `demo-writer` | 全部返回合法 `MobileHubCardSchema` | 通过（server 44/129） |
| Spoke 流水线全闭环与负向路径/URL/乐观锁检查 | 自动化（Vitest 隔离库） | 建任务 → 非法 `link`/过期版本 → 阶段完成 → 非法路径/Markdown 产物 → 自动推入日历 → `ai-prep`（`runTurn: false`） | `ownerPluginId`、`tasks.progress`/`status`、`CONTEXT.md`、`schedule_allocations`（符合个人可支配时段）同步；非法 URL/路径穿越返回 400、版本冲突返回 409 | 通过（server 44/129） |
| 零核心代码新插件预验证 | 自动化（Vitest 隔离库） | 临时 `demo-writer/manifest.json`（`09_其他`） | 发现、workspace、建任务、阶段推进、排期、mobile hub-card 全通 | 通过（server 44/129） |
| 前端元信息、外部入口安全解析与 SSE 失效 | 自动化（Vitest） | `apps/web/tests/spoke-workspace.test.ts` | 白名单图标/色令牌/安全链接/复制模板/handoff 正确；SSE 事件正确失效 `['spoke-workspace']` 等键 | 通过（web 18/66） |
| 全仓门禁 | 自动化 | `npm run build:shared && npm run build:web && npm run verify` | 退出码 `0`（guardrails + server + web + python 全绿） | 通过（`[verify] ALL GREEN`） |

### 6. 验收标准

- [x] `PluginManifestSchema` 与 `contracts/plugins.ts` 完成升级并编译通过。
- [x] 4 个现有插件 `manifest.json` 通过新版严格校验。
- [x] `plugin-host.ts` 与 `Sidebar.tsx` 移除全部按 `pluginId` 硬编码分支。
- [x] 通用 Spoke 流水线 6 个后端 API 与前端 `SpokeWorkspacePage` 完整可用并经 SSE 双向同步 Hub。
- [x] 负向用例（非法 `hueToken`/URL/重复 `stageId`/路径穿越/非法阶段链接/乐观锁冲突）全部拦截。
- [x] `npm run build:shared && npm run build:web && npm run verify` 退出码 `0`。

### 7. 实施记录与验证

- **共享契约**：`packages/shared/src/plugin-manifest.ts`、`packages/shared/src/contracts/plugins.ts`。
- **插件声明**：`plugins/video-studio/manifest.json`、`plugins/dev-studio/manifest.json`、`plugins/wealth-ledger/manifest.json`、`plugins/reading/manifest.json`。
- **后端改动**：新增 `apps/server/src/plugins/plugin-registry.ts`、`apps/server/src/domain/spoke-pipeline-service.ts`、`apps/server/tests/phase4-spoke-pipeline.test.ts`；修改 `apps/server/src/plugins/plugin-host.ts`、`apps/server/src/domain/task-service.ts`、`apps/server/src/domain/explore-state-service.ts`、`apps/server/src/domain/vault-projector.ts`、`apps/server/src/routes/plugins-extensions.ts`。
- **前端改动**：新增 `apps/web/src/components/spoke-meta.ts`、`apps/web/src/pages/spoke/SpokeSlotRegistry.ts`、`apps/web/src/pages/SpokeWorkspacePage.tsx`、`apps/web/src/pages/spoke-workspace.css`、`apps/web/tests/spoke-workspace.test.ts`；修改 `apps/web/src/api/client.ts`、`apps/web/src/api/sse-bridge.ts`、`apps/web/src/app/AppShell.tsx`、`apps/web/src/app/Sidebar.tsx`、`apps/web/src/components/ExternalAgentHandoffDialog.tsx`；删除 `apps/web/src/pages/SpokePlaceholder.tsx`。
- **修复过程**：首轮 `build:web` 捕获 3 处类型/导入问题（`taskClosureTarget.task.*`、`SegmentedControl` 元组 `options` 以及 `tests/spoke-workspace.test.ts` 相对路径），修正后一次通过全部编译与测试。
- **最终门禁**：`npm run build:shared && npm run build:web && npm run verify` 退出码 `0`（`[verify] ALL GREEN`）：
  - `guardrails.mjs`：`OK`（`LEGACY_ALLOWLIST` 维持仅 `corsReflection: apps/server/src/config.ts 1/1`）
  - Web Vitest：`18 passed (18)`，`66 passed (66)`
  - Server Vitest：`44 passed (44)`，`129 passed (129)`
  - Python unittest：`Ran 36 tests in 7.949s`，`OK`
- **提交状态**：改动位于工作区（未提交，待确认后按切片提交）。

### 8. 风险与未决

- `video-studio` / `dev-studio` / `wealth-ledger` / `reading` 的自定义重交互槽位将在切片 4.2 / 4.3 挂载，当前 `SpokeSlotRegistry` 保持空表，先由通用流水线壳子完整承接；
- `dev-sandbox-service.ts` 敏感环境变量剥离将在切片 4.2 独立收口。
