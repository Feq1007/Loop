# REQ-20261220-03 Phase 0/1 收口切片 B：技术债清理与巨石路由领域拆分

### 0. 元信息

| 字段 | 内容 |
|---|---|
| 需求编号 | REQ-20261220-03 |
| 状态 | 已完成（2026-12-20） |
| 优先级 | P1 |
| 涉及模块 | `packages/shared`、`apps/server`、`scripts/guardrails.mjs`、`docs/` |
| 提出日期 | 2026-12-20 |
| 来源 | 根据 `docs/refactor/refactoring_master_plan.md` 核查报告，用户确认在收口切片 A 后执行收口切片 B |
| 依据 | [refactoring_master_plan.md](../../refactor/refactoring_master_plan.md)（第三章去留裁决表、铁闸 3、Phase 1 路由与表集收敛） |

### 1. 需求背景

Phase 0/1 主体完成后，核查仍发现以下残留债务：

1. **假多用户登录与死适配器源码仍滞留**：`workspace-auth-service.ts` + `routes/auth.ts` 仍在挂载 `/api/v1/auth/*`；`mock-external.adapter.ts` 与 `local-process.adapter.ts` 虽未注册但源码滞留仓库；
2. **孤立空表 `explore_topics`**：Phase 1 建表后全仓无任何服务读写它；
3. **空库初始化写入硬编码示例记忆**：`db/index.ts` 会自动写入 `mem_seed_video_style`；
4. **巨石路由文件**：`apps/server/src/routes/api.ts` 仍高达 ~1,760 行，未按领域拆分。

### 2. 场景

1. **干净单人工作台**：`/api/v1/auth/users` 与 `/api/v1/auth/login` 返回 404，不再读写 `data/workspace/users.json`；
2. **正式 Drizzle 迁移**：通过新生成的 `0006_*.sql` 移除 `explore_topics`（不改动历史 `0000`–`0005`），空库启动后 `memories` 表为 0 行；
3. **领域路由拆分**：`apps/server/src/routes/api.ts` 精简为薄总注册入口，所有保留端点路径、状态码与 Zod 契约 100% 不变，SPA Fallback 严格最后注册；
4. **守卫防回潮**：`scripts/guardrails.mjs` 新增“禁止已删旧文件回潮”检查，不新增任何 `LEGACY_ALLOWLIST` 项。

### 3. 约束

- 不修改历史 Drizzle 迁移 `0000`–`0005`；
- 保留 `apps/server/src/config.ts` 的既有 CORS 白名单配置（`phase0-security-and-boot.test.ts` 显式校验）；
- 不触碰 `data/`、`vault_sandbox/`、`apps/mobile/`、`docs/archive/`、`legacy/`；
- 本机环境未安装 ESLint / Biome / Ruff，不擅自联网安装或引入必败检查；在本需求 §8 如实记录。

### 4. 方案

- **B1**：删除 `mock-external.adapter.ts`、`local-process.adapter.ts`、`workspace-auth-service.ts`、`routes/auth.ts`；移除 `app.ts` 的 `registerAuthRoutes` 与 `packages/shared/src/contracts/system.ts` 的 `WorkspaceUserSchema` / `Auth*Schema`；更新 3 个后端单测。
- **B2**：从 `schema.ts` 删除 `exploreTopics`，运行 `drizzle-kit generate` 生成 `0006_*.sql`（核对仅包含 `DROP TABLE \`explore_topics\`;`）；从 `db/index.ts` 移除 `mem_seed_video_style` 播种逻辑；更新 2 个后端单测。
- **B3**：将 `apps/server/src/routes/api.ts` 拆分为 `web-hosting.ts`、`system.ts`、`goals-schedule.ts`、`tasks.ts`、`sessions-parse.ts`、`review-memory.ts`、`plugins-extensions.ts`、`runtime-orchestrator.ts`、`mcp.ts`，`api.ts` 仅保留总注册编排。
- **B4**：加固 `scripts/guardrails.mjs` 检测已删旧文件不得回潮。

### 5. 测试用例

| 用例 | 内容 | 方式 | 预期 | 结果 |
|---|---|---|---|---|
| TC-B-01 | 已删 `/api/v1/auth/*` 返回 404 | 服务端 Vitest | `/api/v1/auth/users`、`/api/v1/auth/login` 均 404 | **通过**（`phase1-legacy-routes.test.ts`） |
| TC-B-02 | `0006` 迁移仅删除 `explore_topics` 且空库零示例记忆 | 服务端 Vitest | `explore_topics` 不存在、`journal.c >= 6`、`memories` 初始 0 行且重复启动幂等 | **通过**（`phase1-migrations.test.ts` + `0006_salty_magus.sql` 仅 1 行 `DROP TABLE`） |
| TC-B-03 | 拆路由后全部合约与端点回归 | `npm run verify` | ALL GREEN（exit 0） | **通过**：Web **43/43（10 文件）**、Server **87/87（30 文件）**、Python **25/25** |
| TC-B-04 | 守卫检测旧文件防回潮 | `scripts/guardrails.mjs` | OK，未新增白名单 | **通过**：仅既有 `corsReflection 1/1` |

### 6. 验收标准

- [x] 4 个死文件/假登录文件已删除并受 `guardrails.mjs` 防回潮保护；
- [x] `0006_*.sql` 仅删除 `explore_topics`，历史迁移未修改；
- [x] 空库启动 `memories` 为 0 行；
- [x] `routes/api.ts` 已按领域拆分为 9 个内聚模块 + 薄入口；
- [x] `npm run verify` exit 0；
- [x] 本 README 与索引已回填并独立 commit。

### 7. 实施记录与验证

- **B1 删除死代码与假多用户登录**：
  - 删除：`mock-external.adapter.ts`、`local-process.adapter.ts`、`workspace-auth-service.ts`、`routes/auth.ts`；
  - 修改：`apps/server/src/app.ts`、`packages/shared/src/contracts/system.ts`；
  - 更新测试：`phase1-core-misc-contracts.test.ts`、`phase1-idempotency-get.test.ts`、`phase1-legacy-routes.test.ts`（新增 404 负向断言）。
- **B2 迁移移除 `explore_topics` 与示例记忆**：
  - `apps/server/src/db/schema.ts` 删除 `exploreTopics`；
  - `apps/server/drizzle/0006_salty_magus.sql`（1 行：`DROP TABLE \`explore_topics\`;`）及快照/journal 更新；
  - `apps/server/src/db/index.ts` 移除 `mem_seed_video_style` 播种逻辑；
  - 更新测试：`phase1-migrations.test.ts`、`phase2-memory-search.test.ts`。
- **B3 领域路由拆分**：
  - 拆分出 `web-hosting.ts`、`system.ts`、`goals-schedule.ts`、`tasks.ts`、`sessions-parse.ts`、`review-memory.ts`、`plugins-extensions.ts`、`runtime-orchestrator.ts`、`mcp.ts`；
  - `apps/server/src/routes/api.ts` 精简为薄总装配入口，`registerSpaFallbackRoute(app)` 严格最后一个注册。
- **B4 守卫加固**：
  - `scripts/guardrails.mjs` 新增规则 12（`removedLegacyFile`）防止 4 个已删旧文件回潮，未新增任何 `LEGACY_ALLOWLIST` 项。
- **验证**：`npm run verify` → **ALL GREEN**（exit 0；guardrails OK、Web 43/43、Server 87/87、Python 25/25）。

### 8. 风险与未决

- **静态 Linter 延后**：当前本机及 `apps/ai-worker/.venv` 均未安装 `eslint`、`biome` 或 `ruff`；为保持离线门禁可靠运行，暂未将其加入 `npm run verify`，待环境允许时作为独立工程基建需求接入。
- `approval-service.ts` 兼容门面仍被 MCP/Orchestrator/Outbox 等 6 处复用，底层已完全统一到 `proposals` 表；其彻底移除需同步调整事件契约，留待后续专门切片评估。
- `apps/server/src/config.ts` 中历史 `8766/8765` 与 `X-Workspace-Uid` CORS 兼容保留，因 `phase0-security-and-boot.test.ts` 覆盖了该预检行为且不影响安全。
