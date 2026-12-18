# WorkPlatform 现状架构与实现方式 · 重构基线

> **文档用途**：为即将进行的重构提供一份准确的「现状说明书」。内容全部基于对当前磁盘代码的通读（`server.mjs`、`index.html`、`core/*`、`ui/core/*`、`plugins/*/manifest.json`、`docs/*.md` 及任务数据样本），而非设计文档中的理想描述。
>
> **快照时间**：2026-12-14 07:50（GMT+8）。部分插件文件处于活跃开发中，行数仅作量级参考；本文的重点是**稳定的架构契约与耦合关系**。
>
> **范围声明**：不评价、不纳入任何正在开发中的插件内部实现细节；插件清单仅作为契约示例客观列出。

---

## 0. 一句话结论

这是一个 **本地优先、零构建、零外部依赖** 的个人工作台：一个 Node.js 22 原生 HTTP 服务 + 一个 2670 行的单文件 HTML 主壳，磁盘上的 `JSON / Markdown / CSV / 原始媒体` 是唯一真相源；v2 通过「自动发现 + 懒加载 + 三层插件槽位」把新业务收口到 `plugins/<id>/`，但主壳与服务端仍保留大量 v1 硬编码分支，**重构的主要工作面是「把散落在主壳里的领域逻辑与硬编码分支收敛到插件契约」**。

---

## 1. 技术定位与既定设计原则

| 维度 | 现状 |
| :--- | :--- |
| 运行环境 | Node.js ≥ 20（实测 v22.22.3）；可选 Python 3 + Pillow / ffmpeg 用于缩略图 |
| 依赖 | **零 npm 运行时依赖**、零打包链（无 Vite/Webpack）、零外部 CDN（100% 离线） |
| 后端 | `server.mjs` 单文件，原生 `node:http`，双栈监听 `127.0.0.1` + `::1`（同为 3890） |
| 前端 | `index.html` 单文件：HTML + 内联 `<script>`（约 1900 行全局函数） + 外链 `ui/core/*.js` 与 `ui/core/app.css` |
| 数据 | 磁盘 JSON/MD/CSV 为唯一真相源，内存仅作短 TTL 热索引；**无数据库** |
| 视觉 | Warm Editorial Atelier，统一 CSS 变量在 `ui/core/app.css` `:root` |
| 扩展 | v2 微插件：零侵入、自动发现、ESM 动态 `import()`、按需懒加载 |

---

## 2. 分层架构（现状）

```text
浏览器
 ├─ index.html（App Shell / 统一任务壳 / 内联全局函数 / onclick 内联绑定）
 │    ├─ ui/core/app.css            视觉变量与公共组件类
 │    ├─ ui/core/legacy-loader.js   v1 classic script 懒加载 + window 兼容代理
 │    ├─ ui/core/plugin-host.js     v2 插件运行时 / 任务壳 Slot / 资源与 Job 总线 / WP 全局桥
 │    ├─ ui/core/idea-brainstorm.js Idea 发散 Hub
 │    └─ ui/*.js（v1 存量子插件，按需 script 注入：personal-board / wealth-tools /
 │               reading-hub / reading-reader / photo-showcase-3d / asset-library /
 │               video-studio / vinyl-player）
 │
 ├─ REST over 127.0.0.1:3890
 │    └─ server.mjs（单一 handleHttpRequest，约 1800 行线性 if/else 路由链）
 │         ├─ core/static.mjs        ETag/304/immutable 静态服务 + isInsideDir 路径校验
 │         ├─ core/store.mjs         内存热索引（TTL + SWR + 写穿失效 + promise 合并）
 │         ├─ core/ai-bus.mjs        6 槽位 AI 能力总线（llm/vision/asr/tts/image/video）
 │         ├─ core/job-runner.mjs   并发受控后台任务队列（进度/日志/取消/SSE）
 │         ├─ core/plugin-loader.mjs 扫描 plugins/*/manifest.json，挂载后端与静态资源
 │         ├─ core/video-studio.mjs  v1 视频工作台路由（/api/video/*，存量兼容层）
 │         ├─ core/video-breakdown.mjs 拉片/ASR/媒体探测工具函数
 │         └─ 动态 import：10_工具目录/bill-tools、reading-tools
 │
 ├─ plugins/<id>/（v2 标准插件，自动发现）
 │    ├─ manifest.json   声明 categoryDir / hub / taskWorkspace / personalTab / server
 │    ├─ server.mjs      register(ctx) → 路由处理函数，挂 /api/plugins/<id>/*
 │    ├─ hub.js          export async mount(container, ctx) → cleanup
 │    └─ task-workspace.js（可选，单任务 Slot）
 │
 └─ 磁盘真相源：00_个人看板 ~ 11_素材中心 + config/.env + ai-config.json
```

**关键特征**：后端与前端都采用「一个巨型入口 + 若干薄核心模块」的形态；v2 的新能力全部通过 `core/*` 注入，但**老的领域 API 与硬编码视图分支仍留在主入口里**，形成 v1/v2 双轨并存。

---

## 3. 物理目录与文件规模（快照）

### 3.1 顶层文件

| 文件 | 行数 | 职责 |
| :--- | ---: | :--- |
| `server.mjs` | 3707 | HTTP 服务、分类定义、全量 REST API、磁盘扫描/写入、缩略图、媒体 Range、AI 代理、聊天 |
| `index.html` | 2670 | 主壳 DOM、全部内联业务函数、状态、路由、任务工作区、各类 Modal |
| `ui/core/app.css` | 2300 | 全局样式与设计变量 |
| `ui/core/plugin-host.js` | 767 | v2 插件运行时 |
| `ui/core/idea-brainstorm.js` | 767 | Idea 发散 Hub |
| `ui/core/legacy-loader.js` | 156 | v1 懒加载桥 |
| `core/video-studio.mjs` | 1074 | v1 视频工作台后端 |
| `core/ai-bus.mjs` | 641 | AI 能力总线 |
| `core/video-breakdown.mjs` | 586 | 拉片/ASR 工具函数 |
| `core/job-runner.mjs` | 254 | 后台任务队列 |
| `core/store.mjs` | 181 | 内存热索引 |
| `core/plugin-loader.mjs` | 137 | 插件发现与路由 |
| `core/static.mjs` | 101 | 静态文件服务 |
| `start.bat` / `ai-config.json` / `config/.env` | — | 启动脚本 / AI 配置 / 环境变量 |

### 3.2 目录职责

| 目录 | 前缀 | 说明 |
| :--- | :--- | :--- |
| `00_个人看板/` | — | `profile.json` + 自动同步 README；`photos/ videos/ music/ favorites/ .thumbs/` |
| `01_idea记录/` | IDEA | 灵感孵化，可一键转化为正式任务 |
| `02_阅读计划/` | READ | 任务 + `_library/`（书库、笔记、会话） |
| `03_视频制作/` | VID | 任务 + 插件专属 `studio.json` |
| `04_游戏制作/` | GAME | 策划/源码/美术/构建 |
| `05_开发计划/` | DEV | 开发项目 |
| `06_个人成长/` | GROW | 成长素材与复盘 |
| `07_金融学习/` | FIN | 金融学习 |
| `08_财富记录/` | WLTH | 任务 + `_ledger/` 全局账单 |
| `09_其他/` | MISC | 未归类 |
| `10_工具目录/` | — | 共享工具库，每个工具 `tool.json` 注册；含 bill-tools / reading-tools 引擎 |
| `11_素材中心/` | — | 7 类素材，`assets-meta.json` + 自动同步 README + `.thumbs/` |
| `core/` `ui/core/` `plugins/` `docs/` `config/` | — | 后端底座 / 前端底座 / 标准插件 / 文档 / 配置 |

**保留目录约定**：每个分类预置 `.skills/`；以 `.` 开头的目录（`.skills/`、`.thumbs/`）及 `_ledger/`、`_library/` 等内部数据目录不会被扫描为任务或父目录（`RESERVED_CATEGORY_SUBDIRS`）。

---

## 4. 启动流程（`server.mjs` 末尾）

```text
Promise.all([
  ensureBaseDirectories(),        // 建 9 个分类目录 + .skills/ + 工具/账本/个人看板/素材中心
  pluginLoader.discoverAndLoad()  // 扫描 plugins/*/manifest.json，逐个 import server.mjs 并 register(ctx)
])
 → server.listen(PORT, '127.0.0.1')
 → serverV6.listen(PORT, '::1')     // 避免 Windows 上 localhost 的 IPv6 回退 ~2s 卡顿
 → workspaceStore.warm()           // 异步预热内存索引，不阻塞监听
```

注意是**两个独立的 `http.createServer` 实例**共享同一个 `handleHttpRequest`；内存状态（store / jobRunner / pluginLoader 闭包）在模块级共享，因此行为一致。

前端侧：`DOMContentLoaded → loadAll()`，并行请求 `/api/bootstrap` 与 `/api/ai/config`；随后 `setView('kanban')`、`renderSidebar()`、`renderDashboard()`、`handleHashRoute()`、`WP.jobs.ensureStream()`、`WP.plugins.scheduleIdlePrefetch()`。

---

## 5. 后端实现

### 5.1 请求分发

`handleHttpRequest` 是一个约 1800 行的**线性 if/else 链**，顺序大致为：

1. 静态资源：`/` → `index.html`；`/assets/echarts.min.js`、`/assets/foliate-js/*`、`/assets/three*.js`、`/assets/three-r187/*`（第三方库 `immutable` 强缓存）；`/3d-workbench` → 硬编码插件 standalone.html；`/assets/*` → 映射到 `ui/`；`/plugins/<id>/*` → 插件静态资源。
2. 写穿失效钩子：非 GET/HEAD 且响应 <400 时，按 pathname 前缀白名单调用 `workspaceStore.invalidate(...)`。
3. V2 Core：`/api/bootstrap`、`/api/refresh`、`/api/plugins`、`/api/plugins/*`、`/api/jobs*`、`/api/ai/*`。
4. 领域 API：`/api/assets-lib*`、`/api/personal*`、`/api/tools*`、`/api/open-tools`、`/api/wealth/*`、`/api/video/*`、`/api/reading/*`。
5. 兼容 API：`/api/state`、`/api/ai/config`、`/api/ai/models`、`/api/idea/*`、`/api/global-chat`、`/api/parents`、`/api/tasks*`、`/api/open-root`。
6. 兜底 404。

### 5.2 静态资源与媒体（`core/static.mjs`）

- `serveStaticFile()`：基于 `size-mtimeMs` 生成 `W/` ETag，命中 `If-None-Match` 返回 304；三种缓存策略 `no-store` / `no-cache`（默认，业务 JS/CSS，刷新即生效）/ `public, max-age=31536000, immutable`（第三方库）。
- `isInsideDir(base, target)`：`path.relative` 判定，防路径穿越，所有文件操作必调。
- 媒体接口支持 HTTP `Range` → `206 Partial Content`（视频拖动播放），缩略图 `480px` JPEG 由 Python Pillow / ffmpeg 生成并落盘 `.thumbs/`，并发上限 3（`runThumbTask`）。

### 5.3 内存热索引（`core/store.mjs`）

- 4 个 slot：`tasks` 3s / `tools` 15s / `wealth` 15s / `assets` 10s。
- `getSlot()` 实现 **SWR**：有缓存且未强制时 <1ms 立即返回旧值，后台异步重扫；`inflight` 做 promise 合并，避免并发重复扫描。
- `getBootstrap()` 返回轻量首屏数据（<20KB）：分类、父目录、任务、标签、**紧凑 toolIndex**、资产计数、财富摘要、插件清单、AI 摘要。完整工具详情由 `/api/tools` 按需加载。
- `getFullState()` 保留 `/api/state` 向后兼容。

### 5.4 AI 能力总线（`core/ai-bus.mjs`）

6 个能力槽位 `llm / vision / asr / tts / image / video`，配置兼容原 `ai-config.json`；`resolveSlotConfig()` 支持 `inherit` 继承全局 provider。插件可 `registerAdapter(cap, name, handler)` 注册本机引擎（当前已注册 `sensevoice-asr`）。内置 `llm` / `vision` 标准调用 + 调用日志 + `getPublicSummary()`。

### 5.5 后台任务队列（`core/job-runner.mjs`）

并发上限 3、历史上限 100、单任务日志上限 200。任务状态 `queued → running → completed / failed / cancelled`；`run(ctx)` 提供 `setProgress / log / setMeta / signal(AbortController)`；双通道 SSE（全局 `/api/jobs/stream` 与单任务 `/api/jobs/:id/stream`），20s ping 保活。前端通过 `WP.jobs.watch()` 复用**单一**全局 SSE，禁止插件各自建常驻连接。

### 5.6 插件加载器（`core/plugin-loader.mjs`）

- 扫描 `plugins/` 下非 `.`/`_` 开头的目录，读 `manifest.json`，白名单透传字段（含 `navSlot`、`personalTab`）。
- 若声明 `server`，用 `pathToFileURL(...)?v=Date.now()` 动态 import（绕开 ESM 缓存以支持热重载），调用 `register(ctx)`，接受返回函数或 `{ handleRequest }`。
- `GET /plugins/<id>/<server 文件名>` 强制 **403**，防后端源码泄露；其余静态资源经 `serveStaticFile(..., { baseDir: plugin.dir })` 带 ETag/304 提供。
- `POST /api/refresh` = `store.invalidate('all')` + `discoverAndLoad()` + `getBootstrap(force)` → **无需重启服务**即可热重载插件。

`register(ctx)` 注入的 SDK：`rootDir / pluginDir / manifest / categories / store / aiBus / jobRunner / sendJson / readJsonBody / serveStaticFile / isInsideDir / isInsideRoot / sanitizeFileName / sanitizeFolderPart / nowIso / exists / findTaskById / createTaskRecord / writeTaskFiles / openInExplorer / generateThumbnail`。

---

## 6. 前端实现

### 6.1 主壳与状态模型

`index.html` 内联 `<script>` 定义约 100 个全局函数，核心全局状态为 `var`：

```js
var state = { categories, parents, tasks, tags, tools, toolIndex, plugins };
var aiConfig, selectedCategory='ALL', selectedStatus, selectedTag, selectedParent, currentView;
var activeTask, wsTodos, wsClosure, wsConclusions, wsReferences, wsChatHistory;
let wsFiles, wsActiveTab, wsActiveFile, wsLedger;
```

`loadAll()` 用 `/api/bootstrap` 整体替换 `state`，并保留已加载的 `state.tools` 避免重复拉取。

### 6.2 渲染与路由

- `renderSidebar()` → 分类/标签云/计数；`renderDashboard()` → 按 `selectedCategory` 切换视图容器显隐；`renderOverviewSection()`、`renderTasksBoard()`、`renderTaskCard()`。
- **路由极简**：`handleHashRoute()` 只识别 `#/task/<ID>`，进入/退出全屏任务工作区；分类切换不进 URL，靠全局变量。
- `enterWorkspace()` 加载任务 → 填充左栏 → 并行 `loadWsFiles()/loadWsChat()/loadWsLedger()`（WLTH）→ 渲染中栏 → 调用 `WP.plugins.mountTaskWorkspace(activeTask)`。
- 大量 DOM 事件仍是 **内联 `onclick="fn('...')"` 字符串拼接**，依赖 `escapeHtml()` 防注入，函数全部挂在 `window` 上。

### 6.3 v1 懒加载桥（`ui/core/legacy-loader.js`）

`WPLoader` 用去重 Map 缓存 `loadScript()`（classic script，保留全局 onclick）/ `loadModule()`（ESM）；按分类提供 `ensurePersonalBoard / ensureWealthTools / ensureReadingHub / ensureVideoStudio / ensureAssetLibrary`，把 echarts、three、foliate-js 等重库完全移出首屏。

### 6.4 v2 插件运行时（`ui/core/plugin-host.js`）

- `importPluginEntry()` 缓存 ESM 模块；`findByCategory(catDir)` 按 `categoryDir` 匹配。
- **三种挂载槽位**：
  - `mountHubForCategory(catDir)` → 分类指挥台（容器 `#plugin-hub-view`）
  - `mountTaskWorkspace(task)` → 单任务中栏 Slot（容器 `#ws-plugin-stage`，可切回通用工作区）
  - `mountPersonalTab(pluginId, el)` / `getPersonalTabPlugins()` → 个人看板内的 Tab 插件（`personalTab` 字段）
- `buildPluginContext()` 注入 `wp / api / toast / escapeHtml / renderMarkdown / renderLoadingSkeleton / get|setCachedHubData / getState / refreshState / enterTask / selectCategory / openResourceDrawer / openJobsDrawer / watchJob / invokeAi / mountMicroApp`。
- **SWR 秒开**：`prefetchCategory()` 在侧边栏 hover 时预 import 模块并预取 `<baseApiUrl>/overview`；`scheduleIdlePrefetch()` 在 `requestIdleCallback` 中预热全部插件；Hub 有缓存时 0ms 先渲染再静默更新；`hubDataCache` 为客户端缓存。
- **跨模块联动**：`openResourceDrawer({ tab:'idea'|'tools'|'assets', onPick })` 统一资源抽屉；`openJobsDrawer()` + `watchJob()`；`mountMicroApp()` 通过 `iframe + postMessage` 挂载重型外部 Web 应用。
- 全局桥 `window.WP = { version:'2.0', loader, plugins, jobs, ai, resources, mountMicroApp }`。

### 6.5 视觉系统

`ui/core/app.css` `:root` 定义 `--bg / --surface / --surface-warm / --border / --ink / --accent(#c84b31) / --pine / --ochre / --cobalt / --radius / --font-display / --font-sans / --font-mono`；公共按钮类 `.btn / .btn-sm / .btn-xs / .btn-primary / .btn-ochre / .btn-cobalt / .btn-danger`；加载态 `.wp-spin` 与骨架屏 `.wp-skel-*`。

---

## 7. 插件契约（v2 核心）

### 7.1 `manifest.json` 字段

| 字段 | 说明 |
| :--- | :--- |
| `id` | 全局唯一；决定 `/api/plugins/<id>/*` 与 `/plugins/<id>/*` |
| `name / version / icon / description` | 展示元数据 |
| `categoryDir` | 绑定任务分类目录名；宿主据此优先加载该插件的 hub / taskWorkspace |
| `server` | 后端入口文件名（`register(ctx)`；该文件被静态服务强制 403） |
| `hub: { entry, defaultMode }` | 分类指挥台 ESM 入口 |
| `taskWorkspace: { entry, defaultMode }` | 单任务工作区 ESM 入口 |
| `personalTab: { id, label, entry }` | 个人看板内 Tab 插件入口；运行时与 `docs/plugin-dev-guide.md` §2 字段说明均已支持 |
| `navSlot` | 后端已透传，但**当前无任何消费方**（死字段） |
| `hub.defaultMode` / `taskWorkspace.defaultMode` | manifest 中普遍声明，但 `plugin-host.js` 挂载时**未读取**（死字段） |
| `capabilities` | 声明消费的 AI 能力槽位 |
| `tools` | 关联的 `10_工具目录` 工具 ID |

前端模块统一 `export async function mount(container, ctx)` 并**返回清理函数**；后端统一 `export async function register(ctx)` 并返回 `(req,res,url,subPath)=>Promise<boolean>`（命中 true，未命中 false 交给内核 404）。

### 7.2 挂载判定顺序（`renderDashboard`，实测行号）

按代码实际顺序（`index.html` 1083–1262）：

1. `__WORKBENCH_3D__`（1083）→ 硬编码分支，内部直接调 `mountHubForCategory()`
2. `__PERSONAL__`（1098）→ 硬编码个人看板
3. `__TOOLS__`（1121）→ 硬编码工具库
4. `__ASSETS__`（1143）→ 硬编码素材中心
5. `08_财富记录`（1166）→ 硬编码财富 Hub（`wealthHubEl`）
6. `02_阅读计划`（1188）→ 硬编码阅读 Hub（`readingHubEl`）
7. **v2 标准 Hub 检查**（1210）`findByCategory(selectedCategory)` → `#plugin-hub-view`
8. `03_视频制作`（1229）→ 硬编码 legacy 视频视图（`videoStudioEl`）
9. 通用任务看板（1252）

> 注释「prevents legacy hardcoded views from shadowing v2 plugins」与实际一致：**v2 检查在 `03_视频制作` 之前**，因此 `video-studio` 插件 Hub 会正常挂载，legacy `ui/video-studio.js` 视图反而基本不可达。但 `08_财富记录`、`02_阅读计划` 的硬编码分支排在 v2 检查**之前**，绑定到这两个分类的插件 Hub 会被遮蔽；`__WORKBENCH_3D__` 虽能挂载却依赖主壳专属硬编码分支。这是重构时必须处理的判定顺序不一致问题。

### 7.3 当前插件清单（快照）

| 插件 ID | categoryDir | 挂载形态 |
| :--- | :--- | :--- |
| `video-studio` | `03_视频制作` | hub + taskWorkspace + server（官方标杆） |
| `vinyl-music` | 空 | `personalTab` + server |
| `workbench-3d` | `__WORKBENCH_3D__` | hub + server + standalone.html |

---

## 8. 数据契约（磁盘真相源）

### 8.1 任务编码与目录

`<PREFIX>-<YYYYMM>-<SEQ2>`（如 `VID-202612-01`），文件夹 `<ID>_<任务简名>`；序号由 `generateNextTaskId()` 扫描当月同类任务取最大值 +1，`padStart(2,'0')`。支持父目录合集（含 `.parent.json`），任务仍保持全局统一编码。

### 8.2 `task.json` 字段

```text
id, category, prefix, parentDir, title, status, tags[], goal, progress,
todos[{id,text,done}], conclusions[], references[],
closure[{id,text,done}], closureSummary,
sourceTaskId, promotedToTaskId, createdAt, updatedAt, completedAt
```

状态枚举 `todo / in_progress / done / archived`。

### 8.3 三文件同步

`writeTaskFiles(taskDir, task)` 一次写入：
- `task.json`（结构化真相源）
- `README.md`（`renderTaskReadme()` 人类可读视图）
- `CONTEXT.md`（`buildAgentContext()` 面向外部 Agent 的上下文快照：目标、进展、结论、参考、草稿摘录、近期对话）

另有 `chat_history.json`（任务专属 AI 对话历史）。**插件专属状态必须放独立文件**（如视频任务的 `studio.json`），严禁覆盖或污染 `task.json` 字段结构。

### 8.4 强闭环校验

`validateClosure(task)` 在切换为 `done` 时强制：① 至少 1 条闭环标准；② 全部勾选；③ 已填写 `closureSummary`。任一不满足即拒绝，并写入 `completedAt`；回退状态则清空 `completedAt`。创建任务时按分类注入 `defaultClosure`。

### 8.5 Idea 孵化转化

`POST /api/tasks/:id/promote`：由 IDEA 创建目标分类下的正式任务（默认 `in_progress`，继承目标/标签/待办/关键结论/参考来源），新任务 `sourceTaskId` 指向来源，原 Idea 全部闭环项自动勾选、`closureSummary` 记录转化目标、`promotedToTaskId` 回填并置为 `done`。双向可溯源。

### 8.6 其他数据文件

`profile.json`（个人看板，10 个顶层字段）、`tool.json`（工具元数据，含 `mcpConfig`）、`assets-meta.json`（素材登记）、`_ledger/`（账单流水）、`_library/*.json`（书库/笔记/会话/设置）、`ai-config.json`、`config/.env`、`.workplatform/global_chat.json`。

---

## 9. REST API 全景

| 分组 | 端点 |
| :--- | :--- |
| 首屏 / 元 | `GET /api/bootstrap`、`POST /api/refresh`、`GET /api/state`（兼容）、`GET /api/plugins` |
| 插件 | `ALL /api/plugins/<id>/*`、`GET /plugins/<id>/*`（server 文件 403） |
| 后台任务 | `GET /api/jobs`、`/api/jobs/stream`、`/api/jobs/:id`、`/api/jobs/:id/stream`、`POST /api/jobs/:id/cancel` |
| AI | `GET/POST /api/ai/config`、`POST /api/ai/models`、`GET/POST /api/ai/capabilities`、`POST /api/ai/invoke`、`GET /api/ai/logs` |
| 任务 | `GET/POST /api/tasks`、`PATCH/DELETE /api/tasks/:id`、`POST :id/promote`、`GET/PUT/DELETE :id/files`、`POST :id/upload`、`POST :id/open-file`、`GET :id/context`、`GET/POST/DELETE :id/chat`、`GET/PUT :id/ledger`、`POST :id/open`、`POST /api/parents`、`POST /api/open-root` |
| Idea | `POST /api/idea/brainstorm`、`POST /api/idea/create-from-brainstorm` |
| 全局聊天 | `GET/POST/DELETE /api/global-chat` |
| 个人看板 | `GET/PUT /api/personal`、`POST open`、`POST favorites/open`、`POST/DELETE albums`、`POST media/upload-raw`、`PATCH media/meta`、`GET thumb`、`GET/DELETE media`、`GET/DELETE /api/personal/media` |
| 工具库 | `GET/POST /api/tools`、`GET /api/tools/:id/readme`、`POST /api/tools/:id/open`、`POST /api/open-tools` |
| 财富 | `/api/wealth/overview / yearly / monthly / categories / time / insights / bills / export`、`GET/POST transactions`、`PATCH/DELETE transactions/:id`、`POST import / ai-classify / open-ledger` |
| 阅读 | `/api/reading/overview`、`POST open-library`、`PATCH settings`、`POST books/upload-raw`、`POST books`、`GET/PATCH/DELETE books/:id`、`GET books/:id/file`、`POST :id/link-task`、`GET :id/export-md`、`POST notes`、`PATCH/DELETE notes/:id`、`POST sessions`、`DELETE sessions/:id`、`POST collections`、`PATCH/DELETE collections/:id` |
| 素材中心 | `GET /api/assets-lib`、`POST upload-raw / external / open`、`PATCH meta`、`DELETE item`、`GET thumb / file` |
| 视频（v1 兼容层） | `ALL /api/video/*`（overview / projects / media / frame / thumb / jobs） |
| 静态 | `/`、`/index.html`、`/assets/*`（→ `ui/`）、`/plugins/*`、`/3d-workbench` |

---

## 10. 关键流程时序

**首屏**：`DOMContentLoaded → loadAll()` 并行 `GET /api/bootstrap` + `GET /api/ai/config` → store 命中 SWR 内存索引（<10ms）→ 渲染侧边栏/总览 → 空闲时预取插件模块与 overview。

**进入任务**：点击卡片 → `enterWorkspace()` 改 hash `#/task/<ID>` → 填充统一任务壳左栏 → 并行加载文件/对话/账本 → 中栏渲染 Markdown 编辑器与关键结论 → `WP.plugins.mountTaskWorkspace()` 按 `categoryDir` 动态 import 插件 Slot（有缓存则 0ms）。

**插件发现/热重载**：服务启动 `discoverAndLoad()` → 修改插件前端文件：浏览器刷新经 ETag 304 协商生效；修改插件 `server.mjs`：`POST /api/refresh` 重新扫描并带时间戳重新 import，无需重启 3890。

**写穿失效**：任意成功写操作（非 GET/HEAD、status<400）在 `res.on('finish')` 里按 pathname 前缀失效对应 store slot。

---

## 11. 技术债清单（重构靶点，按优先级）

| # | 问题 | 证据 / 影响 |
| :--- | :--- | :--- |
| P0-1 | **双轨视频工作台重复实现** | `core/video-studio.mjs`(1074 行, `/api/video/*`) 与 `plugins/video-studio/server.mjs`(909 行, `/api/plugins/video-studio/*`) 并存。实测：插件 `hub.js` 走自己的 `baseApiUrl/overview`、`/projects`；但插件 `task-workspace.js` 与 legacy `ui/video-studio.js` 都仍调用旧 `/api/video/*`。**同一插件内部前后端分裂成两套 API**；且 legacy 视频视图因 v2 Hub 优先而基本不可达 → 大量死代码 + 契约分裂，是「零侵入」原则最大的反例 |
| P0-2 | **主壳硬编码插件分支** | `index.html` 显式 `if (selectedCategory === '__WORKBENCH_3D__')`（1083）并在 1229 保留 `03_视频制作` 硬编码视图；`server.mjs` 硬编码 `/3d-workbench → plugins/workbench-3d/standalone.html`（1925）。新增插件仍需改主壳，与 v2「manifest 自注册」承诺冲突 |
| P0-3 | **v2 Hub 判定顺序不一致** | `renderDashboard()` 中 `findByCategory()`（1210）排在 `08_财富记录`(1166)、`02_阅读计划`(1188) 硬编码分支**之后**，绑定这两类的插件 Hub 会被遮蔽；却排在 `03_视频制作`(1229) **之前**。同一套判定逻辑出现两种顺序，重构时应统一为「先查插件，再落 legacy」 |
| P1-1 | **单体巨型文件** | `server.mjs` 3707 行含约 1800 行线性 if/else 路由链 + 分类定义 + AI 代理 + 聊天 + 扫描；`index.html` 2670 行含约 1900 行内联全局函数。任何改动都是全文件级 diff，冲突风险高 |
| P1-2 | **全局命名空间与内联 onclick** | 主壳与 v1 插件大量 `window.xxx` 全局函数和 `onclick="fn('...')"` 字符串拼接；v2 插件规范明令禁止。两套加载机制（classic script / ESM）长期并存 |
| P1-3 | **缓存失效靠路径前缀白名单** | `res.on('finish')` 里手写 `/api/tasks`、`/api/plugins/`、`/api/reading/`、`/api/video/` 等前缀；新增领域 API 极易漏配，导致磁盘已改但索引不刷新 |
| P1-4 | **无契约校验与无测试** | `task.json` / `manifest.json` 直接 `JSON.parse`，无 schema 校验；仓库无自动化测试、无类型系统。重构缺少安全网 |
| P1-5 | **并发写入无锁** | `writeTaskFiles()` 直接 `fs.writeFile` 覆盖三个文件；多个 Agent / 多个标签页同时写同一任务会互相覆盖，且三文件非原子 |
| P2-1 | **死字段** | `navSlot` 后端透传但无任何消费方；`hub.defaultMode` / `taskWorkspace.defaultMode` 在 manifest 中普遍声明却未被 `plugin-host.js` 读取。`personalTab` 已在 loader + plugin-host + personal-board.js 实现且指南 §2 已记载，属**已落地契约**（注意：指南 manifest 示例模板未列出该字段，易被误认为不存在） |
| P2-2 | **双 HTTP 实例** | IPv4 / IPv6 各一个 `createServer` 共享 handler，语义可行但连接与优雅关闭需分别处理 |
| P2-3 | **无鉴权** | 仅监听回环地址，本地可用可接受；若未来暴露到局域网需补认证 |
| P2-4 | **插件与工具的静态路径耦合** | `THREE_R187_DIR` 指向 `11_素材中心/.../three.js`、`ECHARTS_DIST_PATH` 指向 `10_工具目录/bill-tools/node_modules/...`，第三方库位置与业务目录强绑定 |

---

## 12. 重构建议（分阶段，保持向后兼容）

**阶段 0 · 先建安全网（不动行为）**
1. 补一份「契约快照」测试：对 `/api/bootstrap`、`/api/state`、全部 `/api/tasks` 闭环流程、`GET /plugins/<id>/server.mjs → 403`、`/api/plugins/<id>/overview <100ms` 做冒烟脚本（`node --check` + 临时端口 3891）。
2. 为 `task.json` / `manifest.json` / `tool.json` 写 JSON Schema 校验函数，作为读写前后的守卫。

**阶段 1 · 拆分服务端（保持 URL 契约 100% 不变）**
3. 把 `handleHttpRequest` 的线性 if/else 改造成**路由表**：`routes[] = { method, pattern, handler }`，按注册顺序匹配；领域 handler 分文件到 `core/routes/*.mjs`（tasks / personal / wealth / reading / assets / video / ai / plugins）。
4. 把 `CATEGORIES`、`ASSET_CATEGORIES`、MIME/扩展名常量抽到 `core/constants.mjs`；把 `writeTaskFiles / renderTaskReadme / buildAgentContext / validateClosure` 抽到 `core/task-repository.mjs`。
5. 把「写穿失效」从 pathname 白名单改为**由 handler 显式返回失效范围**，或统一在成功写响应后失效 `all`（成本可接受，且不会再漏）。

**阶段 2 · 收敛双轨实现**
6. 决议视频工作台唯一实现：建议保留 `plugins/video-studio/` 作为唯一真相源，把 `core/video-studio.mjs` 降级为**薄兼容适配器**（`/api/video/*` 转发到插件 API，或直接由插件注册同一组路由），并让 v1 前端 `ui/video-studio.js` 退役或改为加载插件模块。
7. 消除 `__WORKBENCH_3D__`、`/3d-workbench` 等主壳硬编码：改为 manifest 驱动（`categoryDir` 或新增 `standalone` 声明），主壳只保留「通用视图 ↔ 插件 Hub」二选一。
8. 调整 `renderDashboard()` 判定顺序：**先查 v2 插件，再落 legacy 分支**。

**阶段 3 · 前端模块化**
9. 把 `index.html` 内联脚本按职责拆为 ES Module（state / api / sidebar / dashboard / workspace / ai-chat / modals），保留 `window` 兼容代理供 v1 插件过渡使用；逐步把内联 `onclick` 换成事件委托。
10. 统一 CSS 与组件类，明确「插件只能用 `:root` 变量 + 唯一前缀 class」的机器可检查规则。

**阶段 4 · 补齐数据层可靠性**
11. `writeTaskFiles` 改为「临时文件 + rename」原子写，并引入按任务目录的简易写锁/队列，避免多 Agent 覆盖；三文件同步保证要么全成功要么回滚。
12. 清理死字段：`navSlot` 要么实现要么删；`hub.defaultMode` / `taskWorkspace.defaultMode` 要么让 `plugin-host.js` 真正读取、要么从模板中移除；补齐指南 manifest 示例模板中缺失的 `personalTab` 字段，让文档与运行时契约一致。

**贯穿约束**：每阶段结束都跑阶段 0 的快照测试；`GET /api/bootstrap` 必须 200 且历史 `task.json`/`profile.json` 零破坏；插件热重载始终在临时端口 3891 验证，不贸然重启 3890。

---

## 13. 重构验收门控（沿用现有清单）

1. **目录边界**：未误改禁区文件（若本次重构明确授权改动主壳，则逐项列出并复核）。
2. **语法与 JSON**：`node --check` 所有 `.mjs` / `.js`；`JSON.parse` 所有 `manifest.json`。
3. **热重载发现**：`POST /api/refresh` 后 `/api/plugins` 列出全部插件且无 `loadError`；`GET /plugins/<id>/server.mjs` → 403；`/api/plugins/<id>/overview` → 200 且 <100ms；闭环读写删测试后清理脏数据。
4. **存量回归**：`GET /api/bootstrap` → 200；历史任务、个人看板、各分类视图正常；双栈 `127.0.0.1` 与 `::1` 均 <10ms。

---

## 附：本文依据的主要文件

`README.md`、`docs/architecture-v2.md`、`docs/plugin-dev-guide.md`、`server.mjs`、`index.html`、`core/{static,store,ai-bus,job-runner,plugin-loader,video-studio,video-breakdown}.mjs`、`ui/core/{legacy-loader,plugin-host,idea-brainstorm}.js`、`ui/core/app.css`、`plugins/*/manifest.json`、任务目录 `task.json` / `studio.json` 样本。
