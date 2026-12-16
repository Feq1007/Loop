# WorkPlatform AI v3.0 · M3 正式版 Web 前端工程与主端口切换规格

> **文档类型**：Web 正式版 SPA 工程架构、插件前端挂载规范与主端口（`3890`）平滑切换手册  
> **前置基线**：M0 ~ M2 全部验收通过（25 表完整架构 + 双进程隔离 + 存量迁移 + v3 插件宿主 + Expo 移动端 + 确定性排期/哨兵/开发沙箱）  
> **配套视图**：`workplatform-v3-m3-flow.html`  
> **核心目标**：构建工程化的 `apps/web`（React 19 + TypeScript + Vite + TanStack Query + Zustand，严格遵循 Warm Editorial Atelier 视觉基因），全面替换 M0~M2 阶段的单文件联调台（`apps/server/public/index.html`），并制定从 `3891` 测试端口零数据丢失切换回 `3890` 主端口的标准操作规程。

---

## 1. 为什么在 M3 进行 Web 前端工程化重构

M0~M2 阶段的单文件 HTML 联调台（约 600 行内联 JS）出色完成了冒烟与接口联调使命，但在正式日常高频使用下存在三个瓶颈：
1. **全局实时状态同步复杂**：SSE 事件流（`task.promoted`、`job.updated`、`approval.created`、`sentinel.alert`、`dev.merged`）需要自动使对应的 TanStack Query 缓存精准失效（Invalidation），避免全页粗暴重绘导致正在编辑的剧本或输入框丢失焦点。
2. **v3 插件独立 UI 槽位隔离**：`video-studio`（时间轴拉片与剧本分栏对照）、`wealth-ledger`（月度收支趋势与冲正流水）、`reading`（FTS5 原文定位引用精读）以及 `dev-studio`（沙箱 Diff 审阅与测试日志）需要独立的懒加载视图模块，互不污染主壳。
3. **跨端视觉与心智统一**：与 Expo 移动端（`apps/mobile`）共享同一套 Warm Editorial 暖调纸质色彩令牌（`#f6f3ee` 宣纸底色、`#fffdf9` 卡片、`#c84b31` 陶红主色、`#2d6a4f` 松林绿闭环状态）与同一套领域模型。

---

## 2. `apps/web` 工程目录结构与状态分层

```text
apps/web/
├── package.json                 # React 19 + Vite 6 + TanStack Query v5 + Zustand + Lucide
├── vite.config.ts               # 开发期代理 /api 与 /mcp 至 TS Core (:3891)，构建产物输出至 dist/
└── src/
    ├── theme/tokens.css         # Warm Editorial Atelier 全局设计变量（明暗对比、字体、圆角）
    ├── api/
    │   ├── client.ts            # 统一 Fetch 封装（自动注入 Bearer Token 与 Idempotency-Key）
    │   └── sse-bridge.ts        # 全局 EventSource 监听器 -> 精准触发 QueryClient.invalidateQueries
    ├── stores/
    │   └── ui-store.ts          # 轻量 UI 状态（当前激活视图、侧边栏抽屉、选中任务 ID、主动预警徽标）
    ├── components/
    │   ├── AppShell.tsx         # 顶部双进程健康指示灯 + 左侧 9 大分类导航 + 右侧 AI 弹性对话抽屉
    │   ├── ApprovalDrawer.tsx   # R2/R3 全局审批决策卡片流（支持选项单选、修改意见、Diff 预览）
    │   └── SduiFallbackCard.tsx # 通用 SDUI 渲染器（当新插件未提供专属 React 组件时自动降级渲染）
    ├── pages/
    │   ├── TodayDashboard.tsx   # 今日总控台：主动哨兵预警横幅 + 锁定日程块 + 焦点任务 + 候选记忆确认
    │   ├── CategoryBoard.tsx    # 9 大业务分类看板（自动查询插件注册表决定渲染专属 Hub 或通用看板）
    │   ├── TaskWorkspace.tsx    # 单任务强闭环工作区（验收标准、证据上传、产物预览、Markdown 投影查看）
    │   ├── GoalsSchedulePage.tsx# 长期目标进度 + 依赖 DAG 视图 + 确定性排期重算与 PlanVersion 确认
    │   └── ReviewMemoryPage.tsx # 零幻觉 SQL 跨周期复盘仪表盘 + 个人记忆库（scope 筛选与修订链）
    └── plugins/                 # v3 插件前端专属工作区（React.lazy 按需代码分割）
        ├── video-studio/        # 拉片关键帧网格 + ASR 逐字稿对照 + 分镜剧本编辑器
        ├── wealth-ledger/       # 收支分类统计 + 账单导入与冲正台账
        ├── reading/             # 书库管理 + FTS5 原文 locator 溯源问答
        └── dev-studio/          # 隔离 Worktree 状态 + test_report.md + patch.diff 高亮检视
```

---

## 3. SSE 事件与 TanStack Query 缓存精准联动规范

全局 `sse-bridge.ts` 保持唯一一条长连接（`GET /api/v1/events/stream?token=...`），按事件类型做最小粒度缓存失效，零整页刷新：

| SSE 事件类型 | 触发的 Query Key 失效范围 | 附加 UI 交互响应 |
| :--- | :--- | :--- |
| `task.created` / `task.promoted` / `task.updated` / `task.completed` | `['tasks']`, `['task', payload.taskId]`, `['mobile-home']` | 若为 `task.completed`，弹出闭环达成 Toast |
| `job.updated` | `['jobs']`, `['task', payload.taskId]` | 更新顶部算力进度条（0% → 100%） |
| `approval.created` / `approval.approved` / `approval.rejected` | `['approvals']`, `['task', payload.targetId]` | `approval.created` 时自动点亮右上角审批徽标并滑出提示 |
| `sentinel.alert` | `['sentinel-alerts']` | 写入今日工作台顶部预警横幅（区分 `info / warning / critical`） |
| `memory.proposed` / `memory.updated` | `['memories']` | 闭环后提示“AI 提炼了 1 条新经验，点击确认入库” |
| `dev.sandbox_ready` / `dev.merged` | `['task', payload.taskId]`, `['approvals']` | 刷新沙箱分支与 R3 合并状态 |

---

## 4. TS Core 静态托管与向后兼容策略

在 `apps/server/src/routes/api.ts` 中配置智能静态回退，做到**开发期热更新、生产期单端口零依赖部署**：

1. **开发期（`vite dev` on `:5173`）**：Vite 开发服务器提供毫秒级 HMR，所有 `/api/*` 与 `/mcp/*` 请求通过 `vite.config.ts` 反向代理至 TS Core（`:3891` 或 `:3890`）。
2. **构建后单端口托管（`apps/web/dist/` 存在时）**：TS Core 检测到 `apps/web/dist/index.html` 已构建，自动通过 `@fastify/static`（或内置流式路由）托管 SPA 静态资源；若尚未执行 `npm run build:web`，则自动降级回退到 M1-B 联调台（`apps/server/public/index.html`），确保任何时刻开箱可用。

---

## 5. 从 `3891` 切换回 `3890` 主端口的标准操作规程（Cutover Runbook）

当你完成 M3 验证、准备正式停用旧版 v2 并让 v3 接管 `3890` 主端口及真实工作台目录时，严格按以下 5 步执行：

1. **备份双轨数据**：备份旧版 v2 根目录下的 `task.json` 与 `.env`，同时备份 `v3-m0/data/workbench.db`。
2. **执行正式存量无损迁移**：
   * 在 `v3-m0/.env` 中将 `VAULT_ROOT` 指向真实工作台目录（如 `D:/1.AINative/9.workplatform`）；
   * 先跑 `npm run migrate:legacy -- --dry-run` 核对五域计数，确认无误后去掉 `--dry-run` 执行正式导入；
   * 核查 `data/workbench.db` 中 `tasks`、`assets`、`knowledge_sources` 与 `plugin_records` 完整落库。
3. **开启全量 Vault 单向投影**：
   * 将 `.env` 中的 `VAULT_PROJECTION_MODE` 从 `v3_only` 切换为 `all`（此后所有任务变更都会同步投影最新的 `README.md` 与 `CONTEXT.md`）。
4. **切接 `3890` 主端口**：
   * 优雅停止旧版 v2 进程（释放 `3890` 端口）；
   * 修改 `.env` 设置 `SERVER_PORT=3890`、`TS_CORE_URL=http://127.0.0.1:3890`，执行 `npm run build:web` 构建正式前端；
   * 启动 v3 双进程（`TS Core :3890` + `Python Worker :8001`）。
5. **全量回归与移动端重连**：
   * 依次运行 `npm run smoke:m0`、`smoke:m1a`、`smoke:m1b`、`smoke:m1c`、`smoke:m2`；
   * 在手机 Expo App「主机设置」中将端口由 `:3891` 改回 `:3890` 并测试连接与推送。