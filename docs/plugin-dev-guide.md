# WorkPlatform v2 插件开发标准指南（给 AI Agent 与开发者）

> **致所有参与开发插件的 Agent / 开发者**：
> WorkPlatform 已升级至 **v2 微插件架构**（参见 [`docs/architecture-v2.md`](architecture-v2.md)）。
> 新插件采用 **零侵入、自动发现、按需懒加载** 模式——**你只需要在 `plugins/<plugin-id>/` 内编写代码，严禁修改主壳和核心后端文件**，即可完整接入分类指挥台（Hub）、单任务专属工作区（Task Slot）、通用 AI 底座、异步后台任务队列及 Idea/工具/素材跨模块联动。
>
> **官方标杆参考实现**：`plugins/video-studio/`（完整覆盖 `manifest.json` + `server.mjs` + `hub.js` + `task-workspace.js`）。

---

## 1. 绝对红线（违反将导致系统异常或性能退化）

1. **严禁修改核心外壳文件**：开发新业务插件时，**禁止修改** `index.html`、`server.mjs`、`core/*`、`ui/core/*`，也不要把新插件放进 `ui/` 目录。一切代码必须收口在 `plugins/<plugin-id>/` 内。
2. **严禁破坏零构建与离线原则**：不要在仓库根目录引入打包构建链（Vite/Webpack）或外部 CDN 链接（字体/JS/CSS）。如需接入重型第三方 Web 工具（如 React 剪辑台），一律通过 `ctx.mountMicroApp()`（`iframe + postMessage`）挂载其静态产物或独立本地端口。
3. **严禁首屏或接口阻塞**：
   - **禁止**在 `/overview` 或任何高频 `GET` 接口中同步 `spawn` 外部命令（如 `yt-dlp --version`、`python`、`ffmpeg`）——Windows 下单次拉起进程可能耗时 `1~4 秒`！工具体检必须在 `register(ctx)` 阶段**后台异步预热 + 长缓存（≥10 分钟）+ SWR 非阻塞返回**。
   - **禁止**在前端创建常驻 `EventSource` SSE 连接或高频无节流轮询（Chrome HTTP/1.1 单域仅有 6 连接上限，多开标签页会直接堵死 `/api/bootstrap`）。后台任务进度一律复用底座提供的 `ctx.watchJob(jobId, cb)`。
4. **严禁向全局 `window` 污染命名空间**：前端插件必须是原生 ES Module（`export async function mount(container, ctx)`），所有 DOM 点击事件必须采用**容器内事件委托 + `data-*` 属性**，CSS class 必须带唯一短前缀（如 `.gm-` / `.vs-`），禁止往 `window` 挂业务全局函数，防止与老插件或其他插件冲突。
5. **严禁安全与数据契约违规**：
   - 所有文件读写删与媒体流接口，**必须**先通过 `ctx.isInsideDir(baseDir, targetPath)` 校验防路径穿越，文件名必须经 `ctx.sanitizeFileName()` / `ctx.sanitizeFolderPart()` 清洗。
   - 所有动态文本插入 `innerHTML` **必须**经过 `ctx.escapeHtml()` 转义；**严禁**在双引号 `onclick="..."` 属性内直接拼接 `JSON.stringify(...)`。
   - **严禁**破坏或覆盖任务目录下原有的 `task.json` 字段结构；插件专属状态必须存在独立文件（例如 `<taskDir>/<plugin>.json`，如 `studio.json`）。
6. **严禁贸然强杀 `3890` 正式服务**：
   - 修改 `plugins/<id>/` 前端文件后，浏览器刷新直接生效（内置 `ETag 304` 协商缓存）；
   - 修改 `plugins/<id>/server.mjs` 后，先调用 `POST /api/refresh` 即可热重载插件，**无需重启服务**；
   - 如确需重启测试，务必先检查 `GET /api/jobs` 确认无 `running`/`queued` 中的后台长任务，且冒烟测试一律在独立临时端口 `PORT=3891` 上进行。

---

## 2. 标准目录结构与 `manifest.json` 契约

在 `plugins/` 下新建以 kebab-case 命名的目录（例如 `plugins/game-studio/`）：

```text
plugins/<plugin-id>/
├── manifest.json         # 【必需】插件元数据与挂载声明
├── server.mjs            # 【可选】后端路由与后台任务，导出 register(ctx)
├── hub.js                # 【可选】分类级专属指挥台，导出 mount(container, ctx)
└── task-workspace.js     # 【可选】单任务专属工作区 Slot，导出 mount(container, ctx)
```

### `manifest.json` 模板

```json
{
  "id": "game-studio",
  "name": "游戏研发工作台",
  "version": "1.0.0",
  "icon": "🎮",
  "description": "面向 04_游戏制作 的策划、原型、美术资产与构建发布流水线",
  "categoryDir": "04_游戏制作",
  "server": "server.mjs",
  "hub": {
    "entry": "hub.js",
    "defaultMode": "hub"
  },
  "taskWorkspace": {
    "entry": "task-workspace.js",
    "defaultMode": "plugin"
  },
  "capabilities": ["llm", "vision", "image"],
  "tools": ["comfyui-aki", "ffmpeg"]
}
```

**字段说明**：
- `id`：全局唯一插件 ID。后端路由自动挂载至 `/api/plugins/<id>/*`，前端静态资源自动暴露于 `/plugins/<id>/*`（其中 `server` 指向的后端文件会被内核强制返回 `403 Forbidden`，防止源码泄露）。
- `categoryDir`：绑定到的任务分类目录名（例如 `03_视频制作`、`04_游戏制作`、`05_开发计划` 等）。系统会自动优先加载该插件的 `hub` 与 `taskWorkspace`。
- `personalTab`（可选）：若插件要挂载到 **个人看板（`00_个人看板`）** 作为一个独立标签页（参考 `plugins/vinyl-music/`），留空 `categoryDir` 并声明 `"personalTab": { "id": "<id>", "label": "🎵 标签名", "entry": "hub.js" }`，个人看板会自动发现并在悬停/点击时按需懒加载，不影响首屏。
- `hub.entry` / `taskWorkspace.entry`：相对插件目录的 ESM 入口文件；可只提供其一，也可两者都提供。
- `capabilities` / `tools`：声明插件拟消费的通用 AI 能力槽位（`llm`/`vision`/`asr`/`tts`/`image`/`video`）及关联的 `10_工具目录` 工具 ID。

---

## 3. 后端开发规范（`plugins/<id>/server.mjs`）

### 3.1 入口签名与 `ctx` SDK

后端必须导出 `export async function register(ctx)`，并返回一个路由处理函数 `(req, res, url, subPath) => Promise<boolean>`：
- `subPath` 是去掉 `/api/plugins/<id>` 后的路径（以 `/` 开头，如 `/overview`、`/projects/GAME-202612-01`）；
- 若路由命中并已响应，返回 `true`；未命中返回 `false`（内核将自动返回标准 `404`）。

`ctx` 注入的完整底座能力：

| 属性 / 方法 | 用途说明 |
| :--- | :--- |
| `ctx.rootDir` / `ctx.pluginDir` | 工作区根目录 / 当前插件绝对目录 |
| `ctx.categories` | 全部任务分类定义数组 |
| `ctx.store` | 内存热索引：`getTasks(force)`、`getTools(force)`、`invalidate('tasks'\|'tools'\|'assets'\|'all')` |
| `ctx.aiBus` | 通用 AI 能力总线：`invoke(capability, payload, opts)`、`registerAdapter(cap, name, handler)`、`getPublicSummary()` |
| `ctx.jobRunner` | 统一后台异步任务队列：`enqueue({ type, title, pluginId, taskId, meta, run })`、`list(filter)`、`get(id)`、`cancel(id)` |
| `ctx.findTaskById(taskId)` | 快速查找任务，返回 `{ task, cat, absDir }` 或 `null` |
| `ctx.createTaskRecord(opts)` | 按统一编码规范创建任务目录、`task.json`、`README.md`、`CONTEXT.md` |
| `ctx.writeTaskFiles(absDir, task, cat)` | 安全写入并同步 `task.json` / `README.md` / `CONTEXT.md` |
| `ctx.sendJson(res, status, obj)` | 返回标准 JSON 响应 |
| `ctx.readJsonBody(req)` | 解析 JSON 请求体（带体积保护） |
| `ctx.serveStaticFile(req, res, filePath, opts)` | 带 `ETag 304` / `isInsideDir` 校验的静态文件流 |
| `ctx.isInsideDir(base, target)` / `ctx.isInsideRoot(target)` | 路径穿越安全校验（**文件操作必调**） |
| `ctx.sanitizeFileName(name)` / `ctx.sanitizeFolderPart(name)` | 跨平台安全文件名清洗 |
| `ctx.exists(p)` / `ctx.nowIso()` / `ctx.openInExplorer(p)` | 常用辅助方法 |

### 3.2 后端编码模板（含非阻塞预热与异步任务最佳实践）

```js
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';

export async function register(ctx) {
  const TARGET_CAT = ctx.manifest.categoryDir;
  let envCache = { data: null, ts: 0, inflight: null };

  // ✅ 工具/环境检测必须异步预热 + 长缓存 + SWR，绝不在 GET /overview 同步阻塞
  async function detectEnv(force = false, allowPending = false) {
    const TTL = 10 * 60 * 1000;
    if (!force && envCache.data && Date.now() - envCache.ts < TTL) return envCache.data;
    if (!force && envCache.data) {
      if (!envCache.inflight) envCache.inflight = runScan().finally(() => { envCache.inflight = null; });
      return envCache.data;
    }
    if (!envCache.inflight) envCache.inflight = runScan().finally(() => { envCache.inflight = null; });
    if (allowPending && !force) return { checking: true };
    return envCache.inflight;
  }

  async function runScan() {
    // 异步检测所需本地工具...
    const data = { checking: false, ok: true };
    envCache.data = data;
    envCache.ts = Date.now();
    return data;
  }

  // 启动即后台预热，首次进入页面零等待
  detectEnv(true, false).catch(() => {});

  // ✅ 可选：向通用 AI 底座注册插件专属本机引擎适配器
  // ctx.aiBus.registerAdapter('image', 'my-comfyui', async (payload, { config }) => { ... });

  return async function handleRequest(req, res, url, subPath) {
    if (req.method === 'GET' && subPath === '/overview') {
      const force = url.searchParams.get('force') === '1';
      const [{ tasks }, env] = await Promise.all([
        ctx.store.getTasks(force),
        detectEnv(force, !force)
      ]);
      const items = tasks.filter((t) => t.category === TARGET_CAT);
      ctx.sendJson(res, 200, { items, env });
      return true;
    }

    // ✅ 任何耗时 >1 秒的操作（下载、转码、ASR、AI 生成）必须走 ctx.jobRunner.enqueue
    if (req.method === 'POST' && subPath === '/run-heavy') {
      const body = await ctx.readJsonBody(req);
      const job = ctx.jobRunner.enqueue({
        type: 'demo-task',
        title: '执行耗时构建',
        pluginId: ctx.manifest.id,
        taskId: body.taskId || '',
        run: async (jobCtx) => {
          jobCtx.setProgress(10, '开始执行...');
          // 注意：若子进程高频输出进度，务必节流 >= 400ms 再调 jobCtx.setProgress()
          // 注意：必须监听 jobCtx.signal 的 abort 事件以支持用户取消并 kill 子进程
          // 注意：Windows 下调用 PATH 中的 .bat/.cmd 命令需传 { shell: true, windowsHide: true }
          jobCtx.log('处理完成');
          jobCtx.setProgress(100, '完成');
          return { ok: true };
        }
      });
      ctx.sendJson(res, 202, { ok: true, job });
      return true;
    }

    return false;
  };
}
```

---

## 4. 前端开发规范（`hub.js` & `task-workspace.js`）

### 4.1 入口签名、生命周期与 `ctx` SDK

前端模块为标准原生 ES Module，必须导出 `export async function mount(container, ctx)`，并**返回一个清理函数 `() => void`**（插件卸载时宿主会自动调用）：

`ctx` 注入的前端能力：

| 属性 / 方法 | 用途说明 |
| :--- | :--- |
| `ctx.plugin` | 当前插件清单（含 `id`、`baseApiUrl`、`baseAssetUrl`） |
| `ctx.task` | （仅 `task-workspace.js`）当前打开的任务对象 `task.json` |
| `ctx.api(url, opts)` | 统一 JSON 请求封装（自动处理错误抛出） |
| `ctx.toast(msg)` | 右下角统一提示条 |
| `ctx.escapeHtml(str)` | HTML 转义（**所有动态内容必用**） |
| `ctx.renderMarkdown(md)` | 内置安全 Markdown 渲染器 |
| `ctx.renderLoadingSkeleton(title)` | 统一旋转 Spinner + 骨架屏加载 HTML |
| `ctx.getCachedHubData(id)` / `ctx.setCachedHubData(id, data)` | 宿主提供的客户端 SWR 缓存（会自动与侧边栏悬停预加载打通！） |
| `ctx.enterTask(taskId)` / `ctx.selectCategory(catDir)` | 跳转到指定任务工作区或分类 |
| `ctx.refreshState(force)` | 刷新全局工作台状态 |
| `ctx.openResourceDrawer({ tab, category, onPick })` | 唤起跨模块资源联动抽屉（Idea / 共享工具 / 素材中心），传入 `onPick(item)` 可直接接收用户选中的资源！ |
| `ctx.openJobsDrawer()` / `ctx.watchJob(jobId, cb)` | 订阅后台异步任务实时进度（返回 `unwatch()` 清理函数，**必须在 cleanup 中调用**） |
| `ctx.invokeAi(capability, payload, opts)` | 调用通用 AI 底座（如 `ctx.invokeAi('llm.structured', { prompt, jsonMode: true })`） |
| `ctx.mountMicroApp(el, { url, taskId, context, onMessage })` | 挂载重型第三方 Web 应用的 `iframe + postMessage` 桥接器（返回 `{ iframe, post, destroy }`） |

### 4.2 前端编码模板（SWR 秒开 + 骨架屏 + 事件委托 + 样式隔离）

```js
function ensureStyles() {
  if (document.getElementById('my-plugin-styles')) return;
  const style = document.createElement('style');
  style.id = 'my-plugin-styles';
  style.textContent = `
    /* 严格使用统一 CSS 变量，class 必须带插件唯一前缀 */
    .mp-card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 14px; }
  `;
  document.head.appendChild(style);
}

export async function mount(container, ctx) {
  ensureStyles();
  const esc = ctx.escapeHtml;
  const API = ctx.plugin.baseApiUrl;
  let data = ctx.getCachedHubData?.(ctx.plugin.id) || null;
  let destroyed = false;
  const cleanups = [];

  async function load(force = false) {
    if (!data) {
      container.innerHTML = ctx.renderLoadingSkeleton(`正在加载「${ctx.plugin.name}」...`);
    }
    const fresh = await ctx.api(`${API}/overview${force ? '?force=1' : ''}`);
    data = fresh;
    ctx.setCachedHubData?.(ctx.plugin.id, fresh);
    if (!destroyed) render();
  }

  function toggleTaskBoard(showTasks) {
    window.__pluginHubTaskMode = window.__pluginHubTaskMode || {};
    window.__pluginHubTaskMode[ctx.plugin.id] = Boolean(showTasks);
    const el = document.getElementById('task-board-section');
    if (el) el.style.display = showTasks ? 'block' : 'none';
    if (showTasks) {
      window.renderParentFilter?.();
      window.renderTasksBoard?.();
    }
    render();
  }

  function render() {
    if (!data) return;
    const showTasks = Boolean(window.__pluginHubTaskMode?.[ctx.plugin.id]);
    container.innerHTML = `
      <div class="mp-card">
        <button class="btn btn-sm ${!showTasks ? 'btn-primary' : ''}" data-act="hub">专属指挥台</button>
        <button class="btn btn-sm ${showTasks ? 'btn-primary' : ''}" data-act="tasks">原任务看板</button>
        <button class="btn btn-sm" data-act="pick">🔗 关联素材/Idea</button>
      </div>
    `;
    // ✅ 容器内事件委托，绝不污染 window 全局函数
    container.onclick = (ev) => {
      const btn = ev.target.closest('[data-act]');
      if (!btn) return;
      if (btn.dataset.act === 'hub') toggleTaskBoard(false);
      else if (btn.dataset.act === 'tasks') toggleTaskBoard(true);
      else if (btn.dataset.act === 'pick') {
        ctx.openResourceDrawer({
          tab: 'assets',
          category: ctx.plugin.categoryDir,
          onPick: (picked) => ctx.toast(`已选中资源：${picked.title}`)
        });
      }
    };
  }

  // ✅ SWR 模式：有悬停预加载/历史缓存时 0ms 立刻渲染，后台静默更新
  if (data) {
    render();
    load(false).catch(() => {});
  } else {
    await load(false);
  }

  // ✅ 必须返回卸载清理函数
  return () => {
    destroyed = true;
    container.onclick = null;
    for (const fn of cleanups) { try { fn(); } catch {} }
  };
}
```

### 4.3 交互与视觉体验底线
1. **统一视觉变量**：直接复用 `ui/core/app.css` 中的 Warm Editorial Atelier 变量（`--bg`、`--surface`、`--surface-warm`、`--border`、`--ink`、`--accent`、`--pine`、`--ochre`、`--cobalt`、`--font-display`、`--font-sans`、`--font-mono`）与公共按钮类（`.btn`, `.btn-sm`, `.btn-xs`, `.btn-primary`, `.btn-ochre`, `.btn-cobalt`, `.btn-danger`）。
2. **即时反馈动画**：点击任意触发异步请求的按钮，必须立刻禁用防连点并展示 `<span class="wp-spin"></span>` 旋转态；耗时任务入队后立刻渲染带进度条的实时状态卡片。
3. **多媒体性能**：图片列表使用 480px 缩略图 + `loading="lazy" decoding="async"`；视频卡片默认只显示静态封面，点击后再动态挂载 `<video>`，后端采用 HTTP `Range 206` 流式传输。

---

## 5. 开发与上线前强制验收清单（Agent 自检门控）

在宣告插件开发完成前，**必须逐项跑通以下检查**：

1. **目录边界检查**：确认未误改 `index.html`、`server.mjs`、`core/*`、`ui/core/*`，所有新文件均在 `plugins/<id>/` 内。
2. **语法与 JSON 校验**：
   ```powershell
   node --check plugins/<id>/server.mjs
   node --check plugins/<id>/hub.js
   node --check plugins/<id>/task-workspace.js
   node -e 'JSON.parse(require("fs").readFileSync("plugins/<id>/manifest.json","utf8")); console.log("MANIFEST_OK");'
   ```
3. **热重载发现验证**（不重启 `3890`，或在临时端口 `PORT=3891` 测试）：
   - 调用 `POST /api/refresh` 后，确认 `GET /api/plugins` 列出新插件且无 `loadError`；
   - 确认 `GET /plugins/<id>/server.mjs` 返回 `403`（确认后端源码受保护）；
   - 确认 `GET /api/plugins/<id>/overview` 返回 `200` 且耗时 `<100ms`；
   - 测试创建/读写/删除核心闭环，并**清理临时测试产生的脏任务目录**。
4. **存量回归零破坏**：确认 `GET /api/bootstrap` 返回 `200`，且历史 `task.json` 与其他分类视图完全正常。
