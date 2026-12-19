# Phase 1 Slice 1.5a：主闭环后端集成测试 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 在一个隔离测试中跑通主闭环：闪念 → 探索+异步解析临时隔离 → 确认立项 → Goal/Task → 排期 → 计时 → 分级闭环 → 确定性复盘 → 记忆确认与 Scope 检索 → 外部 MCP/ToolGateway 只读直通 + R2 写 Proposal + 审批执行。全部通过现有 HTTP API 与真实临时 SQLite/Vault。

**Architecture:** 新测试文件用 `createIsolatedTestEnv()` + `buildApp()`，用 shared response Schema 校验各阶段响应；对 Python Worker 的异步解析通过测试内将 job 状态置 completed 模拟完成（解析器本身由 Python unittest 覆盖）；MCP 通过 `POST /api/v1/runtime/runs` registerOnly 创建 run、调用 `issueCapabilityToken` 签发 token、再走 `/api/v1/tool-gateway/invoke`，写操作生成 Proposal 后经 `/proposals/:id/approve` 执行。

**Tech Stack:** Vitest、Fastify inject、Drizzle、shared Zod schemas。

---

## File Structure

- Create: `apps/server/tests/phase1-main-loop-integration.test.ts`
- Update requirements README/索引/root/plan。

---

### Steps

- [x] 捕获：POST `/tasks/idea`，用 TaskResponseSchema 校验。
- [x] 探索：create session → upload attachment → 创建 parse-job（assert workspaceKind=session_temp）→ 模拟 job completed → confirm-idea 生成 Idea task。
- [x] 立项：promote 到 `05_开发计划`；create goal + link task；断言 GoalDetail。
- [x] 排期：POST `/schedule/propose` + commit，断言目标 task 获得 allocation。
- [x] 计时：POST `/time-entries`，断言响应与 task actualMinutes。
- [x] 分级闭环：POST `/tasks/:id/closure-proof`（file + proofValue），断言 done/verified。
- [x] 复盘与记忆：POST `/review/generate`，确认 proposedMemory，GET `/memories?scope=global&confirmedOnly=true` 找到它。
- [x] MCP R2 闸门：
  - POST `/runtime/runs`（registerOnly）获得 run；
  - `issueCapabilityToken` 签发允许 `workbench.tasks.list` 与 `workbench.tasks.update_fields` 的 token；
  - `/tool-gateway/invoke` 只读调用立即 executed；
  - 写调用返回 202 + proposalId，审批前任务 progress 未变；approve 后 progress 更新且 proposal executed。
- [x] `npm run verify` ALL GREEN；更新 README：标注 Slice 1.5a 主闭环集成完成及证据；提交：

```bash
git add -A
git commit -m "test(phase1): add main loop integration test"
```

剩余：Slice 1.3i（剩余端点契约/日期）、Slice 1.4c（httpx/parse 清理）、最终 Exit Gate 汇总与风险收口。
