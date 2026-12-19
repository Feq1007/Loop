# Phase 1 Slice 1.3g：Session、ParseJob 与 Job 共享契约 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 把 Explore/异步解析链路的 Session、Message、Parse job summary、Job 与上传/确认立项响应收敛到 `packages/shared`，让 sessions / parse-jobs / jobs 相关路由经共享 Schema 校验；不改变现有业务行为。

**Architecture:** 新增 `contracts/sessions.ts` 与 `contracts/parse-jobs.ts`；routes 改用 Schema.parse；测试用临时库真实走 session → attachment → parse job → job → confirm-idea → promote 并校验响应。

**Tech Stack:** Zod、Fastify、Vitest、Drizzle。

---

## File Structure

- Create: `packages/shared/src/contracts/sessions.ts`
- Create: `packages/shared/src/contracts/parse-jobs.ts`
- Modify: `packages/shared/src/index.ts`
- Modify: `apps/server/src/routes/api.ts`
- Create: `apps/server/tests/phase1-session-parse-contracts.test.ts`
- Update requirement README/索引/root/plan。

---

### Tasks

- [x] `sessions.ts`：
  - `SessionSchema`（ai_sessions 全字段）、`MessageSchema`、`SessionDetailSchema`、`SessionHistoryItemSchema`、`SessionSpaceInfoSchema`、`AttachmentResultSchema`；
  - `CreateSessionInputSchema`、`UploadSessionAttachmentInputSchema`、`ConfirmIdeaInputSchema`、`PromoteSessionInputSchema`；
  - list/create/detail/history/space/attachment/confirm-idea 响应 Schema；
  - confirm-idea 响应用 `TaskSchema` + `ParseJobSummarySchema[]` + movedFiles/alreadyMaterialized/warnings。
- [x] `parse-jobs.ts`：
  - `ParseSourceSchema`（url/attachment/vault_file 联合）、`JobSchema`、`ParseJobSummarySchema`、`WorkspaceSchema`；
  - `CreateParseJobInputSchema`；
  - job/parse-job 列表、详情、创建响应 Schema。
- [x] routes 接入：
  - GET/POST `/sessions`、GET `/sessions/history`、GET `/sessions/:id`、POST `/sessions/:id/attachments`、GET `/sessions/:id/space`、POST `/sessions/:id/confirm-idea`、POST `/sessions/:id/promote`；
  - POST/GET `/parse-jobs`、GET `/parse-jobs/:id`、GET `/jobs`、GET `/jobs/:id`。
- [x] 测试 `phase1-session-parse-contracts.test.ts`：
  - create session → upload attachment → create parse job → job/parse-job list/detail schema；
  - 将 job 状态改 completed 后 confirm-idea → confirm schema；再 promote → promote schema；
  - GET sessions / history / detail / space 通过对应 schema。
- [x] 运行测试与 `npm run verify`；若发现响应与预期字段不符，以真实字段修正 Schema（不放宽断言）。
- [x] 回写 README/索引/root；提交：

```bash
git add -A
git commit -m "refactor(phase1): add session and parse job contracts"
```
