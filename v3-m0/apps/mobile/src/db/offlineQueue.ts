import * as SQLite from 'expo-sqlite';

export interface OfflineMutationRow {
  id: string;
  endpoint: string;
  method: 'POST' | 'PATCH';
  payload_json: string;
  idempotency_key: string;
  status: 'queued' | 'syncing' | 'failed';
  attempts: number;
  last_error: string | null;
  created_at: string;
}

let dbInstance: SQLite.SQLiteDatabase | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  dbInstance = await SQLite.openDatabaseAsync('workplatform_mobile_offline.db');
  await dbInstance.execAsync(`
    CREATE TABLE IF NOT EXISTS pending_mutations (
      id TEXT PRIMARY KEY,
      endpoint TEXT NOT NULL,
      method TEXT NOT NULL DEFAULT 'POST',
      payload_json TEXT NOT NULL,
      idempotency_key TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'queued',
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      created_at TEXT NOT NULL
    );
  `);
  return dbInstance;
}

export async function enqueueOfflineMutation(input: {
  endpoint: string;
  method?: 'POST' | 'PATCH';
  payload: Record<string, unknown>;
  idempotencyKey: string;
}): Promise<void> {
  const db = await getDb();
  const id = `mut_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await db.runAsync(
    `INSERT OR IGNORE INTO pending_mutations (id, endpoint, method, payload_json, idempotency_key, status, attempts, created_at)
     VALUES (?, ?, ?, ?, ?, 'queued', 0, ?)`,
    [
      id,
      input.endpoint,
      input.method || 'POST',
      JSON.stringify(input.payload),
      input.idempotencyKey,
      new Date().toISOString(),
    ]
  );
}

export async function listOfflineMutations(): Promise<OfflineMutationRow[]> {
  const db = await getDb();
  return db.getAllAsync<OfflineMutationRow>(
    'SELECT * FROM pending_mutations ORDER BY created_at ASC'
  );
}

export async function removeOfflineMutation(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM pending_mutations WHERE id = ?', [id]);
}

export async function markMutationFailed(id: string, errMsg: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE pending_mutations
     SET status = 'failed', attempts = attempts + 1, last_error = ?
     WHERE id = ?`,
    [errMsg.slice(0, 300), id]
  );
}
