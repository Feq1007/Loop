# Phase 1 Slice 1.3a：共享契约底座与 Tasks API 校验 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 建立 `packages/shared` 的 API 契约底座（通用 envelope/error + Task 资源/请求/响应 Schema），在 Fastify 上接入统一 ZodError 处理，并用共享 Schema 校验 Tasks 的核心写接口与响应；减少 `req.body as any`，为后续全 API 契约化与 loop-api 清理打地基。

**Architecture:** `packages/shared/src/contracts/common.ts` 定义错误/envelope/校验详情；`contracts/tasks.ts` 定义 Task、acceptance criteria、evidence、artifact 与输入/响应 Schema。Server `app.ts` 注册统一 error handler，将 ZodError 映射为 `VALIDATION_ERROR` + 路径详情；`routes/api.ts` 的 task 写路由用共享 Schema.parse 请求体，并用共享响应 Schema.parse 输出（运行时保证契约）。GET list/detail 与 loop-api 保持现状，后续切片处理。

**Tech Stack:** TypeScript、Zod、Fastify、Vitest、@workplatform/shared。

---

## File Structure

- Create: `packages/shared/src/contracts/common.ts` — `ApiErrorSchema`、`ValidationErrorSchema`、`ApiDataSchema` helpers。
- Create: `packages/shared/src/contracts/tasks.ts` — Task/AcceptanceCriteria/AcceptanceEvidence/Artifact schemas、Input schemas、Response wrappers。
- Modify: `packages/shared/src/index.ts` — export contracts。
- Modify: `apps/server/src/app.ts` — unified error handler（ZodError → VALIDATION_ERROR；WorkPlatformError → 对应状态；其余保持 `{error}`）。
- Modify: `apps/server/src/routes/api.ts` — task 写接口改用 shared request/response schemas（create/update/idea/promote/closure/evidence/artifact）。
- Create: `apps/server/tests/phase1-task-contracts.test.ts` — 校验拒绝/接受/响应 schema 断言。
- Update guardrails baseline（PATCH /tasks 的 `req.body as any` 应减少，只减不增）。
- Update Phase 1 README、需求索引、表集/进度记录。

---

### Task 1: Shared contracts

**Files:**
- Create: `packages/shared/src/contracts/common.ts`
- Create: `packages/shared/src/contracts/tasks.ts`
- Modify: `packages/shared/src/index.ts`

- [x] **Step 1: 通用契约**

`common.ts`：

```ts
import { z } from 'zod';

export const ValidationIssueSchema = z.object({
  path: z.string(),
  message: z.string(),
}).strict();

export const ApiErrorSchema = z.object({
  error: z.string(),
  details: z.unknown().optional(),
}).strict();

export const ValidationErrorSchema = ApiErrorSchema.extend({
  error: z.literal('VALIDATION_ERROR'),
  details: z.array(ValidationIssueSchema),
}).strict();

export const ApiDataSchema = <T extends z.ZodTypeAny>(data: T) =>
  z.object({ data }).strict();
```

- [x] **Step 2: Task 资源与输入**

`tasks.ts` 至少包含：

- `TaskSchema`：匹配 `tasks` 表全部 38 个 camelCase 字段（含 workspaceId/displayCode/parentDir/tagsJson/todosJson/conclusionsJson/referencesJson/taskType/recurrenceRule/plannedStartAt/recommendedCategoryDir/status/closureStatus/closureType/closureSummary/priority/energyCost/sourceTaskId/promotedToTaskId/estimatedMinutes/actualMinutes/dueAt/startedAt/completedAt/rescheduleCount/ownerPluginId/metaJson/version/createdBy/createdAt/updatedAt/deletedAt），JSON 字段用对应数组/record/nullable；
- `AcceptanceCriteriaSchema`、`AcceptanceEvidenceSchema`、`ArtifactSchema`；
- 输入 Schema：`CreateTaskInputSchema`、`UpdateTaskInputSchema`、`CreateIdeaTaskInputSchema`、`PromoteIdeaTaskInputSchema`、`CompleteTaskClosureInputSchema`、`AddAcceptanceEvidenceInputSchema`、`SaveTaskMarkdownArtifactInputSchema`；
- 响应 Schema：`TaskResponseSchema`、`PromoteIdeaTaskResponseSchema`、`AcceptanceEvidenceResponseSchema`、`ArtifactResponseSchema`；
- 枚举复用 `enums.ts` 的 `TASK_STATUSES`/`CLOSURE_STATUSES`/`CLOSURE_TYPES`（status 输入更新仅允许 inbox/todo/doing/canceled；done 由 closure 执行）。

- [x] **Step 3: 导出**

`packages/shared/src/index.ts` 增加 `export * from './contracts/common.js'; export * from './contracts/tasks.js';`。

- [x] **Step 4: 构建 shared**

```bash
npm run build:shared
```
Expected: 退出码 0。

---

### Task 2: Server 统一错误处理与任务路由校验

**Files:**
- Modify: `apps/server/src/app.ts`
- Modify: `apps/server/src/routes/api.ts`

- [x] **Step 1: app error handler**

在 `app.ts` 创建 Fastify 后、onRequest hook 前注册：

```ts
app.setErrorHandler((error, req, reply) => {
  if (error instanceof ZodError) {
    return reply.code(400).send({
      error: 'VALIDATION_ERROR',
      details: error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }
  const status = error instanceof WorkPlatformError
    ? error.httpStatus
    : (error.statusCode ?? 500);
  if (status >= 500) req.log.error({ err: error }, 'unhandled request error');
  return reply.code(status).send({
    error: error instanceof WorkPlatformError ? error.code : error.message || 'INTERNAL_ERROR',
  });
});
```

导入 `ZodError`、`WorkPlatformError`。

- [x] **Step 2: task 写路由接入 shared Schema**

`routes/api.ts`：

- `POST /api/v1/tasks`：`const body = CreateTaskInputSchema.parse(req.body);`，用 `body` 组成 createCategoryTask 参数，不在 parse 外 catch ZodError；
- `PATCH /api/v1/tasks/:id`：`UpdateTaskInputSchema.parse(req.body)`，删除 `req.body as any`；
- `POST /api/v1/tasks/idea`：`CreateIdeaTaskInputSchema.parse(req.body)`；
- `POST /api/v1/tasks/:id/promote`：`PromoteIdeaTaskInputSchema.parse(req.body)`；响应以 `PromoteIdeaTaskResponseSchema.parse(result)` 返回；
- `POST /api/v1/tasks/:id/closure`：`CompleteTaskClosureInputSchema.parse(req.body)`；
- `POST /api/v1/tasks/:id/evidence`：`AddAcceptanceEvidenceInputSchema.parse(req.body)`；响应 `AcceptanceEvidenceResponseSchema.parse(ev)`；
- `POST /api/v1/tasks/:id/artifacts/markdown`：`SaveTaskMarkdownArtifactInputSchema.parse(req.body)`；响应 `ArtifactResponseSchema.parse(art)`；
- create/update/idea/promote.promotedTask/closure 返回 Task 用 `TaskResponseSchema.parse(...)`。
- 保留服务异常 try/catch 的 400/409 错误语义；Zod parse 放在 try 外以走统一 error handler。

- [x] **Step 3: guardrails baseline**

运行 `node scripts/guardrails.mjs` 查看 api.ts 的 `req.body as any` 计数；只更新到实际命中数（只减不增）。实际结果：PATCH 原形式为 `(req.body || {}) as any`，不计入该规则；baseline 保持 12/12。

---

### Task 3: 测试

**Files:**
- Create: `apps/server/tests/phase1-task-contracts.test.ts`

- [x] **Step 1: 测试结构**

使用 `createIsolatedTestEnv()` + `buildApp({ logger: false })`，`beforeAll/afterAll` 关闭 app/sqlite；从 `@workplatform/shared` 导入响应与错误 Schema。

- [x] **Step 2: 用例**

1. `POST /api/v1/tasks` 缺 `title` → 400；响应通过 `ValidationErrorSchema.parse`，`details` 路径含 `title`；
2. 合法 `POST /api/v1/tasks`（含 `closureType: 'file'`）→ 200，响应通过 `TaskResponseSchema.parse`；
3. `PATCH /api/v1/tasks/:id`（`closureType: 'link'`）→ 200，响应通过 `TaskResponseSchema.parse`，值为 link；
4. `POST /api/v1/tasks/idea` 后 `POST /api/v1/tasks/:id/promote` → 200，响应通过 `PromoteIdeaTaskResponseSchema.parse`；
5. 新建任务后 `POST /api/v1/tasks/:id/closure`（`closureSummary` + `autoAcceptPendingCriteria: true`）→ 200，响应通过 `TaskResponseSchema.parse`，closureStatus 为 verified；
6. `POST /api/v1/tasks/:id/evidence` 使用查询到的 criteriaId → 200，响应通过 `AcceptanceEvidenceResponseSchema.parse`；
7. `POST /api/v1/tasks/:id/artifacts/markdown` → 200，响应通过 `ArtifactResponseSchema.parse`。

- [x] **Step 3: 运行**

```bash
npm --prefix apps/server run test
node scripts/guardrails.mjs
```
Expected: 全部通过；测试文件 7 个；无新增白名单。

---

### Task 4: 验证、文档与提交

- [x] **Step 1: `npm run verify`** → `ALL GREEN`；
- [x] **Step 2: 回写 Phase 1 README**：记录 Slice 1.3a、TaskSchema/请求校验、统一错误处理、测试计数、提交；更新状态为 1.3a 已完成；
- [x] **Step 3: 更新需求索引/README 当前阶段**；
- [x] **Step 4: 提交**：

```bash
git add -A
git commit -m "refactor(phase1): add shared task contracts and API validation"
```

剩余：Slice 1.3b（删除 loop-api/loop-workbench/explore-flow/fast-lane，补齐核心 explore/time/review 路由并扩大 contract 覆盖）、Slice 1.4（AI Runtime 统一）、Slice 1.5（集成测试与 Exit Gate）。
