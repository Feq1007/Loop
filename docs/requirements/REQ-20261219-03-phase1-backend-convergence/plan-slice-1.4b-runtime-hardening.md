# Phase 1 Slice 1.4b：运行预算持久化、注册表缓存、Outbox 退避与解析并发 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 修复 runtime 预算的 `time.monotonic()` 跨进程持久化问题；为 RuntimeRegistry 增加短 TTL overview 缓存；让 Outbox Worker 按 `next_retry_at` 指数退避、带单事件超时与死信，并使处理函数可测；为 content parse 增加并发信号量。Httpx 连接池与解析临时空间清理留待下一片。

**Architecture:** `engine.py` 把 `started_monotonic` 换成可 checkpoint 的 epoch `started_at`（首次准备时写入，恢复不重置），`_elapsed_seconds` 统一算预算；`registry.py` 实例级 TTL cache。TS `outbox/worker.ts` 抽出 `processPendingOutboxEvents`（可注入 handler/now/timeout）与 `outboxBackoffMs`，查询待重试事件；`parse/runner.py` 用模块级 asyncio.Semaphore 包装原实现。

**Tech Stack:** Python、TypeScript、Drizzle、Vitest、unittest。

---

## File Structure

- Modify: `apps/ai-worker/app/runtime/engine.py`
- Modify: `apps/ai-worker/app/runtime/registry.py`
- Modify: `apps/ai-worker/app/parse/runner.py`
- Create: `apps/ai-worker/tests/test_runtime_hardening.py`
- Modify: `apps/server/src/outbox/worker.ts`
- Create: `apps/server/tests/phase1-outbox-retry.test.ts`
- Update Phase 1 README/索引/root README/plan。

---

### Task 1: Runtime budget 与 registry cache

- [x] **Step 1:** `RuntimeGraphState` 用 `started_at: float` 替换 `started_monotonic`；新增 `_elapsed_seconds(state)`（缺失/异常返回 0，使用 `time.time()`）。
- [x] **Step 2:** `node_prepare_context` 返回字典中仅当 `state.get("started_at")` 不存在时写入 `started_at: time.time()`；`node_reason` 改用 `_elapsed_seconds(state)`。
- [x] **Step 3:** `registry.py` 导入 `time`，增加实例级 `_overview_cache`/`_overview_cache_at`/TTL（默认 2 秒）；`fetch_overview` 命中缓存直接返回；拉取成功后更新缓存。
- [x] **Step 4:** Python 编译与搜索确保 `started_monotonic` 不再有引用。

---

### Task 2: Parse 并发信号量

- [x] **Step 1:** 顶部增加 `PARSE_MAX_CONCURRENCY = max(1, int(os.getenv("PARSE_MAX_CONCURRENCY", "2")))` 与模块级 `_PARSE_SEMAPHORE: Optional[asyncio.Semaphore] = None`、`_get_parse_semaphore()`。
- [x] **Step 2:** 将现有 `execute_content_parse_job` 改名为 `_execute_content_parse_job_impl`，末尾新增：
  ```python
  async def execute_content_parse_job(job_id, task_id, params):
      async with _get_parse_semaphore():
          return await _execute_content_parse_job_impl(job_id, task_id, params)
  ```
- [x] **Step 3:** 验证 `parse/__init__.py` 导出不变；编译通过。

---

### Task 3: Outbox backoff/timeout 重构

- [x] **Step 1:** `outbox/worker.ts` 导入 `and/isNull/lte/or`，增加常量 `MAX_OUTBOX_ATTEMPTS=5`、`OUTBOX_EVENT_TIMEOUT_MS`、`OUTBOX_BACKOFF_MS`；导出 `outboxBackoffMs(attempts)`。
- [x] **Step 2:** 增加 `withTimeout` 和默认 `handleOutboxEvent` 的导出函数：
  ```ts
  export async function processPendingOutboxEvents(options?: {
    handler?: (evt: typeof outboxEvents.$inferSelect) => Promise<void>;
    now?: string;
    limit?: number;
    timeoutMs?: number;
  }): Promise<{ processed: number; delivered: number; failed: number }>
  ```
  - 查询 `status='pending'` 且 `nextRetryAt IS NULL` 或 `<= now`；
  - 成功：`status='delivered', deliveredAt=nowIso(), nextRetryAt=null`；
  - 失败：`attempts+1`，未到 5 则 `nextRetryAt = now + outboxBackoffMs(attempts)`、`status='pending'`；达到 5 则 `dead_letter`、`nextRetryAt=null`；
  - `notifyPythonWorker` 的 fetch 加 `AbortSignal.timeout`。
- [x] **Step 3:** `startOutboxWorker` 改为定时调用 `processPendingOutboxEvents()`；保留 running 防重入与 stop。
- [x] **Step 4:** 服务器构建与 guardrails。

---

### Task 4: 测试与提交

- [x] **Step 1:** Python `test_runtime_hardening.py`：
  - `engine._elapsed_seconds` 对持久 `started_at` 返回正数；缺失返回 0；
  - `RuntimeRegistry(fake_mcp).fetch_overview()` 连续调用只发一次 HTTP（缓存命中）；清空/过期后重新拉取（按 TTL 模拟）。
- [x] **Step 2:** TS `phase1-outbox-retry.test.ts`：
  - 插入 domain_event + outbox_event；
  - 注入失败 handler：processed=1/failed=1，attempts=1、status=pending、nextRetryAt 非空；
  - 相同 now 再跑：processed=0（未到重试时间）；
  - 将 now 推到 nextRetryAt 之后，再注入成功 handler：status=delivered、deliveredAt 非空；
  - `outboxBackoffMs(1) === 1000` 等纯函数断言。
- [x] **Step 3:** 运行 TS/Python 测试与 `npm run verify`（最终必须 ALL GREEN）。
- [x] **Step 4:** 回写 Phase 1 README 与需求索引；提交：

```bash
git add -A
git commit -m "refactor(phase1): harden runtime budgets and outbox retries"
```

剩余：Slice 1.4c（httpx 连接池、parse 临时空间清理、PDF/DOCX/Excel）、Slice 1.3c（contract 覆盖、GET 零写入、幂等/日期）、Slice 1.5 集成与 Exit Gate。
