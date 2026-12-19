# Phase 1 Slice 1.3o：FTS5 检索正确性与 rejected 泄漏修复 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [ ]`）跟踪。

**Goal:** 按总计划修复 FTS5 全表扫与 rejected 记忆泄漏：记忆搜索直接用 FTS + SQL 过滤，拒绝时移出 FTS；知识检索命中 FTS 时按 ID 取 chunk。

**Architecture:**
- `memory-service.searchMemories`：用 Drizzle 条件组合 scope/confirmedOnly/includeSuperseded/`id IN (FTS ids)`，不再全表加载记忆；`confirmedOnly=false` 也排除 rejected。
- `confirmMemory`：先删 FTS；仅 confirm 时回插 FTS；reject 不再进入检索索引。
- `knowledge-service.searchKnowledge`：有 FTS 命中时 `WHERE id IN (...)` 取 chunk；无命中才保留 LIKE 兜底。

**Tech Stack:** Drizzle、SQLite FTS5、Vitest。

---

## Tasks

- [x] memory search SQL 过滤与 FTS id join；rejected 永不返回。
- [x] confirmMemory 拒绝时清理 FTS。
- [x] knowledge FTS 命中时避免全表读取 chunk。
- [x] 测试 `phase1-memory-review-contracts.test.ts`：confirmed query 命中；rejected 后 FTS 行数为 0 且搜索不返回。
- [x] `npm run verify` ALL GREEN；文档回写与提交：`refactor(phase1): fix memory fts indexing`。
