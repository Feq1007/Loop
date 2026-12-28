# 需求文件夹规范与索引

> 自 2026-12-19 起生效：**每个需求独立一个文件夹**，完整记录该需求的背景、场景、约束、方案、测试用例、验收与实施记录。
> `docs/需求文档.md` 仍保留需求索引与历史需求全文；自本规范起，不再在该文件追加新需求全文。
> 历史需求不补迁；本轮做了一次性迁移：最新的 Phase 0 及其入库/复核相关需求已迁入独立文件夹（见索引）。

## 1. 目录与命名

- 根目录：`docs/requirements/`
- 每个需求一个文件夹：`docs/requirements/<REQ-ID>-<slug>/`
  - `<REQ-ID>`：`REQ-YYYYMMDD-NN`
  - `<slug>`：小写英文、数字与连字符
  - 示例：`REQ-20261218-01-phase0/`
- 每个文件夹至少包含 `README.md`；需要时可附加 `specs/`、`artifacts/`、`tests/` 等，不得存放 `.env`、真实密钥、`data/` 运行时数据库或个人数据。

## 2. 必填章节

`README.md` 必须清晰包含以下章节（顺序可微调，名称保持语义一致）：

1. **元信息**：编号、状态、优先级、涉及模块、提出日期、来源。
2. **需求背景**：为什么需要、解决什么问题。
3. **场景**：典型场景、边界场景、失败场景。
4. **约束**：范围边界、非目标、安全/兼容/历史提交等硬约束。
5. **方案**：数据、接口、流程、文档、代码与验证方案。
6. **测试用例**：自动化用例、手工验证、输入/预期、证据与结果；不涉及代码的需求也要列出文档/链接/门禁验证。
7. **验收标准**：可勾选、可验证的完成条件。
8. **实施记录与验证**：实际改动、分支/提交、命令输出摘要、证据链接。
9. **风险与未决**：明确延后的内容与已知限制。

> 测试用例不能只写“已验证”。至少写明运行了什么、在哪里看结果、通过标准是什么。

## 3. 流程

- 开工前：创建需求文件夹并写清楚背景、场景、约束、方案、测试用例；同步在下方索引与 `docs/需求文档.md` 索引表登记。
- 实施中：按需补充实际改动；不要跨需求夹带改动。
- 完成时：回填测试证据、验收结果、提交号与风险；运行根目录 `npm run verify`（涉及代码时）并保持工作区干净。
- 状态枚举沿用 `docs/需求文档.md` 文档约定：`草案 → 方案评审中 → 已确认 → 开发中 → 验收中 → 已完成 / 已搁置`。

## 4. 需求索引

| 需求编号 | 文件夹 | 名称 | 状态 | 提出日期 |
|---|---|---|---|---|
| REQ-20261218-01 | [查看](REQ-20261218-01-phase0/README.md) | Phase 0：止血、清仓与建立 AI 防跑偏铁笼 | 已完成 | 2026-12-18 |
| REQ-20261219-01 | [查看](REQ-20261219-01-phase0-plan-review/README.md) | 重构总计划与 Phase 0 规格入库及二次复核 | 已完成 | 2026-12-19 |
| REQ-20261219-02 | [查看](REQ-20261219-02-requirement-folders/README.md) | 需求独立文件夹规范与 Phase 0 归档 | 已完成 | 2026-12-19 |
| REQ-20261219-03 | [查看](REQ-20261219-03-phase1-backend-convergence/README.md) | Phase 1：后端领域大收敛与唯一契约落地 | 已完成（31 表 = 18 核心 + 13 基础设施；核心业务端点 50；Exit Gate 通过） | 2026-12-19 |
| REQ-20261219-04 | [查看](REQ-20261219-04-phase2-react-shell/README.md) | Phase 2：Loop 设计系统工程化与 React 底座重铸 | 已完成（底座与功能门禁；视觉基线由 REQ-20261219-05 纠偏） | 2026-12-19 |
| REQ-20261219-05 | [查看](REQ-20261219-05-loop-latest-design-fidelity/README.md) | Loop 最新设计基线对齐（Phase 2 纠偏） | 已完成（外壳与今日页按最新 demo 重做；Exit Gate 通过） | 2026-12-19 |
| REQ-20261219-06 | [查看](REQ-20261219-06-frontend-review-fixes/README.md) | Phase 2 前端复核问题修复 | 已完成（文案/跳转/死代码/类型推导/key） | 2026-12-19 |
| REQ-20261219-07 | [查看](REQ-20261219-07-phase3-hub-closed-loops/README.md) | Phase 3：个人主控台（Hub）6 大核心闭环全真接入 | 已完成（6 页真实接入 + 流式对话 + Alt+N 快收集） | 2026-12-19 |
| REQ-20261219-08 | [查看](REQ-20261219-08-vite-dev-origin-allowlist/README.md) | Vite 开发源被 Origin 白名单拒绝（ORIGIN_NOT_ALLOWED）修复 | 已完成（显式放行本机 5173 开发源） | 2026-12-19 |
| REQ-20261219-09 | [查看](REQ-20261219-09-motion-atlas/README.md) | 动效图谱（Motion Atlas）落地与动效目录治理 | 已完成（32 项 · 11 分组 · 侧栏入口） | 2026-12-19 |
| REQ-20261219-10 | [查看](REQ-20261219-10-motion-atlas-demo-parity/README.md) | 动效图谱与 demo 交互对齐（6 个 P0 修复） | 已完成（自定义光标/拖尾/Tooltip/聚光灯/共享元素/轮播） | 2026-12-19 |
| REQ-20261219-11 | [查看](REQ-20261219-11-motion-atlas-production-sync/README.md) | 动效图谱更新同步到生产组件（首页弹幕/时间条/Tab/骨架屏/提示气泡） | 已完成（首页弹幕多标签+收起/撤销等） | 2026-12-19 |
| REQ-20261219-12 | [查看](REQ-20261219-12-memory-dialog-actions/README.md) | 记忆纠正与删除改用弹窗动效 | 已完成（设计系统 Dialog · loop-fade-in + loop-pop-in） | 2026-12-20 |
| REQ-20261220-01 | [查看](REQ-20261220-01-segmented-control-motion/README.md) | 分段控件滑动动效（图谱第 33 项 · 全站 .seg 统一） | 已完成（SegmentedControl · seg-ink · 11 处迁移） | 2026-12-20 |
| REQ-20261220-02 | [查看](REQ-20261220-02-phase3-closure-handoff-schedule/README.md) | Phase 3 收口切片 A：外部 Agent MCP 交接、全链路互跳胶囊与日程编辑 | 已完成（handoff + CONTEXT.md + 互跳胶囊 + 日程编辑/移回待排期 + 隔离 E2E 通过） | 2026-12-20 |
| REQ-20261220-03 | [查看](REQ-20261220-03-phase01-debt-cleanup/README.md) | Phase 0/1 收口切片 B：技术债清理与巨石路由领域拆分 | 已完成（删假登录与死适配器 + 0006 删空表 + 零示例记忆 + 9 域路由拆分 + 守卫防回潮） | 2026-12-20 |
| REQ-20261220-04 | [查看](REQ-20261220-04-unified-controls-timefield-select-goal-modal/README.md) | 设计系统统一控件（TimeField + SelectMenu）与全站表单/弹窗一致化 | 已完成（TimeField + SelectMenu + 目标弹窗 + 全站去原生控件 + E2E 通过） | 2026-12-20 |
| REQ-20261220-05 | [查看](REQ-20261220-05-quick-capture-demo-parity/README.md) | 快速记录（Quick Capture）完全对齐 Demo（闪念灵感 + 临时任务） | 已完成（双模式 + .mm-chip + TimeField + 冲突检测 + 排期落库 + E2E 通过） | 2026-12-20 |
| REQ-20261220-06 | [查看](REQ-20261220-06-explore-topics-sidebar-composer/README.md) | 课题管理全能力、侧栏隐藏展开、自适应输入框与探索页卡片化 | 已完成（迁移 0007 + 置顶/重命名/分组/归档/删除 + 悬停卡 + AutoGrowTextarea + E2E 通过） | 2026-12-20 |
| REQ-20261220-07 | [查看](REQ-20261220-07-flash-pool-and-main-flow-e2e/README.md) | 顶部闪念池弹窗（关键词/标签筛选 + 一键探索）与主流程 E2E 验收 | 已完成（顶栏闪念池 + 标签/关键词筛选 + 一键探索预填 + E2E 通过） | 2026-12-20 |
| REQ-20261220-08 | [查看](REQ-20261220-08-tiered-url-intent-and-async-parse-loop/README.md) | 分级 URL 意图识别、双轨异步解析闭环与 GitHub/HTML 解析修复 | 已完成（rule_regex 双轨 + 6s 收尾回调 + HTML/GitHub 解析修复 + 生命周期卡片） | 2026-12-20 |
| REQ-20261220-09 | [查看](REQ-20261220-09-explore-ui-worker-startup-and-clean-parse-card/README.md) | 探索页输入/气泡对比度修复、Worker 派发修复与解析卡片去技术噪声 | 已完成（UI 对比度 + .venv 启动脚本 & Worker 在线 + 卡片去 session/job 路径） | 2026-12-20 |
| REQ-20261220-10 | [查看](REQ-20261220-10-session-diagnostic-export/README.md) | 会话诊断导出（一键复制 / Markdown / JSON，自动脱敏） | 已完成（共享契约 + 脱敏导出 API + 探索页双入口 + 单测全绿） | 2026-12-20 |
| REQ-20261220-11 | [查看](REQ-20261220-11-github-fallback-parse-retry-and-delete/README.md) | GitHub HTML 回退解析、对话/UI 重试解析与解析任务删除清理 | 已完成（HTML codeViewRepoRoute 回退 + parse_retry + retry/delete API & UI + 门禁全绿） | 2026-12-20 |
| REQ-20261220-12 | [查看](REQ-20261220-12-ai-reply-markdown-rendering/README.md) | AI 回复安全 React Markdown 渲染 | 已完成（零原始 HTML 注入 MarkdownView + 接入探索页/Copilot + 安全单测） | 2026-12-20 |
| REQ-20261221-01 | [查看](REQ-20261221-01-true-sse-token-streaming/README.md) | 端到端真流式 SSE 输出（Token-by-Token） | 已完成（Worker `stream=True` + Core 转发 + `delta_reset` + 防缓存失效风暴 + 门禁全绿） | 2026-12-21 |
| REQ-20261221-02 | [查看](REQ-20261221-02-github-repo-download-and-goal-materials/README.md) | GitHub 仓库可选源码包下载与目标资料自动归档 | 已完成（任务按钮 + 对话意图双入口 + SSRF/限额下载 + 立项归入目标资料 + 门禁全绿） | 2026-12-21 |
| REQ-20261221-03 | [查看](REQ-20261221-03-multiplatform-links-and-ocr-keywords/README.md) | 多平台分享链接解析与截图 OCR 关键词提取 | 已完成（抖音/X/小红书等解析 + WinRT OCR 兜底 + 关键词注入 + 粘贴截图 + 安全文件预览） | 2026-12-21 |
| REQ-20261221-04 | [查看](REQ-20261221-04-explore-demo-parity/README.md) | 「01 探索与设计」工作台对齐 Loop Demo 重写 | 已完成（迁移 0008 + 意图确认卡/约束记忆确认/资料预览弹窗/多方案权重矩阵/立项 Decision Log） | 2026-12-21 |
| REQ-20261221-05 | [查看](REQ-20261221-05-schedule-fixes-and-multi-views/README.md) | 时间安排缺陷修复与日/周/月/年多视图 | 已完成（含 inbox/避重叠/constraints 修复/手动排期弹窗/四视图切换/门禁全绿） | 2026-12-21 |
| REQ-20261221-06 | [查看](REQ-20261221-06-goals-and-review-demo-parity/README.md) | 「02 目标规划」与「05 复盘评估」对齐 Loop Demo | 已完成（圆环/阶段编辑/闭环勾选/时间轴/热点图/分组柱图/可采纳建议/门禁全绿） | 2026-12-21 |
| REQ-20261221-07 | [查看](REQ-20261221-07-verify-isolation/README.md) | 验证隔离与Harness加载 | 已完成 | 2026-12-21 |
| REQ-20261221-08 | [查看](REQ-20261221-08-schedule-consistency/README.md) | 排期草案与任务时间一致性 | 已完成 | 2026-12-21 |
| REQ-20261221-09 | [查看](REQ-20261221-09-review-facts/README.md) | 复盘周期与工时事实 | 已完成 | 2026-12-21 |
| REQ-20261221-10 | [查看](REQ-20261221-10-closure-atomicity/README.md) | 目标闭环事务一致性 | 已完成 | 2026-12-21 |
| REQ-20261221-11 | [查看](REQ-20261221-11-review-suggestion-status/README.md) | 建议与记忆确认状态 | 已完成 | 2026-12-21 |
| REQ-20261221-12 | [查看](REQ-20261221-12-hub-browser-regression/README.md) | 主流程浏览器回归 | 已完成 | 2026-12-21 |
| REQ-20261221-13 | [查看](REQ-20261221-13-adoption-preconditions/README.md) | 立项前置检查 | 已完成 | 2026-12-21 |
| REQ-20261221-14 | [查看](REQ-20261221-14-explore-to-goal/README.md) | 探索方案转为详细目标规划 | 已完成 | 2026-12-21 |
| REQ-20261221-15 | [查看](REQ-20261221-15-flash-daytime/README.md) | 闪念与目标任务分流及白天排期 | 已完成 | 2026-12-21 |
| REQ-20261222-01 | [查看](REQ-20261222-01-approval-proposal-and-manual-memory/README.md) | 副驾驶 `approval.request` 执行修复与手动录入记忆 | 已完成（支持审批执行/排期锁定 + 手动录入记忆 + 门禁全绿） | 2026-12-22 |
| REQ-20261222-02 | [查看](REQ-20261222-02-explore-agent-folder-preview-dynamic-plans/README.md) | 探索 Agent 提示词优化、文件夹资料浏览与动态可变方案 | 已完成（先讨论后规划/路径沉淀/折叠文件夹与 Markdown 预览/动态步骤） | 2026-12-22 |
| REQ-20261222-03 | [查看](REQ-20261222-03-personal-available-time-schedule/README.md) | 个人中心「个人可支配时间」配置与自动排期联动 | 已完成（工作日/周末时段 + 专注/精力上限 + 排期联动 + 门禁全绿） | 2026-12-22 |
| REQ-20261225-01 | [查看](REQ-20261225-01-spoke-pipeline-engine/README.md) | Phase 4 切片 4.1：Spoke 流程插件契约与通用流水线工坊引擎 | 已完成（manifest/无硬编码宿主/流水线引擎/通用工坊页 + 门禁全绿） | 2026-12-25 |
| REQ-20261225-02 | [查看](REQ-20261225-02-video-dev-spoke-slots/README.md) | Phase 4 切片 4.2：`video-studio` 与 `dev-studio` 深度工坊及沙箱安全加固 | 已完成（双槽位/env 剥离/R3 门控兼容 + 门禁全绿） | 2026-12-25 |
| REQ-20261225-03 | [查看](REQ-20261225-03-wealth-reading-spoke-slots/README.md) | Phase 4 切片 4.3：`wealth-ledger` 与 `reading` 重交互工坊 | 已完成（4 内置槽位全齐/账单汇总/FTS5 切片 + 门禁全绿） | 2026-12-25 |
| REQ-20261225-04 | [查看](REQ-20261225-04-wechat-writer-exit-gate/README.md) | Phase 4 切片 4.4：`wechat-writer` 零核心代码接入与 Exit Gate | 已完成（零核心改动/6 步回流全通 + 门禁全绿） | 2026-12-25 |
| REQ-20261225-05 | [查看](REQ-20261225-05-proactive-sentinel-and-mobile-api/README.md) | Phase 5 切片 5.1：主动哨兵升级、克制提案与移动端聚合同步 | 已完成（6 规则/日限 3 条幂等/push 隔离/home 聚合/附件触发解析 + 门禁全绿） | 2026-12-25 |
| REQ-20261225-06 | [查看](REQ-20261225-06-mobile-foundation-and-theme/README.md) | Phase 5 切片 5.2：唤醒 `apps/mobile` 底座、SecureStore、死信离线队列与 Loop 双主题 | 已完成（954 包独立安装/SecureStore/死信退避/Loop 双主题 + 门禁全绿） | 2026-12-25 |
| REQ-20261225-07 | [查看](REQ-20261225-07-mobile-screens-and-phase5-exit-gate/README.md) | Phase 5 切片 5.3：重构移动端 4 大核心闭环页面与 Phase 5 Exit Gate | 已完成（双主题 6 页/修死循环/SDUI 实操/Exit Gate 全通/总门禁接入移动端 + 全绿） | 2026-12-25 |
| REQ-20261225-08 | [查看](REQ-20261225-08-agy-codex-cli-harness-and-mcp/README.md) | 优化切片 A：接入本机 `agy` 与 `codex` 成熟 CLI Harness 及标准 MCP 桥接 | 已完成（agy/codex 适配器/标准 MCP 握手/stdio 桥接/一键派发 + 门禁全绿） | 2026-12-25 |
| REQ-20261225-09 | [查看](REQ-20261225-09-control-plane-closed-loop-and-monitor/README.md) | 优化切片 B：修通控制面断链与统一 AI Harness 运行控制台 | 已完成（mcp_tool_call/Outbox 唤醒/统一运行监控台 + 门禁全绿） | 2026-12-25 |
| REQ-20261225-10 | [查看](REQ-20261225-10-live-brief-goal-pinning-and-supervision/README.md) | 优化切片 C：个人全貌画像（Live Brief）、Top-3 置顶与目标跑偏主动监督 | 已完成（Live Brief/Top-3 置顶/目标停滞跑偏哨兵 + 门禁全绿） | 2026-12-25 |
| REQ-20261225-11 | [查看](REQ-20261225-11-loop-ux-friction-cleanup/README.md) | 优化切片 D：保留 Loop 美感，消除日常高频摩擦与默认视觉噪声 | 已完成（克制动效默认/精简侧栏/内联快添与一键闭环 + 门禁全绿） | 2026-12-25 |
| REQ-20261225-12 | [查看](REQ-20261225-12-external-skill-launcher-and-goal-workspaces/README.md) | 切片 1：标准探索/目标 Skill、目标专属目录、AI Coding APP 一键启动器与交互式 MCP | 已完成（Skill/目标专属目录/启动器/交互式 MCP 双模式 + 门禁全绿） | 2026-12-25 |
| REQ-20261225-13 | [查看](REQ-20261225-13-web-launcher-workbench-and-chat-removal/README.md) | 切片 2：Web 去聊天化重构（闪念探索启动台、目标目录直达与审批面板） | 已完成（去聊天化/探索启动台/目标目录直达/双模式设置 + 门禁全绿） | 2026-12-25 |
| REQ-20261228-01 | [查看](REQ-20261228-01-resource-hub-and-rule-workspaces/README.md) | 资源复用中心（工具 / 素材预览 / 技能）与规则驱动一键工作目录生成 | 已完成（素材预览+归档 / 工具 / 技能中心 + 9 分类规则目录 + MCP + 门禁全绿） | 2026-12-28 |

更早的 `REQ-20261216-01`～`REQ-20261216-04` 未补迁，全文仍在 [`docs/需求文档.md`](../需求文档.md)。

## 5. 新需求模板

```markdown
# REQ-YYYYMMDD-NN 需求名称

### 0. 元信息
| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-YYYYMMDD-NN |
| 状态 | 草案 / 方案评审中 / 已确认 / 开发中 / 验收中 / 已完成 / 已搁置 |
| 优先级 | P0 / P1 / P2 |
| 涉及模块 | |
| 提出日期 | YYYY-MM-DD |
| 来源 | |

### 1. 需求背景
（为什么需要、解决什么问题）

### 2. 场景
（典型场景、边界场景、失败场景）

### 3. 约束
（范围边界、非目标、安全/兼容/历史提交等硬约束）

### 4. 方案
（选型、数据模型、接口、流程、事件、文档与验证方案）

### 5. 测试用例
（自动化用例 + 手工验证；写明输入、预期、证据与结果）

### 6. 验收标准
（可验证的完成条件）

### 7. 实施记录与验证
（实际改动、分支/提交、命令与输出摘要、证据链接）

### 8. 风险与未决
（已知限制与明确延后的内容）
```
