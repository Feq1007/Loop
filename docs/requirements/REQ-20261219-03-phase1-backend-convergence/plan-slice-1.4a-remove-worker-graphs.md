# Phase 1 Slice 1.4a：删除 Python Legacy Graphs 与 Media Runner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 删除 Python AI Worker 的 `graphs/*` 与 `media_runner.py`，让 Worker 只保留统一 Runtime（`/runtime/*`）、内容解析（`/jobs/execute` 的 content.parse）与健康检查；在 TS 侧用确定性实现替代 review generation 与 task closure memory distill，删除已无 Worker 支撑的 dev-agent 触发、video breakdown 与旧 approval resume 路径。

**Architecture:** Worker `main.py` 只初始化 unified runtime graph；parse runner 自含 SenseVoice CLI helper（新 `parse/media_cli.py`）。TS 侧：review-service 增加确定性 `generateActionReview`；memory-service 增加 `proposeTaskClosureMemory`；outbox 用它们替代 `/runs/review-analyst`、`/runs/distill-memory` 调用；legacy task.promoted 自动点火与 `/runs/dev-agent` / `/runs` approval resume 删除，仅保留 `/runtime/runs/...`。API 删除 `dev-sandbox/trigger-agent` 与 video-studio breakdown 直接接口。

**Tech Stack:** Python FastAPI/LangGraph、TypeScript、Vitest、unittest。

---

## File Structure

- Delete: `apps/ai-worker/app/graphs/*.py`（含 `__init__.py`）、`apps/ai-worker/app/media_runner.py`
- Create: `apps/ai-worker/app/parse/media_cli.py`（SenseVoice CLI helper）
- Modify: `apps/ai-worker/app/main.py` — 删除 graph/media 导入、模型与 `/runs*` 路由，保留 health、content.parse job、runtime。
- Modify: `apps/ai-worker/app/parse/runner.py` — 改用 `parse/media_cli.py`。
- Create: `apps/ai-worker/tests/test_runtime_legacy_removed.py` — 路由删除与解析 helper 测试。
- Modify: `apps/server/src/outbox/worker.ts` — 移除 legacy worker 调用；task.completed 改 TS memory 候选；approval resume 仅 runtime。
- Modify: `apps/server/src/domain/review-service.ts` — 新增确定性 `generateActionReview`。
- Modify: `apps/server/src/domain/memory-service.ts` — 新增 `proposeTaskClosureMemory`。
- Modify: `apps/server/src/routes/api.ts` — `/review/generate` 改 TS；删除 `dev-sandbox/:taskId/trigger-agent` 与 `video-studio/:taskId/breakdown`。
- Create: `apps/server/tests/phase1-deterministic-review-memory.test.ts` — review/memory 函数测试。
- Update requirement README/索引/root README；guardrails 无需新增项。

---

### Task 1: Python Worker 清理

- [x] **Step 1:** 把 `media_runner.py` 的 `_invoke_sensevoice_cli` 复制到 `parse/media_cli.py`（含所需 import）；`parse/runner.py` 改从 `..parse.media_cli` 或 `.media_cli` 导入。
- [x] **Step 2:** `main.py`：
  - 删除 graphs/media_runner imports 与 graph lifespan 初始化；只保留 `init_unified_runtime_graph(checkpointer)`；
  - 删除未使用请求模型（StartRunRequest/ResumeRunRequest/BrainstormRequest/DistillMemoryRequest/DevAgentRequest/ReviewAnalystRequest）与 `uuid`；
  - 删除 `/runs`、`/runs/{thread_id}/resume`、`/runs/dev-agent`、`/runs/dev-agent/{thread_id}/resume`、`/runs/review-analyst`、`/runs/idea-brainstorm`、`/runs/distill-memory`；
  - `/jobs/execute` 删除 `video.download_breakdown` 分支（media_runner 已删），保留 `content.parse`；
  - 保留 `/health`、`/runtime/runs`、`/runtime/runs/{run_id}/interrupt`、`/runtime/runs/{thread_id}/resume`。
- [x] **Step 3:** 删除 `apps/ai-worker/app/graphs/*` 与 `media_runner.py`；全仓搜索无残留 import。
- [x] **Step 4:** `python -m compileall`（经 verify 也可）确认所有 Python 可编译。

---

### Task 2: TS 替代实现

- [x] **Step 1:** `review-service.ts` 新增 `generateActionReview({startDate?,endDate?})`：
  - 调用 `aggregateActionReview`；
  - 生成确定性 narrative（包含完成率、证据数、知识/记忆数、高频改期任务与建议）；
  - 调用 `proposeCandidateMemory` 写入 inferred 程序性记忆候选（sourceType `action_review`，confidence 0.85）；
  - 返回 `{ metrics, narrative, proposedMemory }`。
- [x] **Step 2:** `memory-service.ts` 新增 `proposeTaskClosureMemory({taskId,categoryDir,closureSummary})`：
  - 查询任务；构造完成后候选内容；
  - `proposeCandidateMemory`（scope 视频任务为 video-studio，否则 global；type procedural；sourceType task_closure；sourceId taskId；confidence 0.82）。
- [x] **Step 3:** `routes/api.ts`：
  - `/api/v1/review/generate` 改为调用 `generateActionReview`（保持 `{data:{metrics,narrative,proposedMemory}}` 形状）；
  - 删除 `POST /api/v1/dev-sandbox/:taskId/trigger-agent` 与 `POST /api/v1/video-studio/:taskId/breakdown`；
  - 清理不再使用的 imports。
- [x] **Step 4:** `outbox/worker.ts`：
  - task.promoted 删除 `/runs`、`/runs/dev-agent` 自动点火块；
  - 删除 `video.breakdown_ready` case；
  - approval 恢复仅对 `rt_` 线程调用 `/runtime/runs/:threadId/resume`，其他 thread 跳过；
  - task.completed 删除 `/runs/distill-memory`，调用 `proposeTaskClosureMemory`；
  - 保留 `/jobs/execute`（content.parse）与 vault projection。
- [x] **Step 5:** server build；搜索 TS 中 `/runs/` 旧调用，仅剩 `/runtime/runs`。

---

### Task 3: 测试与验证

- [x] **Step 1:** Python test：`test_runtime_legacy_removed.py`
  - 从 `app.main.app.routes` 取路径集合，断言 `/runs`、`/runs/{thread_id}/resume`、`/runs/dev-agent`、`/runs/review-analyst`、`/runs/idea-brainstorm`、`/runs/distill-memory` 不存在；
  - 断言 `/health`、`/runtime/runs`、`/jobs/execute` 存在；
  - 断言 `app.parse.media_cli._invoke_sensevoice_cli` 可导入。
- [x] **Step 2:** TS test `phase1-deterministic-review-memory.test.ts`：
  - 建任务并完成闭环后调用 `proposeTaskClosureMemory`，返回 inferred 记忆候选且 sourceType 为 task_closure；
  - 调用 `generateActionReview`，metrics 的 completedCount/完成率与准备数据一致，narrative 含完成率，proposedMemory 为 inferred action_review；
  - 重复调用断言不重复生成（proposeCandidateMemory 去重）。
- [x] **Step 3:** `npm --prefix apps/server run test`、`python` 测试（经 `npm run verify` 验证）。
- [x] **Step 4:** 更新 Phase 1 README 与提交：

```bash
git add -A
git commit -m "refactor(phase1): remove worker legacy graphs"
```

剩余：Slice 1.4b（monotonic 持久化、httpx 池化、parse 并行/清理加固）、Slice 1.5（集成测试与 Exit Gate）。
