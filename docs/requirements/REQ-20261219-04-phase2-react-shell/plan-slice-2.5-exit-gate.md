# Phase 2 Slice 2.5：Phase 2 Exit Gate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 本阶段内联执行；步骤使用 checkbox（`- [ ]`）跟踪。

**Goal:** 以可复现浏览器证据验证 Phase 2 硬门：明暗双主题、1440/1200/≤780 响应式、动效三档与系统 reduced-motion、静止 CPU < 1%、无硬编码色值/未消毒 HTML，并完成文档与验收收口。

**Architecture:** 使用本机 Chrome（Playwright 驱动）访问 Core 同源构建产物或 Vite 页面；在隔离临时 DB 中放少量真实数据以验证搜索/通知。性能用页面静止后的 Performance 指标与 rAF 计数，不依赖主观判断。证据写入需求文件夹 `artifacts/`。

**Tech Stack:** Chrome + Playwright（优先使用已有浏览器通道）、Vite build、Core、临时 SQLite/Vault。

---

## Files

- 未新增永久脚本：通过 `npx --no-install playwright-cli run-code` 直接驱动本机 Chrome；避免把浏览器自动化（依赖本机 Chrome 与临时运行环境）塞入唯一门禁 `npm run verify`
- Create: `docs/requirements/REQ-20261219-04-phase2-react-shell/phase2-exit-gate.md`
- Create: `docs/requirements/REQ-20261219-04-phase2-react-shell/artifacts/*`（截图/指标，必要时）
- Modify: `README.md`、`AGENTS.md`、`docs/refactor/README.md`
- Modify: 需求 README、`docs/requirements/README.md`、`docs/需求文档.md`
- Modify: 发现缺陷对应源码

## Tasks

- [x] **Task 1：准备浏览器与运行环境**
  - 确认 Chrome/Playwright 可用；启动隔离临时 Core（`WORKBENCH_DB_PATH`、`VAULT_ROOT`、`RUNTIME_ROOT` 指向临时目录），构建 Web 后访问 3891 同源。
  - 通过 API 造少量真实数据（任务/目标/记忆/Proposal）；不触碰真实 `data/`。
- [x] **Task 2：响应式与主题巡检**
  - 1440、1200、780 三档 + light/dark 两主题截图；检查 `document.documentElement.scrollWidth <= clientWidth`、关键元素 bounding box 无溢出/遮挡、侧栏与 topbar 可操作。
  - 若溢出/遮挡，修复 CSS 后重跑。
- [x] **Task 3：动效与无障碍**
  - 切换 full/reduced/off 三档，验证核心交互（导航、Dropdown、Dialog、Toast、Cmd+K）可用。
  - 模拟 `prefers-reduced-motion: reduce`，验证装饰动效停止；检查焦点可见、键盘可用、对比度自动测试通过。
- [x] **Task 4：空闲性能**
  - 页面静止 10 秒，统计 Canvas 重绘/rAF 次数（应为 0 或仅首次）；用浏览器 Performance/CPU 指标记录空闲 CPU 代理值；通过阈值 < 1%。
  - 若持续重绘，修 PointField/motion 实现后重跑。
- [x] **Task 5：安全与门禁复查**
  - `npm run verify` ALL GREEN；guardrails 0 命中（仅允许 tokens.css 的令牌色值）；`git status` 干净。
  - 复核 SSE 请求 URL/请求头无 `?token=`；所有界面数据来自真实 API。
- [x] **Task 6：Exit Gate 文档与提交**
  - 写 `phase2-exit-gate.md`：门控项、命令、截图/指标、证据、遗留风险（如浏览器环境限制、Phase 3/4 占位）。
  - 回填 README 状态、提交号；更新 README/AGENTS/refactor 索引；提交 `docs(phase2): close phase two` 或按实际分拆。

## Acceptance

- [x] 1440/1200/≤780 × light/dark 无溢出/遮挡；
- [x] 三档动效与系统 reduced-motion 验证通过；
- [x] 空闲 CPU < 1% 有可复现证据；
- [x] guardrails 无硬编码色值/未消毒 HTML；
- [x] `npm run verify` 全绿，需求记录与提交完整。
