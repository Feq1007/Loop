import { desc, eq } from 'drizzle-orm';
import { ulid } from 'ulid';
import type { TimeEntrySource } from '@workplatform/shared';
import { CATEGORY_MAP, nowIso } from '../config.js';
import { db, sqlite } from '../db/index.js';
import { tasks, timeEntries } from '../db/schema.js';
import { broadcastSse } from './events.js';

const CATEGORY_HUE: Record<string, string> = {
  '01_idea记录': 'var(--c-explore)',
  '02_阅读计划': 'var(--c-plan)',
  '03_视频制作': 'var(--c-research)',
  '04_游戏制作': 'var(--c-research)',
  '05_开发计划': 'var(--c-schedule)',
  '06_个人成长': 'var(--c-memory)',
  '07_金融学习': 'var(--c-plan)',
  '08_财富记录': 'var(--c-review)',
  '09_其他': 'var(--c-execute)',
};

function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function dayDiffFromToday(isoStr: string | null | undefined): number {
  if (!isoStr) return 0;
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return 0;
  const today = startOfLocalDay(new Date());
  const target = startOfLocalDay(d);
  return Math.round((target.getTime() - today.getTime()) / (24 * 3600 * 1000));
}

function toTimeEntryView(row: typeof timeEntries.$inferSelect) {
  const startD = new Date(row.startedAt);
  const endD = new Date(row.endedAt);
  const startH = Number.isNaN(startD.getTime()) ? 9 : startD.getHours() + startD.getMinutes() / 60;
  const endH = Number.isNaN(endD.getTime())
    ? startH + row.durationSecs / 3600
    : endD.getHours() + endD.getMinutes() / 60;
  return {
    id: row.id,
    taskId: row.taskId ?? null,
    goalId: row.goalId ?? null,
    title: row.title,
    goal: row.goalLabel || '个人工作台',
    hue: row.hue || 'var(--c-execute)',
    day: dayDiffFromToday(row.startedAt),
    start: Number(startH.toFixed(4)),
    end: Number(Math.max(startH + 0.01, endH).toFixed(4)),
    durSecs: row.durationSecs,
    source: row.source as TimeEntrySource,
    note: row.note || '',
    startedAt: row.startedAt,
    endedAt: row.endedAt,
  };
}

export function listTimeEntries(limit = 120) {
  const rows = db
    .select()
    .from(timeEntries)
    .orderBy(desc(timeEntries.startedAt))
    .limit(limit)
    .all();
  return rows.map(toTimeEntryView);
}

export function createTimeEntry(input: {
  taskId?: string | null;
  goalId?: string | null;
  title?: string;
  goalLabel?: string;
  hue?: string;
  source?: TimeEntrySource;
  startedAt?: string;
  endedAt?: string;
  durationSecs: number;
  note?: string;
}) {
  const secs = Math.max(1, Math.round(Number(input.durationSecs) || 0));
  const endedAt = input.endedAt || nowIso();
  const startedAt = input.startedAt || new Date(Date.parse(endedAt) - secs * 1000).toISOString();
  const ts = nowIso();
  const id = `te_${ulid()}`;

  const taskRow = input.taskId
    ? db.select().from(tasks).where(eq(tasks.id, input.taskId)).get()
    : undefined;

  const title = (input.title || taskRow?.title || '专注任务').trim();
  const goalLabel =
    input.goalLabel ||
    (taskRow ? CATEGORY_MAP[taskRow.categoryDir]?.label || '执行跟踪' : '个人工作台');
  const hue =
    input.hue ||
    (taskRow ? CATEGORY_HUE[taskRow.categoryDir] || 'var(--c-execute)' : 'var(--c-execute)');

  const row = db.transaction((tx) => {
    tx.insert(timeEntries)
      .values({
        id,
        taskId: taskRow ? taskRow.id : null,
        goalId: input.goalId || null,
        title,
        goalLabel,
        hue,
        source: input.source || 'timer',
        startedAt,
        endedAt,
        durationSecs: secs,
        note: input.note || null,
        createdAt: ts,
      })
      .run();

    if (taskRow) {
      const totalRow = sqlite
        .prepare('SELECT COALESCE(SUM(duration_secs), 0) as total FROM time_entries WHERE task_id = ?')
        .get(taskRow.id) as { total: number };
      const nextActualMins = Math.max(
        Math.round((totalRow?.total || 0) / 60),
        (taskRow.actualMinutes || 0) + Math.round(secs / 60)
      );
      tx.update(tasks)
        .set({
          actualMinutes: nextActualMins,
          startedAt: taskRow.startedAt || startedAt,
          updatedAt: ts,
        })
        .where(eq(tasks.id, taskRow.id))
        .run();
    }

    return tx.select().from(timeEntries).where(eq(timeEntries.id, id)).get()!;
  });

  broadcastSse('time_entry.created', { timeEntry: row });
  return toTimeEntryView(row);
}
