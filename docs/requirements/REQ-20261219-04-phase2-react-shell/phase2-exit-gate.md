# Phase 2 Exit Gate：Loop 设计系统、React 底座与 Hub & Spoke AppShell

> **2026-12-19 后继纠偏**：本报告中的 AppShell 与今日页视觉证据已被 [REQ-20261219-05](../REQ-20261219-05-loop-latest-design-fidelity/README.md) 取代。该需求按 12 月 18 日最新 Loop 设计 demo 重做了外壳与默认首页；本报告保留为 Phase 2 底座、同源托管、搜索、通知、SSE 与设计令牌的历史验收记录。

- 验收日期：2026-12-19
- 结论：**PASS**
- 分支：`refactor/v3.5-unified`
- 切片提交：`120f261`（2.1 React 底座）、`35f5696`（2.2 设计系统）、`9e4abe2`（2.3 AppShell）、`eea7752`（2.4 全库搜索/提案预览）
- 收口文档：本文件、[README.md](<README.md>)

## 1. 范围与证据环境

Phase 2 交付 React 19 + Vite + TypeScript + TanStack Query + Zustand 的 `apps/web`，删除旧 Loop 静态原型与 `apps/server/public/index.html`，由 Core 同源托管 `apps/web/dist`。设计系统以 `apps/web/src/design-system/` 为唯一实现入口；AppShell 提供 Hub/Spoke 空间切换、面包屑、主题/动效三档、通知中心、Proposal 只读预览、Cmd/Ctrl+K 全库搜索与 fetch stream SSE 桥。

浏览器证据在本机 Chrome（Playwright CLI 0.1.8）中采集；Core 运行于临时 SQLite/Vault（系统临时目录，未触碰仓库 `data/`），Worker 运行于 `127.0.0.1:8001`。浏览器证据仅在独立临时环境操作，随时可丢弃。

## 2. 硬门结果

| 门控 | 结果 | 证据 |
|---|---|---|
| 明暗双主题 × 1440 / 1200 / ≤780 | **PASS** | 6 张截图；6 个组合均为 `overflowCount=0`，`document/shell/topbar/view/page` 的 `scrollWidth === clientWidth`；侧栏与主区间距 12/8px，顶栏与视图间距 12/8px |
| 动效三档（完整 / 克制 / 关闭） | **PASS** | 逐档切换后 `data-motion` 为 `full` / `reduced` / `off`；页面入场动画分别为 `0.52s` / `0.286s` / `1e-06s`；三档下 Ctrl+K 打开/关闭命令面板均成功 |
| 系统 `prefers-reduced-motion` | **PASS** | 清空保存偏好后模拟 reduce 并重载：`data-motion=off`、动画 `1e-06s`；CSS 规则同时存在 `@media (prefers-reduced-motion: reduce)` |
| 静止 CPU < 1% | **PASS** | 10 秒静止：CDP `TaskDuration` 增量 **0.001715s ≈ 0.017%**，`ScriptDuration` 增量 0.000202s ≈ 0.002%；`requestAnimationFrame` 计数 **0** |
| 无硬编码色值 / 未消毒 HTML | **PASS** | `scripts/guardrails.mjs` 退出码 0；`webHardcodedColor` / `webUnsafeHtml` 0 命中；唯一例外为 `design-system/tokens.css`；未新增白名单项 |
| 共享门禁 | **PASS** | `npm run verify` → ALL GREEN；Web Vitest 23/23（5 文件）、TS Core 76/76（26 文件）、Python 25/25 |
| 真实数据搜索与通知 | **PASS** | 临时库真实数据搜索「视频」返回任务/目标/记忆/会话/知识库 5 个分组共 6 条；点击与键盘跳转成功；通知中心真实 pending_approval Proposal 打开只读预览；SSE 实时 proposal.created 推送 Toast 并使通知计数更新 |

### 2.1 响应式与主题截图

- [1440 light](<artifacts/phase2-exit-1440-light.png>) / [1440 dark](<artifacts/phase2-exit-1440-dark.png>)
- [1200 light](<artifacts/phase2-exit-1200-light.png>) / [1200 dark](<artifacts/phase2-exit-1200-dark.png>)
- [780 light](<artifacts/phase2-exit-780-light.png>) / [780 dark](<artifacts/phase2-exit-780-dark.png>)

### 2.2 布局指标摘要

| 宽度/主题 | `document` scroll/client | `.loop-view` scroll/client | `.loop-topbar` scroll/client | 可见越界元素 |
|---|---|---|---|---|
| 1440 light / dark | 1440 / 1440 | 1156 / 1156 | 1154 / 1154 | 0 |
| 1200 light / dark | 1200 / 1200 | 916 / 916 | 914 / 914 | 0 |
| 780 light / dark | 780 / 780 | 692 / 692 | 690 / 690 | 0 |

> 截图与指标的测量脚本通过 `npx --no-install playwright-cli run-code` 执行；未把浏览器自动化引入 `npm run verify`（其依赖本机 Chrome 与临时运行环境）。

### 2.3 额外功能与安全证据

- 同源托管：`GET /` 返回 React 入口，`/assets/*` 可读，SPA 深链回退；缺失 dist 时返回 503 `WEB_UI_NOT_BUILT`；`phase2-web-hosting.test.ts` 3/3（含同源 Origin 放行与未知 Origin 403）。
- SSE：`buildSseHeaders` 使用 `Authorization: Bearer`，URL 为 `/api/v1/events/stream`，无 `?token=`；`sse.test.ts` 7/7 覆盖跨 chunk、多行 data、缓存 key 与错误隔离。
- 记忆检索：`memory-service.searchMemories` 以 FTS5 与 SQL `instr` OR 补充中文子串；`phase2-memory-search.test.ts` 1/1。
- 搜索：`search.test.ts` 4/4；命令面板结果按五源分组；任务/目标客户端过滤，每源最多 5 条，单源失败不遮蔽其他源。
- 设计系统：`tokens.test.ts` 4/4 检验明暗 × 8 个文本令牌 × 5 个表面的 WCAG AA 4.5:1 与 `prefers-reduced-motion` 规则；`motion.test.ts` 4/4 检验三档与 CSS 基准同步。
- 浏览器交互证据：[Slice 2.2 设计系统](<artifacts/slice-2.2-light-1440.png>)、[Slice 2.3 AppShell](<artifacts/slice-2.3-light-1440.png>)、[Slice 2.4 搜索](<artifacts/slice-2.4-search-1440.png>)；本轮真实数据搜索、Proposal 预览、SSE 刷新与三档动效均在临时 Core 上复测通过。

## 3. 已确认的工程修正

1. 同源 ES module / CSS 请求携带 Origin 时曾因 `.env` 中旧 `ALLOWED_ORIGINS` 不含 Core 3891 而被 403；`config.ts` 现在总是把由 `SERVER_PORT` 生成的显式本机 origin 纳入白名单（不是反射任意 Origin），并保留未知 Origin 403 负向测试。
2. 旧的 `/api/v1/proposals?status=pending` 不会命中 `pending_approval`，通知中心已改为规范状态 `pending_approval`。
3. `memory-service` 的 FTS5 `unicode61` 无法命中连续中文中的子串，现以 `instr(lower(content), lower(q))` 与 FTS OR 补足；这保证命令面板的真实中文搜索可用。

## 4. 遗留与风险

- Phase 2 只交付壳与设计系统。六大 Hub 业务页与 Spoke 流水线仍是明确占位，按总计划在 Phase 3/4 接入真实业务。
- 28 项动效目录保留，Phase 2 落地通用令牌、三档降级与组件/页面基础动效；轮播、弹幕、轨道、倾斜等页面专属能力随 Phase 3/4 迁移，禁止另造私有动画。自定义光标永久停用。
- 任务/目标搜索当前在浏览器内过滤列表，数据量大时应迁入服务端搜索端点；本阶段不新增平行 API。
- 空闲 CPU 取 Chromium CDP `Performance.getMetrics` 的主线程 `TaskDuration` 代理，不是操作系统任务管理器口径；证据环境为 Windows + Chrome。
- 未在真实 `data/` 上执行迁移；所有验证均使用独立临时 SQLite/Vault。远程 Bearer 保护场景的 SSE/API 头构造由单元测试覆盖，真实 token 场景未纳入本轮浏览器证据。
- `apps/server` 的旧 `8766/8765` CORS 白名单仍保留兼容；当前生产同源入口为 Core 3891，后续清理不阻塞本阶段。
