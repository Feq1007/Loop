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

/**
 * Phase 1：schema 变更只允许通过 apps/server/drizzle 下的正式 Drizzle 迁移；
 * 这里不再保留启动期手写 schema DDL 拼凑迁移。
 */
export function initDatabase() {
  migrate(db, { migrationsFolder: MIGRATIONS_DIR });

  const memCount = sqlite.prepare('SELECT COUNT(*) as c FROM memories').get() as { c: number };
  if (memCount.c === 0) {
    const id = 'mem_seed_video_style';
    const ts = new Date().toISOString();
    const content = '科普视频开头前 15 秒必须直入核心冲突，禁止铺垫寒暄；视觉偏好干净精致的微缩/信息图风格，拒绝刻意丑化画风。';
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
