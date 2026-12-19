# Phase 1 Slice 1.3m：Plugins / Mobile / Dev Sandbox / Sentinel 共享契约 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 为插件宿主、插件记录/财富账本、移动端聚合/设备/附件、Dev Sandbox 流程与 Sentinel 预警建立 shared 契约并接入路由校验。

**Architecture:** 新增 `contracts/plugins.ts`、`contracts/assets.ts`（AssetSchema 供移动端复用）、`contracts/mobile.ts`、`contracts/dev.ts`、`contracts/sentinel.ts`。复用 approval/task/job/memory 既有 Schema；插件清单复用 `PluginManifestSchema`。Routes 保存原有业务校验与错误码，只增加输入/输出 Schema.parse。

**Tech Stack:** Zod、Fastify、Vitest。

---

## File Structure

- Create: `packages/shared/src/contracts/plugins.ts`
- Create: `packages/shared/src/contracts/assets.ts`
- Create: `packages/shared/src/contracts/mobile.ts`
- Create: `packages/shared/src/contracts/dev.ts`
- Create: `packages/shared/src/contracts/sentinel.ts`
- Modify: `packages/shared/src/index.ts`
- Modify: `apps/server/src/routes/api.ts`
- Create: `apps/server/tests/phase1-plugin-mobile-contracts.test.ts`
- Update requirement README/索引/root/plan。

---

### Tasks

- [x] `plugins.ts`：
  - `PluginRecordSchema`、`MobileHubCardSchema`；
  - 插件列表/分类/卡片/记录列表/记录创建/冲正/账单导入响应；
  - 账本记录创建、冲正、账单导入输入。
- [x] `assets.ts`：`AssetSchema`、列表/归档输入输出（供移动端附件复用）。
- [x] `mobile.ts`：`PushDeviceSchema`、`MobileHomePayloadSchema`、设备注册与附件上传输入/输出。
- [x] `dev.ts`：prepare/test/merge 输入输出，复用 ApprovalSchema/TaskSchema。
- [x] `sentinel.ts`：Alert、Sweep 输入输出。
- [x] routes：
  - GET/POST `/plugins`、`/plugins/refresh`、`/plugins/resolve-category`、`/plugins/:id/mobile/hub-card`、`/plugins/:id/records`、财富账本 records/reverse/import-bills；
  - `/mobile/home`、`/mobile/devices`、`/mobile/attachments`；
  - `/dev-sandbox/:taskId/prepare`、`/run-tests`、`/dev-sandbox/merge`；
  - `/sentinel/alerts`、`/sentinel/sweep`。
- [x] 测试 `phase1-plugin-mobile-contracts.test.ts`：
  - 插件列表/分类/卡片/记录列表；创建账本记录并冲正，响应经 Schema；
  - 移动端 home/devices 注册/附件上传（临时 Vault）；
  - sentinel alerts/sweep；
  - dev-sandbox 非法输入 400（不触发真实 git 操作）。
- [x] `npm run verify` ALL GREEN。
- [x] 文档回写与提交：

```bash
git add -A
git commit -m "refactor(phase1): add plugin mobile dev sandbox contracts"
```
