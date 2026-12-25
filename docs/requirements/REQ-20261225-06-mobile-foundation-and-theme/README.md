# REQ-20261225-06 Phase 5 切片 5.2：唤醒 `apps/mobile` 底座、SecureStore、死信离线队列与 Loop 双主题

### 0. 元信息
| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261225-06 |
| 状态 | 已完成 |
| 优先级 | P0 |
| 涉及模块 | `apps/mobile` (`app.json`, `package.json`, `src/themeTokens.ts`, `src/theme.ts`, `src/storage/secureConfig.ts`, `src/db/offlineQueuePolicy.ts`, `src/db/offlineQueue.ts`, `src/types/api.ts`, `src/api/client.ts`, `tests/mobile-core.test.mjs`) |
| 提出日期 | 2026-12-25 |
| 来源 | Phase 5 既定重构计划（唤醒并加固移动端底座） |

### 1. 需求背景
`apps/mobile` 仍停留在 v3.3 状态且未安装独立依赖（`apps/mobile/node_modules` 缺失）：
1. `app.json` 申请了不必要的 `RECORD_AUDIO` 与 `CAMERA` 权限，主题锁定为 `light`，且未挂载 `expo-secure-store` 插件。
2. `authToken` 明文存储在 `AsyncStorage`，存在安全风险。
3. 离线队列缺少附件文件落盘（直接往 SQLite 塞 base64）、指数退避与死信状态管理；`submitWithOfflineFallback` 仅跳过了 3 个错误子串而非全部不可重试 4xx。
4. API 客户端仍在请求已废弃的 `/api/v1/approvals` 接口，未对齐统一 `/api/v1/proposals`、哨兵预警、插件工作台与知识库接口。
5. `theme.ts` 沿用旧 `#f6f1e7` 配色，未与 `apps/web/src/design-system/tokens.css` 的 Loop 浅/深双主题对齐。

### 2. 场景
- **典型场景 1（安全凭据迁移）**：首次读取配置时，若旧 `AsyncStorage` 键 `wp_v3_auth_token` 存在值，自动迁移至 `SecureStore` 并清除旧明文键。
- **典型场景 2（附件离线兜底）**：弱网上传图片失败时，文件复制至 `${documentDirectory}offline_attachments/`，SQLite 仅保存 `attachment_uri`，恢复联网后重读文件上传并在成功后清理本地副本。
- **典型场景 3（死信与退避）**：网络超时/`408`/`429`/`5xx` 按 `15s * 2^(attempts-1)`（上限 `15m`）退避重试，最多 `5` 次后转 `dead_letter`；其余 `4xx` 业务错误直抛不入队，若在回放期间出现则直接标记 `dead_letter`。
- **典型场景 4（Loop 双主题）**：支持 `system` / `light` / `dark` 切换并持久化于 `AsyncStorage`，浅色/深色色板与 Web `tokens.css` 保持完全一致。

### 3. 约束
- 严禁将 `apps/mobile` 加入根目录 `package.json` 的 `workspaces`（React 18 与 `apps/web` React 19 冲突），始终使用 `npm --prefix apps/mobile install` 独立管理。
- `offlineQueuePolicy.ts` 与 `themeTokens.ts` 保持零 React Native / Expo 依赖、纯可擦除 TypeScript，以便 `node --test` 直接校验。
- 本切片仅重构底座，保留 `Colors = LightTheme` 与临时 `fetchApprovals` 兼容包装（内部调用 `/api/v1/proposals`，不含 `/api/v1/approvals` 字符串）以确保未改动的页面通过 `tsc`；切片 5.3 重写页面时移除临时包装。

### 4. 方案
1. 更新 `apps/mobile/app.json`（`version: "3.5.0"`、`userInterfaceStyle: "automatic"`、清空不必要的 Android `RECORD_AUDIO`/`CAMERA` 权限、启用 `expo-secure-store` 插件）与 `apps/mobile/package.json`（新增 `expo-secure-store`、`test` 脚本）。
2. 新增 `apps/mobile/src/themeTokens.ts`（对齐 `tokens.css` 全部色值与 `ModuleHues`），重写 `apps/mobile/src/theme.ts` 提供 `LoopThemeProvider`、`useLoopTheme()` 与 `Colors`。
3. 新增 `apps/mobile/src/storage/secureConfig.ts` 实现 `hostUrl` + `SecureStore` 令牌读写与一次性迁移。
4. 新增 `apps/mobile/src/db/offlineQueuePolicy.ts` 抽离纯退避/重试/死信策略，重构 `apps/mobile/src/db/offlineQueue.ts` 支持 `PRAGMA table_info` 增量迁移、`attachment_uri`、`next_retry_at` 与死信重试/清理。
5. 更新 `apps/mobile/src/types/api.ts` 与 `apps/mobile/src/api/client.ts`（导出 `HttpError`、全面迁移 `/api/v1/proposals`、补齐会话/插件工作台/记账/知识检索 API、`uploadAttachmentWithOfflineFallback` 与带退避的 `flushOfflineOutbox`）。
6. 新增 `apps/mobile/tests/mobile-core.test.mjs` 自动化单测。

### 5. 测试用例
- `apps/mobile/tests/mobile-core.test.mjs`：
  1. `app.json` 校验：版本 `3.5.0`、`userInterfaceStyle: "automatic"`、含 `expo-secure-store`、不含 `RECORD_AUDIO`/`CAMERA`。
  2. `themeTokens.ts` 与 `apps/web/src/design-system/tokens.css` 浅/深双主题关键色值完全一致。
  3. `offlineQueuePolicy.ts` 校验：`isRetryableHttpError`、`computeNextRetryAt`、`nextStatusAfterFailure`、`shouldAttemptNow`。
  4. 静态校验 `src/api/client.ts` 不含 `/api/v1/approvals` 且引用 `secureConfig`。
- 命令：`npm --prefix apps/mobile run typecheck && npm --prefix apps/mobile run test && npm run verify`。

### 6. 验收标准
- [x] `apps/mobile` 依赖独立安装完成，根 `package.json` `workspaces` 未变动。
- [x] `app.json` 权限最小化与双主题、`expo-secure-store` 配置生效。
- [x] `themeTokens.ts` 与 `tokens.css` 浅/深主题色值校验通过。
- [x] 离线队列支持迁移、文件 URI、指数退避与死信策略单测通过。
- [x] `client.ts` 移除 `/api/v1/approvals` 路由并接入 `SecureStore` 与 `HttpError`。
- [x] `apps/mobile` `typecheck`、`test` 与根目录 `npm run verify` 全绿。

### 7. 实施记录与验证
- 分支：`refactor/v3.5-unified`
- 依赖安装：默认 `npmmirror` 源出现 `ECONNRESET`/超时，使用单次命令覆盖 `npm --prefix apps/mobile install --registry=https://registry.npmjs.org --no-audit --no-fund --loglevel=info` 成功安装 `954 packages in 3m`（零 peer 冲突，未修改全局 npm 配置，根 `package.json` 未变动）。
- 核心改动：
  - `apps/mobile/{app.json,package.json,package-lock.json}`
  - `apps/mobile/src/{themeTokens.ts,theme.ts,storage/secureConfig.ts,db/offlineQueuePolicy.ts,db/offlineQueue.ts,types/api.ts,api/client.ts}`
  - `apps/mobile/tests/mobile-core.test.mjs`
- 验证结果：
  - `npm --prefix apps/mobile run typecheck`：退出码 `0`
  - `npm --prefix apps/mobile run test`：`4/4` 通过（`207ms`）
  - `npm run verify`：退出码 `0`，`[verify] ALL GREEN`（`guardrails OK`、`Web 19/69`、`Server 48/136`、`Python 36 OK`）
- 提交号：随本 README 一并提交至 `refactor/v3.5-unified`

### 8. 风险与未决
- `apps/mobile/node_modules` 的原生 Expo Go / 真机运行验收需在用户设备上扫码或安装完成后补充确认；自动化门禁负责 TypeScript 类型检查与纯逻辑单测。
- 临时兼容导出 `fetchApprovals` 将在 Slice 5.3 重写 `approvals.tsx` 时移除。
