# WorkPlatform AI v3.0 — M1-C 阶段验收报告

> 验收时间：2026-12-14 22:56–23:06 GMT+8
> 分支：`refactor`（worktree `D:/WorkPlatform`）
> 被测对象：`workplatform-v3-m1c-patch-v3.zip`（29 文件）覆盖解压至 `D:/WorkPlatform/v3-m0/`
> 运行端口：TS Core `3891` / Python AI Worker `8001`（3890 被 v2 占用，未强杀）
> 结论：**PASS — M1-C 移动端 Expo App 工程、服务端聚合/推送/附件上传/远程鉴权全链路成立；M1-B / M1-A / M0 三层回归无破坏**

---

## 一、验收结论速览

| 项 | 结果 |
|---|---|
| M1-C 全链路冒烟（6 步） | **6/6 PASS**，`=== ALL M1-C PIPELINE CHECKS PASSED ===` |
| M1-B / M1-A / M0 三层回归 | **8/8 + 8/8 + 7/7 PASS**，全绿无破坏 |
| 鉴权专项（临时 token 注入 3893） | **6/6 PASS**：回环豁免 200 / 强制无 token 401 / 正确 Bearer 200 / 错误 Bearer 401 / query token 200 / 恶意 Origin 403 |
| TS Core 类型检查 | `npx tsc --noEmit` 退出码 0 |
| 双进程健康 | core `3.3.0-m1c` / worker `3.1.0-m1a`，`authRequired=false`（本地开发模式） |
| 表数 | 17 表（M1-B 16 表 + `push_devices`） |
| Expo 移动端工程 | `apps/mobile/` 17 文件全部就位（未执行 `npm install` / `expo start`，见第五节） |
| Git 安全隔离 | `.env` / `data/` / `vault_sandbox/` / `node_modules/` 全部 IGNORED |
| v2 主壳零触碰 | `index.html` / `server.mjs` / `core/*` / `ui/*` / 黑胶文件均未改动 |

---

## 二、补丁包内容核对（29/29 文件就位）

| 层 | 文件 |
|---|---|
| 配置/文档 | `.env.example`、`M1C-README.md`、`package.json`（version `3.3.0-m1c`，新增 `smoke:m1c`） |
| DB / Core | `apps/server/src/db/{schema.ts,index.ts}`（+`push_devices`）、`domain/{push-service,mobile-service,approval-service}.ts`、`{config,index}.ts`、`routes/api.ts` |
| 移动端 | `apps/mobile/` 17 文件：`app/(tabs)/{index,capture,approvals,plugins}.tsx`、`app/settings.tsx`、`src/{api/client,components/SduiRenderer,db/offlineQueue,notifications/push,types/api,theme}.ts`、`app.json`、`package.json`、`tsconfig.json`、`babel.config.js` 等 |
| 冒烟 | `scripts/smoke-test-m1c.mjs` |

覆盖前已备份 8 个被替换文件（`.env.example`、`schema.ts`、`api.ts`、`config.ts` 等）至临时目录；`.env`（DeepSeek 配置）不在包内，未被覆盖。临时鉴权实例在独立端口 3893 运行，验证后已停止，不留残余进程。

---

## 三、M1-C 冒烟 6 步逐项结果

| 步骤 | 验证点 | 结果 |
|---|---|---|
| 1/6 | Health `3.3.0-m1c`、`authRequired:false` | PASS |
| 2/6 | Token 未配置（本地开发模式），401 检查按设计跳过 | PASS（跳过属预期，鉴权已由专项单独验证） |
| 3/6 | Push 设备注册：`/api/v1/mobile/devices` 返回 `dev_...` | PASS |
| 4/6 | Base64 图片附件落盘至 `vault_sandbox` + 相同 `Idempotency-Key` 二次提交零双写 | PASS |
| 5/6 | `/api/v1/mobile/home` 单次聚合：`counts.inboxIdeas=1`、`pluginCards=3` | PASS |
| 6/6 | 恶意 Origin `https://evil.example.com` 返回 403（CSRF/DNS-Rebinding 防护） | PASS |

---

## 四、鉴权专项验证（临时 token 注入 3893，不改 .env）

服务端鉴权中间件（`apps/server/src/index.ts:44-63`）：配置 token 后校验所有非健康请求；本机回环豁免，除非显式带 `x-enforce-auth` 头；支持 `Authorization: Bearer` 与 `?token=` 两种传参。

| 场景 | 期望 | 实测 |
|---|---|---|
| 本机回环无 token | 200（豁免） | 200 ✅ |
| 强制鉴权 + 无 token | 401 | 401 ✅ |
| 强制鉴权 + 正确 Bearer | 200 | 200 ✅ |
| 强制鉴权 + 错误 Bearer | 401 | 401 ✅ |
| 强制鉴权 + 正确 `?token=` | 200 | 200 ✅ |
| 恶意 Origin | 403 | 403 ✅ |

---

## 五、设计文档与实际代码的差异（不影响验收，但需统一口径）

1. **命名滞后**：规格文档（`M1-C 移动端 Expo App 与远程安全接入规格.md`）写的是 `device_tokens` 表、`POST /api/v1/devices/push-token`、`GET /api/v1/mobile/bootstrap`、`POST /api/v1/tasks/:id/attachments`；而实际实现为 `push_devices` 表、`POST /api/v1/mobile/devices`、`GET /api/v1/mobile/home`、`POST /api/v1/mobile/attachments`。以实际代码与 `M1C-README.md` / 冒烟脚本为准，文档需回填修订。
2. **移动端未实测**：按「不开放」边界，未执行 `npm install` 与 `npx expo start`（会起局域网端口/扫码），4 个 Tab 的 UI、离线队列、SDUI 渲染器、Expo Push 仅做了静态类型层面的检查（服务端 SDUI 卡片契约已由 M1-C 冒烟 5/6 验证 3 个插件均返回合法卡片）。真机联调需用户另行确认。
3. **推送出站未实测**：`.env` 中 `BARK_PUSH_URL` 为空值，Expo Push Token 为冒烟测试桩值（`ExponentPushToken[smoke_test_token_001]`），未向真实 Expo/Bark 通道发起推送；设备注册落库与深链载荷生成链路已验证。
4. **Worker 版本标识仍为 `3.1.0-m1a`**：TS Core 已升至 `3.3.0-m1c`，Worker 未同步版本号（标识一致性问题，M1-B 起遗留）。

---

## 六、状态与后续

- 双进程后台运行：TS Core `3891`（PID 36760）、AI Worker `8001`（PID 34384），仅 127.0.0.1，未对外暴露。临时鉴权实例 3893 已停止；3892 为其它既有服务占用（PID 35596），与本包无关，未触碰。
- 未提交 git、未对外发布；refactor 分支仍有未跟踪/修改文件，提交前需再查 status 并确认无敏感路径入库。
- 备份的 8 个覆盖前文件保留在 `.../Temp/m1c-patch/backup/`，M1-B 的 15 个备份在 `.../Temp/m1b-patch/backup/`，可回滚。
