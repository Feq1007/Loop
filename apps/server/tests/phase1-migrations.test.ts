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
    ]) {
      expect(tables).not.toContain(removed);
    }

    const journal = dbModule!.sqlite
      .prepare('SELECT COUNT(*) AS c FROM __drizzle_migrations')
      .get() as { c: number };
    expect(journal.c).toBeGreaterThanOrEqual(3);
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
});
