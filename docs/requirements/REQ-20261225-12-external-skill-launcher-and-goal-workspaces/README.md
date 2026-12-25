# REQ-20261225-12 切片 1：标准探索/目标 Skill、目标专属目录、AI Coding APP 一键启动器与交互式 MCP

### 0. 元信息
| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261225-12 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `runtime/skills`, `packages/shared`, `apps/server` (`workspace-launcher-service`, `goal-service`, `mcp/stdio-bridge.mjs`, `mcp/server.ts`, `routes/mcp.ts`, `routes/workspace-launcher.ts`, `routes/api.ts`, `routes/goals-schedule.ts`, `tool-gateway-service.ts`) |
| 提出日期 | 2026-12-25 |
| 来源 | 用户明确转型方向：工作台只负责结构化任务/目标/日程 + 目录交接 + 标准 Skill + MCP/API，探索与重执行全部交给外部 AI Coding APP |

### 1. 需求背景
此前系统试图把 AI 聊天与解析执行都塞进网页后端，但用户实际需要的是：
1. 极简任务/目标/日程工作台 + 一键打开本机 AI Coding APP（首选 Antigravity `agy` / 桌面端，支持 Codex、VS Code、Orca、Claude Code、文件管理器）。
2. 闪念探索进入临时目录 `_explore_tmp/<IDEA编号>_<标题>/`，自动加载标准探索 Skill 与用户画像 `BRIEF.md`，链接解析/下载/调研全部在外部工具里完成。
3. 敲定目标后调用 MCP 接口一步保存目标/阶段/任务、检查排期，并自动建立专属目标目录 `goals/<YYYYMM>_<编号>_<标题>/`、迁移讨论资料。
4. 外部交互式 MCP 默认采用「交互直写」（`interactive_direct`），同时支持在系统设置切换「全量走审批提案」（`proposal_gate`）；`X-Capability-Token` 仍严格经过 ToolGateway 防火墙。

### 2. 场景
- **典型场景 1（一键探索闪念）**：`POST /api/v1/explore/prepare` 创建或复用 `01_idea记录` 闪念任务与 `_explore_tmp/<...>/` 目录，写入 `materials/`、`notes/`、`.agents/skills/workplatform-explore-to-goal/SKILL.md`、`AGENTS.md`、`BRIEF.md`、`.mcp.json`（零密钥），并用参数数组（`shell: false`）拉起外部 AI Coding APP。
- **典型场景 2（敲定并迁移为目标专属目录）**：在外部 AI 中确认后调用 MCP `workbench.goals.crystallize_from_explore`（或 `POST /api/v1/goals/crystallize`），自动创建目标、阶段、任务、依赖，建立 `goals/<YYYYMM>_<G编号>_<标题>/`，拷贝探索资料至 `materials/`，标记原闪念完成，可选排期检查/锁定与提出记忆候选。
- **典型场景 3（继续/新开目标会话）**：`POST /api/v1/launcher/open` 对 `goal` 直接打开目标专属目录（支持 `newSession: false` 继续或 `true` 新开），对 `task` 自动解析关联目标目录并写入 `CURRENT_FOCUS.md`。
- **典型场景 4（MCP 权限模式切换）**：`stdio-bridge.mjs` 在未显式传入 `WORKPLATFORM_CAP_TOKEN` / `WORKPLATFORM_INTERNAL_SECRET` 时自动读取仓库 `.env` 的 `WORKPLATFORM_INTERNAL_SECRET` 并附带 `X-Mcp-Client: external-interactive`；服务端默认 `interactive_direct`，切到 `proposal_gate` 时写工具拦截生成提案。

### 3. 约束
- 绝不在 `.mcp.json`、`BRIEF.md`、`GOAL.md` 或启动子进程环境变量中写入或泄露任何密钥（`WORKPLATFORM_INTERNAL_SECRET`、`DEEPSEEK_API_KEY`、`OPENAI_API_KEY` 等）。
- 外部进程启动禁止 `shell: true`，必须使用参数数组并清洗传给 `wt.exe` 的 `;` 字符。
- 保持 `X-Capability-Token` ToolGateway 防火墙与全部既有安全测试 100% 通过。
- 不新增 `guardrails.mjs` 白名单项；`runtime/skills/` 文件名不含 `smoke_` 或 `_nfpi`。

### 4. 方案
1. 新增两份标准 Skill：`runtime/skills/workplatform-explore-to-goal.md`、`runtime/skills/workplatform-goal-execution.md`。
2. 新增共享契约 `packages/shared/src/contracts/workspace-launcher.ts` 并扩展 `goals.ts`（`workspacePath`）。
3. 实现 `apps/server/src/domain/workspace-launcher-service.ts`，支持偏好持久化（`pref_workspace_launcher`）、自定义 `workspaceRoot`、本机 AI Coding APP 探测、`_explore_tmp` 与 `goals` 目录生成、资料迁移与测试钩子。
4. 升级 `stdio-bridge.mjs`、`routes/mcp.ts`、`mcp/server.ts`（新增 `workbench.schedule.check`、`workbench.goals.crystallize_from_explore`、`workbench.goals.get_workspace`、`workbench.explore.list_ideas`）及 `tool-gateway-service.ts`（3 个新 R0 工具加入只读白名单）。
5. 新增路由 `apps/server/src/routes/workspace-launcher.ts` 并挂载于 `api.ts`，在 `routes/goals-schedule.ts` 创建目标后同步确保专属目录。

### 5. 测试用例
自动化测试：`apps/server/tests/opt-slice-e-workspace-launcher-and-skills.test.ts`
1. `GET /api/v1/launcher/apps` 与 `PUT /api/v1/launcher/prefs`（设置临时目录作为 `workspaceRoot`）。
2. `POST /api/v1/explore/prepare` 创建 `_explore_tmp/...` 与全部脚手架文件，校验 `.mcp.json` 不含密钥，且 mocked launcher 收到剥离敏感 env 的参数。
3. 在 `materials/research.md`、`notes/plan.md` 写入调研文件 → 调用 `workbench.schedule.check` → 调用 `workbench.goals.crystallize_from_explore` 创建目标/任务/专属目录并验证资料迁移与原闪念闭环。
4. `POST /api/v1/launcher/open` 测试 `goal`（`newSession: false`/`true`）与 `task`（生成 `CURRENT_FOCUS.md` 并定位目标目录）。
5. 验证 `X-Mcp-Client: external-interactive` 在 `interactive_direct` 下直写生效、在 `proposal_gate` 下生成待审批提案。

### 6. 验收标准
- [x] 两份标准 Skill 入库 `runtime/skills/`。
- [x] 探索临时目录与目标专属目录按规则生成且可自定义根目录。
- [x] 资料自动迁移、排期检查与 MCP 工具全通。
- [x] `interactive_direct` 与 `proposal_gate` 双模式工作正常且不破坏 CapabilityToken 防火墙。
- [x] `npm run verify` 全绿。

### 7. 实施记录与验证
- 分支：`refactor/v3.5-unified`
- 基线提交：`7bc0e3c`（优化切片 D）
- 实际改动：
  - `runtime/skills/workplatform-explore-to-goal.md`、`workplatform-goal-execution.md`：标准探索转目标与目标目录执行 Skill。
  - `packages/shared/src/contracts/workspace-launcher.ts`、`index.ts`、`goals.ts`：启动器/探索工作区/立项迁移契约与目标 `workspacePath`。
  - `apps/server/src/domain/workspace-launcher-service.ts`、`routes/workspace-launcher.ts`、`routes/api.ts`、`routes/goals-schedule.ts`、`domain/goal-service.ts`：偏好持久化、本机 AI Coding APP 探测、`_explore_tmp/` 与 `goals/` 目录生成、资料无嵌套迁移（扁平化顶层 `materials/`）、任务焦点与启动器调用（`shell: false` + 敏感环境变量剥离）。
  - `apps/server/src/mcp/stdio-bridge.mjs`、`routes/mcp.ts`、`mcp/server.ts`、`tool-gateway-service.ts`：`.env` 自动读取秘钥与 `X-Mcp-Client: external-interactive` 标记、`interactive_direct`/`proposal_gate` 双模式、4 个新 MCP 工具（3 个 R0 加入只读白名单）。
  - `apps/server/tests/opt-slice-e-workspace-launcher-and-skills.test.ts`：全链路隔离单测。
- 验证命令与结果：
  - 定向单测：`npm --prefix apps/server exec vitest run tests/opt-slice-e-workspace-launcher-and-skills.test.ts` → `Test Files 1 passed (1)`、`Tests 1 passed (1)`。
  - 全量门禁：`npm run verify` → `[guardrails] OK`、Web `20 passed (20) / 73 passed (73)`、Server `53 passed (53) / 143 passed (143)`、Python `Ran 36 tests in 0.644s`、Mobile `# pass 4`（含 typecheck）、`[verify] ALL GREEN`。
  - 注：提交号在本次提交后以 git log 为准（`feat(workspace,mcp): add AI Coding App launcher, standard explore/goal skills and dedicated goal directories (REQ-20261225-12)`）。

### 8. 风险与未决
- 不同 AI Coding APP 对「继续上一次会话」的 CLI 参数支持不同（`agy --continue`、`codex resume --last` 均支持；桌面 GUI 类应用仅支持打开对应目录窗口）。
