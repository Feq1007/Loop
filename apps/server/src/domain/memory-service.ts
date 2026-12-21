import { ulid } from 'ulid';
import { and, desc, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { db, sqlite } from '../db/index.js';
import { memories, tasks } from '../db/schema.js';
import { nowIso } from '../config.js';
import { broadcastSse } from './events.js';

export function searchMemories(input: {
  query?: string;
  scope?: string;
  confirmedOnly?: boolean;
  includeSuperseded?: boolean;
  limit?: number;
}) {
  const limit = input.limit ?? 10;
  const confirmedOnly = input.confirmedOnly ?? true;
  const includeSuperseded = input.includeSuperseded ?? false;

  const conditions = [];
  if (input.scope) {
    conditions.push(or(eq(memories.scope, input.scope), eq(memories.scope, 'global')));
  }
  if (confirmedOnly) {
    conditions.push(eq(memories.confirmationStatus, 'user_confirmed'));
  } else {
    // rejected 与内部偏好 system_pref 永不进入用户记忆列表或可检索候选。
    conditions.push(ne(memories.confirmationStatus, 'rejected'));
    conditions.push(ne(memories.confirmationStatus, 'system_pref'));
  }
  if (!includeSuperseded) {
    conditions.push(isNull(memories.validUntil));
  }

  if (input.query && input.query.trim()) {
    const rawQuery = input.query.trim();
    const cleanQ = rawQuery.replace(/["'*()]/g, ' ').trim();
    let ftsIds: string[] = [];
    if (cleanQ) {
      try {
        const ftsRows = sqlite
          .prepare('SELECT memory_id FROM memories_fts WHERE memories_fts MATCH ? LIMIT ?')
          .all(cleanQ, limit * 3) as Array<{ memory_id: string }>;
        ftsIds = ftsRows.map((row) => row.memory_id);
      } catch {
        ftsIds = [];
      }
    }

    // FTS5 的 unicode61 会把连续中文视为一个 token，无法匹配长句中的子串。
    // 用 instr 补充子串命中，并与 FTS 结果取 OR；这样既有分词检索，又不漏中文子串。
    const substring = sql`instr(lower(${memories.content}), lower(${rawQuery})) > 0`;
    conditions.push(ftsIds.length > 0 ? or(inArray(memories.id, ftsIds), substring)! : substring);
  }

  return db
    .select()
    .from(memories)
    .where(and(...conditions))
    .orderBy(desc(memories.updatedAt))
    .limit(limit)
    .all();
}

export function proposeCandidateMemory(input: {
  scope: string;
  type: 'working' | 'episodic' | 'semantic' | 'procedural';
  content: string;
  sourceType: string;
  sourceId?: string;
  confidence?: number;
  supersedesMemoryId?: string;
  sensitivity?: 'normal' | 'sensitive';
}) {
  const normalized = input.content.trim();
  const existingAll = db.select().from(memories).orderBy(desc(memories.updatedAt)).all();

  // 1. 去重检查：同 scope + 同 type + 完全相同内容且未失效
  const exactDup = existingAll.find(
    (m) =>
      m.scope === input.scope &&
      m.type === input.type &&
      !m.validUntil &&
      m.confirmationStatus !== 'rejected' &&
      m.content.trim() === normalized
  );
  if (exactDup) {
    return { memory: exactDup, deduplicated: true, conflictWithId: null as string | null };
  }

  // 2. 冲突检测：同 scope + 同 type 且已有 user_confirmed 记忆时，绝不覆盖，记录 conflictWithId 等待用户确认
  const confirmedSameScope = existingAll.find(
    (m) =>
      m.scope === input.scope &&
      m.type === input.type &&
      !m.validUntil &&
      m.confirmationStatus === 'user_confirmed'
  );
  const conflictWithId = input.supersedesMemoryId || confirmedSameScope?.id || null;

  const id = `mem_${ulid()}`;
  const ts = nowIso();

  const row = db.transaction((tx) => {
    tx.insert(memories)
      .values({
        id,
        scope: input.scope,
        type: input.type,
        content: normalized,
        sourceType: input.sourceType,
        sourceId: input.sourceId || null,
        confidence: input.confidence ?? 0.78,
        confirmationStatus: 'inferred', // 严禁模型推断自动成为 user_confirmed
        supersedesMemoryId: conflictWithId,
        sensitivity: input.sensitivity || 'normal',
        createdAt: ts,
        updatedAt: ts,
      })
      .run();

    sqlite
      .prepare('INSERT INTO memories_fts (memory_id, scope, content) VALUES (?, ?, ?)')
      .run(id, input.scope, normalized);

    return tx.select().from(memories).where(eq(memories.id, id)).get()!;
  });

  broadcastSse('memory.proposed', { memory: row, conflictWithId });
  return { memory: row, deduplicated: false, conflictWithId };
}

export function correctMemory(input: { memoryId: string; newContent: string }) {
  const oldMem = db.select().from(memories).where(eq(memories.id, input.memoryId)).get();
  if (!oldMem) throw new Error(`Memory not found: ${input.memoryId}`);

  const nextId = `mem_${ulid()}`;
  const ts = nowIso();
  const content = input.newContent.trim();
  if (!content) throw new Error('NEW_CONTENT_REQUIRED');

  const created = db.transaction((tx) => {
    // 旧记忆打上 validUntil 时间戳并移出 FTS 活跃索引，保留历史可追溯
    tx.update(memories)
      .set({ validUntil: ts, updatedAt: ts })
      .where(eq(memories.id, oldMem.id))
      .run();
    sqlite.prepare('DELETE FROM memories_fts WHERE memory_id = ?').run(oldMem.id);

    tx.insert(memories)
      .values({
        id: nextId,
        workspaceId: oldMem.workspaceId,
        scope: oldMem.scope,
        type: oldMem.type,
        content,
        sourceType: 'user_explicit',
        sourceId: oldMem.id,
        confidence: 1.0,
        confirmationStatus: 'user_confirmed',
        supersedesMemoryId: oldMem.id,
        sensitivity: oldMem.sensitivity,
        validFrom: ts,
        validUntil: null,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();

    sqlite
      .prepare('INSERT INTO memories_fts (memory_id, scope, content) VALUES (?, ?, ?)')
      .run(nextId, oldMem.scope, content);

    return tx.select().from(memories).where(eq(memories.id, nextId)).get()!;
  });

  broadcastSse('memory.corrected', { oldMemoryId: oldMem.id, memory: created });
  return created;
}

export function deleteMemory(memoryId: string) {
  const mem = db.select().from(memories).where(eq(memories.id, memoryId)).get();
  if (!mem) throw new Error(`Memory not found: ${memoryId}`);

  db.transaction((tx) => {
    tx.delete(memories).where(eq(memories.id, memoryId)).run();
    // 同步清理派生 FTS 索引，确保用户删除后不残留任何检索痕迹
    sqlite.prepare('DELETE FROM memories_fts WHERE memory_id = ?').run(memoryId);
  });

  broadcastSse('memory.deleted', { memoryId });
  return { deleted: true, memoryId };
}

export function proposeTaskClosureMemory(input: {
  taskId: string;
  categoryDir: string;
  closureSummary: string;
}) {
  const task = db.select().from(tasks).where(eq(tasks.id, input.taskId)).get();
  if (!task) return null;

  const scope = input.categoryDir === '03_视频制作' ? 'video-studio' : 'global';
  const candidateText =
    `在完成《${task.title}》的复盘中验证有效：${input.closureSummary}。` +
    `（后续同类 ${input.categoryDir} 任务筹备时优先沿用此节奏与验收标准）`;
  return proposeCandidateMemory({
    scope,
    type: 'procedural',
    content: candidateText,
    sourceType: 'task_closure',
    sourceId: input.taskId,
    confidence: 0.82,
  });
}

export function confirmMemory(input: {
  memoryId: string;
  action: 'confirm' | 'reject';
  editedContent?: string;
}) {
  const mem = db.select().from(memories).where(eq(memories.id, input.memoryId)).get();
  if (!mem) throw new Error(`Memory not found: ${input.memoryId}`);

  const ts = nowIso();
  const nextStatus = input.action === 'confirm' ? 'user_confirmed' : 'rejected';
  const nextContent = input.editedContent?.trim() || mem.content;

  const updated = db.transaction((tx) => {
    tx.update(memories)
      .set({
        content: nextContent,
        confirmationStatus: nextStatus,
        confidence: input.action === 'confirm' ? 1.0 : mem.confidence,
        updatedAt: ts,
      })
      .where(eq(memories.id, mem.id))
      .run();

    if (input.action === 'confirm' && mem.supersedesMemoryId) {
      tx.update(memories)
        .set({ validUntil: ts, updatedAt: ts })
        .where(eq(memories.id, mem.supersedesMemoryId))
        .run();
    }

    sqlite.prepare('DELETE FROM memories_fts WHERE memory_id = ?').run(mem.id);
    if (input.action === 'confirm') {
      sqlite
        .prepare('INSERT INTO memories_fts (memory_id, scope, content) VALUES (?, ?, ?)')
        .run(mem.id, mem.scope, nextContent);
    }

    return tx.select().from(memories).where(eq(memories.id, mem.id)).get()!;
  });

  broadcastSse('memory.updated', { memory: updated });
  return updated;
}

export function createManualMemory(input: {
  content: string;
  type?: 'working' | 'episodic' | 'semantic' | 'procedural';
  scope?: string;
  sensitivity?: 'normal' | 'sensitive';
}) {
  const normalized = input.content.trim();
  const type = input.type ?? 'semantic';
  const scope = (input.scope?.trim() || 'global');
  const sensitivity = input.sensitivity ?? 'normal';

  const existing = db
    .select()
    .from(memories)
    .where(and(eq(memories.scope, scope), eq(memories.type, type), isNull(memories.validUntil)))
    .all()
    .find(
      (m) =>
        m.confirmationStatus !== 'rejected' &&
        m.confirmationStatus !== 'system_pref' &&
        m.content.trim() === normalized
    );

  if (existing) {
    if (existing.confirmationStatus === 'user_confirmed') {
      return existing;
    }
    return confirmMemory({ memoryId: existing.id, action: 'confirm', editedContent: normalized });
  }

  const ts = nowIso();
  const memoryId = `mem_${ulid()}`;
  const created = db.transaction((tx) => {
    tx.insert(memories)
      .values({
        id: memoryId,
        workspaceId: 'default',
        scope,
        type,
        content: normalized,
        sourceType: 'manual',
        sourceId: null,
        confidence: 1.0,
        confirmationStatus: 'user_confirmed',
        supersedesMemoryId: null,
        sensitivity,
        validFrom: ts,
        validUntil: null,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();

    sqlite
      .prepare('INSERT INTO memories_fts (memory_id, scope, content) VALUES (?, ?, ?)')
      .run(memoryId, scope, normalized);

    return tx.select().from(memories).where(eq(memories.id, memoryId)).get()!;
  });

  broadcastSse('memory.confirmed', { memory: created });
  return created;
}
