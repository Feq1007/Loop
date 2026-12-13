# WorkPlatform v2 架构重构与插件化规范

> 本文档记录 WorkPlatform v2 的核心架构决策、性能优化方案、插件契约与 AI / 异步任务底座规范。所有设计严格保持 **本地优先（Local-First）、零外部构建依赖、磁盘 JSON/Markdown 为唯一真相源** 的原则。

---

## 1. 核心架构决策

1. **混合微插件前端**：
   - 主壳（`index.html` + `ui/core/`）保持零构建、极简秒开；
   - 存量老插件（`ui/*.js`）通过**动态 `<script>` 注入 + `window` 兼容桥**按需懒加载，第三方重库（`echarts` / `three` / `foliate-js`）完全移出首屏；
   - 新增标准插件（`plugins/<id>/`）使用原生 ES Modules 动态 `import()` 加载；
   - 重型复杂外部工具（如 `opencut`、`kanvis-studio-3.0`）通过标准 **`iframe + postMessage` 微应用协议** 挂载，不破坏主平台零构建底座。
2. **统一任务壳 + 可插拔主工作区（Slot 模式）**：
   - 进入任意任务 `#/task/<ID>` 时，外壳统一管理：任务编码、标题、状态、进度、强闭环校验、Idea 溯源/转化、复制 Agent 上下文、打开本地目录、全屏与**统一资源联动抽屉（Idea / 工具库 / 素材库 / 后台任务）**；
   - 中间主区域支持插件通过 `manifest.json` 接管渲染（Slot），无插件接管或用户切回通用模式时，默认渲染经典三栏 Markdown 工作区。
3. **AI 能力两层解耦**：
   - **通用底座（`core/ai-bus.mjs` + `core/job-runner.mjs`）**：管理多能力槽位配置（`llm` / `vision` / `asr` / `tts` / `image` / `video`，100% 向后兼容原 `ai-config.json`）、`llm` 与 `vision` 标准调用、插件自定义能力适配器注册、调用日志与**统一并发受控的异步任务队列（支持进度、日志、取消与 SSE 推送）**；
   - **插件自治层**：插件自己维护业务 Prompt、输出 Schema 与多步工作流编排，按需调用底座能力或注册本机工具适配器（如 `sensevoice-asr`、`cosyvoice-v2`、`comfyui-aki`）。
4. **磁盘真相源 + 短 TTL 内存热索引**：
   - `00_个人看板/` ~ `11_素材中心/` 下的 JSON/Markdown 仍为唯一真相源；
   - `core/store.mjs` 提供启动预热 + 写穿失效 + 短 TTL（任务 3s / 工具与账单 15s）热索引 + 顶部一键强制刷新，兼顾 `<10ms` 查询与外部 AI Agent 直接读写磁盘文件的实时性；进入单任务查看文件时始终直读磁盘。
5. **渐进式原位重构**：
   - 保留全部现有数据目录与历史 API 兼容；先完成 Phase A（底座拆建 + 性能极速化），再以 `plugins/video-studio/` 作为 Phase B 首个标准插件落地。

---

## 2. 性能保障清单（目标：毫秒/秒级响应）

| 瓶颈 | 根因 | v2 解决方案 |
| :--- | :--- | :--- |
| `localhost:3890` 单次请求卡 ~2 秒 | 仅监听 `127.0.0.1`，Windows IPv6 `::1` 连接超时回退 | 同时监听 `127.0.0.1` 与 `::1` 双栈，均实现 `~1ms` 响应 |
| 首屏 `DOMContentLoaded` 瀑布阻塞 | 首屏同步加载 `echarts`(1MB)、`three`(659KB)、`foliate-js` 及 6 个插件 JS | 全部移除首屏；点击对应页面或按钮时按需懒加载 |
| 重复刷新重新下载解析 JS/CSS | 业务 JS/CSS 与 HTML 均 `no-store` 且内联在 160KB 单文件 | 样式抽离至 `ui/core/app.css`；业务静态文件启用 `ETag + 304`；第三方库启用 `immutable` 强缓存 |
| 首屏接口重且串行 | `loadAll()` 串行请求 `/api/state`(133KB，含全部 60+ 工具与全量账单) + `/api/ai/config` | 新增轻量 `/api/bootstrap`（内存索引直出，不含全量工具详情），与 `/api/ai/config` 并行请求 |

---

## 3. 目录结构

```text
9.workplatform/
├── server.mjs                    # 主服务入口：挂载 core/* + plugins/* + 存量 API + 双栈监听
├── index.html                    # App Shell + 统一任务壳 + 兼容老插件 Modal
├── docs/
│   └── architecture-v2.md        # 本架构规范
├── core/                         # 后端通用底座（零外部依赖）
│   ├── static.mjs                # ETag / 304 与 immutable 静态资源服务
│   ├── store.mjs                 # 内存热索引（预热 + 写穿失效 + 短 TTL）
│   ├── job-runner.mjs            # 统一异步任务队列（并发上限 + 进度/日志 + SSE + 取消）
│   ├── ai-bus.mjs                # 多槽位 AI 能力底座（配置兼容 + llm/vision + 适配器注册）
│   └── plugin-loader.mjs         # 自动扫描 plugins/*/manifest.json 并挂载前后端路由
├── ui/
│   ├── core/                     # 前端核心底座（ETag 缓存）
│   │   ├── app.css               # 公共 Warm Editorial Atelier 样式
│   │   ├── legacy-loader.js      # 老插件与重型库按需懒加载 + window 兼容代理
│   │   └── plugin-host.js        # 新插件运行时、统一任务壳 Slot、资源联动总线、Micro-App 桥
│   └── ...                       # 存量老插件文件（保持原位按需加载）
└── plugins/                      # 标准即插即用插件目录
    └── <plugin-id>/
        ├── manifest.json         # 插件清单
        ├── server.mjs            # 可选后端路由 export async function register(ctx)
        ├── hub.js                # 可选分类 Hub 前端模块 export function mount(el, ctx)
        └── task-workspace.js     # 可选单任务工作区模块 export function mount(el, ctx)
```

---

## 4. 插件契约（`plugins/<id>/manifest.json`）

```json
{
  "id": "video-studio",
  "name": "视频创作工作台",
  "version": "1.0.0",
  "icon": "🎬",
  "categoryDir": "03_视频制作",
  "hub": {
    "entry": "hub.js",
    "defaultMode": "hub"
  },
  "taskWorkspace": {
    "entry": "task-workspace.js",
    "defaultMode": "plugin"
  },
  "server": "server.mjs",
  "capabilities": ["llm", "vision", "asr", "tts"],
  "tools": ["yt-dlp", "ffmpeg", "sensevoice-asr", "cosyvoice-v2", "opencut"]
}
```

### 前端插件接口约定
- `hub.js` 导出 `mount(container, ctx)`（可返回 `() => void` 卸载清理函数）；
- `task-workspace.js` 导出 `mount(container, ctx)`，`ctx` 包含 `{ task, wp, api, toast, openAssetPicker, openToolDrawer, watchJob, mountMicroApp, refreshTask }`；
- 微应用 `iframe` 挂载协议：`WP.mountMicroApp(el, { url, taskId, context, onMessage })` 通过标准 `window.postMessage({ source: 'workplatform-host', type, payload })` 通信。

---

## 5. 通用 API 新增清单（向后兼容全部存量 API）

- `GET /api/bootstrap?force=1`：首屏轻量引导数据（分类、父目录、任务列表、标签、工具/素材计数、财富摘要、已加载插件清单、AI 状态摘要）
- `POST /api/refresh`：强制刷新服务端内存热索引
- `GET /api/plugins`：返回所有已发现插件的前端清单
- `ALL /api/plugins/:pluginId/*`：自动路由到对应插件的 `server.mjs`
- `GET /api/jobs`、`GET /api/jobs/:id`、`GET /api/jobs/:id/stream`（SSE）、`POST /api/jobs/:id/cancel`：统一后台异步任务队列
- `GET /api/ai/capabilities`、`POST /api/ai/capabilities`、`POST /api/ai/invoke`：多槽位 AI 能力配置与统一调用口（`GET/POST /api/ai/config` 保持完全兼容）
