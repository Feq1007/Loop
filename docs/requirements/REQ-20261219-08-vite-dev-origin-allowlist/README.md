# REQ-20261219-08 Vite 开发源被 Origin 白名单拒绝（ORIGIN_NOT_ALLOWED）修复

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261219-08 |
| 状态 | 已完成（2026-12-19） |
| 优先级 | P1 |
| 涉及模块 | `apps/server/src/config.ts`、`apps/server/tests/`、`.env.example`、`docs/` |
| 提出日期 | 2026-12-19 |
| 来源 | 用户反馈运行 `npm run dev:web` 后页面请求报 `ORIGIN_NOT_ALLOWED` |
| 关系 | 延续 [REQ-20261219-04](../REQ-20261219-04-phase2-react-shell/README.md) 中「同源/本机 Origin 必须显式放行」的修复思路 |

### 1. 需求背景

Phase 2 的修复让 `config.ts` 总是把 `SERVER_PORT` 生成的 **Core 自身 origin** 加入白名单，但没有覆盖 **Vite 开发服务器** 的 origin。仓库本地 `.env` 的 `ALLOWED_ORIGINS` 仍为旧值（只含 `http://localhost:5173`），而 `apps/web/vite.config.ts` 的 `server.host` 是 `127.0.0.1`，Vite 启动后打印并打开的地址是 `http://127.0.0.1:5173`。浏览器发出的 `Origin: http://127.0.0.1:5173` 不在白名单中，所有 `/api/v1/*` 请求被 `app.ts` 的 `onRequest` 钩子以 403 `ORIGIN_NOT_ALLOWED` 拒绝。

复现：Core 3891 + `npm run dev:web`（Vite 5173）已运行时，带 `Origin: http://127.0.0.1:5173` 的 `/api/v1/tasks` 返回 403；带 `http://localhost:5173` 返回 200。

### 2. 场景

1. 开发者按 README 启动 `npm run dev:server` 与 `npm run dev:web`，在 Vite 打印的 `http://127.0.0.1:5173` 打开工作台，所有 API 应正常；
2. 使用旧 `.env`（`ALLOWED_ORIGINS` 只包含 `http://localhost:5173`）或 `ALLOWED_ORIGINS` 为空时，仍应放行本机 Vite 默认开发源；
3. 未在白名单中的 Origin（如 `http://evil.example`）仍必须 403，不能放开任意来源。

### 3. 约束

- 只允许显式白名单，不反射任意 Origin；不放宽 `LEGACY_ALLOWLIST`；
- 仅放行本机回环地址上的默认 Vite 端口 5173（`127.0.0.1` / `localhost` / `[::1]`），不是泛化 `localhost:*`；
- 生产同源入口（Core `SERVER_PORT`）行为不变；
- `.env` 为本地未跟踪文件，不提交。

### 4. 方案

`apps/server/src/config.ts` 在 `ownOrigins` 之外增加显式的本机 Vite 默认开发源：

```ts
const localDevOrigins = [
  'http://127.0.0.1:5173',
  'http://localhost:5173',
  'http://[::1]:5173',
];
const allowedOrigins = Array.from(new Set([
  ...(parsedOrigins.length > 0 ? parsedOrigins : defaultOrigins),
  ...ownOrigins,
  ...localDevOrigins,
]));
```

与 `apps/web/vite.config.ts` 的 `host: '127.0.0.1', port: 5173, strictPort: true` 对应；若未来修改 Vite 端口，需要同步修改此常量或把新源显式加入 `ALLOWED_ORIGINS`。`.env.example` 注释同步说明。

### 5. 测试用例

| 用例 | 内容 | 方式 | 输入与预期 | 结果 |
|---|---|---|---|---|
| TC-OR-01 | 旧 `.env` 下放行 127.0.0.1:5173 | 服务端集成 | `ALLOWED_ORIGINS='http://localhost:8766,http://localhost:5173'` 时，带 `Origin: http://127.0.0.1:5173` 的 `GET /api/v1/health` 返回 200 且 `access-control-allow-origin` 回显该源 | 通过：`phase3-dev-origin.test.ts` 3/3 |
| TC-OR-02 | localhost/同源仍可用 | 服务端集成 | `Origin: http://localhost:5173`、`http://127.0.0.1:3891` 均 200 | 通过（同上） |
| TC-OR-03 | 非白名单仍拒绝 | 服务端集成 | `Origin: http://evil.example` → 403 `ORIGIN_NOT_ALLOWED` | 通过（同上） |
| TC-OR-04 | 全量门禁 | 命令 | `npm run verify` 退出码 0 | 通过：ALL GREEN；Web 35/35（8 文件）、Core 85/85（29 文件）、Python 25/25；guardrails OK（仅既有 `corsReflection 1/1`） |

### 6. 验收标准

- [x] `http://127.0.0.1:5173` 与 `http://localhost:5173` 在任何 `ALLOWED_ORIGINS` 配置下均被显式放行；
- [x] 未列入白名单的 Origin 仍被 403 拒绝；
- [x] `npm run verify` ALL GREEN；需求索引回填。

### 7. 实施记录与验证

- **实现提交**：`48cd904` `fix(server): allow local vite dev origins explicitly`。
- **改动**：
  - `apps/server/src/config.ts`：`allowedOrigins` 追加 `localDevOrigins`（`http://127.0.0.1:5173`、`http://localhost:5173`、`http://[::1]:5173`），与 `ownOrigins` 一样不受旧 `.env` 的 `ALLOWED_ORIGINS` 覆盖影响；
  - `apps/server/tests/phase3-dev-origin.test.ts`：模拟旧白名单值，验证 127.0.0.1:5173 放行、localhost:5173 与 Core 3891 仍可用、`http://evil.example` 仍 403；
  - `.env.example`：补充说明本机 Vite 默认开发源被显式兜底放行；修改 Vite 端口需显式加入白名单。
- **验证**：`npm run verify` → **ALL GREEN**（Web 35/35（8 文件）、TS Core 85/85（29 文件）、Python 25/25；guardrails OK，仅既有 `corsReflection 1/1`）。
- **运行态验证**：本机正在运行的 Core 3891（`tsx watch`，自动重载）带 `Origin: http://127.0.0.1:5173` 的 `GET /api/v1/health` 已从 403 变为 **200**；`http://localhost:5173` 仍 200；未改 `.env`、未重启 Vite 即可生效（页面刷新即可）。

### 8. 风险与未决

- Vite 端口 5173 为固定值（`strictPort: true`）；若用户修改 Vite 端口，需要同步把新源加入 `ALLOWED_ORIGINS` 或维护 `localDevOrigins`；
- 这与 REQ-20261219-04「Core 自身 origin 总是加入白名单」保持同一原则：只追加显式本机源，不反射任意 Origin。
