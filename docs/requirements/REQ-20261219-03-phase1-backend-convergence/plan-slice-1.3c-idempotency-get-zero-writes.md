# Phase 1 Slice 1.3c：HTTP Idempotency 去重与 GET 零写入回归 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 在 Fastify 层为 `/api/v1` 写请求提供真正可用的 `Idempotency-Key` 响应去重（复用 `idempotency_cache` 表），并用自动化测试证明常用 GET 路由不产生 SQLite 写入（`total_changes` 不增长）。本切片不扩张响应 Schema 覆盖（留待 1.3d）。

**Architecture:** app.ts 增加 preHandler + onSend 两个 hook：写请求带 Idempotency-Key 时按 `method + pathname + key` 查 `idempotency_cache`，命中则直接回放已存 `{statusCode, body}`；首次请求成功后 onSend 缓存 2xx JSON 响应。请求级 WeakMap 保存 scope key；GET 不参与。另加集成测试对一组只读 GET 统计 `sqlite.total_changes()` 前后一致。

**Tech Stack:** Fastify hooks、Drizzle better-sqlite、Vitest。

---

## File Structure

- Modify: `apps/server/src/app.ts` — preHandler/onSend idempotency hooks（import db、idempotencyCache、eq、nowIso）。
- Create: `apps/server/tests/phase1-idempotency-get.test.ts`
- Update Phase 1 README、需求索引、root README；创建本计划。

---

### Task 1: Idempotency hook

- [x] **Step 1:** app.ts 导入 `db`、`idempotencyCache`、`eq`、`nowIso`；定义 `WRITE_METHODS` 与 `WeakMap<FastifyRequest,string>`。
- [x] **Step 2:** preHandler 对 `/api/v1/` 写方法、`idempotency-key` 非空：
  - scopeKey = `http:${method}:${pathname}:${key.trim()}`；
  - 查 cache，存在且 responseJson 有 number `statusCode` 时 `reply.code(status).send(body)` 并返回；
  - 否则把 scopeKey 记入 WeakMap。
- [x] **Step 3:** onSend 对已记录 scope 且 2xx 的 JSON 响应：
  - 解析 payload（字符串 JSON），写入 `idempotency_cache`（`responseJson: {statusCode, body}`，`onConflictDoNothing()`）；
  - 解析失败/非 JSON 跳过，不抛。
- [x] **Step 4:** 构建 server；确认 GET 请求不进入 idempotency 逻辑。

---

### Task 2: Tests

- [x] **Step 1:** 新测试 `phase1-idempotency-get.test.ts`（隔离 env + buildApp + initDatabase）：
  1. 创建任务请求带 `Idempotency-Key: phase1-idem-task`，两次调用返回同一 task id；数据库该 title 任务数=1；
  2. 换一个 key 创建同 title 任务，产生新 task id（证明 key 不同不误缓存）；
  3. GET 零写入：记录 `SELECT total_changes() AS c`；依次调用一组 GET（tasks、goals、dependencies、calendar/window、plans/versions、memories、sessions、time-entries、review/metrics、sentinel/alerts、knowledge/overview、assets、proposals、runtime/overview、orchestrator/executors、auth/users），全部 200；再次读取 `total_changes()` 相等；前后数据库行数/事件行数不增。
- [x] **Step 2:** 运行 `npm --prefix apps/server run test`；若某 GET 写入，定位并修复该 GET 的副作用（不把测试改为允许写入）。
- [x] **Step 3:** `node scripts/guardrails.mjs`、`npm run verify`。

---

### Task 3: 文档与提交

- [x] **Step 1:** 回写 Phase 1 README：Slice 1.3c 完成、测试计数、提交；标记 GET 零写入证据；
- [x] **Step 2:** 更新需求索引/root README；
- [x] **Step 3:** 提交：

```bash
git add -A
git commit -m "refactor(phase1): add HTTP idempotency and GET zero-write checks"
```

剩余：Slice 1.3d（目标端点 response contract 扩张与 explore/review 核心路由）、Slice 1.4c（httpx 池化/parse 清理/格式）、Slice 1.5 集成测试与 Exit Gate。
