# Phase 1 Slice 1.3p：移除旧 /api/v1/approvals 兼容路由 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [ ]`）跟踪。

**Goal:** 按总计划“唯一 approvals 表 + 干净路由”的裁决，移除旧 `/api/v1/approvals` 与 `/decide` 路由；审批数据仍统一由 `proposals` 与内部 approval-service 门面承载。

**Architecture:** `approval-service.ts` 保留内部 facade（mobile home / sentinel / MCP / dev merge 使用）；仅删除 HTTP 旧入口，审批交互统一走 `/api/v1/proposals`。清理未用 import 与测试；更新路由覆盖审计。

**Tech Stack:** Fastify、Vitest。

---

## Tasks

- [x] 删除 `GET /api/v1/approvals` 与 `POST /api/v1/approvals/:id/decide`。
- [x] 删除 api.ts 未用 approval-service import 和申请/响应 schema import。
- [x] 更新 `phase1-core-misc-contracts.test.ts`（移除旧路由契约用例）。
- [x] 路由审计：`api.ts` 115 注册（111 JSON + 3 stream/static + 1 HTML）；JSON 总数 117/117。
- [x] `npm run verify` ALL GREEN；文档回写与提交：`refactor(phase1): remove legacy approval routes`。
