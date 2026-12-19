# Phase 2 Slice 2.1：React 底座迁移与同源托管 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 本阶段内联执行；步骤使用 checkbox（`- [ ]`）跟踪。

**Goal:** 把 `legacy/v3-web-spa/` 的 React 19 + Vite + TS + TanStack Query 工程骨架迁入 `apps/web/`，删除 Loop 静态原型与 `apps/server/public/index.html`，由 Core 同源托管 `apps/web/dist`。

**Architecture:** Web 作为独立 workspace；Vite 开发服务器通过代理访问 Core 3891；生产构建产物由 Core 的 `/`、`/assets/*` 与 SPA 回退统一提供。Core 不再回退旧静态页；健康响应把旧 `legacy-console` 状态改为显式 `not-built`。守卫扩展到 `apps/web/src`。

**Tech Stack:** React 19、Vite 5.4（与现有 Vitest 2.1 工具链对齐，避免宿主重复 Vite 类型冲突）、TypeScript 5.7、TanStack Query 5、Zustand 5、Lucide、Vitest 2（后续切片）。

---

## Files

- Create: `apps/web/package.json`
- Create: `apps/web/tsconfig.json`
- Create: `apps/web/vite.config.ts`
- Create: `apps/web/index.html`
- Create: `apps/web/public/favicon.svg`
- Create: `apps/web/src/main.tsx`
- Create: `apps/web/src/App.tsx`
- Create: `apps/web/src/vite-env.d.ts`
- Delete: `apps/web/css/*`、`apps/web/js/*`、`apps/web/favicon.svg`、`apps/web/index.html`（旧静态入口，由新 Vite 入口替代）
- Delete: `apps/server/public/index.html`
- Modify: `package.json`（workspaces/scripts）
- Modify: `apps/server/src/config.ts`、`apps/server/src/routes/api.ts`
- Modify: `packages/shared/src/contracts/system.ts`
- Modify: `apps/server/tests/helpers/test-env.ts`
- Create: `apps/server/tests/phase2-web-hosting.test.ts`
- Modify: `scripts/verify.mjs`、`scripts/guardrails.mjs`
- Modify: `start-dev.bat`、`start-dev.sh`
- Modify: `README.md`、`AGENTS.md`、`docs/requirements/README.md`、`docs/需求文档.md`

## Tasks

- [x] **Task 1：创建 Web workspace 骨架**
  - `apps/web/package.json`：`type=module`；scripts：
    - `dev`: `vite --host 127.0.0.1 --port 5173`
    - `build`: `tsc --noEmit && vite build`
    - `typecheck`: `tsc --noEmit`
    - `test`: `vitest run`
    - `predev`/`prebuild`/`pretest`: `npm --prefix ../../packages/shared run build`
  - dependencies：`@workplatform/shared@0.1.0`、`@tanstack/react-query`、`lucide-react`、`react`、`react-dom`、`zustand`；devDependencies：`@types/react`、`@types/react-dom`、`@vitejs/plugin-react`、`typescript`、`vite`、`vitest`。
  - `vite.config.ts`：React 插件；`server.proxy` 把 `/api` 与 `/mcp` 代理到 `http://127.0.0.1:3891`；`build.outDir='dist'`。
  - `tsconfig.json`：`strict`、`jsx=react-jsx`、`moduleResolution=bundler`、`noEmit`、`lib` 含 DOM。
  - 根 `package.json`：workspaces 加 `apps/web`；`dev:web` 改为 `npm --prefix apps/web run dev`；增加 `build:web` / `test:web`。
- [x] **Task 2：最小 React 入口**
  - `index.html` 使用 `<div id="root">` 与 `/src/main.tsx`，不再外链 Google Fonts；`public/favicon.svg` 使用现有 Loop 品牌图标。
  - `main.tsx` 创建 QueryClient（staleTime 10s、refetchOnWindowFocus=false、retry=1）并渲染 `<App/>`。
  - `App.tsx` 仅输出最小 React 底座说明（本切片不引入最终设计系统）；不写任何硬编码颜色。
  - 删除旧 `apps/web/css`、`apps/web/js`、`apps/web/favicon.svg`、`apps/web/index.html` 与 `apps/server/public/index.html`。
- [x] **Task 3：Core 同源托管改造**
  - `config.ts` 删除未使用的 `loopWebDir`；`webDistDir` 支持 `WEB_DIST_DIR`（默认仓库 `apps/web/dist`），供隔离测试使用。
  - `api.ts` 删除 `PUBLIC_HTML` 回退；`GET /` 仅读取 dist index，缺失时返回 503 `{error:'WEB_UI_NOT_BUILT'}`；`webUiMode` 实时为 `react-spa` 或 `not-built`。
  - `packages/shared/src/contracts/system.ts` 的枚举改为 `['react-spa','not-built']`。
  - SPA 回退、`/assets/*` 与 `/api` 404 行为保持明确。
- [x] **Task 4：验证门禁与守卫**
  - `scripts/verify.mjs`：在 guardrails 后增加 Web build（含 tsc）与 Vitest；保持顺序 shared → guardrails → web → server → python，任何步骤非零退出。
  - `scripts/guardrails.mjs`：扫描目录从 `apps/web/js` 改为 `apps/web/src`；新增：
    - `webHardcodedColor`：扫描 `apps/web/src` 的 CSS/TS/TSX，允许 `design-system/tokens.css`；
    - `webUnsafeHtml`：禁止 `dangerouslySetInnerHTML` 与 `innerHTML =`；
    - `webLegacyPrototype`：`apps/web/js`、`apps/web/css`、`apps/server/public/index.html` 必须不存在。
  - 不新增 `LEGACY_ALLOWLIST`。
- [x] **Task 5：测试与文档**
  - `test-env.ts` 增加 `WEB_DIST_DIR` 与隔离的 `webDistDir` fixture（临时 index + assets）。
  - 新增 `phase2-web-hosting.test.ts`：同源 index/assets/SPA 回退/缺失 dist 503/API 404；不得依赖真实 `data/`。
  - 更新启动脚本：Loop Web 改为 Vite 5173；保留 Core 3891 提示；README/AGENTS 描述 React 底座与同源托管。
  - 更新需求索引与 `docs/需求文档.md` 索引行；本 README 回填本切片验证与提交号。
- [x] **Task 6：安装依赖并验证**
  - `npm install` 更新根锁文件；只接受 `apps/web` workspace 相关变更。
  - `npm run verify` 必须 ALL GREEN；`npm --prefix apps/web run build` 产出 dist；`git status` 干净。
  - 提交：`refactor(phase2): migrate react web base and same-origin hosting`（分支 `refactor/v3.5-unified`）。

## Acceptance

- [ ] `apps/web` 可独立构建并产出 dist；Root `/` 同源返回 React 入口；
- [ ] 旧静态原型与 `apps/server/public/index.html` 已删除，无回退；
- [ ] Verify 包含 Web 构建/测试，守卫覆盖 `apps/web/src`，白名单未增加；
- [ ] 新测试与现有 TS/Python 测试全绿，提交干净。
