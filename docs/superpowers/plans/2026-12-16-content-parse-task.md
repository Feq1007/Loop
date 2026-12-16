# Content Parse Task Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement REQ-20261216-01 Phase 1: URL/attachment intent detection, async `content.parse` jobs in session temp space, event-driven session follow-up, and explicit Idea confirmation migration.

**Architecture:** Reuse `jobs` + Outbox + existing runtime. Session messages with sources create `content.parse` jobs (`taskId=NULL` until Idea confirmation) that write into `.session_space/<sessionId>/`. The Python worker parses into `result.md`/`result.json`; completion events notify the session and start `content_analyst_agent` to write `analysis.md` and append an assistant message. `confirm-idea` creates the Idea task, moves temp files, rewrites DB paths, registers artifacts, and cleans temp.

**Tech Stack:** TypeScript/Fastify/Drizzle/SQLite (server, web React/TanStack Query), Python/FastAPI/LangGraph worker.

**Reference:** `docs/需求文档.md` REQ-20261216-01.

---

### Task 1: DB + job/workspace services

**Files:**
- Modify: `v3-m0/apps/server/src/db/schema.ts`, `v3-m0/apps/server/src/db/index.ts`
- Modify: `v3-m0/apps/server/src/domain/job-service.ts`
- Create: `v3-m0/apps/server/src/domain/session-workspace-service.ts`
- Create: `v3-m0/apps/server/src/domain/parse-job-service.ts`

Steps:
- [x] Add `jobs.session_id`, `jobs.on_failed_event`, index; idempotent ALTER list.
- [x] Extend job submit/list to carry sessionId/onFailedEvent; emit failure callback on failed/canceled.
- [x] Implement session temp space helpers: `SESSION_SPACE_DIR`, `getSessionSpaceRel`, `ensureSessionSpace`, `resolveVaultObj`, `moveSessionSpaceToTask`, recursive path-prefix rewrite, idempotent cleanup.
- [x] Implement parse job create/list/get, URL/attachment source extraction/validation, action extraction, dedupe by session+source+active status.

Manually verify with `node --check`/`tsc --noEmit` after Tasks 1–3.

### Task 2: Session orchestration + routes

**Files:**
- Modify: `v3-m0/apps/server/src/domain/session-service.ts`
- Modify: `v3-m0/apps/server/src/routes/api.ts`

Steps:
- [x] `handleUserChatTurn` accepts attachments; extracts sources first; source messages create parse jobs, append immediate assistant message, return `mode: parse_task`; no auto-created Idea.
- [x] Source-less messages keep existing fast-lane/deep flow; with existing parse jobs, status queries get deterministic status reply, other messages route to `content_analyst_agent` with workspace path.
- [x] Add `uploadSessionAttachment`, `confirmIdeaFromSession`, `handleParseJobReady`, `handleParseJobFailed`.
- [x] Extend `getSessionDetail` with `parseJobs`, `sessionSpacePath`.
- [x] Routes: `POST /api/v1/sessions/:id/attachments`, `POST /api/v1/sessions/:id/confirm-idea`, `GET /api/v1/sessions/:id/space` (optional), `POST/GET /api/v1/parse-jobs`, `GET /api/v1/parse-jobs/:id`; messages attachments; jobs sessionId filter.

### Task 3: Outbox + runtime workspace

**Files:**
- Modify: `v3-m0/apps/server/src/outbox/worker.ts`
- Modify: `v3-m0/apps/server/src/domain/runtime-run-service.ts`
- Modify: `v3-m0/apps/server/src/routes/api.ts` (runtime run workspacePath)
- Modify: `v3-m0/apps/ai-worker/app/main.py`
- Modify: `v3-m0/apps/ai-worker/app/runtime/engine.py`
- Modify: `v3-m0/apps/ai-worker/app/runtime/memory_context.py`

Steps:
- [x] Outbox handles `content.parse_ready` / `content.parse_failed` via session-service handlers.
- [x] `startAgentRun` accepts `workspacePath`, persists in meta, dispatches `workspace_path`.
- [x] Worker run request/state carries `workspace_path`; context assembly lists files under workspace and session parse jobs when taskId is null.

### Task 4: Worker parser

**Files:**
- Create: `v3-m0/apps/ai-worker/app/parse/__init__.py`, `runner.py`
- Modify: `v3-m0/apps/ai-worker/app/main.py`

Steps:
- [x] `/jobs/execute` dispatches `content.parse` to `execute_content_parse_job`.
- [x] Source resolver for URL (yt-dlp for video hosts, httpx streaming otherwise), attachment/vault file.
- [x] Parsers: HTML/text, video metadata + subtitles + optional ffmpeg keyframes + ASR capability detection, image metadata, unsupported docs error.
- [x] Write `result.md`/`result.json` into `<workspace>/parse/<jobId>/`; report progress; on error report failed with errorCode/retryable in result.
- [x] No artifacts/assets/knowledge writes before confirmation.

### Task 5: Analysis agent

**Files:**
- Create: `v3-m0/runtime/agents/content_analyst_agent.yaml`
- Create: `v3-m0/runtime/skills/parse-result-analysis.md`

Steps:
- [x] Agent restricted to vault list/read/write; prompt reads result doc, writes `parse/<jobId>/analysis.md`, replies summary.
- [x] Runtime registry auto-discovers it via existing directories.

### Task 6: Minimal web integration

**Files:**
- Modify: `v3-m0/apps/web/src/api/client.ts`, `sse-bridge.ts`, `components/AiChatDrawer.tsx`, `types/api.ts`

Steps:
- [x] Types for parse_task response, session parseJobs/sessionSpacePath, job fields.
- [x] API methods `uploadSessionAttachment` (optional UI) and `confirmSessionIdea`.
- [x] SSE invalidation for parse events.
- [x] AiChatDrawer “生成 Idea” action when session has parse jobs and no task.

### Task 7: Tests, docs, commit

**Files:**
- Create: `v3-m0/scripts/smoke-test-content-parse.mjs`
- Modify: `v3-m0/scripts/smoke-test-m1a.mjs` if needed for new auto-Idea behavior
- Modify: `docs/REST接口汇总.md`, `docs/需求文档.md`, `docs/2026-12-16.md`

Steps:
- [x] Typecheck server/web; Python compileall.
- [x] Rebuild/restart v3 Core on 3891 and Worker on 8001 (do not touch v2 3890).
- [x] Smoke: source message creates job + immediate reply; attachment temp upload; wait parse result; session follow-up; no asset/artifact before confirm; confirm-idea moves temp to Idea and registers artifacts; failure path; dedupe/idempotency; no-source message unchanged.
- [x] Existing M0-M4 smoke regressions as feasible.
- [x] Update docs and commit.
