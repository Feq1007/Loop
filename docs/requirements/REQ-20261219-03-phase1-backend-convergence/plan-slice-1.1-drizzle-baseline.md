# Phase 1 Slice 1.1：Drizzle 正式迁移底座 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking. 本次用户已明确「开始phase1」，采用本会话内联执行（inline execution），不额外等待执行方式确认。

**Goal:** 用 Drizzle Kit 生成正式基线迁移，删除启动期手写 `CREATE TABLE`/`ALTER TABLE` 拼凑迁移，保留 FTS5 虚拟表与现有种子记忆，并让全新库和已有同名表的开发库都能通过迁移安全启动。

**Architecture:** `apps/server/drizzle/` 存放 Drizzle 正式迁移与 meta；`apps/server/src/db/index.ts` 只负责连接、`migrate()` 与种子数据。基线迁移由 Drizzle Kit 从 `src/db/schema.ts` 生成，再补充 Drizzle 不表达的 FTS5 虚拟表，并把 CREATE 语句规范为 `IF NOT EXISTS` 以兼容已有无迁移日志的本地库。测试从独立临时 SQLite 验证迁移、重复启动、FTS 和基线 SQL 可重放。

**Tech Stack:** TypeScript 5、Drizzle ORM 0.38.4、better-sqlite3、Drizzle Kit 0.31.x、Vitest 2、Node 22。

---

## File Structure

- Modify `apps/server/package.json` — devDependency `drizzle-kit`，脚本 `db:generate`。
- Create `apps/server/drizzle.config.ts` — Drizzle Kit 配置（schema/out/dialect）。
- Create `apps/server/drizzle/0000_phase1_baseline.sql`（文件名以生成器实际输出为准）— 正式基线迁移，含 FTS5。
- Create `apps/server/drizzle/meta/...` — Drizzle Kit 生成的 journal/snapshot，不手改。
- Modify `apps/server/src/db/index.ts` — 删启动期 DDL/ALTER，改用 `migrate()` + 现有 seed。
- Create `apps/server/tests/phase1-migrations.test.ts` — 迁移与 FTS 测试。
- Modify `scripts/guardrails.mjs` — 禁止 `db/index.ts` 再出现启动期 raw DDL/ALTER。
- Modify `docs/requirements/REQ-20261219-03-phase1-backend-convergence/README.md` — 回写切片状态与证据。
- Modify `docs/requirements/README.md`、`docs/需求文档.md` — 登记 Phase 1 需求索引（若尚未登记）。

---

### Task 1: 安装 Drizzle Kit 并生成基线迁移

**Files:**
- Modify: `apps/server/package.json`
- Create: `apps/server/drizzle.config.ts`
- Create: `apps/server/drizzle/0000_phase1_baseline.sql`（实际文件名由生成器决定）
- Create: `apps/server/drizzle/meta/*`
- Modify: `package-lock.json`

- [x] **Step 1: 安装 drizzle-kit（使用 npmjs 源）**

Run:
```bash
npm install -D drizzle-kit@0.30.6 -w @workplatform/server --registry=https://registry.npmjs.org
```
Expected: `apps/server/package.json` devDependencies 出现 `"drizzle-kit": "^0.30.6"`，根 `package-lock.json` 更新，命令退出码 0。0.31.11 要求更新版本 drizzle-orm，当前 0.38.4 须使用兼容的 0.30.6。

- [x] **Step 2: 增加生成脚本**

在 `apps/server/package.json` 的 `scripts` 中加入：

```json
"db:generate": "drizzle-kit generate"
```

- [x] **Step 3: 新建 Drizzle 配置**

Create `apps/server/drizzle.config.ts`：

```ts
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'sqlite',
});
```

- [x] **Step 4: 生成基线迁移**

Run:
```bash
npm --prefix apps/server run db:generate -- --name=phase1_baseline
```
Expected: 生成 `apps/server/drizzle/0000_phase1_baseline.sql`（或同目录对应的首个 `0000_*.sql`）与 `apps/server/drizzle/meta/_journal.json`、snapshot。检查 SQL 包含全部 `schema.ts` 表与索引，但**不含** FTS 虚拟表。

- [x] **Step 5: 检查生成结果并记录文件名**

Run:
```bash
Get-ChildItem apps/server/drizzle -Recurse -File
Get-Content <生成的 0000_*.sql> -TotalCount 30
```
Expected: 只有一个首条基线迁移，SQL 由 `CREATE TABLE` / `CREATE [UNIQUE] INDEX` 语句和 `--> statement-breakpoint` 分隔符组成。

---

### Task 2: 基线迁移幂等化并补 FTS5

**Files:**
- Modify: `apps/server/drizzle/0000_phase1_baseline.sql`（实际生成文件）

- [x] **Step 1: 将所有 CREATE 语句改为 IF NOT EXISTS**

对生成的基线 SQL 做以下精确替换（不要改其他内容；目的：兼容拥有同名表但没有 `__drizzle_migrations` 日志的本地库）：

- 每个 `CREATE TABLE ` → `CREATE TABLE IF NOT EXISTS `
- 每个 `CREATE UNIQUE INDEX ` → `CREATE UNIQUE INDEX IF NOT EXISTS `
- 每个 `CREATE INDEX ` → `CREATE INDEX IF NOT EXISTS `

可用跨平台 Node 命令（把 `<baseline.sql>` 换成实际文件名）：

```bash
node -e 'const fs=require("fs");const p="apps/server/drizzle/0000_phase1_baseline.sql";let s=fs.readFileSync(p,"utf8");s=s.replace(/^CREATE TABLE /gm,"CREATE TABLE IF NOT EXISTS ").replace(/^CREATE UNIQUE INDEX /gm,"CREATE UNIQUE INDEX IF NOT EXISTS ").replace(/^CREATE INDEX /gm,"CREATE INDEX IF NOT EXISTS ");fs.writeFileSync(p,s);'
```

- [x] **Step 2: 在文件末尾追加 FTS5 虚拟表**

追加下面内容（每个独立语句之间必须保留 Drizzle 的 `--> statement-breakpoint` 分隔符）：

```sql
--> statement-breakpoint
CREATE VIRTUAL TABLE IF NOT EXISTS `memories_fts` USING fts5(
  memory_id UNINDEXED,
  scope,
  content,
  tokenize = 'unicode61'
);
--> statement-breakpoint
CREATE VIRTUAL TABLE IF NOT EXISTS `document_chunks_fts` USING fts5(
  chunk_id UNINDEXED,
  source_id UNINDEXED,
  content,
  tokenize = 'unicode61'
);
```

- [x] **Step 3: 确认基线检查通过**

Run:
```bash
Get-Content <生成的 0000_*.sql> -Tail 25
Select-String -Path <生成的 0000_*.sql> -Pattern '^CREATE (TABLE|UNIQUE INDEX|INDEX) ' | Measure-Object
```
Expected: 尾部含两个 FTS 表且均带 `IF NOT EXISTS`；最后一条 Select-String 的 Count 为 0。

---

### Task 3: 用迁移器替换启动期 DDL/ALTER

**Files:**
- Modify: `apps/server/src/db/index.ts`
- Test: `apps/server/tests/phase1-migrations.test.ts`

- [x] **Step 1: 写失败测试（先锁住迁移行为）**

Create `apps/server/tests/phase1-migrations.test.ts`：

```ts
import path from 'node:path';
import Database from 'better-sqlite3';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let dbModule: typeof import('../src/db/index.js') | undefined;
const MIGRATIONS_DIR = path.resolve(import.meta.dirname, '../drizzle');

beforeAll(async () => {
  dbModule = await import('../src/db/index.js');
});

afterAll(() => {
  dbModule?.sqlite.close();
  env.restore();
});

describe('Phase 1 Drizzle migration baseline', () => {
  it('creates the baseline schema and FTS tables through migrations', () => {
    dbModule!.initDatabase();
    const tables = (
      dbModule!.sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all() as Array<{ name: string }>
    ).map((row) => row.name);
    expect(tables).toEqual(
      expect.arrayContaining([
        'tasks',
        'time_entries',
        'explore_topics',
        'memories_fts',
        'document_chunks_fts',
        '__drizzle_migrations',
      ])
    );
    const journal = dbModule!.sqlite
      .prepare('SELECT COUNT(*) AS c FROM __drizzle_migrations')
      .get() as { c: number };
    expect(journal.c).toBeGreaterThanOrEqual(1);
  });

  it('re-runs startup safely without duplicating the seed memory', () => {
    dbModule!.initDatabase();
    const first = dbModule!.sqlite
      .prepare('SELECT COUNT(*) AS c FROM memories')
      .get() as { c: number };
    expect(() => dbModule!.initDatabase()).not.toThrow();
    const second = dbModule!.sqlite
      .prepare('SELECT COUNT(*) AS c FROM memories')
      .get() as { c: number };
    expect(second.c).toBe(first.c);
    expect(first.c).toBe(1);
  });

  it('baseline SQL is replayable over an existing schema', () => {
    const migrations = readMigrationFiles({ migrationsFolder: MIGRATIONS_DIR });
    const baseline = migrations[0];
    expect(baseline).toBeTruthy();
    const raw = new Database(':memory:');
    try {
      for (const stmt of baseline!.sql) raw.exec(stmt);
      expect(() => {
        for (const stmt of baseline!.sql) raw.exec(stmt);
      }).not.toThrow();
    } finally {
      raw.close();
    }
  });
});
```

- [x] **Step 2: 运行测试确认失败**

Run:
```bash
npm --prefix apps/server run test -- tests/phase1-migrations.test.ts
```
Expected: 失败，因为 `drizzle` 目录/迁移尚未被 `initDatabase()` 使用（或 `memories_fts` 等行为尚未由迁移创建）。

- [x] **Step 3: 重写 `apps/server/src/db/index.ts` 为 migrate()+seed**

目标文件只保留连接初始化、迁移执行与现有种子记忆：

```ts
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { config } from '../config.js';
import * as schema from './schema.js';

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
fs.mkdirSync(config.vaultRoot, { recursive: true });

export const sqlite = new Database(config.dbPath);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('synchronous = NORMAL');
sqlite.pragma('foreign_keys = ON');
sqlite.pragma('busy_timeout = 5000');

export const db = drizzle(sqlite, { schema });

const MIGRATIONS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../drizzle'
);

export function initDatabase() {
  migrate(db, { migrationsFolder: MIGRATIONS_DIR });

  const memCount = sqlite.prepare('SELECT COUNT(*) as c FROM memories').get() as { c: number };
  if (memCount.c === 0) {
    const id = 'mem_seed_video_style';
    const ts = new Date().toISOString();
    const content =
      '科普视频开头前 15 秒必须直入核心冲突，禁止铺垫寒暄；视觉偏好干净精致的微缩/信息图风格，拒绝刻意丑化画风。';
    sqlite
      .prepare(
        `INSERT INTO memories (id, workspace_id, scope, type, content, source_type, confidence, confirmation_status, sensitivity, created_at, updated_at)
         VALUES (?, 'default', 'video-studio', 'procedural', ?, 'manual', 1.0, 'user_confirmed', 'normal', ?, ?)`
      )
      .run(id, content, ts, ts);
    sqlite
      .prepare('INSERT INTO memories_fts (memory_id, scope, content) VALUES (?, ?, ?)')
      .run(id, 'video-studio', content);
  }
}
```

- [x] **Step 4: 运行测试确认通过**

Run:
```bash
npm --prefix apps/server run test -- tests/phase1-migrations.test.ts
```
Expected: `3 passed`；迁移建表、重复启动和基线 SQL 重放全部通过。

---

### Task 4: 加启动期 raw DDL 守卫与新需求索引

**Files:**
- Modify: `scripts/guardrails.mjs`
- Modify: `docs/requirements/README.md`
- Modify: `docs/需求文档.md`

- [x] **Step 1: 在 guardrails 增加启动期 DDL 禁止规则**

在 `scripts/guardrails.mjs` 的规则 9 之后、失败汇总之前，加入：

```js
// 10. 启动期不得再用 raw CREATE/ALTER TABLE 拼凑 schema（统一走 Drizzle 迁移）
const dbBootstrapPath = path.join(ROOT, 'apps', 'server', 'src', 'db', 'index.ts');
if (fs.existsSync(dbBootstrapPath)) {
  const text = fs.readFileSync(dbBootstrapPath, 'utf8');
  if (/\b(?:CREATE\s+(?:TABLE|INDEX|UNIQUE\s+INDEX|VIRTUAL\s+TABLE)|ALTER\s+TABLE)\b/i.test(text)) {
    failures.push(
      'startupSchemaSql: apps/server/src/db/index.ts 不得包含 raw CREATE/ALTER TABLE；请使用 Drizzle 迁移'
    );
  }
}
```

- [x] **Step 2: 登记 Phase 1 需求**

在 `docs/requirements/README.md` 的索引表加入 `REQ-20261219-03`，链接到 `REQ-20261219-03-phase1-backend-convergence/README.md`，状态按实际填写（开发中）。

在 `docs/需求文档.md` 的需求索引表加入一行，名称链接到 `requirements/REQ-20261219-03-phase1-backend-convergence/README.md`，状态同为当前实际状态。

- [x] **Step 3: 运行守卫与门禁**

Run:
```bash
node scripts/guardrails.mjs
npm run verify
```
Expected: `guardrails OK`；`verify ALL GREEN`，TS/Python 测试全部通过。

---

### Task 5: 旧库兼容手工验证

**Files:**
- 不改仓库数据；只操作临时副本。

- [x] **Step 1: 复制当前开发库到临时目录并备份原库**

Run（PowerShell）:
```powershell
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = "10_工具目录/phase1-backups/data-$stamp.zip"
New-Item -ItemType Directory -Force -Path (Split-Path $backup) | Out-Null
Compress-Archive -Path data/* -DestinationPath $backup
$tmp = Join-Path $env:TEMP "wp-migration-check-$stamp"
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
Copy-Item data/workbench.db* $tmp
```
Expected: 备份 zip 生成；临时副本包含 `workbench.db` 与 WAL/SHM（若存在）。不要在真实 `data/` 上试验迁移。

- [x] **Step 2: 用临时 DB 执行迁移并验证旧库可继续使用**

在临时目录设置 `WORKBENCH_DB_PATH`（用环境变量或临时 .env；不修改仓库 `.env` 指向），运行一个快速脚本导入 `apps/server/src/db/index.ts`（tsx）并调用 `initDatabase()`，再查询 `tasks` / 种子记忆。或者只运行服务 `npm --prefix apps/server run dev` 并GET健康检查/读取任务。Expected: 迁移成功；`__drizzle_migrations` 出现；原有表/数据仍可读；如 schema 列不匹配导致启动失败，记录为 Slice 1.2 的收敛迁移输入，不强行跳过。

- [x] **Step 3: 不在本次提交中改动真实 `data/` 与 `vault_sandbox/`**

Run:
```bash
git status --short
```
Expected: `data/` 不出现任何跟踪变化；工作区只包含本切片预期文件。

---

### Task 6: 回写文档、最终验证与提交

**Files:**
- Modify: `docs/requirements/REQ-20261219-03-phase1-backend-convergence/README.md`
- Modify: `docs/requirements/REQ-20261219-03-phase1-backend-convergence/plan-slice-1.1-drizzle-baseline.md`
- 可选 Modify: `README.md`（Phase 1 开始状态/迁移命令）

- [x] **Step 1: 回填 Slice 1.1 实现记录**

把 Slice 1.1 实际结果写进 Phase 1 README 的「7. 实施记录与验证」：

- 迁移文件路径与首个文件名、FTS 表、迁移日志；
- 旧库副本验证结果；
- `npm run verify` 输出摘要与测试计数；
- 本切片提交号（若先提交再回填，需要 follow-up commit；优先在提交前写占位以外的实际结果，或在 commit 后以紧接着的文档提交补记）。

- [x] **Step 2: 最终门禁**

Run:
```bash
npm run verify
git status --short
```
Expected: `ALL GREEN`；工作区干净或仅剩本次待提交文件。

- [x] **Step 3: 提交**

```bash
git add apps/server/package.json apps/server/drizzle.config.ts apps/server/drizzle apps/server/src/db/index.ts apps/server/tests/phase1-migrations.test.ts scripts/guardrails.mjs package-lock.json docs/requirements docs/需求文档.md README.md
git commit -m "feat(phase1): add drizzle migration baseline"
```

Expected: 新 commit 生成，工作区干净；原有 Phase 0/需求文件夹历史提交不改写。
