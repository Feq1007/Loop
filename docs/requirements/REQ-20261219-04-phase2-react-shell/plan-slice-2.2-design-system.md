# Phase 2 Slice 2.2：Loop Design System 与无障碍修复 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 本阶段内联执行；步骤使用 checkbox（`- [ ]`）跟踪。

**Goal:** 在 `apps/web/src/design-system/` 落地唯一设计令牌、基础样式、动效库与受控 React 组件，并修复 WCAG 对比度、暗色白砖、`prefers-reduced-motion` 与 Canvas 空转。

**Architecture:** tokens.css 是唯一允许硬编码色值的文件；其他组件只使用 token 与 `color-mix()`。主题/动效通过 `<html data-theme data-motion>` 驱动；系统 reduced-motion 用媒体查询强制降级。动效工具与 React 组件分离，便于测试和复用。

**Tech Stack:** CSS custom properties、React 19 受控组件、react-dom createPortal、Vitest（Node 环境读取 CSS 计算对比度）。

---

## Files

- Create: `apps/web/src/design-system/tokens.css`
- Create: `apps/web/src/design-system/base.css`
- Create: `apps/web/src/design-system/components.css`
- Create: `apps/web/src/design-system/motion.css`
- Create: `apps/web/src/design-system/motion.ts`
- Create: `apps/web/src/design-system/index.ts`
- Create: `apps/web/src/design-system/Portal.tsx`
- Create: `apps/web/src/design-system/DropdownMenu.tsx`
- Create: `apps/web/src/design-system/Dialog.tsx`
- Create: `apps/web/src/design-system/QuickCaptureDialog.tsx`
- Create: `apps/web/src/design-system/ClosureProofDialog.tsx`
- Create: `apps/web/src/design-system/CopilotPanel.tsx`
- Create: `apps/web/src/design-system/ToastRegion.tsx`
- Create: `apps/web/src/design-system/Skeleton.tsx`
- Create: `apps/web/src/design-system/FlipList.tsx`
- Create: `apps/web/src/design-system/motion.test.ts`
- Create: `apps/web/src/design-system/tokens.test.ts`
- Create: `apps/web/src/pages/DesignSystemPage.tsx`
- Modify: `apps/web/src/App.tsx`、`main.tsx`
- Modify: `apps/web/vitest.config.ts`（如需要）
- Modify: `docs/DESIGN_SYSTEM.md`（Phase 2 实现差异）

## Tasks

- [x] **Task 1：令牌迁移与 WCAG 调整**
  - 迁移静态 `css/tokens.css` 的完整令牌（动效、圆角、间距、字体、7 模块色、双主题、语义色、阴影、毛玻璃）。
  - 浅色关键值：`--ink-3` 压到满足白/底色 4.5:1；`--ink-4` 调整为可读占位层级；`--accent` 用可通过白字与文本的深橙；`--ok`/`--warn`/`--err` 同步压暗；`--accent-2` 保留明亮装饰色。
  - 深色关键值：`--ink-3`/`--ink-4` 提亮；`--accent-ink` 使用深墨色以保证橙底按钮对比度；保留 `--accent-2` 作为夜间高光。
  - 在 tokens.css 内加入注释说明每个对比度调整及其用途；不加外部字体 URL。
- [x] **Task 2：基础样式与动效层**
  - `base.css`：reset、字体、滚动、焦点可见、选区和 reduced-motion 兜底；不隐藏系统光标。
  - `motion.css`：页面入场、弹层、下拉、Toast、骨架流光、成功反馈；全部使用 `--d-*` 与 `--m`，不使用硬编码毫秒。
  - `motion.ts`：`MOTION_TIERS`、`motionMs(token, tier)`、`prefersReducedMotion()`、`applyAppearance(theme, motion)`、`ripple`、`runFlip`；不创建持续 rAF。
  - 动效三档 data-motion=full/reduced/off；系统 reduced-motion 通过媒体查询与 JS 双重降级。
- [x] **Task 3：受控 React 组件**
  - `Portal`/`DropdownMenu`：顶层 fixed 定位、自动上下翻转、Esc/点击外部关闭、键盘导航、`aria-expanded`/`aria-haspopup`。
  - `Dialog`：居中弹层、遮罩、Esc 关闭、focus 进入、不可逆操作使用；QuickCaptureDialog 与 ClosureProofDialog 基于它。
  - `QuickCaptureDialog`：受控标题/备注/标签输入、提交回调、无 API 绑定的 props 契约（Phase 3 接线）。
  - `ClosureProofDialog`：`check`/`file`/`link`/`note` 四种证明模式的受控表单（Phase 3 接线）。
  - `CopilotPanel`：右侧非阻断浮板，Esc 关闭，不遮住主内容；内容由 children/props 注入。
  - `ToastRegion`：最多 4 条、悬停暂停、操作按钮（撤销）与关闭；API 由 store 传入。
  - `Skeleton`、`FlipList`：几何占位、增删 FLIP 过渡。
  - `index.ts` 统一导出；业务代码不直接写一次性动画。
- [x] **Task 4：设计系统验证页与自动化**
  - `DesignSystemPage` 展示令牌、三档动效、主题、Dropdown、Dialog、QuickCapture、ClosureProof、Copilot、Toast、Skeleton、FlipList 演示（仅组件，不放业务假数据）。
  - 临时挂载到 `App`（2.3 再包进 AppShell）。
  - `tokens.test.ts`：读取 tokens.css，计算关键文本/表面、按钮前景/背景对比度 ≥ 4.5；断言 reduced-motion 规则与三档动效存在。
  - `motion.test.ts`：断言 tier 倍率/时长与 reduced-motion 逻辑（纯函数，不依赖 DOM）。
  - `npm run verify` ALL GREEN；提交 `refactor(phase2): establish loop design system`。
- [x] **Task 5：文档回写**
  - `docs/DESIGN_SYSTEM.md` 增加 Phase 2 实现差异：唯一 token 路径、WCAG 调整、移除自定义光标、本地字体、Canvas 停止条件。
  - 需求 README 回填本切片测试结果。

## Acceptance

- [ ] `apps/web/src/design-system/` 拥有完整 token/base/components/motion 与受控组件；
- [ ] 关键 token 对比度自动测试通过；系统 reduced-motion 生效；
- [ ] 守卫扫描无硬编码色值/未消毒 HTML（tokens.css 例外）；
- [ ] 设计系统验证页可构建、可运行，无假数据；
- [ ] 本切片提交干净。
