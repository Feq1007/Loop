# WorkPlatform · 个人创意、生活与执行工作台

> **给其他 Agent / 开发者的速览文档**：本项目是一个 **本地优先（Local-First）、零外部构建依赖** 的个人工作台系统。前端为纯原生 HTML/CSS/ES 模块化脚本，后端为 Node.js 22 零依赖 HTTP 服务，所有数据均以人类与 AI 可读的 `JSON` / `Markdown` / `CSV` 及原始媒体文件形式持久化在当前工作区目录中。

---

## 1. 快速启动与运行环境

- **环境要求**：Node.js `>= 20`（实测 `v22.22.3`）；可选 Python `3.x` + `Pillow` 与 `ffmpeg`（用于相册图片与视频封面自动生成磁盘缩略图）。
- **启动方式**：
  - 双击 [`start.bat`](start.bat)（自动启动服务并打开浏览器）；
  - 或在根目录终端执行：`node server.mjs`（默认监听 `http://127.0.0.1:3890`，可通过环境变量 `PORT` 覆盖）。
- **热更新说明**：
  - 仅修改 `index.html` 或 `ui/*.js`：**无需重启后端**，直接刷新浏览器即可生效（均设置 `Cache-Control: no-store`）。
  - 修改 `server.mjs`：**必须重启** `node server.mjs` 进程。

---

## 2. 整体目录结构

```text
9.workplatform/
├── server.mjs               # 本地 HTTP 服务、全量 REST API、文件扫描/写入、Range 流式媒体、缩略图缓存、AI 代理
├── index.html               # 主界面壳（侧边栏、首页总览指挥中心、全屏任务工作区、公共样式与 renderMarkdown）
├── start.bat                # Windows 一键启动脚本
├── ai-config.json           # 本地 AI 模型配置（OpenAI 兼容 / Gemini / Ollama，不提交密钥）
├── README.md                # 本文档（项目架构与扩展开发规范）
├── ui/                      # 前端模块化子插件目录（通过 /assets/<name>.js 暴露）
│   ├── personal-board.js    # 子插件：个人看板（00_个人看板）
│   ├── photo-showcase-3d.js # 子插件：个人看板 3D 照片展厅（基于 Three.js）
│   ├── wealth-tools.js      # 子插件：共享工具库（10_工具目录）+ 财富记录全局账单分析（08_财富记录）
│   ├── reading-hub.js       # 子插件：阅读计划书架与阅读管理中心（02_阅读计划）
│   ├── reading-reader.js    # 子插件：内置电子书阅读器
│   └── asset-library.js     # 子插件：共享素材与模型中心（11_素材中心）
├── 00_个人看板/              # 独立模块：个人档案、收藏夹、相册/视频库、磁盘缩略图缓存 (.thumbs/)
├── 01_idea记录/             # 任务分类 [IDEA] + .skills/
├── 02_阅读计划/             # 任务分类 [READ] + 书库与阅读器数据 + .skills/
├── 03_视频制作/             # 任务分类 [VID]  + .skills/
├── 04_游戏制作/             # 任务分类 [GAME] + .skills/
├── 05_开发计划/             # 任务分类 [DEV]  + .skills/
├── 06_个人成长/             # 任务分类 [GROW] + .skills/
├── 07_金融学习/             # 任务分类 [FIN]  + .skills/
├── 08_财富记录/             # 任务分类 [WLTH] + 全局账单库 (_ledger/) + .skills/
├── 09_其他/                 # 任务分类 [MISC] + .skills/
└── 10_工具目录/             # 独立共享工具库（含 tool.json、README.md、bill-tools 等工具）+ .skills/
└── 11_素材中心/             # 独立共享素材与模型库（视频/音频/图像/3D模型/大语言模型/开源/自创）+ .skills/ + .thumbs/
```

> **保留目录约定**：每个领域目录下均预置 `.skills/` 供 AI Agent 存放领域专属 Skill；所有以 `.` 开头的目录（如 `.skills/`、`.thumbs/`）及内部数据目录（如 `_ledger/`）不会被扫描为任务或父目录。

---

## 3. 工作栏与核心任务体系

### 3.1 左侧工作栏导航结构
1. **顶部核心入口**：
   - `◈ 工作台总览` (`ALL`)：深色 Hero 指挥条（总任务/进行中/待孵化 Idea/未完成待办/闭环率）+ 领域全景矩阵 + 三栏情报 Bento（进行中焦点、跨任务待办聚合、灵感孵化池与待闭环雷达）+ 筛选看板/列表。
   - `✦ 个人看板` (`__PERSONAL__`)：独立个人档案、收藏夹与多媒体展厅子插件。
   - `🛠️ 共享工具库` (`__TOOLS__`)：独立工具资产管理与 MCP 配置库子插件。
   - `🎨 素材中心` (`__ASSETS__`)：独立共享素材与模型库（视频、音频、图像贴图、3D 模型、大语言模型权重、开源项目与自创素材）。
2. **9 大任务领域**：`01_idea记录` 至 `09_其他`（其中 `02_阅读计划` 与 `08_财富记录` 支持「专属子插件视图 ↔ 任务看板」切换）。
3. **跨分类标签云**：聚合所有任务的标签，支持跨分类过滤。
4. **底部快捷操作**：`⚙️ AI 设置`、`💡 速记 Idea`。

### 3.2 任务编码、目录与强闭环规则
- **统一编码规则**：`<PREFIX>-<YYYYMM>-<SEQ2>`（例如 `IDEA-202612-01`、`DEV-202612-01`），文件夹命名为 `<ID>_<任务简名>`。
- **物理父目录汇总**：可在任意任务分类下创建父目录（含 `.parent.json`）归集同系列子任务，任务仍保持全局统一编码。
- **任务内部文件**：
  - `task.json`：结构化元数据（`id`, `category`, `status`, `progress`, `tags`, `goal`, `todos`, `conclusions`, `references`, `closure`, `closureSummary`, `sourceTaskId`, `promotedToTaskId`）。
  - `README.md`：人类友好说明，每次保存自动同步。
  - `CONTEXT.md`：面向外部 Agent（如 Antigravity）的完整上下文快照，汇总目标、进展、关键结论、参考来源、草稿摘录与近期对话。
  - `chat_history.json`：任务专属 AI 对话持久化历史。
  - 分类专属子目录（如视频含 `01_文案脚本` / `02_素材` / `03_工程文件` / `04_成片产物`）。
- **强闭环校验**：
  - 状态枚举：`todo`（待启动）、`in_progress`（进行中）、`done`（已完成）、`archived`（已搁置/放弃）。
  - 后端 `validateClosure()` 强制校验：**至少 1 条闭环标准 + 全部勾选 + 填写 `closureSummary`**，否则拒绝切换为 `done`。
- **Idea 孵化转化**：`POST /api/tasks/:id/promote` 将 `IDEA` 转化为目标分类下的正式任务（默认初始化为 `in_progress`，自动继承目标、标签、待办、关键结论与参考来源），并将原 Idea 自动闭环为 `done`。

### 3.3 全屏任务处理工作区 (`#/task/<ID>`)
- 三栏可折叠布局 + 浏览器原生全屏（`⛶ 全屏`）：
  - **左栏**：状态、进度、父目录、标签、目标、待办、强校验闭环面板。
  - **中栏**：顶部 **💎 关键结论** 沉淀区 + 按分类自动生成的子目录文件树、在线 Markdown 编辑器（`Ctrl+S` 保存）、拖拽上传、图片预览、结构化参考来源链接（`WLTH` 额外提供单任务 `ledger.csv` 流水）。
  - **右栏**：**🤖 AI 发散协作对话框**（支持 OpenAI 兼容 / Gemini / Ollama，一键将 AI 回复「存为关键结论」或「追加到当前草稿」）+ **「📋 复制 Agent 上下文」** 无缝交接给外部 Agent。

---

## 4. 核心子插件开发说明

### 子插件 A：个人看板 (`00_个人看板/`) & 3D 照片展厅
- **前端模块**：[`ui/personal-board.js`](ui/personal-board.js)（挂载至 `#personal-board-view`）+ [`ui/photo-showcase-3d.js`](ui/photo-showcase-3d.js)（基于本地 `/assets/three.module.js`）。
- **本地数据目录**：`00_个人看板/`
  - `profile.json`：结构化存储个人名片、大五人格、精神食粮、审美喜好、心流能量、人生高光、收藏夹及媒体元数据（`mediaMeta`）。
  - `README.md`：自动同步生成「个人说明书（Personal User Manual）」，供外部 Agent 一键读取了解用户品味与价值观。
  - `photos/`、`videos/`：支持 **1 级物理子目录作为相册/视频分类**（如 `photos/我结婚了/`），首页根目录采用文件夹封面卡片浏览 + 面包屑导航，并支持跨目录标签过滤与搜索。
  - `favorites/`：本地收藏文件目录。
  - `.thumbs/`：磁盘缓存缩略图目录（自动跳过扫描）。
- **科学分类 6 维度 + 收藏夹**：
  1. 身份与价值观（自我概念 + 大五人格 OCEAN 五维 SVG 雷达图）
  2. 精神食粮（书籍/影视/播客/文章/金句）
  3. 审美与个人喜好（音乐/视觉/美食/旅行/好物/偏爱/雷区）
  4. 时光影像（文件夹式相册墙 + 灯箱原图预览 + 3D 展厅 + 视频点击按需挂载播放器）
  5. 心流与能量来源（心流/充电/运动/低谷调节）
  6. 关系与人生高光（高光时间轴 + 重要的人）
  7. 我的收藏（文章/网站/视频/本地文件）
- **媒体性能策略（扩展时务必保持）**：
  - 列表与封面统一请求 `/api/personal/thumb?path=...&w=480`（后端用 Python Pillow / `ffmpeg` 生成 480px JPEG 缩略图并持久化到 `.thumbs/`，限并发 3，响应头 `Cache-Control: public, max-age=31536000, immutable`）；仅在全屏灯箱中加载原图 `/api/personal/media`。
  - 媒体分页每批渲染 `24` 项，图片使用 `loading="lazy" decoding="async"`；视频卡片默认仅显示静态封面，点击后再动态挂载 `<video>`，后端 `/api/personal/media` 支持 HTTP `Range` (`206 Partial Content`) 流式拖拽播放。
- **API 清单**：
  - `GET / PUT /api/personal`
  - `POST /api/personal/open`、`POST /api/personal/favorites/open`（支持 `{ relPath, reveal: true }` 在资源管理器中定位文件或打开目录）
  - `POST / DELETE /api/personal/albums`（创建/删除空相册或视频分类目录）
  - `POST /api/personal/media/upload-raw?kind=photos|videos|avatar|favorites&album=...&filename=...`（原始二进制流上传）
  - `PATCH /api/personal/media/meta`（更新标题/日期/地点/备注/标签，修改 `album` 时自动物理移动文件并迁移元数据）
  - `GET /api/personal/thumb?path=...&w=480`
  - `GET / DELETE /api/personal/media?path=...`

### 子插件 B：共享工具库 (`10_工具目录/`)
- **前端模块**：[`ui/wealth-tools.js`](ui/wealth-tools.js)（挂载至 `#tools-library-view`，工具说明弹窗 `#tool-readme-modal` 使用 `renderMarkdown()` 渲染）。
- **本地数据目录**：`10_工具目录/<tool-id>/`
  - `tool.json`：工具元数据（`id`, `name`, `icon`, `category`, `summary`, `capabilities`, `mcpConfig` 等）。
  - `README.md`：工具使用说明（界面中自动按 Markdown 渲染）。
- **核心能力**：工具卡片展示、按分类/关键词筛选、一键复制 MCP Server JSON 配置、Markdown 渲染查看使用说明、一键打开本地工具目录、新建工具目录初始化。
- **API 清单**：
  - `GET / POST /api/tools`
  - `GET /api/tools/:id/readme`、`POST /api/tools/:id/open`
  - `POST /api/open-tools`

### 子插件 C：财富记录全局账单中心 (`08_财富记录/`)
- **前端模块**：[`ui/wealth-tools.js`](ui/wealth-tools.js)（挂载至 `#wealth-hub-view`，依赖本地 `/assets/echarts.min.js`）+ 后端核心引擎 [`10_工具目录/bill-tools/src/index.mjs`](10_工具目录/bill-tools/src/index.mjs)。
- **本地数据目录**：`08_财富记录/_ledger/`（全局账单流水与导入数据），同时保留原 `08_财富记录` 下的任务看板模式（可一键在「全局账单分析 ↔ 财富任务看板」间切换）。
- **核心能力**：年度/月度/分类/时间分布 ECharts 多维可视化、智能消费洞察、账单文件导入与导出、单条交易增删改查、AI 自动分类。
- **API 清单**（前缀 `/api/wealth/`）：
  - `GET overview | yearly | monthly | categories | time | insights | bills | export`
  - `GET / POST transactions`、`PATCH / DELETE transactions/:id`
  - `POST import | ai-classify | open-ledger`

### 子插件 D：阅读计划阅读中心与电子书阅读器 (`02_阅读计划/`)
- **前端模块**：[`ui/reading-hub.js`](ui/reading-hub.js) + [`ui/reading-reader.js`](ui/reading-reader.js)。
- **核心能力**：书架与合集管理、电子书原始流上传、内置电子书阅读器、阅读笔记与阅读会话记录、书籍与阅读任务双向关联、一键导出 Markdown 笔记。
- **API 清单**（前缀 `/api/reading/`）：
  - `GET overview`、`POST open-library`、`PATCH settings`
  - `POST books/upload-raw`、`POST books`、`GET/PATCH/DELETE books/:id`、`GET books/:id/file`、`POST books/:id/link-task`、`GET books/:id/export-md`
  - `POST notes`、`PATCH/DELETE notes/:id`
  - `POST sessions`、`DELETE sessions/:id`
  - `POST collections`、`PATCH/DELETE collections/:id`

### 子插件 E：共享素材与模型中心 (`11_素材中心/`)
- **前端模块**：[`ui/asset-library.js`](ui/asset-library.js)（挂载至 `#asset-library-view`）。
- **本地数据目录**：`11_素材中心/`，内置 7 大分类子目录（`01_视频素材`、`02_音频素材`、`03_图像与贴图`、`04_3D与游戏模型`、`05_大语言与AI模型`、`06_开源项目与代码模板`、`07_自创素材`）、`assets-meta.json`、自动同步 `README.md`、`.skills/` 及 `.thumbs/` 缩略图缓存。
- **核心能力**：总览统计、7 分类 Bento 矩阵、来源（自创/开源/商用）与标签组合筛选、本地素材拖拽上传自动扫描、大体积 LLM/开源模型外部路径索引登记、图片缩略图+灯箱、视频封面+按需 Range 流式播放、音频内嵌试听、一键复制本地路径与资源管理器定位。
- **API 清单**（前缀 `/api/assets-lib`）：`GET /api/assets-lib`、`POST /upload-raw`、`POST /external`、`PATCH /meta`、`DELETE /item`、`GET /thumb`、`GET /file`、`POST /open`。

---

## 5. 给其他 Agent 的扩展开发规范（v2 微插件标准）

> **重要变更（WorkPlatform v2）**：平台已升级为「极简主壳 + 自动发现微插件 + 内存 SWR 热索引 + 通用 AI/异步任务底座」架构（详见 [`docs/architecture-v2.md`](docs/architecture-v2.md)）。
> **开发任何新插件前，请务必先完整阅读：[`docs/plugin-dev-guide.md`](docs/plugin-dev-guide.md)**。

### 5.1 新插件开发铁律（零侵入、防冲突）
1. **一切收口在 `plugins/<plugin-id>/`**：新插件通过 `plugins/<id>/manifest.json` 自动被 `core/plugin-loader.mjs` 发现并挂载（后端路由 `/api/plugins/<id>/*`，前端静态模块 `/plugins/<id>/*`）。**严禁为新业务插件修改 `index.html`、`server.mjs`、`core/*` 或在 `ui/` 下新增全局脚本**。
2. **官方参考样板**：直接参照 [`plugins/video-studio/`](plugins/video-studio/manifest.json)（完整实现 `manifest.json` + `server.mjs` + `hub.js` + `task-workspace.js`）。
3. **性能与稳定底线**：
   - 前端模块采用原生 ESM `export async function mount(container, ctx)`，必须返回清理函数、使用容器内事件委托 + `data-*` 属性、接入客户端 SWR 缓存与 `ctx.renderLoadingSkeleton()` 骨架屏；
   - 严禁在前端新建常驻 `EventSource`（后台进度统一用 `ctx.watchJob()`）；
   - 严禁在 `/overview` 等高频 GET 接口同步 `spawn` 外部命令（工具体检必须启动预热 + SWR 缓存）；耗时任务一律走 `ctx.jobRunner.enqueue()`；
   - AI 能力统一走 `ctx.aiBus.invoke()` 或 `ctx.aiBus.registerAdapter()`；重型第三方 Web 工具通过 `ctx.mountMicroApp()`（`iframe + postMessage`）挂载，严禁破坏主仓库零构建原则。
4. **安全与数据兼容**：
   - 所有磁盘读写删必过 `ctx.isInsideDir()` + `ctx.sanitizeFileName()`；前端拼接 HTML 必过 `ctx.escapeHtml()`；
   - 严禁破坏原有 `task.json` 结构，插件专属状态存在任务目录下独立 JSON（如 `studio.json`）。

### 5.2 验证清单（每次改动提交前必做）
1. 运行语法校验：`node --check plugins/<id>/*.mjs` 与 `node --check plugins/<id>/*.js`（以及 `manifest.json` 解析校验）。
2. 修改插件后优先调用 `POST /api/refresh` 热重载验证，或在临时端口 `PORT=3891` 启动探活并清理测试数据；**切勿在 `GET /api/jobs` 仍有运行中任务时强杀 `3890` 服务**。
3. 确认 `GET /plugins/<id>/server.mjs` 返回 `403`、`GET /api/plugins/<id>/overview` `<100ms` 且不破坏存量 `task.json` 与其他页面。
