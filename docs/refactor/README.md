# 重构目标与第一阶段规格（官方入库）

本目录保存从 Antigravity 原始计划原样复制的两份基线文档，作为 WorkPlatform v3.5 重构的官方目标与第一阶段（Phase 0）动作规格。

- [`refactoring_master_plan.md`](refactoring_master_plan.md) — **重构总计划**：产品北极星、目标统一架构、防跑偏手段、阶段路线与已确认决策（长期目标）。
- [`phase0_spec.md`](phase0_spec.md) — **Phase 0 / 第一阶段执行规格**：四个原子切片、P0 缺陷清单与 5 项 Exit Gate（第一阶段动作与验收基线）。
- [`phase0_review_20261219.md`](phase0_review_20261219.md) — 2026-12-19 对 Phase 0 完成情况的二次复核报告（结论、逐项证据、修复项与残留项）。

## 入库来源与完整性

- 来源：`C:\Users\admin\.gemini\antigravity\brain\deb6baab-791f-4254-93cd-2069775fdd8b\refactoring_master_plan.md`、`phase0_spec.md`。
- 入库日期：2026-12-19。
- 两份文件按原样复制（未改写内容）；仓库根 `.gitattributes` 对这两份文件禁用换行转换，确保 checkout 后仍保持原字节。SHA-256：
  - `refactoring_master_plan.md`：`0DB95FF474294B0739280FA51B36F46ADFC10B25EF1997661A473B0B0679EE4D`
  - `phase0_spec.md`：`7E3BDA91717D16ACF213C6BF4F0C0BD33ADB5FF299274F498BA3D5812DAD9FBF`
- 需要修订目标或阶段动作时，先登记 [`docs/需求文档.md`](../需求文档.md) 并在评审后另行更新；不要直接篡改这两份原始基线。

## 当前执行状态

- 主线：`refactor/v3.5-unified`；只读快照：`backup/pre-phase0-20261218`。
- Phase 0：四个切片已分别提交，二次复核结论为 **PASS**（详见复核报告与 `REQ-20261218-01`、`REQ-20261219-01`）。
- 第一阶段结束后，后续阶段按 `refactoring_master_plan.md` 的 Phase 1+ 推进；当前如出现新需求，必须先按 [`docs/requirements/README.md`](../requirements/README.md) 创建独立需求文件夹并在 [`docs/需求文档.md`](../需求文档.md) 登记索引。
- Phase 0 的完整需求记录已迁至 [`docs/requirements/REQ-20261218-01-phase0/README.md`](../requirements/REQ-20261218-01-phase0/README.md)。
- Phase 1：后端收敛已完成，需求与验收见 [`REQ-20261219-03`](../requirements/REQ-20261219-03-phase1-backend-convergence/README.md)。
- Phase 2：已完成并通过 Exit Gate（React 19 底座、设计系统、Hub & Spoke AppShell、全库搜索、同源托管）；需求见 [`REQ-20261219-04`](../requirements/REQ-20261219-04-phase2-react-shell/README.md)，历史证据见 [Phase 2 Exit Gate](../requirements/REQ-20261219-04-phase2-react-shell/phase2-exit-gate.md).
- Phase 2 视觉纠偏：用户验收指出的最新 Loop 设计偏差已由 [`REQ-20261219-05`](../requirements/REQ-20261219-05-loop-latest-design-fidelity/README.md) 修复；外壳、默认「今日」页与交互入口按最新 demo 重做，真实数据与空态均已验证。正式 Phase 3 仍未整体展开。
- Phase 2 前端复核遗留：已由 [`REQ-20261219-06`](../requirements/REQ-20261219-06-frontend-review-fixes/README.md) 修复误导文案、占位页跳转、不可达设计系统页、搜索 DTO 重复定义与时间构成 key；未新增接口与共享契约变更。
- Phase 3：已完成（REQ-20261219-07）——六个 Hub 页面已替换占位并接入真实 API；会话消息支持 `Accept: text/event-stream` 流式（统一 Runtime 步骤 + assistant 消息），全局快收集改为 `Alt+N`，专注计时、分级闭环、目标就地编辑、无冲突排期、复盘/记忆、副驾驶与 Proposal 审批均落地；尚未整体展开 Phase 4。
- Phase 3 运维修复：`ORIGIN_NOT_ALLOWED`（Vite 实际地址 `http://127.0.0.1:5173` 被旧 `.env` 白名单漏掉）已由 [`REQ-20261219-08`](../requirements/REQ-20261219-08-vite-dev-origin-allowlist/README.md) 修复：`config.ts` 显式兜底放行本机 5173 开发源，未知 Origin 仍 403。
- 动效图谱：Phase 2 遗留的 32 项动效图谱页已由 [`REQ-20261219-09`](../requirements/REQ-20261219-09-motion-atlas/README.md) 落地在 `#/hub/motion`，侧栏「设计系统 → 动效图谱」直达；`motion-catalog.ts` 成为全站唯一动效清单，`tests/motion-catalog.test.ts` 保证所有 `@keyframes` 归属图谱。
- 动效图谱交互对齐：用户复核指出自定义光标缺失、拖尾 resize 错位、Tooltip 无延迟热切换、聚光灯一拖二、共享元素未 FLIP 展开、轮播无进度条/不可拖动等 6 个 P0；已由 [`REQ-20261219-10`](../requirements/REQ-20261219-10-motion-atlas-demo-parity/README.md) 按最新 demo 行为修复（自定义光标恢复为可开关的 demo 同款，拖尾改为 resize 时同步 canvas CSS 尺寸）。
- 动效图谱同步生产：用户指出图谱更新后其他页面仍用旧实现，已由 [`REQ-20261219-11`](../requirements/REQ-20261219-11-motion-atlas-production-sync/README.md) 同步：首页弹幕改用 `.danmaku-layer/.dm-comet`（多标签、分批轮换、悬停暂停、收起/撤销）、时间记录 `.time-strip`、Explore `.tab-ink`、Skeleton `.skeleton`、生产短提示 `data-tip`；旧 `loop-dm-*` / `loop-time-strip*` / `loop-skeleton` 与对应 keyframes 已清理并从目录移除。
- 记忆弹窗动效：`MemoryPage` 的「纠正」从卡片内联 textarea 改为设计系统 `Dialog`（同图谱 #24），「删除」不再用 `window.confirm`，改用带待删内容的确认 Dialog（`loop-fade-in` 遮罩 + `loop-pop-in` 面板、焦点陷阱、Esc、滚动锁）；保存/删除仍走既有 `correctMemory` / `deleteMemory`。见 [`REQ-20261219-12`](../requirements/REQ-20261219-12-memory-dialog-actions/README.md)。
- 分段控件滑动：动效图谱新增第 33 项「分段切换」（组 05），新增 `SegmentedControl`（`.seg-ink` 宽度 + translateX 用 `--d-4` 滑到 active，同步 ResizeObserver/字体加载），全站 11 处 `.seg` / `.loop-seg` 全部改为该组件；删除 `.loop-seg` CSS 与 `.seg button.is-active` 静态背景，避免双影。见 [`REQ-20261220-01`](../requirements/REQ-20261220-01-segmented-control-motion/README.md)。
- Phase 3 收口切片 A：补齐外部 Agent MCP 交接（增强 `CONTEXT.md` + `POST /api/v1/tasks/:id/handoff` + 交接弹窗）、任务全链路互跳胶囊（`目标 / 原会话 / 日程 / 工坊 / 外部 Agent`）及日程编辑/移回待排期（`PATCH`/`DELETE /api/v1/schedule/allocations/:id` + 冲突提示），通过隔离浏览器 E2E 与 `npm run verify`。见 [`REQ-20261220-02`](../requirements/REQ-20261220-02-phase3-closure-handoff-schedule/README.md)。
- Phase 0/1 收口切片 B：彻底删除 `mock-external.adapter.ts`、`local-process.adapter.ts`、`workspace-auth-service.ts`、`routes/auth.ts` 与共享 `Auth*Schema`；通过 Drizzle `0006_salty_magus.sql` 删除未使用的 `explore_topics` 并移除硬编码 `mem_seed_video_style`；`routes/api.ts` 按领域拆分为 9 个模块；`guardrails.mjs` 新增旧文件防回潮检查。见 [`REQ-20261220-03`](../requirements/REQ-20261220-03-phase01-debt-cleanup/README.md)。
- 统一控件与表单一致化：新增 `TimeField`（跨年日历/两步选时/时长/错峰选项）与 Portal 圆角 `SelectMenu`，治理弹窗嵌套 z-index 与 `Escape`/`Tab`；迁移 `MotionAtlasPage` #31、`SchedulePage` 编辑弹窗、`GoalsPage` 新建/编辑目标弹窗及全站 `Execute/Memory/Goals/Explore` 筛选下拉，彻底清除 `<select>` / `.exec-sel` / 原生 `date|time` 输入框。见 [`REQ-20261220-04`](../requirements/REQ-20261220-04-unified-controls-timefield-select-goal-modal/README.md)。
- 快速记录 Demo 对齐：新增 `POST /api/v1/schedule/allocations`（共享契约 + 冲突检测 + 隔离真库单测）；按 demo 重建双模式 `QuickCaptureDialog`（闪念灵感：`.mm-chip` 附件 + 标签 + 发射到弹幕 / 进探索；临时任务：`TimeField` 栅格 + Cron 面板 + 实时冲突检测与一键推荐空闲时段 + 同步写入排期），通过 `npm run verify` 与隔离浏览器 E2E（零报错）。见 [`REQ-20261220-05`](../requirements/REQ-20261220-05-quick-capture-demo-parity/README.md)。
- 课题管理与探索页升级：新增 Drizzle 迁移 `0007_simple_raider.sql`（`ai_sessions` 增加 `title`/`topic_group`/`pinned`），支持 `PATCH`/`DELETE /api/v1/sessions/:id`；前端支持桌面端主侧栏隐藏/展开、课题置顶/重命名/分组/归档/永久删除、Portal 悬停信息卡、`AutoGrowTextarea`（`Enter` 发送、`Shift+Enter` 换行、自适应撑高）以及探索页卡片化。见 [`REQ-20261220-06`](../requirements/REQ-20261220-06-explore-topics-sidebar-composer/README.md)。
- 顶部闪念池与主流程 E2E：顶栏「时间记录」旁新增「闪念池」按钮与数量徽标，点击弹出 `FlashPoolDialog`（卡片网格、关键词与标签筛选、收起/撤销、一键探索复用/新建课题并预填输入框）；通过全链路隔离浏览器 E2E（零报错）。见 [`REQ-20261220-07`](../requirements/REQ-20261220-07-flash-pool-and-main-flow-e2e/README.md)。
- 分级 URL 意图识别与双轨异步解析闭环：新增 `UrlHint`/`ChatIntentClassification` 契约与 `chat-intent-classifier.ts`，混合文本+URL 走双轨（后台 `content.parse` + 即时 `idea_mentor_agent` 禁联网工具），`handleParseJobReady` 最多等待 6s 后写入含摘录的 `system(ready)` 并启动 `content_analyst_agent` 补充探讨；修复 HTML 预截断丢正文、新增 SSRF 安全 GitHub API 仓库解析与 403 回退、保留 `parseEvent='ready'` 历史上下文，前端新增 `SystemParseNoticeCard` 并联动失效 `session-space`。见 [`REQ-20261220-08`](../requirements/REQ-20261220-08-tiered-url-intent-and-async-parse-loop/README.md)。
- 探索页视觉与 Worker 启动修复：修复用户气泡纯黑底灰字及输入框/发送按钮偏暗问题（同步修复 Copilot 用户气泡 `<p>` 对比度）；`start-dev.bat` / `start-dev.sh` 优先使用 `apps/ai-worker/.venv` 并恢复 8001 Worker 在线（`workerOnline: true`）；净化解析生命周期卡片与后端提示文案，隐藏 `job_*`、`ses_*`、`.session_space/*` 内部细节同时保留 `metaJson` 与上下文摘录。见 [`REQ-20261220-09`](../requirements/REQ-20261220-09-explore-ui-worker-startup-and-clean-parse-card/README.md)。
- 会话诊断导出：新增 `SessionExport*` 契约与 `GET /api/v1/sessions/:id/export`（汇总元信息、消息、解析任务、Agent Run/Step 与文件列表，自动脱敏 `Bearer`/`sk-`/敏感键）；探索页聊天头部与左侧课题菜单均支持一键复制诊断报告、导出 `.md` 与导出 `.json`。见 [`REQ-20261220-10`](../requirements/REQ-20261220-10-session-diagnostic-export/README.md)。
- GitHub HTML 回退解析与解析任务重试/删除：新增 `parse_retry` 意图与 `DeleteParseJobResponseSchema`；TS Core 支持对话触发重试、`POST /api/v1/parse-jobs/:id/retry` 与 `DELETE /api/v1/parse-jobs/:id`（安全删除 `<workspacePath>/parse/<jobId>` 目录并保留兄弟文件）；Python Worker 增加 `Cache-Control: no-cache`、GitHub API 失败回退解析 `codeViewRepoRoute` 与入口文件预览，双 404 抛可重试 `REPO_NOT_FOUND_OR_PRIVATE`；探索页 `JobRow` 新增重新解析与带永久删文件警告弹窗的删除按钮。见 [`REQ-20261220-11`](../requirements/REQ-20261220-11-github-fallback-parse-retry-and-delete/README.md)。
- AI 回复 Markdown 渲染：新增纯 React 元素、零原始 HTML 注入的 `markdown-parser.ts` 与 `MarkdownView` 组件（支持标题、加粗/斜体/删除线、行内/围栏代码块及未闭合流式块、列表、引用、表格、分隔线与 `http/https` 链接白名单），接入探索页消息气泡/流式输出/方案对比及 Copilot 对话。见 [`REQ-20261220-12`](../requirements/REQ-20261220-12-ai-reply-markdown-rendering/README.md)。
- 端到端真流式 SSE 输出：打通 Python AI Worker（`stream=True`、文本合并推送、增量 `tool_calls` 重组、过渡文本 `delta_reset`）→ TS Core `session-chat-stream.ts` 转发（不污染 `step`）→ Web `sse-bridge.ts`（跳过高频分片缓存失效）& `ui-store.liveSessionDeltas`（兼容后台补充探讨实时渲染），`npm run verify` 全绿且已重启 8001 Worker。见 [`REQ-20261221-01`](../requirements/REQ-20261221-01-true-sse-token-streaming/README.md)。
- GitHub 仓库可选源码包下载与目标资料归档：支持通过对话意图（`parse_download_repo` / 首次附带下载语义）或探索页任务列表「下载源码包」按钮按需下载 `.zip` 源码包（codeload 优先 + api zipball 回退、逐跳 SSRF 校验、100 MB 限额与清理）至会话临时空间；立项支持直接新建目标或归入已有目标，自动迁移并登记为 `repo_archive` 产物并在 `GoalsPage`「目标资料」区域汇总展示。见 [`REQ-20261221-02`](../requirements/REQ-20261221-02-github-repo-download-and-goal-materials/README.md)。
- 多平台分享链接解析与截图 OCR 关键词提取：新增抖音/小红书/X/微博/即刻/公众号/知乎等链接提取与解析（X 走 fxtwitter/oEmbed，无 yt-dlp 自动降级提取元信息与分享文案）；新增 Windows 原生 WinRT OCR 零依赖兜底与关键词自动提取并注入补充探讨上下文；探索页支持 `Ctrl+V` 粘贴截图/拖拽与关键词标签；新增严防越界的 `GET /api/v1/sessions/:id/space/file`。见 [`REQ-20261221-03`](../requirements/REQ-20261221-03-multiplatform-links-and-ocr-keywords/README.md)。
- 「01 探索与设计」对齐 Loop Demo 重写：新增 Drizzle 迁移 `0008_unusual_raider.sql` 与 `explore-state-service.ts`，完整打通对话内意图确认卡、右栏意图画像与版本修订过期门控、约束/命中记忆独立确认（新记忆自动晋升）、统一资料卡与预览弹窗、多方案权重重排/卡片矩阵/步骤风险编辑/迭代/门控采纳立项，以及 Decision Log 立项档案。见 [`REQ-20261221-04`](../requirements/REQ-20261221-04-explore-demo-parity/README.md)。
- 时间安排缺陷修复与日/周/月/年多视图：修复 `scheduler-service.ts` 漏掉 `inbox`、重复排期、重叠锁定块、优先级反向、`plannedStartAt` 未同步、约束记忆状态错配等缺陷；新增手动排期弹窗、`.cal-slot` 一键放置及日/周/月/年四视图切换，`npm run verify` 全绿。见 [`REQ-20261221-05`](../requirements/REQ-20261221-05-schedule-fixes-and-multi-views/README.md)。
- 「02 目标规划」与「05 复盘评估」对齐 Loop Demo：目标规划修复 40px 圆环、拖拽滚动、阶段/里程碑编辑与 `sourceSessionId` 复用、交互式闭环证据勾选、直接新建行动、8 个月时间轴与今日线并保留目标资料；复盘评估修复 7 行热点图、分组柱状图（真实 `schedule_allocations` vs `time_entries`）、应达进度针、3 列均衡偏差分析、可采纳建议与 `MarkdownView` 纪要，`npm run verify` 全绿。见 [`REQ-20261221-06`](../requirements/REQ-20261221-06-goals-and-review-demo-parity/README.md)。
- 副驾驶 `approval.request` 执行修复与手动录入记忆：修复批准执行 `approval.request` 报错（支持 `schedule.lock` 联动提交排期草案与 `approval.approved`/`rejected` 广播），记忆沉淀页新增「+ 录入记忆」弹窗并直存 `user_confirmed`，`npm run verify` 全绿。见 [`REQ-20261222-01`](../requirements/REQ-20261222-01-approval-proposal-and-manual-memory/README.md)。
- 探索 Agent 提示词优化、文件夹资料浏览与动态可变方案：默认路由探索会话至 `idea_mentor_agent` 并强化先讨论后规划 SOP；「意图与资料」合并关联任务文件并提供折叠文件夹浏览与 `MarkdownView` 预览；多方案改为从对话要点/表格动态生成可变步骤并支持上下重排，`npm run verify` 全绿。见 [`REQ-20261222-02`](../requirements/REQ-20261222-02-explore-agent-folder-preview-dynamic-plans/README.md)。
- 个人中心「个人可支配时间」配置与自动排期联动：新增 `GET`/`PUT /api/v1/preferences/schedule`（以 `system_pref` 隔离存储不污染记忆库）；个人中心与系统设置页支持管理工作日/周末时段与专注/精力上限；时间安排侧栏展示生效配置并严格按时段排期，`npm run verify` 全绿。见 [`REQ-20261222-03`](../requirements/REQ-20261222-03-personal-available-time-schedule/README.md)。
