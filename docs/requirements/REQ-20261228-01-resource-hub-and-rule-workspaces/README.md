# REQ-20261228-01 资源复用中心（工具 / 素材预览 / 技能）与规则驱动一键工作目录生成

### 0. 元信息
| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261228-01 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `packages/shared`, `apps/server`, `apps/web`, `runtime/skills` |
| 提出日期 | 2026-12-28 |
| 来源 | 用户实战痛点复盘：保留旧工作台 `10_工具目录` / `11_素材中心`（含预览）/ `12_技能中心` 资产能力，提供基于规则的一键工作目录生成与任务产物归档，并为后续 AI 接入暴露标准 MCP 接口 |

### 1. 需求背景
用户在日常真实使用工作台时，核心主线是：
`快速记灵感 → 基于规则一键生成分类工作目录（或从灵感转化） → 在 agy 等 AI Coding 工具中打开目录完成任务 → 将可复用产物归档到统一资源中心`。

当前版本存在两个突出缺口：
1. 后端虽已有 `/api/v1/assets` 雏形，但 Web 端缺失**工具中心（`10_工具目录`）**、**素材中心（`11_素材中心`，含图片/视频/音频/PDF/Markdown/代码等预览）**与**技能中心（`12_技能中心`）**，且无法将任务目录里的产物直观归档供下次复用；
2. 此前工作目录生成过度依赖外部 AI 对话后调用立项接口，实际使用不够顺手；需要先恢复**基于规则的 9 分类标准目录一键生成**（`01_idea记录` ～ `09_其他`，自动递增编号与子目录模板），并同步提供同名 MCP 工具，方便后续由 AI 自动调用。

### 2. 场景
- **典型场景 1（基于规则一键创建工作目录）**：用户在「01 探索启动台」选择分类（如 `05_开发计划`）并输入标题（或点击已有闪念卡上的「按规则立项建目录」），系统立即按规则生成 `<root>/05_开发计划/DEV-YYYYMM-NN_<标题>/` 及标准子目录、`README.md`、`CONTEXT.md`、`.mcp.json`，在 SQLite 写入关联任务与可选目标，并可一键用 `agy` 或文件管理器打开。
- **典型场景 2（素材中心浏览与富媒体预览）**：用户在侧栏进入「资源中心 → 素材中心」，可按 7 个标准素材目录（`01_视频素材` ～ `07_自创素材`）切换树形目录/平铺搜索，按媒体类型与收藏筛选；点击素材弹出安全预览弹窗（支持图片缩放/棋盘底纹、Range 206 视频/音频播放、PDF 预览、Markdown 安全渲染与源码切换、JSON 美化与文本/代码复制、键盘 `←`/`→` 切页），并支持编辑标签/备注/收藏与一键打开目录。
- **典型场景 3（任务产物归档至素材中心）**：用户或外部 AI 通过 UI「归档文件到素材中心」或 MCP `workbench.resources.archive_file`，把任务/目标目录中的可复用文件归档进 `11_素材中心/<分类>/`，自动写入 `assets-meta.json` 并同步到 SQLite `assets` 索引。
- **典型场景 4（工具中心与技能中心）**：用户在「资源中心」切换至「工具中心」浏览 `10_工具目录` 与 `software-catalog.json`（支持新增工具、复制启动命令/MCP 配置、查看 README、打开目录）；切换至「技能中心」浏览 `12_技能中心/skills-index.json` 与 `skills/`（支持按场景/GitHub 来源/归档来源筛选、查看 `SKILL.md`、打开目录）。
- **典型场景 5（无损接入旧资产目录）**：在「系统设置」的启动器与目录配置卡中，可将 `resourceHubRoot`（资源中心目录）指向既有资产根目录（如 `D:\1.workplatform`），无需搬迁或覆盖原有文件即可直接浏览与预览。
- **边界/失败场景**：任何路径穿越（`..`、绝对路径越界、`\\0`）、非法分类目录或超限文本读取必须显式拒绝（400/404），绝不泄露目录外文件；HTML/SVG 流式响应附加 `Content-Security-Policy: sandbox` 防止脚本执行。

### 3. 约束
- 严格遵循 Single Slice：`packages/shared` → `apps/server` + 隔离测试 → `apps/web` + 单测。
- 所有新增前后端字段、请求/响应均在 `packages/shared` 用 Zod 定义；业务 API 统一挂载 `/api/v1/*`。
- 严禁未转义的 `innerHTML` / `dangerouslySetInnerHTML`，Markdown 渲染统一复用设计系统 `MarkdownView`。
- 严禁 `shell: true` 启动外部进程；打开文件管理器与外部 AI App 必须使用参数数组并剥离敏感环境变量。
- 生产环境不得静默写死个人盘符路径作为兜底，测试必须使用独立临时目录，不得污染 `data/` 或 `D:\1.workplatform`。
- 不新增 `scripts/guardrails.mjs` 白名单项。

### 4. 方案
1. **共享契约**：新增 `packages/shared/src/contracts/resource-hub.ts`，扩展 `WorkspaceLauncherPrefsSchema` 增加可选 `resourceHubRoot`，定义规则目录、工具中心、素材浏览/预览/元数据/归档、技能中心全套 Zod Schema。
2. **后端领域服务**：新增 `apps/server/src/domain/resource-hub-service.ts`，实现 9 分类目录规则引擎（含序号防冲突、子目录脚手架、关联任务/目标创建、探索目录资料迁移、可选启动外部 App）、工具中心扫描与新建、素材中心树形/平铺浏览与 Range 206 流式/文本预览与元数据读写与产物归档、技能中心索引扫描与 `SKILL.md` 读取。
3. **路由与 MCP**：新增 `apps/server/src/routes/resource-hub.ts` 并注册到 `api.ts`；在 `apps/server/src/mcp/server.ts` 注册 `workbench.workspaces.create_by_rule`、`workbench.resources.list_tools`、`workbench.resources.list_skills`、`workbench.resources.browse_assets`、`workbench.resources.archive_file`（只读工具加入 `tool-gateway-service.ts` R0 白名单，写工具走现有交互直写/审批双模式与 CapabilityToken 防火墙）；更新 `runtime/skills/workplatform-goal-execution.md`。
4. **Web 前端**：
   - `routes.ts` / `hub-icons.ts` / `Sidebar.tsx` / `AppShell.tsx` 挂载「资源中心」（`#/hub/resources`），保持 `HUB_LOOP_ROUTES` 6 步顺序稳定；
   - 新增 `apps/web/src/pages/ResourceHubPage.tsx` + `resource-hub.css`，以 `SegmentedControl` 提供「素材中心（含 QuickLook 富媒体预览与归档弹窗）」「工具中心（含新建与 README 弹窗）」「技能中心（含场景/来源筛选与 `SKILL.md` 弹窗）」；
   - 在 `ExplorePage.tsx` 新增「按规则一键建目录」面板及闪念卡一键转规则目录按钮；
   - 在 `WorkspaceLauncherPrefsCard.tsx` 增加 `resourceHubRoot` 配置项。

### 5. 测试用例
1. **后端隔离单测**（`apps/server/tests/req-resource-hub-and-rule-workspaces.test.ts`）：
   - `GET /api/v1/workspaces/rules` 返回 9 条标准分类规则；
   - `POST /api/v1/workspaces/create-by-rule` 验证按规则创建目录、标准子目录、顺序编号递增、`README.md`/`CONTEXT.md`/`.mcp.json` 无密钥、关联任务与目标落库、从闪念转化并迁移探索文件、测试钩子剥离敏感 env 启动；
   - MCP `workbench.workspaces.create_by_rule` 与 `workbench.resources.*`（含 `list_tools`、`list_skills`、`browse_assets`、`archive_file`）在 `interactive_direct` / `proposal_gate` 及 R0 只读白名单下行为正确；
   - 工具中心扫描（含 `tool.json` + `software-catalog.json`）、新建工具、读取 README、打开目录；
   - 素材中心树形/平铺浏览、分类/类型/收藏筛选、HTTP Range 206 流式预览、Markdown/JSON 文本预览、元数据编辑持久化、`archive-file` 归档任务文件至 `11_素材中心` 并写入 SQLite `assets`；
   - 技能中心读取 `skills-index.json` + 补扫 `skills/` 目录、读取 `SKILL.md`；
   - 负向安全用例：路径穿越（`../`）、越界归档源文件、非法分类目录均被拒绝。
2. **前端单测**（`apps/web/tests/resource-hub-and-rule-workspace.test.ts`）：
   - 校验 `ResourceHubPage` 使用设计系统 `SegmentedControl` / `Dialog` / `MarkdownView`，零 `innerHTML` / `dangerouslySetInnerHTML`，零原生 `<select>`；
   - 校验 `ExplorePage` 接入规则一键建目录 API，`WorkspaceLauncherPrefsCard` 支持 `resourceHubRoot` 配置；
   - 既有 `routes.test.ts`、`motion-catalog.test.ts`、`workspace-launcher-flow.test.ts` 全部通过。
3. **总门禁**：运行 `npm run verify` 全绿。

### 6. 验收标准
- [x] `GET /api/v1/workspaces/rules` 与 `POST /api/v1/workspaces/create-by-rule` 及 MCP `workbench.workspaces.create_by_rule` 全通。
- [x] 资源中心「素材中心」「工具中心」「技能中心」三页签全真接入磁盘目录，兼容 `D:\1.workplatform` 既有目录结构且不破坏原文件。
- [x] 素材中心支持图片/视频/音频/PDF/Markdown/文本/JSON 预览、元数据编辑与从任务目录一键归档复用。
- [x] 系统设置支持配置 `resourceHubRoot`，无需搬迁即可直连已有资产根目录。
- [x] 自动化测试与 `npm run verify` 全绿。

### 7. 实施记录与验证
- 分支：`refactor/v3.5-unified`
- 基线提交：`133bbb9`（`REQ-20261225-13`）
- 实际改动：
  - 共享契约：`packages/shared/src/contracts/resource-hub.ts`、`workspace-launcher.ts`（扩展 `resourceHubRoot` / `effectiveResourceHubRoot`）、`index.ts`。
  - 后端服务与路由：`apps/server/src/domain/resource-hub-service.ts`、`workspace-launcher-service.ts`、`routes/resource-hub.ts`、`routes/workspace-launcher.ts`、`routes/api.ts`。
  - MCP 与 Skill：`apps/server/src/mcp/server.ts`（新增 `workbench.workspaces.create_by_rule`、`workbench.resources.list_tools`、`workbench.resources.list_skills`、`workbench.resources.browse_assets`、`workbench.resources.archive_file`）、`tool-gateway-service.ts`（3 个 R0 工具加入只读白名单）、`runtime/skills/workplatform-goal-execution.md`。
  - Web 前端：`apps/web/src/pages/ResourceHubPage.tsx`、`resource-hub.css`、`ExplorePage.tsx`、`explore-launcher.css`、`components/WorkspaceLauncherPrefsCard.tsx`、`api/client.ts`、`app/routes.ts`、`hub-icons.ts`、`Sidebar.tsx`、`AppShell.tsx`。
  - 隔离测试：`apps/server/tests/req-resource-hub-and-rule-workspaces.test.ts`、`apps/web/tests/resource-hub-and-rule-workspace.test.ts`。
- 验证命令与结果：
  - 定向单测：`npm --prefix apps/server exec vitest run tests/req-resource-hub-and-rule-workspaces.test.ts`（`1 passed / 2 tests passed`）与 `npm --prefix apps/web exec vitest run tests/resource-hub-and-rule-workspace.test.ts`（`1 passed / 2 tests passed`）。
  - 全量门禁：`npm run verify` → `[guardrails] OK`、Web `22 passed (22) / 77 passed (77)`、Server `54 passed (54) / 145 passed (145)`、Python `Ran 36 tests in 2.363s`、Mobile `tsc --noEmit` & `# pass 4`、`[verify] ALL GREEN`。
  - 注：提交号在本次切片提交后以 `git log` 为准（`feat(resources,workspaces): add resource hub with asset preview and rule-based workspace creation (REQ-20261228-01)`）。

### 8. 风险与未决
- 3D 模型（`.glb`/`.blend`）与 `.zip` 压缩包内预览在本切片先以文件信息卡 + 一键本地打开/路径复制兜底，不引入重型 Three.js 外部包，保持前端 bundle 轻量。
- 如用户希望直接读取 `D:\1.workplatform` 的 10/11/12 目录，只需在系统设置将「工作区根目录」或「资源中心目录」设为 `D:\1.workplatform` 即可生效。
