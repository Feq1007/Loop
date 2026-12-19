# Phase 1 Slice 1.3h：Runtime Registry 共享契约与隔离测试环境 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. 继续内联执行；步骤使用 checkbox（`- [x]`）跟踪。

**Goal:** 把 Runtime Registry 的 Skill/Agent/Team/Tool 资源与 CRUD 输入输出收敛到 `packages/shared`，让 `/api/v1/runtime/{skills,tools,agents,teams}` 全部经共享 Schema 校验；给测试环境增加 `RUNTIME_ROOT` 隔离，保证 CRUD 测试不写真实 `runtime/`；清除 6 处 runtime CRUD 的 `req.body as any`（guardrails baseline 9→3）。

**Architecture:** shared 新增 `contracts/runtime.ts`（RuntimeSkill/Agent/Team/Tool、CustomTool、budget/member、删除结果与创建/更新输入）；routes 使用 Schema.parse。config/runtimeRoot 支持 `RUNTIME_ROOT` 环境变量；test-env 将 RUNTIME_ROOT 指向临时目录。

**Tech Stack:** Zod、Fastify、Vitest、Drizzle。

---

## File Structure

- Create: `packages/shared/src/contracts/runtime.ts`
- Modify: `packages/shared/src/index.ts`
- Modify: `apps/server/src/config.ts` — `runtimeRoot: resolveFromRoot(process.env.RUNTIME_ROOT || './runtime')`（保持原有默认）
- Modify: `apps/server/tests/helpers/test-env.ts` — 增加 RUNTIME_ROOT 临时目录与接口字段
- Modify: `apps/server/src/routes/api.ts` — runtime skills/tools/agents/teams CRUD 接入 Schema
- Modify: `scripts/guardrails.mjs` — api.ts baseline 9→3
- Create: `apps/server/tests/phase1-runtime-registry-contracts.test.ts`
- Update requirement README/索引/root/plan。

---

### Tasks

- [x] Shared `RuntimeSkillSchema`（id/name/description/tags/requiredTools/content/source/pluginId?/filePath/editable）、`RuntimeAgentSchema`、`RuntimeTeamSchema`、`RuntimeToolDescriptorSchema`、`CustomToolSchema`；
- [x] Shared 输入：`CreateRuntimeSkillInputSchema`/`UpdateRuntimeSkillInputSchema`、`CreateRuntimeAgentInputSchema`/`UpdateRuntimeAgentInputSchema`、`CreateRuntimeTeamInputSchema`/`UpdateRuntimeTeamInputSchema`、`UpsertCustomToolInputSchema`；
- [x] Shared 响应：skill/agent/team 列表与单条、tool 列表、custom tool 单条、删除结果；
- [x] config/test-env 增加 `RUNTIME_ROOT` 隔离；
- [x] routes 接入：
  - GET/POST/PUT/DELETE `/api/v1/runtime/skills*`；
  - GET `/api/v1/runtime/tools`、POST/DELETE `/api/v1/runtime/tools*`；
  - GET/POST/PUT/DELETE `/api/v1/runtime/agents*`；
  - GET/POST/PUT/DELETE `/api/v1/runtime/teams*`；
  - shell_template 仍保持 403 拒绝。
- [x] 新测试 `phase1-runtime-registry-contracts.test.ts`：
  - skill create/update/list/delete 响应通过 Schema；
  - agent create/update/list/delete；
  - team create/update/list/delete；
  - custom tool create/list/delete；shell_template 403；非法 body 400；
  - 断言 `runtimeRoot` 位于临时目录且测试后清理。
- [x] guardrails 实际 3/3，baseline 9→3；`npm run verify` ALL GREEN。
- [x] 文档回写与提交：

```bash
git add -A
git commit -m "refactor(phase1): add runtime registry contracts"
```
