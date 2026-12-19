# Phase 1 Slice 1.3n：Knowledge / Ideas / Migration / Vault / Chat 共享契约 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [ ]`）跟踪。

**Goal:** 收尾剩余 JSON API 的 shared 契约：知识库、Idea 结晶、迁移扫描、Vault 文件读、Session 对话；移除最后一处 `(req.body || {}) as any` 输入。

**Architecture:** 新增 `contracts/{knowledge,ideas,migration,vault}.ts`，`sessions.ts` 增加 SendMessage/SessionChat；routes 使用 Schema.parse。二进制 `/vault/stream` 与 SSE `/events/stream` 不套 JSON 契约。

**Tech Stack:** Zod、Fastify、Vitest。

---

## Tasks

- [x] `knowledge.ts`：KnowledgeSource/Overview/SearchResult、IndexKnowledgeSourceInput。
- [x] `ideas.ts`：CrystallizeIdeaInput/Result。
- [x] `migration.ts`：MigrationScanInput/MigrationReport。
- [x] `vault.ts`：VaultFileResponse。
- [x] `sessions.ts`：SendMessageInput、SessionChatResult（4 种 mode）、SessionChatResponse。
- [x] routes：knowledge overview/sources/search、ideas/crystallize、migration/scan、vault/file、sessions/:id/messages。
- [x] 测试 `phase1-knowledge-ideas-chat-contracts.test.ts` 3 用例。
- [x] `npm run verify` ALL GREEN；TS 69/69（23 文件）、Python 19/19。
- [x] 文档回写与提交：`refactor(phase1): add knowledge ideas chat contracts`。
