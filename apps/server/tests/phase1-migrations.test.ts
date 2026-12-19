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
    for (const removed of [
      'workflow_definitions',
      'workflow_runs',
      'workflow_node_runs',
      'growth_dimensions',
      'growth_indicators',
      'growth_evidence',
      'growth_assessments',
      'approvals',
      'delegations',
    ]) {
      expect(tables).not.toContain(removed);
    }

    const journal = dbModule!.sqlite
      .prepare('SELECT COUNT(*) AS c FROM __drizzle_migrations')
      .get() as { c: number };
    expect(journal.c).toBeGreaterThanOrEqual(5);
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
      for (const stmt of baseline.sql) raw.exec(stmt);
      expect(() => {
        for (const stmt of baseline.sql) raw.exec(stmt);
      }).not.toThrow();
    } finally {
      raw.close();
    }
  });

  it('backfills closure_type from legacy task metadata and acceptance criteria', () => {
    const migrations = readMigrationFiles({ migrationsFolder: MIGRATIONS_DIR });
    const raw = new Database(':memory:');
    try {
      for (const stmt of migrations[0].sql) raw.exec(stmt);
      const ts = new Date().toISOString();
      const insertTask = raw.prepare(
        `INSERT INTO tasks (id, display_code, category_dir, vault_path, title, created_at, updated_at, meta_json)
         VALUES (?, ?, '05_开发计划', ?, ?, ?, ?, ?)`
      );
      insertTask.run('tsk_meta_file', 'DEV-LEGACY-1', 'legacy/meta', 'legacy meta', ts, ts, '{"closureType":"file"}');
      insertTask.run('tsk_criteria_link', 'DEV-LEGACY-2', 'legacy/criteria', 'legacy criteria', ts, ts, '{}');
      insertTask.run('tsk_default_check', 'DEV-LEGACY-3', 'legacy/default', 'legacy default', ts, ts, null);
      raw
        .prepare(
          `INSERT INTO acceptance_criteria (id, task_id, criteria_version, kind, title, required, created_at, updated_at)
           VALUES ('crt_legacy', 'tsk_criteria_link', 1, 'link', 'legacy proof', 1, ?, ?)`
        )
        .run(ts, ts);

      for (const migration of migrations.slice(1)) {
        for (const stmt of migration.sql) raw.exec(stmt);
      }

      const rows = raw
        .prepare('SELECT id, closure_type FROM tasks ORDER BY id')
        .all() as Array<{ id: string; closure_type: string }>;
      expect(rows).toEqual([
        { id: 'tsk_criteria_link', closure_type: 'link' },
        { id: 'tsk_default_check', closure_type: 'check' },
        { id: 'tsk_meta_file', closure_type: 'file' },
      ]);
    } finally {
      raw.close();
    }
  });
});
