import { ulid } from 'ulid';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { pluginRecords } from '../db/schema.js';
import { nowIso } from '../config.js';
import { broadcastSse } from './events.js';

export function listPluginRecords(pluginId: string, recordType?: string, limit = 100) {
  const all = db
    .select()
    .from(pluginRecords)
    .where(eq(pluginRecords.pluginId, pluginId))
    .orderBy(desc(pluginRecords.updatedAt))
    .all();
  return all
    .filter((r) => (!recordType ? true : r.recordType === recordType))
    .slice(0, limit);
}

export function createPluginRecord(input: {
  pluginId: string;
  recordType: string;
  taskId?: string | null;
  dataJson: Record<string, unknown>;
}) {
  const id = `plr_${ulid()}`;
  const ts = nowIso();
  db.insert(pluginRecords)
    .values({
      id,
      pluginId: input.pluginId,
      taskId: input.taskId || null,
      recordType: input.recordType,
      dataJson: input.dataJson,
      version: 1,
      createdAt: ts,
      updatedAt: ts,
    })
    .run();
  const row = db.select().from(pluginRecords).where(eq(pluginRecords.id, id)).get()!;
  broadcastSse('plugin.record_created', { pluginId: input.pluginId, record: row });
  return row;
}

/**
 * 财富账本冲正机制（不物理删除历史流水，生成等价反向冲正分录并标记原记录）
 */
export function reverseWealthLedgerRecord(recordId: string, reason = '人工核对冲正') {
  const orig = db
    .select()
    .from(pluginRecords)
    .where(and(eq(pluginRecords.id, recordId), eq(pluginRecords.pluginId, 'wealth-ledger')))
    .get();
  if (!orig) throw new Error(`Ledger record not found: ${recordId}`);
  const data = orig.dataJson || {};
  if (data.reversed) {
    throw new Error('RECORD_ALREADY_REVERSED');
  }

  const origAmount = Number(data.amount || 0);
  const ts = nowIso();
  const revId = `plr_${ulid()}`;

  const result = db.transaction((tx) => {
    tx.update(pluginRecords)
      .set({
        dataJson: { ...data, reversed: true, reversedById: revId, reversedAt: ts },
        version: orig.version + 1,
        updatedAt: ts,
      })
      .where(eq(pluginRecords.id, orig.id))
      .run();

    tx.insert(pluginRecords)
      .values({
        id: revId,
        pluginId: 'wealth-ledger',
        taskId: orig.taskId,
        recordType: 'ledger_reversal',
        dataJson: {
          date: ts.slice(0, 10),
          direction: data.direction || 'expense',
          category: data.category || '其他',
          amount: -Math.abs(origAmount),
          merchant: data.merchant || null,
          note: `[冲正 ${orig.id.slice(-6)}] ${reason}（原摘要：${String(data.note || '')}）`,
          reversalOfId: orig.id,
        },
        version: 1,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();

    return {
      original: tx.select().from(pluginRecords).where(eq(pluginRecords.id, orig.id)).get()!,
      reversal: tx.select().from(pluginRecords).where(eq(pluginRecords.id, revId)).get()!,
    };
  });

  broadcastSse('plugin.record_created', { pluginId: 'wealth-ledger', record: result.reversal });
  return result;
}

export function getPluginRecord(pluginId: string, recordType: string, taskId: string) {
  return (
    db
      .select()
      .from(pluginRecords)
      .where(
        and(
          eq(pluginRecords.pluginId, pluginId),
          eq(pluginRecords.recordType, recordType),
          eq(pluginRecords.taskId, taskId)
        )
      )
      .get() || null
  );
}

export function patchPluginRecord(input: {
  pluginId: string;
  taskId: string;
  recordType: string;
  patchJson: Record<string, unknown>;
  expectedVersion?: number;
}) {
  const existing = getPluginRecord(input.pluginId, input.recordType, input.taskId);
  const ts = nowIso();

  if (!existing) {
    const id = `plr_${ulid()}`;
    db.insert(pluginRecords)
      .values({
        id,
        pluginId: input.pluginId,
        taskId: input.taskId,
        recordType: input.recordType,
        dataJson: input.patchJson,
        version: 1,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();
    return db.select().from(pluginRecords).where(eq(pluginRecords.id, id)).get()!;
  }

  if (input.expectedVersion !== undefined && existing.version !== input.expectedVersion) {
    throw new Error(`VERSION_CONFLICT: expected ${input.expectedVersion}, actual ${existing.version}`);
  }

  const merged = { ...(existing.dataJson || {}), ...input.patchJson };
  const nextVer = existing.version + 1;
  db.update(pluginRecords)
    .set({
      dataJson: merged,
      version: nextVer,
      updatedAt: ts,
    })
    .where(and(eq(pluginRecords.id, existing.id), eq(pluginRecords.version, existing.version)))
    .run();

  return db.select().from(pluginRecords).where(eq(pluginRecords.id, existing.id)).get()!;
}
