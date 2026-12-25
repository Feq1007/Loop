import * as SQLite from 'expo-sqlite';
import * as FileSystem from 'expo-file-system';
import {
  computeNextRetryAt,
  nextStatusAfterFailure,
} from './offlineQueuePolicy';

export interface OfflineMutationRow {
  id: string;
  endpoint: string;
  method: 'POST' | 'PATCH';
  payload_json: string;
  attachment_uri: string | null;
  idempotency_key: string;
  status: 'queued' | 'syncing' | 'failed' | 'dead_letter';
  attempts: number;
  next_retry_at: string | null;
  last_error: string | null;
  created_at: string;
}

const OFFLINE_ATTACH_DIR = `${FileSystem.documentDirectory || ''}offline_attachments/`;

let dbInstance: SQLite.SQLiteDatabase | null = null;

function sanitizeFileName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned.slice(-64) || 'attachment.bin';
}

async function deleteAttachmentQuietly(uri: string | null | undefined): Promise<void> {
  if (!uri) return;
  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch {
    // Ignore missing or already-removed local copies
  }
}

export async function persistOfflineAttachment(sourceUri: string, fileName: string): Promise<string> {
  if (!FileSystem.documentDirectory) {
    return sourceUri;
  }
  await FileSystem.makeDirectoryAsync(OFFLINE_ATTACH_DIR, { intermediates: true });
  const targetUri = `${OFFLINE_ATTACH_DIR}att_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 8)}_${sanitizeFileName(fileName)}`;
  await FileSystem.copyAsync({ from: sourceUri, to: targetUri });
  return targetUri;
}

async function ensureColumns(db: SQLite.SQLiteDatabase): Promise<void> {
  const cols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(pending_mutations)');
  const names = new Set(cols.map((c) => c.name));
  if (!names.has('attachment_uri')) {
    await db.execAsync('ALTER TABLE pending_mutations ADD COLUMN attachment_uri TEXT;');
  }
  if (!names.has('next_retry_at')) {
    await db.execAsync('ALTER TABLE pending_mutations ADD COLUMN next_retry_at TEXT;');
  }
}

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  dbInstance = await SQLite.openDatabaseAsync('workplatform_mobile_offline.db');
  await dbInstance.execAsync(`
    CREATE TABLE IF NOT EXISTS pending_mutations (
      id TEXT PRIMARY KEY,
      endpoint TEXT NOT NULL,
      method TEXT NOT NULL DEFAULT 'POST',
      payload_json TEXT NOT NULL,
      attachment_uri TEXT,
      idempotency_key TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'queued',
      attempts INTEGER NOT NULL DEFAULT 0,
      next_retry_at TEXT,
      last_error TEXT,
      created_at TEXT NOT NULL
    );
  `);
  await ensureColumns(dbInstance);
  return dbInstance;
}

export async function enqueueOfflineMutation(input: {
  endpoint: string;
  method?: 'POST' | 'PATCH';
  payload: Record<string, unknown>;
  attachmentUri?: string | null;
  idempotencyKey: string;
}): Promise<void> {
  const db = await getDb();
  const id = `mut_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await db.runAsync(
    `INSERT OR IGNORE INTO pending_mutations
      (id, endpoint, method, payload_json, attachment_uri, idempotency_key, status, attempts, next_retry_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'queued', 0, NULL, ?)`,
    [
      id,
      input.endpoint,
      input.method || 'POST',
      JSON.stringify(input.payload),
      input.attachmentUri || null,
      input.idempotencyKey,
      new Date().toISOString(),
    ]
  );
}

export async function listOfflineMutations(opts?: {
  includeDeadLetter?: boolean;
}): Promise<OfflineMutationRow[]> {
  const db = await getDb();
  if (opts?.includeDeadLetter) {
    return db.getAllAsync<OfflineMutationRow>(
      'SELECT * FROM pending_mutations ORDER BY created_at ASC'
    );
  }
  return db.getAllAsync<OfflineMutationRow>(
    "SELECT * FROM pending_mutations WHERE status != 'dead_letter' ORDER BY created_at ASC"
  );
}

export async function listDeadLetterMutations(): Promise<OfflineMutationRow[]> {
  const db = await getDb();
  return db.getAllAsync<OfflineMutationRow>(
    "SELECT * FROM pending_mutations WHERE status = 'dead_letter' ORDER BY created_at DESC"
  );
}

export async function removeOfflineMutation(id: string): Promise<void> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ attachment_uri: string | null }>(
    'SELECT attachment_uri FROM pending_mutations WHERE id = ?',
    [id]
  );
  await db.runAsync('DELETE FROM pending_mutations WHERE id = ?', [id]);
  await deleteAttachmentQuietly(row?.attachment_uri);
}

export async function markMutationFailed(
  id: string,
  errMsg: string,
  opts?: { retryable?: boolean }
): Promise<'failed' | 'dead_letter'> {
  const db = await getDb();
  const current = await db.getFirstAsync<{ attempts: number }>(
    'SELECT attempts FROM pending_mutations WHERE id = ?',
    [id]
  );
  const attemptsAfter = (current?.attempts ?? 0) + 1;
  const retryable = opts?.retryable ?? true;
  const nextStatus = nextStatusAfterFailure(attemptsAfter, retryable);
  const nextRetryAt =
    nextStatus === 'dead_letter' ? null : computeNextRetryAt(attemptsAfter);

  await db.runAsync(
    `UPDATE pending_mutations
     SET status = ?, attempts = ?, next_retry_at = ?, last_error = ?
     WHERE id = ?`,
    [nextStatus, attemptsAfter, nextRetryAt, errMsg.slice(0, 300), id]
  );
  return nextStatus;
}

export async function retryDeadLetterMutation(id?: string): Promise<number> {
  const db = await getDb();
  if (id) {
    const res = await db.runAsync(
      `UPDATE pending_mutations
       SET status = 'queued', attempts = 0, next_retry_at = NULL
       WHERE id = ? AND status = 'dead_letter'`,
      [id]
    );
    return res.changes;
  }
  const res = await db.runAsync(
    `UPDATE pending_mutations
     SET status = 'queued', attempts = 0, next_retry_at = NULL
     WHERE status = 'dead_letter'`
  );
  return res.changes;
}

export async function purgeDeadLetterMutations(): Promise<number> {
  const db = await getDb();
  const deadRows = await listDeadLetterMutations();
  if (deadRows.length === 0) return 0;
  await db.runAsync("DELETE FROM pending_mutations WHERE status = 'dead_letter'");
  for (const row of deadRows) {
    await deleteAttachmentQuietly(row.attachment_uri);
  }
  return deadRows.length;
}
