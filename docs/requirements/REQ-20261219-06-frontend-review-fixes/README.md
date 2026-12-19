# REQ-20261219-06 Phase 2 前端复核问题修复

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261219-06 |
| 状态 | 已完成（2026-12-19） |
| 优先级 | P2 |
| 涉及模块 | `apps/web`（仅前端）、`docs/` |
| 提出日期 | 2026-12-19 |
| 来源 | 对 Phase 2 / REQ-20261219-05 交付代码复核后列出的 5 项遗留问题 |
| 关系 | 修正 [REQ-20261219-05](../REQ-20261219-05-loop-latest-design-fidelity/README.md) 与 [REQ-20261219-04](../REQ-20261219-04-phase2-react-shell/README.md) 交付后的文案、交互与代码整洁性问题；不改变 Phase 2 范围，不提前进入 Phase 3 |

### 1. 需求背景

Phase 2 视觉纠偏提交（`0817665`）完成后复核发现 5 个非阻断问题：

1. 顶栏搜索文案「或问 AI」与今日输入框占位符「或输入 / 唤起能力…」暗示了尚未实现的 AI 对话 / 斜杠命令能力，与「不伪造 AI 能力」原则不符；
2. 模块占位页的「查看系统状态」按钮实际跳回 `today`，文案与行为不一致；
3. `DesignSystemPage.tsx` 与 `design-system.css` 没有任何路由或 import，属于不可达的死代码，同时需求记录里把它当作设计系统验证页；
4. `apps/web/src/app/search.ts` 手写了 5 个搜索 DTO 接口，没有从 `packages/shared` 契约推导，存在与共享契约漂移的风险；
5. 时间记录弹层的时间构成列表用 `part.title` 作为 React key，不同任务同名时会冲突。

### 2. 场景

1. 用户看到顶栏搜索与今日输入框时，不应被引导去期待不存在的 AI 问答或斜杠命令；
2. 用户在 Phase 3 占位页点击「查看系统状态」应进入系统状态页；
3. 仓库中不应保留无法通过任何入口访问的页面与仅被它引用的样式；
4. 共享契约字段变化时，Web 搜索 DTO 应在编译期跟随，而不是依赖手写副本；
5. 时间记录中出现同名任务时，时间构成条与图例的 React key 应保持唯一。

### 3. 约束

- 仅修改 `apps/web/src` 与 `docs/`，不新增 API、不修改共享契约、不新增后端路由或表；
- 不降低任何既有测试断言与守卫规则，不新增 `LEGACY_ALLOWLIST`；
- 不修改 `docs/archive/`、`legacy/v2/`、`apps/mobile/`，不恢复旧静态前端；
- 不改变已有真实 API 接线、SSE 鉴权方式与 Phase 2 视觉基线；
- 不引入新的运行时依赖。

### 4. 方案

1. **文案修正**：`Topbar.tsx` 搜索触发器的 `aria-label` 与可见文案改为真实搜索范围「任务、目标、记忆、会话与知识库」；`TodayPage.tsx` 输入框占位符改为「记下一个闪念或任务，回车保存…」。
2. **按钮行为修正**：`ModulePlaceholder.tsx` 的「查看系统状态」改为 `navigateHub('system')`，并同步段落文案。
3. **删除死代码**：移除 `apps/web/src/pages/DesignSystemPage.tsx` 与 `apps/web/src/pages/design-system.css`（无入口、无引用）；设计系统验证改由既有 `tokens.test.ts` / `motion.test.ts` 与需求文档中的浏览器证据承担，历史需求记录不改写。
4. **共享契约推导**：`search.ts` 的 5 个 `Search*Record` 类型改为 `Awaited<ReturnType<typeof api.*>>[number]` 的 `Pick`，字段名与类型以 shared schema 解析结果为准；保留 `SearchFetchers` 注入接口供测试替换。
5. **React key 修正**：`TimeRecordsDialog.tsx` 的时间构成分组补充 `key`（`taskId ?? title`），时间条与图例都用 `part.key`。

### 5. 测试用例

| 用例 | 内容 | 方式 | 输入与预期 | 结果 |
|---|---|---|---|---|
| TC-FX-01 | 全量门禁 | 命令 | `npm run verify` 退出码 0；shared → guardrails → Web 构建/测试 → Core 构建/测试 → Python 全部通过 | 通过；Web 27/27（6 文件）、Core 76/76（26 文件）、Python 25/25；ALL GREEN |
| TC-FX-02 | 误导文案清除 | 命令 | 在 `apps/web/src` 搜索 `问 AI`、`唤起能力`，预期 0 命中 | 通过；0 命中 |
| TC-FX-03 | 按钮跳转 | 代码检查 | `ModulePlaceholder.tsx` 中「查看系统状态」对应的 `onClick` 为 `navigateHub('system')`，不再跳 `today` | 通过；[ModulePlaceholder.tsx:48](../../../apps/web/src/pages/ModulePlaceholder.tsx#L48) |
| TC-FX-04 | 死代码清除 | 命令 | `apps/web/src` 内 `DesignSystemPage` / `design-system.css` 引用为 0，两个文件不存在，构建通过 | 通过；引用 0 命中、两文件不存在、Web 构建通过 |
| TC-FX-05 | 搜索类型推导 | 命令 + 已有单测 | `tsc --noEmit` 通过，`tests/search.test.ts` 4/4 通过，且 `search.ts` 不再手写 DTO 字段定义 | 通过；Web 构建（含 `tsc --noEmit`）通过、search 4/4 |
| TC-FX-06 | React key 唯一性 | 代码检查 | `TimeRecordsDialog.tsx` 时间构成 map 的 key 使用 `part.key`（`taskId ?? title`），不再只用标题 | 通过；[TimeRecordsDialog.tsx:129](../../../apps/web/src/components/TimeRecordsDialog.tsx#L129)、[TimeRecordsDialog.tsx:147](../../../apps/web/src/components/TimeRecordsDialog.tsx#L147) |
| TC-FX-07 | 守卫与工作区 | 命令 | guardrails 仅既有 `corsReflection 1/1`，无新增白名单；verify 后 `git status` 干净（dist 被忽略） | 通过；guardrails 仅 `corsReflection 1/1`，verify 后仅有本切片预期改动，dist 被忽略 |

### 6. 验收标准

- [x] 顶栏与今日输入框不再出现「问 AI」「/ 唤起能力」等未实现能力文案；
- [x] 模块占位页「查看系统状态」跳转到系统状态页；
- [x] `DesignSystemPage.tsx` 与 `design-system.css` 已删除，仓库无引用；
- [x] 搜索 DTO 类型从 `api` 的 shared 契约结果推导，Web 测试全部通过；
- [x] 时间构成列表 key 使用稳定唯一键；
- [x] `npm run verify` 全部通过，需求索引与本记录已回填；
- [x] 无新增接口、无共享契约变更、无新增白名单项。

### 7. 实施记录与验证

- **实现提交**：`fix(phase2): resolve frontend review findings`（提交号 `§COMMIT§`，本行由后续文档提交回填）。
- **代码改动**：
  - [Topbar.tsx](../../../apps/web/src/app/Topbar.tsx) 搜索触发器 `aria-label` / 可见文案改为真实搜索范围「任务、目标、记忆、会话与知识库」；
  - [TodayPage.tsx](../../../apps/web/src/pages/TodayPage.tsx) 输入框占位符改为「记下一个闪念或任务，回车保存…」；
  - [ModulePlaceholder.tsx](../../../apps/web/src/pages/ModulePlaceholder.tsx) 「查看系统状态」改为跳转 `system`，并同步说明文案；
  - 删除 `apps/web/src/pages/DesignSystemPage.tsx` 与 `apps/web/src/pages/design-system.css`（无 import、无路由、无引用）；
  - [search.ts](../../../apps/web/src/app/search.ts) 5 个 `Search*Record` 类型改为从 `api` 返回值的 shared 契约类型推导（`Pick`），不再手写字段；
  - [TimeRecordsDialog.tsx](../../../apps/web/src/components/TimeRecordsDialog.tsx) 时间构成分组补充 `key`（`entry.taskId ?? entry.title`），时间条与图例改用 `part.key`。
- **未改动**：`apps/server`、`packages/shared`、`scripts/guardrails.mjs`、`LEGACY_ALLOWLIST`；无新增 API/表/依赖。
- **验证命令**：
  - `npm run verify` → **ALL GREEN**：
    - guardrails OK（仅既有 `corsReflection 1/1`）；
    - Web 类型检查 + Vite 构建通过；
    - Web Vitest **27/27（6 文件）**；
    - TypeScript Core Vitest **76/76（26 文件）**；
    - Python compileall + unittest **25/25**。
  - 复核命令：`apps/web/src` 搜索 `问 AI|唤起能力` 0 命中；`DesignSystemPage|design-system\.css` 引用 0 命中；两个文件不存在；`ModulePlaceholder.tsx:48` 为 `navigateHub('system')`；`TimeRecordsDialog.tsx:129/147` 使用 `part.key`。
- **文档同步**：需求索引 [docs/requirements/README.md](../README.md)、[docs/需求文档.md](../../需求文档.md) 与 [docs/refactor/README.md](../../refactor/README.md) 已登记本需求。

### 8. 风险与未决

- 删除 `DesignSystemPage` 后，设计系统组件的交互演示不再有独立页面；REQ-20261219-04/05 中的历史记录保留原文（作为当时的实施证据），后续如需可视化设计系统验证页，应在独立的设计系统切片中按路由规划重新实现；
- 本次仅修复复核列出的 5 项；Phase 3 业务页、真实 AI 对话、提案审批等仍按原计划留待后续阶段；
- 浏览器端交互未重新做截图回归；本次改动不涉及布局与样式，`npm run verify` 的 Web 构建与类型检查足以覆盖，后续 Phase 3 切片再统一做浏览器验收。
