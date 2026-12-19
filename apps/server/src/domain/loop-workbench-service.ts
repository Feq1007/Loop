import fs from 'node:fs';
import path from 'node:path';
import { ulid } from 'ulid';
import { and, asc, desc, eq } from 'drizzle-orm';
import { db, sqlite } from '../db/index.js';
import {
  tasks,
  acceptanceCriteria,
  acceptanceEvidence,
  artifacts,
  goals,
  goalStages,
  milestones,
  goalTasks,
  scheduleAllocations,
  memories,
  aiSessions,
  aiMessages,
  proposals,
  pluginRecords,
  jobs,
  timeEntries,
  exploreTopics,
} from '../db/schema.js';
import { CATEGORY_MAP, config, nowIso } from '../config.js';
import { appendDomainEventTx, broadcastSse } from './events.js';
import {
  createIdeaTask,
  createCategoryTask,
  updateTaskFields,
  addAcceptanceEvidence,
  completeTaskClosure,
} from './task-service.js';
import { createGoal, linkTaskToGoal, listGoals, getGoalDetail } from './goal-service.js';
import { proposeDeterministicSchedule, commitPlanVersion } from './scheduler-service.js';
import { proposeCandidateMemory, confirmMemory, deleteMemory } from './memory-service.js';
import {
  createSession,
  appendSessionMessage,
  uploadSessionAttachment,
  handleUserChatTurn,
} from './session-service.js';
import { createParseJobsFromRequest, listParseJobs, parseJobSummary } from './parse-job-service.js';
import { createProposal, approveProposal, rejectProposal } from '../ai-control/proposals/proposal-service.js';
import { evaluateSentinelAlerts } from './sentinel-service.js';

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

const STUDIO_BY_CATEGORY: Record<string, string | null> = {
  '03_视频制作': 'studio-video',
  '05_开发计划': 'studio-dev',
};

const CATEGORY_BY_STUDIO: Record<string, string> = {
  'studio-video': '03_视频制作',
  'studio-dev': '05_开发计划',
};

function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function getMondayOfWeek(refDate: Date, weekOffset = 0): Date {
  const day = refDate.getDay(); // 0 Sun .. 6 Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  const mon = startOfLocalDay(refDate);
  mon.setDate(mon.getDate() + diffToMon + weekOffset * 7);
  return mon;
}

function dayDiffFromToday(isoStr: string | null | undefined): number {
  if (!isoStr) return 0;
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return 0;
  const today = startOfLocalDay(new Date());
  const target = startOfLocalDay(d);
  return Math.round((target.getTime() - today.getTime()) / (24 * 3600 * 1000));
}

function formatShortDate(isoStr: string | null | undefined): string {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return String(isoStr).slice(0, 10);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${mm}.${dd}`;
}

function formatShortDateTime(isoStr: string | null | undefined): string {
  if (!isoStr) return '刚刚';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return String(isoStr);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}.${dd} ${hh}:${mi}`;
}

function formatFullTs(isoStr: string | null | undefined): string {
  if (!isoStr) return nowIso().slice(0, 16).replace('T', ' ');
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return String(isoStr).slice(0, 16).replace('T', ' ');
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
}

function escapeHtmlBasic(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* 真实用户画像：优先从当前活跃工作空间 (data/workspace/{uid}) 读取，
   作为首页问候语/头像的唯一来源。 */
function readUserProfile(): { displayName: string; handle: string; mbti: string; avatar: string } | null {
  try {
    const candidates = [
      path.join(config.vaultRoot, '00_个人看板', 'profile.json'),
      path.join(config.vaultRoot, 'profile.json'),
    ];
    for (const p of candidates) {
      try {
        if (!fs.existsSync(p)) continue;
        const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
        const id = (raw && raw.identity) || raw;
        const name = String(id.displayName || id.username || '').trim();
        if (!name) continue;
        return {
          displayName: name,
          handle: String(id.handle || id.uid || '').trim(),
          mbti: String(id.mbti || '').trim(),
          avatar: String(id.avatar || '').trim(),
        };
      } catch { /* try next candidate */ }
    }
  } catch { /* ignore */ }
  return null;
}

function mapMemoryKindFromBackend(type: string): 'pref' | 'decision' | 'lesson' | 'fact' {
  if (type === 'pref' || type === 'procedural') return 'pref';
  if (type === 'decision' || type === 'working') return 'decision';
  if (type === 'lesson' || type === 'episodic') return 'lesson';
  return 'fact';
}

function mapMemoryTypeToBackend(kind: string): 'procedural' | 'working' | 'episodic' | 'semantic' {
  if (kind === 'pref') return 'procedural';
  if (kind === 'decision') return 'working';
  if (kind === 'lesson') return 'episodic';
  return 'semantic';
}

function mapClosureType(kind?: string | null): 'check' | 'file' | 'link' | 'note' {
  if (kind === 'file' || kind === 'link' || kind === 'note' || kind === 'check') return kind;
  if (kind === 'artifact') return 'file';
  if (kind === 'url') return 'link';
  return 'check';
}

function parseProgressPct(status: string, progressText?: string | null, meta?: Record<string, unknown> | null): number {
  if (status === 'done') return 100;
  if (meta && typeof meta.progressPct === 'number') {
    return Math.max(0, Math.min(100, Math.round(meta.progressPct)));
  }
  if (progressText) {
    const m = String(progressText).match(/(\d{1,3})\s*%/);
    if (m) return Math.max(0, Math.min(100, Number(m[1])));
  }
  if (status === 'doing') return 45;
  if (status === 'blocked') return 50;
  return 0;
}

function getTaskMeta(t: typeof tasks.$inferSelect): Record<string, unknown> {
  return (t.metaJson && typeof t.metaJson === 'object' ? t.metaJson : {}) as Record<string, unknown>;
}

function getGoalMeta(g: typeof goals.$inferSelect): Record<string, unknown> {
  return (g.metaJson && typeof g.metaJson === 'object' ? g.metaJson : {}) as Record<string, unknown>;
}

/* =========================================================
   1. 时间记录服务 (time_entries)
   ========================================================= */

export function listTimeEntries(limit = 120) {
  const rows = db
    .select()
    .from(timeEntries)
    .orderBy(desc(timeEntries.startedAt))
    .limit(limit)
    .all();

  return rows.map((r) => {
    const startD = new Date(r.startedAt);
    const endD = new Date(r.endedAt);
    const startH = Number.isNaN(startD.getTime()) ? 9 : startD.getHours() + startD.getMinutes() / 60;
    const endH = Number.isNaN(endD.getTime()) ? startH + r.durationSecs / 3600 : endD.getHours() + endD.getMinutes() / 60;
    return {
      id: r.id,
      taskId: r.taskId,
      goalId: r.goalId,
      title: r.title,
      goal: r.goalLabel || '个人工作台',
      hue: r.hue || 'var(--c-execute)',
      day: dayDiffFromToday(r.startedAt),
      start: Number(startH.toFixed(4)),
      end: Number(Math.max(startH + 0.01, endH).toFixed(4)),
      durSecs: r.durationSecs,
      source: r.source as 'timer' | 'manual' | 'import',
      note: r.note || '',
      startedAt: r.startedAt,
      endedAt: r.endedAt,
    };
  });
}

export function createTimeEntry(input: {
  taskId?: string | null;
  goalId?: string | null;
  title?: string;
  goalLabel?: string;
  hue?: string;
  source?: 'timer' | 'manual' | 'import';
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
  const startD = new Date(row.startedAt);
  const endD = new Date(row.endedAt);
  return {
    id: row.id,
    taskId: row.taskId,
    goalId: row.goalId,
    title: row.title,
    goal: row.goalLabel || '个人工作台',
    hue: row.hue || 'var(--c-execute)',
    day: dayDiffFromToday(row.startedAt),
    start: Number((startD.getHours() + startD.getMinutes() / 60).toFixed(4)),
    end: Number((endD.getHours() + endD.getMinutes() / 60).toFixed(4)),
    durSecs: row.durationSecs,
    source: row.source,
    note: row.note || '',
    startedAt: row.startedAt,
    endedAt: row.endedAt,
  };
}

/* =========================================================
   2. 任务扩展能力（软删除、阻塞/重开、类型化闭环证明、元信息更新）
   ========================================================= */

export function softDeleteTask(taskId: string) {
  const row = db.select().from(tasks).where(eq(tasks.id, taskId)).get();
  if (!row) throw new Error(`Task not found: ${taskId}`);
  const ts = nowIso();
  db.transaction((tx) => {
    tx.update(tasks)
      .set({ deletedAt: ts, updatedAt: ts, version: row.version + 1 })
      .where(eq(tasks.id, taskId))
      .run();
    tx.delete(scheduleAllocations).where(eq(scheduleAllocations.taskId, taskId)).run();
  });
  broadcastSse('task.deleted', { taskId });
  return { deleted: true, taskId };
}

export function patchLoopTask(
  taskId: string,
  input: {
    title?: string;
    goalNote?: string;
    progressPct?: number;
    status?: 'inbox' | 'todo' | 'doing' | 'blocked' | 'done' | 'canceled';
    priority?: number;
    estimatedMinutes?: number;
    dueAt?: string | null;
    tags?: string[];
    recurrenceRule?: string | null;
    plannedStartAt?: string | null;
    meta?: Record<string, unknown>;
  }
) {
  const row = db.select().from(tasks).where(eq(tasks.id, taskId)).get();
  if (!row) throw new Error(`Task not found: ${taskId}`);
  const ts = nowIso();
  const prevMeta = getTaskMeta(row);
  const nextMeta = {
    ...prevMeta,
    ...(input.meta || {}),
    ...(input.progressPct !== undefined ? { progressPct: Math.max(0, Math.min(100, Math.round(input.progressPct))) } : {}),
  };

  const nextStatus = input.status ?? row.status;
  const nextClosureStatus =
    nextStatus === 'done'
      ? 'verified'
      : row.status === 'done' && nextStatus !== 'done'
      ? 'pending_evidence'
      : row.closureStatus;

  const updated = db.transaction((tx) => {
    tx.update(tasks)
      .set({
        title: input.title !== undefined ? input.title.trim() || row.title : row.title,
        goalNote: input.goalNote !== undefined ? input.goalNote : row.goalNote,
        progress:
          input.progressPct !== undefined
            ? `${Math.max(0, Math.min(100, Math.round(input.progressPct)))}%`
            : row.progress,
        status: nextStatus,
        closureStatus: nextClosureStatus,
        completedAt: nextStatus === 'done' ? row.completedAt || ts : nextStatus !== 'done' ? null : row.completedAt,
        startedAt: nextStatus === 'doing' && !row.startedAt ? ts : row.startedAt,
        priority: input.priority !== undefined ? input.priority : row.priority,
        estimatedMinutes: input.estimatedMinutes !== undefined ? input.estimatedMinutes : row.estimatedMinutes,
        dueAt: input.dueAt !== undefined ? input.dueAt : row.dueAt,
        tagsJson: input.tags !== undefined ? input.tags : row.tagsJson,
        recurrenceRule: input.recurrenceRule !== undefined ? input.recurrenceRule : row.recurrenceRule,
        plannedStartAt: input.plannedStartAt !== undefined ? input.plannedStartAt : row.plannedStartAt,
        metaJson: nextMeta,
        version: row.version + 1,
        updatedAt: ts,
      })
      .where(eq(tasks.id, taskId))
      .run();

    appendDomainEventTx(tx, {
      aggregateType: 'task',
      aggregateId: taskId,
      aggregateVersion: row.version + 1,
      eventType: 'task.updated',
      actorType: 'user',
      actorId: 'user',
      payload: { taskId, status: nextStatus },
    });

    return tx.select().from(tasks).where(eq(tasks.id, taskId)).get()!;
  });

  broadcastSse('task.updated', { task: updated });
  return updated;
}

export function submitTypedTaskClosure(input: {
  taskId: string;
  closureType: 'check' | 'file' | 'link' | 'note';
  proofValue: string;
  note?: string;
}) {
  const task = db.select().from(tasks).where(eq(tasks.id, input.taskId)).get();
  if (!task) throw new Error(`Task not found: ${input.taskId}`);

  let criteriaList = db
    .select()
    .from(acceptanceCriteria)
    .where(eq(acceptanceCriteria.taskId, task.id))
    .all();

  if (criteriaList.length === 0) {
    const ts = nowIso();
    const cid = `crt_${ulid()}`;
    db.insert(acceptanceCriteria)
      .values({
        id: cid,
        taskId: task.id,
        criteriaVersion: 1,
        kind: input.closureType,
        title: task.goalNote || '达成任务验收标准',
        required: true,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();
    criteriaList = db
      .select()
      .from(acceptanceCriteria)
      .where(eq(acceptanceCriteria.taskId, task.id))
      .all();
  }

  const proofSummary = input.note
    ? `${input.proofValue} · 备注：${input.note}`
    : input.proofValue || '直接勾选闭环';

  // Record typed evidence for primary criterion
  addAcceptanceEvidence({
    taskId: task.id,
    criteriaId: criteriaList[0].id,
    evidenceType: input.closureType,
    evidenceRef: input.proofValue || 'checked',
    summary: proofSummary,
    source: 'user',
  });

  // Complete formal closure (auto-accepting any secondary criteria for user-driven closure)
  const completed = completeTaskClosure({
    taskId: task.id,
    closureSummary: proofSummary,
    autoAcceptPendingCriteria: true,
    actorType: 'user',
  });

  const prevMeta = getTaskMeta(completed);
  const proofObj = {
    type: input.closureType,
    value: input.proofValue || '直接勾选闭环',
    note: input.note || '',
    time: formatShortDateTime(nowIso()),
  };
  db.update(tasks)
    .set({
      metaJson: { ...prevMeta, progressPct: 100, closureType: input.closureType, closureProof: proofObj },
      progress: '100%',
    })
    .where(eq(tasks.id, task.id))
    .run();

  return {
    task: db.select().from(tasks).where(eq(tasks.id, task.id)).get()!,
    proof: proofObj,
  };
}

/* =========================================================
   3. 目标编辑 / 新增行动 / 补全验收标准
   ========================================================= */

export function updateGoalFields(
  goalId: string,
  input: {
    title?: string;
    description?: string;
    targetDate?: string | null;
    status?: string;
    priority?: number;
    studioId?: string | null;
    meta?: Record<string, unknown>;
  }
) {
  const row = db.select().from(goals).where(eq(goals.id, goalId)).get();
  if (!row) throw new Error(`Goal not found: ${goalId}`);
  const ts = nowIso();
  const prevMeta = getGoalMeta(row);
  const nextMeta: Record<string, unknown> = {
    ...prevMeta,
    ...(input.meta || {}),
  };
  if (input.studioId !== undefined) nextMeta.studioId = input.studioId;

  const updated = db.transaction((tx) => {
    tx.update(goals)
      .set({
        title: input.title !== undefined ? input.title.trim() || row.title : row.title,
        description: input.description !== undefined ? input.description : row.description,
        targetDate: input.targetDate !== undefined ? input.targetDate : row.targetDate,
        status: input.status !== undefined ? input.status : row.status,
        priority: input.priority !== undefined ? input.priority : row.priority,
        metaJson: nextMeta,
        version: row.version + 1,
        updatedAt: ts,
      })
      .where(eq(goals.id, goalId))
      .run();
    return tx.select().from(goals).where(eq(goals.id, goalId)).get()!;
  });

  broadcastSse('goal.updated', { goal: updated });
  return updated;
}

export function addGoalAction(input: {
  goalId: string;
  stageId?: string | null;
  milestoneId?: string | null;
  title: string;
  ac?: string;
  closureType?: 'check' | 'file' | 'link' | 'note';
  dueAt?: string | null;
}) {
  const detail = getGoalDetail(input.goalId);
  if (!detail) throw new Error(`Goal not found: ${input.goalId}`);
  const gMeta = getGoalMeta(detail.goal);
  const studioId = (gMeta.studioId as string | null) || null;
  const categoryDir = (studioId && CATEGORY_BY_STUDIO[studioId]) || '05_开发计划';

  let stageId = input.stageId || detail.stages[0]?.id || null;
  if (!stageId) {
    stageId = `stg_${ulid()}`;
    const ts = nowIso();
    db.insert(goalStages)
      .values({
        id: stageId,
        goalId: input.goalId,
        title: '核心推进阶段',
        outcome: detail.goal.title,
        sortOrder: 1,
        targetDate: detail.goal.targetDate,
        createdAt: ts,
      })
      .run();
    db.insert(milestones)
      .values({
        id: `mst_${ulid()}`,
        stageId,
        title: 'M1 · 核心验收里程碑',
        status: 'pending',
        targetDate: detail.goal.targetDate,
      })
      .run();
  }

  const cType = input.closureType || 'check';
  const createdTask = createCategoryTask({
    categoryDir,
    title: input.title.trim(),
    goalNote: input.ac?.trim() || undefined,
    customCriteria: input.ac?.trim() ? [input.ac.trim()] : ['待补充验收标准'],
    estimatedMinutes: 50,
    dueAt: input.dueAt || detail.goal.targetDate || undefined,
    closureType: cType,
  });

  // Store closureType & linkage metadata
  const tMeta = {
    closureType: cType,
    goalId: input.goalId,
    msId: input.milestoneId || null,
    topicId: (gMeta.topicId as string | null) || null,
    studioId,
    missingAc: !input.ac?.trim(),
  };
  db.update(tasks)
    .set({ metaJson: tMeta, ownerPluginId: studioId })
    .where(eq(tasks.id, createdTask.id))
    .run();

  // Set criteria kind to closureType
  db.update(acceptanceCriteria)
    .set({ kind: cType })
    .where(eq(acceptanceCriteria.taskId, createdTask.id))
    .run();

  linkTaskToGoal({
    goalId: input.goalId,
    taskId: createdTask.id,
    stageId,
  });

  return {
    task: db.select().from(tasks).where(eq(tasks.id, createdTask.id)).get()!,
    stageId,
    milestoneId: input.milestoneId || null,
  };
}

export function fixGoalMissingCriteria(goalId: string) {
  const detail = getGoalDetail(goalId);
  if (!detail) throw new Error(`Goal not found: ${goalId}`);
  const ts = nowIso();
  let fixedCount = 0;

  for (const t of detail.tasks) {
    if (!t) continue;
    const tMeta = getTaskMeta(t);
    const crit = db
      .select()
      .from(acceptanceCriteria)
      .where(eq(acceptanceCriteria.taskId, t.id))
      .all();
    const isMissing =
      Boolean(tMeta.missingAc) ||
      crit.length === 0 ||
      crit.every((c) => !c.title || c.title.includes('待补充'));
    if (isMissing) {
      const nextAc = `验收：完成「${t.title}」并提交可验证证据`;
      if (crit.length === 0) {
        db.insert(acceptanceCriteria)
          .values({
            id: `crt_${ulid()}`,
            taskId: t.id,
            criteriaVersion: 1,
            kind: (tMeta.closureType as string) || 'note',
            title: nextAc,
            required: true,
            createdAt: ts,
            updatedAt: ts,
          })
          .run();
      } else {
        db.update(acceptanceCriteria)
          .set({ title: nextAc, updatedAt: ts })
          .where(eq(acceptanceCriteria.id, crit[0].id))
          .run();
      }
      db.update(tasks)
        .set({
          goalNote: nextAc,
          metaJson: { ...tMeta, missingAc: false, fixedAc: true },
          updatedAt: ts,
        })
        .where(eq(tasks.id, t.id))
        .run();
      fixedCount++;
    }
  }

  broadcastSse('goal.updated', { goalId, fixedCount });
  return { goalId, fixedCount };
}

/* =========================================================
   4. 排期日程块 CRUD (schedule_allocations)
   ========================================================= */

function weekDayHourToIso(weekOffset: number, dayIdx: number, hourDec: number): string {
  const mon = getMondayOfWeek(new Date(), weekOffset);
  const d = new Date(mon);
  d.setDate(mon.getDate() + dayIdx);
  const hh = Math.floor(hourDec);
  const mm = Math.round((hourDec - hh) * 60);
  d.setHours(hh, mm, 0, 0);
  return d.toISOString();
}

export function createScheduleAllocation(input: {
  taskId: string;
  startAt?: string;
  endAt?: string;
  weekOffset?: number;
  day?: number;
  startHour?: number;
  durHours?: number;
  title?: string;
  note?: string;
  locked?: boolean;
}) {
  const task = db.select().from(tasks).where(eq(tasks.id, input.taskId)).get();
  if (!task) throw new Error(`Task not found: ${input.taskId}`);

  const durHours = Math.max(0.25, Number(input.durHours) || (task.estimatedMinutes || 60) / 60);
  const startAt =
    input.startAt ||
    weekDayHourToIso(input.weekOffset ?? 0, input.day ?? 0, input.startHour ?? 21);
  const endAt =
    input.endAt || new Date(Date.parse(startAt) + Math.round(durHours * 3600 * 1000)).toISOString();

  const id = `alc_${ulid()}`;
  const ts = nowIso();
  const row = db.transaction((tx) => {
    tx.insert(scheduleAllocations)
      .values({
        id,
        planVersionId: null,
        taskId: task.id,
        startAt,
        endAt,
        energyCost: task.energyCost || 2,
        locked: Boolean(input.locked),
        title: input.title?.trim() || task.title,
        note: input.note || null,
        reasonCodesJson: input.locked ? ['user_manual'] : ['ai_scheduled'],
        createdAt: ts,
      })
      .run();
    return tx.select().from(scheduleAllocations).where(eq(scheduleAllocations.id, id)).get()!;
  });

  broadcastSse('schedule.updated', { allocation: row });
  return row;
}

export function updateScheduleAllocation(
  allocId: string,
  input: {
    startAt?: string;
    endAt?: string;
    weekOffset?: number;
    day?: number;
    startHour?: number;
    durHours?: number;
    title?: string;
    note?: string;
    locked?: boolean;
  }
) {
  const existing = db
    .select()
    .from(scheduleAllocations)
    .where(eq(scheduleAllocations.id, allocId))
    .get();
  if (!existing) throw new Error(`Schedule allocation not found: ${allocId}`);

  let startAt = input.startAt || existing.startAt;
  let endAt = input.endAt || existing.endAt;
  if (input.day !== undefined || input.startHour !== undefined || input.durHours !== undefined) {
    const existingStart = new Date(existing.startAt);
    const existingDur = Math.max(0.5, (Date.parse(existing.endAt) - Date.parse(existing.startAt)) / 3600000);
    const dayIdx =
      input.day !== undefined
        ? input.day
        : existingStart.getDay() === 0
        ? 6
        : existingStart.getDay() - 1;
    const startH =
      input.startHour !== undefined
        ? input.startHour
        : existingStart.getHours() + existingStart.getMinutes() / 60;
    const durH = input.durHours !== undefined ? input.durHours : existingDur;
    startAt = weekDayHourToIso(input.weekOffset ?? 0, dayIdx, startH);
    endAt = new Date(Date.parse(startAt) + Math.round(durH * 3600 * 1000)).toISOString();
  }

  const updated = db.transaction((tx) => {
    tx.update(scheduleAllocations)
      .set({
        startAt,
        endAt,
        title: input.title !== undefined ? input.title.trim() || existing.title : existing.title,
        note: input.note !== undefined ? input.note : existing.note,
        locked: input.locked !== undefined ? input.locked : existing.locked,
      })
      .where(eq(scheduleAllocations.id, allocId))
      .run();

    if (startAt !== existing.startAt) {
      const t = tx.select().from(tasks).where(eq(tasks.id, existing.taskId)).get();
      if (t) {
        tx.update(tasks)
          .set({ rescheduleCount: t.rescheduleCount + 1, updatedAt: nowIso() })
          .where(eq(tasks.id, t.id))
          .run();
      }
    }

    return tx.select().from(scheduleAllocations).where(eq(scheduleAllocations.id, allocId)).get()!;
  });

  broadcastSse('schedule.updated', { allocation: updated });
  return updated;
}

export function deleteScheduleAllocation(allocId: string) {
  const existing = db
    .select()
    .from(scheduleAllocations)
    .where(eq(scheduleAllocations.id, allocId))
    .get();
  if (!existing) throw new Error(`Schedule allocation not found: ${allocId}`);
  db.delete(scheduleAllocations).where(eq(scheduleAllocations.id, allocId)).run();
  broadcastSse('schedule.updated', { deletedId: allocId });
  return { deleted: true, id: allocId };
}

export function resetUnlockedAllocations() {
  const unlocked = db
    .select()
    .from(scheduleAllocations)
    .where(eq(scheduleAllocations.locked, false))
    .all();
  db.delete(scheduleAllocations).where(eq(scheduleAllocations.locked, false)).run();
  broadcastSse('schedule.updated', { resetCount: unlocked.length });
  return { removedCount: unlocked.length };
}

export function autoScheduleBacklog(weekOffset = 0) {
  const mon = getMondayOfWeek(new Date(), weekOffset);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 7);

  const existingAllocs = db.select().from(scheduleAllocations).all();
  const scheduledTaskIds = new Set(existingAllocs.map((a) => a.taskId));
  const candidateTasks = db
    .select()
    .from(tasks)
    .all()
    .filter(
      (t) =>
        !t.deletedAt &&
        t.categoryDir !== '01_idea记录' &&
        (t.status === 'todo' || t.status === 'doing' || t.status === 'blocked') &&
        !scheduledTaskIds.has(t.id)
    )
    .slice(0, 8);

  if (candidateTasks.length === 0) {
    return { scheduledCount: 0, allocations: [] };
  }

  const proposal = proposeDeterministicSchedule({
    taskIds: candidateTasks.map((t) => t.id),
    windowStart: mon.toISOString(),
    windowEnd: sun.toISOString(),
    dailyEnergyBudget: 12,
    dailyFocusMinutes: 240,
  });

  const committed = commitPlanVersion({
    planVersionId: proposal.planVersionId,
    lockAllocations: false,
  });

  return {
    scheduledCount: committed.allocations.length,
    planVersionId: proposal.planVersionId,
    allocations: committed.allocations,
  };
}

/* =========================================================
   5. 01 探索与设计课题空间 (explore_topics <-> ai_sessions)
   ========================================================= */

function buildDefaultTopicPayload(title: string, initialText: string, confirmedMemories: string[]) {
  const cleanTitle = title.trim() || '未命名探索课题';
  const cleanInitial = initialText.trim() || cleanTitle;
  const hitMems = confirmedMemories.slice(0, 2).map((text, idx) => ({
    id: `m-init-${idx + 1}`,
    text,
    status: 'pending',
    source: '来自 06 长期记忆命中',
    isNew: false,
  }));

  return {
    intent: {
      initial: cleanInitial,
      goal: cleanTitle,
      constraints: [
        { id: 'c-init-1', text: '先跑通最小可验证闭环，再扩展外围能力', status: 'pending', source: 'AI 根据习惯建议' },
      ],
      real: '',
      scope: '',
      acceptance: '',
      outOfScope: '',
      memories: hitMems,
      status: 'exploring',
      version: 0,
    },
    research: {
      weights: { effort: 3, ux: 4, risk: 3 },
      sources: [],
      options: [
        {
          key: 'A',
          tag: '轻量试跑',
          title: '最小闭环原型验证',
          weeks: 1,
          desc: `围绕「${cleanTitle}」在 1 周内产出最小可运行原型，低风险验证真实收益。`,
          effort: 30,
          ux: 72,
          risk: 18,
          note: '',
          steps: [
            { title: '明确验收边界与核心场景', desc: '梳理最小闭环输入/输出与验证指标。', time: 'D1–D2' },
            { title: '搭建最小可运行原型并验收', desc: '跑通核心路径并记录真实数据证据。', time: 'D3–D5' },
          ],
          risks: [{ level: 'ok', label: '低风险', title: '周期短、可控性强', desc: '适合先试后扩。', accepted: true }],
          evidences: [{ hue: 'var(--c-explore)', meta: 'AI 初拟方案', title: '确认最终意图后即可立项写入 02 目标规划' }],
        },
        {
          key: 'B',
          tag: '体系推进',
          title: '结构化分阶段落地',
          weeks: 3,
          desc: `围绕「${cleanTitle}」建立完整阶段里程碑、产物沉淀与复盘指标。`,
          effort: 60,
          ux: 90,
          risk: 32,
          note: '',
          steps: [
            { title: '资料调研与架构方案定稿', desc: '沉淀决策档案与可复用模板。', time: 'W1' },
            { title: '核心功能/内容交付与验收', desc: '按里程碑推进并挂载对应专业工坊。', time: 'W2' },
            { title: '发布验收与复盘记忆沉淀', desc: '完成强闭环并提炼长期经验。', time: 'W3' },
          ],
          risks: [{ level: 'warn', label: '中风险', title: '跨周推进需防范围蔓延', desc: '锁定首期交付清单。', accepted: false }],
          evidences: [{ hue: 'var(--c-research)', meta: 'AI 初拟方案', title: '适合长期重点方向，可挂载专业工坊' }],
        },
      ],
    },
  };
}

export function hydrateExploreTopicsFromDb() {
  const existingTopics = db
    .select()
    .from(exploreTopics)
    .orderBy(desc(exploreTopics.updatedAt))
    .all();
  const topicBySession = new Map(existingTopics.map((t) => [t.sessionId, t]));

  // Backfill recent real ai_sessions that have messages so user's real history appears in 01 Explore
  const recentSessions = db
    .select()
    .from(aiSessions)
    .orderBy(desc(aiSessions.updatedAt))
    .limit(12)
    .all();

  const confirmedMems = db
    .select()
    .from(memories)
    .where(eq(memories.confirmationStatus, 'user_confirmed'))
    .all()
    .filter((m) => !m.validUntil)
    .map((m) => m.content);

  for (const s of recentSessions) {
    if (topicBySession.has(s.id)) continue;
    const msgs = db
      .select()
      .from(aiMessages)
      .where(eq(aiMessages.sessionId, s.id))
      .orderBy(asc(aiMessages.createdAt))
      .all();
    if (msgs.length === 0) continue;

    const linkedTask = s.taskId
      ? db.select().from(tasks).where(eq(tasks.id, s.taskId)).get()
      : undefined;
    const firstUser = msgs.find((m) => m.role === 'user')?.content || '';
    const title =
      linkedTask?.title ||
      firstUser.replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 42) ||
      `探索会话 ${s.id.slice(-6)}`;

    const defaults = buildDefaultTopicPayload(title, firstUser || title, confirmedMems);
    const parseJobs = listParseJobs({ sessionId: s.id, limit: 10 }).map(parseJobSummary);
    const jobSources = parseJobs.map((pj) => ({
      id: pj.id,
      icon: '#i-file',
      tag: pj.sourceType === 'url' ? '网页/链接解析' : '附件解析',
      title: pj.sourceLabel || '会话解析资料',
      meta: `${pj.status} · ${formatShortDateTime(pj.updatedAt)}`,
      pinned: true,
      kind: pj.sourceType === 'url' ? 'link' : 'file',
      parseStatus: pj.status === 'completed' ? 'done' : pj.status === 'failed' ? 'failed' : 'parsing',
      summary: (pj as any).summary || '已完成内容解析并关联至本课题会话。',
      bullets: [],
      fileUrl: pj.resultDocumentPath ? `/api/v1/vault/file?relPath=${encodeURIComponent(String(pj.resultDocumentPath))}` : '',
    }));
    if (jobSources.length > 0) {
      defaults.research.sources = jobSources as any;
    }

    const topicId = `tp_${ulid()}`;
    db.insert(exploreTopics)
      .values({
        id: topicId,
        sessionId: s.id,
        title,
        sub: `${formatShortDateTime(s.updatedAt)} · 来自真实会话`,
        status: linkedTask && linkedTask.status !== 'inbox' ? 'designing' : 'exploring',
        clarity: linkedTask ? 68 : 42,
        step: linkedTask ? 1 : 0,
        studioId: linkedTask ? STUDIO_BY_CATEGORY[linkedTask.categoryDir] || null : null,
        goalId: null,
        intentJson: defaults.intent as Record<string, unknown>,
        researchJson: defaults.research as Record<string, unknown>,
        archiveJson: null,
        planStale: false,
        pinned: false,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      })
      .run();
  }

  const allTopics = db
    .select()
    .from(exploreTopics)
    .orderBy(desc(exploreTopics.pinned), desc(exploreTopics.updatedAt))
    .limit(24)
    .all();

  return allTopics.map((tp) => {
    const msgs = db
      .select()
      .from(aiMessages)
      .where(eq(aiMessages.sessionId, tp.sessionId))
      .orderBy(asc(aiMessages.createdAt))
      .all();

    const mappedMsgs = msgs.map((m) => {
      const meta = (m.metaJson && typeof m.metaJson === 'object' ? m.metaJson : {}) as Record<string, unknown>;
      const html =
        typeof meta.html === 'string' && meta.html.trim()
          ? meta.html
          : m.role === 'user'
          ? escapeHtmlBasic(m.content).replace(/\n/g, '<br/>')
          : `<p>${escapeHtmlBasic(m.content).replace(/\n/g, '<br/>')}</p>`;
      return {
        id: m.id,
        role: m.role === 'user' ? 'user' : 'ai',
        html,
        content: m.content,
        createdAt: m.createdAt,
      };
    });

    // Attach latest parseJobs status to any matching material source
    const research = (tp.researchJson && typeof tp.researchJson === 'object'
      ? JSON.parse(JSON.stringify(tp.researchJson))
      : { weights: { effort: 3, ux: 4, risk: 3 }, sources: [], options: [] }) as Record<string, any>;
    const pJobs = listParseJobs({ sessionId: tp.sessionId, limit: 20 }).map(parseJobSummary);
    const jobMap = new Map(pJobs.map((j) => [j.id, j]));
    if (Array.isArray(research.sources)) {
      research.sources = research.sources.map((src: any) => {
        const pj = src.parseJobId ? jobMap.get(src.parseJobId) : jobMap.get(src.id);
        if (!pj) return src;
        return {
          ...src,
          parseStatus: pj.status === 'completed' ? 'done' : pj.status === 'failed' ? 'failed' : 'parsing',
          summary: (pj as any).summary || src.summary,
        };
      });
    }

    return {
      id: tp.id,
      sessionId: tp.sessionId,
      title: tp.title,
      sub: tp.sub || formatShortDateTime(tp.updatedAt),
      status: tp.status,
      clarity: tp.clarity,
      step: tp.step,
      studioId: tp.studioId,
      goalId: tp.goalId,
      planStale: Boolean(tp.planStale),
      pinned: Boolean(tp.pinned),
      intent: tp.intentJson || {},
      research,
      archive: tp.archiveJson || null,
      messages: mappedMsgs,
      updatedAt: tp.updatedAt,
    };
  });
}

export function createExploreTopicRecord(input: { title?: string; initialIdea?: string; taskId?: string }) {
  const session = createSession({ taskId: input.taskId, agentProfile: 'idea_mentor_agent' });
  const title = (input.title || input.initialIdea || '').trim().slice(0, 48) || '未命名探索课题';
  const initial = (input.initialIdea || input.title || '').trim();
  const confirmedMems = db
    .select()
    .from(memories)
    .where(eq(memories.confirmationStatus, 'user_confirmed'))
    .all()
    .filter((m) => !m.validUntil)
    .map((m) => m.content);

  const defaults = buildDefaultTopicPayload(title, initial, confirmedMems);
  const ts = nowIso();
  const id = `tp_${ulid()}`;

  if (initial) {
    appendSessionMessage({
      sessionId: session.id,
      role: 'user',
      content: initial,
      meta: { html: escapeHtmlBasic(initial) },
    });
    const aiHtml = `<p>已创建新课题「<b>${escapeHtmlBasic(title)}</b>」，我会结合你的长期记忆先帮你澄清真实意图，再生成可执行方案。</p><p>你也可以直接上传截图/文档、贴 GitHub 链接，或补充约束条件。</p>`;
    appendSessionMessage({
      sessionId: session.id,
      role: 'assistant',
      content: `已创建新课题「${title}」，我会结合你的长期记忆先帮你澄清真实意图，再生成可执行方案。`,
      meta: { html: aiHtml },
    });
  } else {
    const aiHtml = '<p>告诉我你现在想推进什么想法，或者直接贴链接、上传截图/文件，我们一步步把意图与验收标准聊透。</p>';
    appendSessionMessage({
      sessionId: session.id,
      role: 'assistant',
      content: '告诉我你现在想推进什么想法，或者直接贴链接、上传截图/文件。',
      meta: { html: aiHtml },
    });
  }

  db.insert(exploreTopics)
    .values({
      id,
      sessionId: session.id,
      title,
      sub: `刚刚创建 · 探索中`,
      status: 'exploring',
      clarity: initial ? 32 : 16,
      step: 0,
      studioId: null,
      goalId: null,
      intentJson: defaults.intent as Record<string, unknown>,
      researchJson: defaults.research as Record<string, unknown>,
      archiveJson: null,
      planStale: false,
      pinned: false,
      createdAt: ts,
      updatedAt: ts,
    })
    .run();

  if (input.taskId) {
    const t = db.select().from(tasks).where(eq(tasks.id, input.taskId)).get();
    if (t) {
      db.update(tasks)
        .set({ metaJson: { ...getTaskMeta(t), topicId: id }, updatedAt: ts })
        .where(eq(tasks.id, t.id))
        .run();
    }
  }

  broadcastSse('explore.topic_created', { topicId: id, sessionId: session.id });
  return hydrateExploreTopicsFromDb().find((t) => t.id === id)!;
}

export function updateExploreTopicRecord(
  topicId: string,
  patch: {
    title?: string;
    sub?: string;
    status?: string;
    clarity?: number;
    step?: number;
    studioId?: string | null;
    goalId?: string | null;
    intent?: Record<string, unknown>;
    research?: Record<string, unknown>;
    archive?: Record<string, unknown> | null;
    planStale?: boolean;
    pinned?: boolean;
  }
) {
  const row = db.select().from(exploreTopics).where(eq(exploreTopics.id, topicId)).get();
  if (!row) throw new Error(`Explore topic not found: ${topicId}`);
  const ts = nowIso();

  db.update(exploreTopics)
    .set({
      title: patch.title !== undefined ? patch.title : row.title,
      sub: patch.sub !== undefined ? patch.sub : row.sub,
      status: patch.status !== undefined ? patch.status : row.status,
      clarity: patch.clarity !== undefined ? patch.clarity : row.clarity,
      step: patch.step !== undefined ? patch.step : row.step,
      studioId: patch.studioId !== undefined ? patch.studioId : row.studioId,
      goalId: patch.goalId !== undefined ? patch.goalId : row.goalId,
      intentJson: patch.intent !== undefined ? patch.intent : row.intentJson,
      researchJson: patch.research !== undefined ? patch.research : row.researchJson,
      archiveJson: patch.archive !== undefined ? patch.archive : row.archiveJson,
      planStale: patch.planStale !== undefined ? patch.planStale : row.planStale,
      pinned: patch.pinned !== undefined ? patch.pinned : row.pinned,
      updatedAt: ts,
    })
    .where(eq(exploreTopics.id, topicId))
    .run();

  return hydrateExploreTopicsFromDb().find((t) => t.id === topicId)!;
}

export async function postExploreTopicMessage(
  topicId: string,
  input: {
    role?: 'user' | 'assistant';
    content: string;
    html?: string;
    invokeAi?: boolean;
    topicPatch?: Parameters<typeof updateExploreTopicRecord>[1];
  }
) {
  const row = db.select().from(exploreTopics).where(eq(exploreTopics.id, topicId)).get();
  if (!row) throw new Error(`Explore topic not found: ${topicId}`);

  const role = input.role || 'user';
  let aiReplyMessage: { id: string; role: string; html: string; content: string } | null = null;
  let parseJobs: unknown[] = [];

  if (role === 'user' && input.invokeAi) {
    try {
      const turn = await handleUserChatTurn({
        sessionId: row.sessionId,
        content: input.content,
        forceDeep: false,
      });
      parseJobs = (turn as any).parseJobs || [];
      const assistantMsg = (turn as any).assistantMessage;
      if (assistantMsg) {
        aiReplyMessage = {
          id: assistantMsg.id,
          role: 'ai',
          content: assistantMsg.content,
          html: `<p>${escapeHtmlBasic(assistantMsg.content).replace(/\n/g, '<br/>')}</p>`,
        };
      }
    } catch {
      appendSessionMessage({
        sessionId: row.sessionId,
        role: 'user',
        content: input.content,
        meta: { html: input.html || escapeHtmlBasic(input.content) },
      });
    }
  } else {
    appendSessionMessage({
      sessionId: row.sessionId,
      role: role === 'user' ? 'user' : 'assistant',
      content: input.content,
      meta: { html: input.html || (role === 'user' ? escapeHtmlBasic(input.content) : `<p>${escapeHtmlBasic(input.content)}</p>`) },
    });
  }

  if (input.topicPatch) {
    updateExploreTopicRecord(topicId, input.topicPatch);
  } else {
    db.update(exploreTopics).set({ updatedAt: nowIso() }).where(eq(exploreTopics.id, topicId)).run();
  }

  return {
    topic: hydrateExploreTopicsFromDb().find((t) => t.id === topicId)!,
    aiReplyMessage,
    parseJobs,
  };
}

export function uploadExploreMaterial(
  topicId: string,
  input: {
    fileName?: string;
    mimeType?: string;
    base64Data?: string;
    url?: string;
    textContent?: string;
    kind?: 'image' | 'file' | 'link' | 'note';
    title?: string;
  }
) {
  const row = db.select().from(exploreTopics).where(eq(exploreTopics.id, topicId)).get();
  if (!row) throw new Error(`Explore topic not found: ${topicId}`);

  const kind = input.kind || (input.url ? 'link' : (input.mimeType || '').startsWith('image/') ? 'image' : 'file');
  let vaultRelPath = '';
  let fileUrl = input.url || '';
  let sizeBytes = 0;
  let summary = '';
  let bullets: string[] = [];
  let code = '';
  let parseJobId: string | undefined;

  if (input.base64Data && input.fileName) {
    const uploaded = uploadSessionAttachment({
      sessionId: row.sessionId,
      fileName: input.fileName,
      mimeType: input.mimeType,
      base64Data: input.base64Data,
    });
    vaultRelPath = uploaded.relPath;
    sizeBytes = uploaded.sizeBytes;
    const isText =
      /^text\//i.test(uploaded.mimeType) ||
      /\.(md|txt|json|csv|js|ts|css|html|yml|yaml|py)$/i.test(uploaded.fileName);
    fileUrl = isText
      ? `/api/v1/vault/file?relPath=${encodeURIComponent(vaultRelPath)}`
      : `/api/v1/vault/stream?relPath=${encodeURIComponent(vaultRelPath)}`;

    if (isText) {
      try {
        const rawText = fs.readFileSync(path.resolve(config.vaultRoot, vaultRelPath), 'utf-8');
        const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        summary = lines.slice(0, 3).join(' ').slice(0, 200) || `已保存文本文件「${uploaded.fileName}」`;
        bullets = lines.slice(0, 5).map((l) => l.slice(0, 96));
        code = rawText.slice(0, 900);
      } catch {
        summary = `已保存文件「${uploaded.fileName}」到会话临时空间。`;
      }
    } else {
      summary = `已上传「${uploaded.fileName}」（${Math.round(sizeBytes / 1024)} KB）至会话空间 ${vaultRelPath}。`;
      bullets = [
        `存储路径：${vaultRelPath}`,
        `MIME 类型：${uploaded.mimeType}`,
      ];
    }

    // Trigger real async parse job for rich attachments (non-blocking)
    try {
      const createdJobs = createParseJobsFromRequest({
        sessionId: row.sessionId,
        source: { type: 'attachment', vaultPath: vaultRelPath, fileName: uploaded.fileName, mimeType: uploaded.mimeType } as any,
        instruction: `解析资料 ${uploaded.fileName}`,
      });
      if ((createdJobs as any).job) parseJobId = (createdJobs as any).job.id;
    } catch {
      // keep uploaded file even if async parser is unavailable
    }
  } else if (input.url) {
    summary = `已关联外部链接：${input.url}`;
    bullets = [`原始地址：${input.url}`];
    try {
      const createdJobs = createParseJobsFromRequest({
        sessionId: row.sessionId,
        source: { type: 'url', url: input.url } as any,
        instruction: `抓取并摘要链接 ${input.url}`,
      });
      if ((createdJobs as any).job) parseJobId = (createdJobs as any).job.id;
    } catch {
      // ignore
    }
  } else if (input.textContent) {
    summary = input.textContent.trim().slice(0, 200);
    bullets = input.textContent
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 4);
  }

  const material = {
    id: `mat_${ulid()}`,
    parseJobId,
    icon: kind === 'link' ? '#i-code' : '#i-file',
    tag: kind === 'image' ? '上传截图' : kind === 'link' ? '外部链接' : kind === 'note' ? '课题笔记' : '上传文件',
    title: input.title || input.fileName || input.url || '课题资料',
    meta: `${sizeBytes ? `${Math.max(1, Math.round(sizeBytes / 1024))} KB · ` : ''}${formatShortDateTime(nowIso())}`,
    pinned: true,
    kind,
    fileUrl,
    vaultRelPath,
    fileName: input.fileName || '',
    mime: input.mimeType || '',
    size: sizeBytes,
    parseStatus: 'done',
    summary,
    bullets,
    code,
  };

  const research = (row.researchJson && typeof row.researchJson === 'object'
    ? JSON.parse(JSON.stringify(row.researchJson))
    : { weights: { effort: 3, ux: 4, risk: 3 }, sources: [], options: [] }) as Record<string, any>;
  if (!Array.isArray(research.sources)) research.sources = [];
  research.sources.unshift(material);

  appendSessionMessage({
    sessionId: row.sessionId,
    role: 'user',
    content: `[资料] ${material.title}`,
    meta: {
      html: `<div class="material-msg"><span class="material-msg-ic"><svg class="ic"><use href="${material.icon}"/></svg></span><div><b>${escapeHtmlBasic(material.tag)}</b><small>${escapeHtmlBasic(material.title)} · 已落盘至后端空间</small></div></div>`,
    },
  });

  updateExploreTopicRecord(topicId, { research });
  return { material, topic: hydrateExploreTopicsFromDb().find((t) => t.id === topicId)! };
}

export function adoptExploreTopicPlan(
  topicId: string,
  input: { optionKey: string; studioId?: string | null; rationale?: string }
) {
  const row = db.select().from(exploreTopics).where(eq(exploreTopics.id, topicId)).get();
  if (!row) throw new Error(`Explore topic not found: ${topicId}`);

  const intent = (row.intentJson || {}) as Record<string, any>;
  if (intent.status !== 'confirmed' || !intent.real) {
    throw new Error('INTENT_NOT_CONFIRMED: 请先确认最终意图后再立项');
  }
  if (row.planStale) {
    throw new Error('PLAN_STALE: 最终意图已修订，请先重新生成方案再立项');
  }

  const research = (row.researchJson || {}) as Record<string, any>;
  const options = Array.isArray(research.options) ? research.options : [];
  const opt = options.find((o: any) => o.key === input.optionKey) || options[0];
  if (!opt) throw new Error(`Option not found: ${input.optionKey}`);

  const boundStudio = input.studioId && input.studioId !== 'none' ? input.studioId : null;
  const categoryDir = (boundStudio && CATEGORY_BY_STUDIO[boundStudio]) || '05_开发计划';
  const weeks = Number(opt.weeks) || 2;
  const targetDateObj = new Date(Date.now() + weeks * 7 * 24 * 3600 * 1000);
  const targetDate = targetDateObj.toISOString().slice(0, 10);

  // 1. Create real Goal + Stage + Milestone in SQLite
  const createdGoalDetail = createGoal({
    title: `${row.title} · ${opt.title}`,
    description: opt.desc || String(intent.real || ''),
    priority: 1,
    targetDate,
    stages: [
      {
        title: `执行主线 · ${opt.title}`,
        outcome: String(intent.scope || opt.desc || row.title),
        targetDate,
        milestones: [{ title: `M1 · ${opt.title}验收`, targetDate }],
      },
    ],
  });

  const goalId = createdGoalDetail.goal.id;
  const stageId = createdGoalDetail.stages[0]?.id;
  const milestoneId = createdGoalDetail.stages[0]?.milestones[0]?.id;

  updateGoalFields(goalId, {
    studioId: boundStudio,
    meta: {
      code: `立项自 01 · 方案 ${opt.key}`,
      topicId: row.id,
      studioId: boundStudio,
      hue: boundStudio ? (boundStudio === 'studio-video' ? 'var(--c-research)' : 'var(--c-schedule)') : 'var(--c-explore)',
    },
  });

  // 2. Create real Tasks for each step & link them to the Goal
  const steps = Array.isArray(opt.steps) && opt.steps.length > 0 ? opt.steps : [{ title: opt.title, desc: opt.desc, time: 'W1' }];
  const createdTasks = steps.map((s: any, i: number) => {
    const cType = i === steps.length - 1 ? 'link' : 'file';
    const acText = `验收：${s.desc || s.title}`;
    const t = createCategoryTask({
      categoryDir,
      title: s.title,
      goalNote: acText,
      tags: [row.title.slice(0, 6)],
      customCriteria: [acText],
      priority: i === 0 ? 1 : 2,
      estimatedMinutes: 50,
      dueAt: targetDate,
      closureType: cType,
    });
    db.update(tasks)
      .set({
        ownerPluginId: boundStudio,
        metaJson: {
          goalId,
          msId: milestoneId || null,
          topicId: row.id,
          studioId: boundStudio,
          isToday: i === 0,
          closureType: cType,
          progressPct: 0,
        },
      })
      .where(eq(tasks.id, t.id))
      .run();
    db.update(acceptanceCriteria)
      .set({ kind: cType })
      .where(eq(acceptanceCriteria.taskId, t.id))
      .run();
    linkTaskToGoal({ goalId, taskId: t.id, stageId });
    return t;
  });

  // 3. Archive Topic
  const archive = {
    adoptedKey: opt.key,
    adoptedTitle: opt.title,
    adoptedAt: nowIso().slice(0, 10).replace(/-/g, '.'),
    rationale:
      input.rationale ||
      opt.note ||
      `经多模态资料调研与方案对比，采纳方案 ${opt.key}（预计 ${weeks} 周），已生成 ${createdTasks.length} 项关联任务。`,
    goalId,
    studioId: boundStudio,
  };

  const updatedTopic = updateExploreTopicRecord(row.id, {
    status: 'planned',
    studioId: boundStudio,
    goalId,
    archive,
    sub: `已立项 · ${archive.adoptedAt}`,
  });

  broadcastSse('explore.plan_adopted', { topicId: row.id, goalId, taskCount: createdTasks.length });
  return {
    topic: updatedTopic,
    goalId,
    milestoneId: milestoneId || null,
    createdTaskIds: (createdTasks as any[]).map((t: any) => t.id),
  };
}

/* =========================================================
   6. 专业工坊管道状态 (plugin_records + real tasks/artifacts)
   ========================================================= */

function ensureStudioPipeline(studioId: 'studio-video' | 'studio-dev') {
  const existing = db
    .select()
    .from(pluginRecords)
    .where(and(eq(pluginRecords.pluginId, studioId), eq(pluginRecords.recordType, 'studio_pipeline')))
    .orderBy(desc(pluginRecords.updatedAt))
    .get();

  if (existing && existing.dataJson && Array.isArray((existing.dataJson as any).stages)) {
    return existing.dataJson as Record<string, any>;
  }

  // Build real initial pipeline from actual SQLite tasks, goals & artifacts!
  const catDir = CATEGORY_BY_STUDIO[studioId];
  const catTasks = db
    .select()
    .from(tasks)
    .all()
    .filter((t) => !t.deletedAt && t.categoryDir === catDir)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const allArts = db.select().from(artifacts).orderBy(desc(artifacts.createdAt)).all();
  const taskIdSet = new Set(catTasks.map((t) => t.id));
  const studioArts = allArts.filter((a) => taskIdSet.has(a.taskId)).slice(0, 8);
  const allGoals = listGoals();
  const matchingGoal =
    allGoals.find((g) => (getGoalMeta(g as any).studioId === studioId)) || allGoals[0] || null;

  const mapStep = (t: typeof tasks.$inferSelect) => ({
    id: t.id,
    taskId: t.id,
    text: t.title,
    mins: t.estimatedMinutes || 50,
    done: t.status === 'done',
  });
  const mapArt = (a: typeof artifacts.$inferSelect) => ({
    id: a.id,
    icon: a.artifactType.includes('code') ? '#i-code' : '#i-file',
    title: a.title,
    meta: `${formatShortDateTime(a.createdAt)} · ${a.vaultPath}`,
  });

  const activeTasks = catTasks.filter((t) => t.status !== 'done');
  const doneTasks = catTasks.filter((t) => t.status === 'done');

  const data =
    studioId === 'studio-video'
      ? {
          id: 'studio-video',
          name: '视频工作室',
          hue: 'var(--c-research)',
          goalId: matchingGoal?.id || null,
          topicId: null,
          projectTitle: activeTasks[0]?.title || doneTasks[0]?.title || '视频制作流水线',
          projectSub: `已同步 ${catTasks.length} 条「03_视频制作」真实任务 · 双向联动主控台`,
          activeStageIdx: activeTasks.length > 0 ? 2 : 0,
          stages: [
            {
              id: 'vs-1', no: '01', name: '选题定位', status: doneTasks.length > 0 ? '已完成' : '待开始', done: doneTasks.length > 0,
              steps: doneTasks.slice(0, 2).map(mapStep),
              artifacts: studioArts.slice(0, 2).map(mapArt),
            },
            {
              id: 'vs-2', no: '02', name: '脚本撰写', status: doneTasks.length > 2 ? '已完成' : '进行中', done: doneTasks.length > 2,
              steps: doneTasks.slice(2, 4).map(mapStep),
              artifacts: studioArts.slice(2, 4).map(mapArt),
            },
            {
              id: 'vs-3', no: '03', name: '分镜与动画', status: activeTasks.length > 0 ? '进行中' : '待开始', done: false,
              steps: activeTasks.slice(0, 4).map(mapStep),
              artifacts: studioArts.slice(4, 6).map(mapArt),
            },
            { id: 'vs-4', no: '04', name: '录制与配音', status: '待开始', done: false, steps: activeTasks.slice(4, 6).map(mapStep), artifacts: [] },
            { id: 'vs-5', no: '05', name: '剪辑与封面', status: '待开始', done: false, steps: [], artifacts: [] },
            { id: 'vs-6', no: '06', name: '发布与复盘', status: '待开始', done: false, steps: [], artifacts: [] },
          ],
        }
      : {
          id: 'studio-dev',
          name: '开发工坊',
          hue: 'var(--c-schedule)',
          goalId: matchingGoal?.id || null,
          topicId: null,
          projectTitle: activeTasks[0]?.title || 'WorkPlatform v3 开发流水线',
          projectSub: `已同步 ${catTasks.length} 条「05_开发计划」真实任务 · 双向联动主控台`,
          activeStageIdx: 1,
          stages: [
            {
              id: 'ds-1', no: '01', name: '架构与设计', status: doneTasks.length > 0 ? '已完成' : '待开始', done: doneTasks.length > 0,
              steps: doneTasks.slice(0, 3).map(mapStep),
              artifacts: studioArts.slice(0, 2).map(mapArt),
            },
            {
              id: 'ds-2', no: '02', name: '核心开发与联调', status: activeTasks.length > 0 ? '进行中' : '待开始', done: false,
              steps: activeTasks.slice(0, 4).map(mapStep),
              artifacts: studioArts.slice(2, 4).map(mapArt),
            },
            {
              id: 'ds-3', no: '03', name: '测试与验收闸门', status: activeTasks.length > 4 ? '进行中' : '待开始', done: false,
              steps: activeTasks.slice(4, 7).map(mapStep),
              artifacts: studioArts.slice(4, 6).map(mapArt),
            },
            {
              id: 'ds-4', no: '04', name: '文档与发布', status: '待开始', done: false,
              steps: activeTasks.slice(7, 10).map(mapStep),
              artifacts: [],
            },
          ],
        };

  const ts = nowIso();
  db.insert(pluginRecords)
    .values({
      id: `plr_${ulid()}`,
      pluginId: studioId,
      taskId: null,
      recordType: 'studio_pipeline',
      dataJson: data,
      version: 1,
      createdAt: ts,
      updatedAt: ts,
    })
    .run();

  return data;
}

export function saveStudioPipeline(studioId: string, studioData: Record<string, any>) {
  const existing = db
    .select()
    .from(pluginRecords)
    .where(and(eq(pluginRecords.pluginId, studioId), eq(pluginRecords.recordType, 'studio_pipeline')))
    .orderBy(desc(pluginRecords.updatedAt))
    .get();
  const ts = nowIso();

  // Sync step completion back to any linked real SQLite tasks
  if (Array.isArray(studioData.stages)) {
    for (const st of studioData.stages) {
      if (!Array.isArray(st.steps)) continue;
      for (const step of st.steps) {
        const tid = step.taskId || (typeof step.id === 'string' && step.id.startsWith('tsk_') ? step.id : null);
        if (!tid) continue;
        const t = db.select().from(tasks).where(eq(tasks.id, tid)).get();
        if (!t) continue;
        if (step.done && t.status !== 'done') {
          patchLoopTask(tid, { status: 'done', progressPct: 100 });
        } else if (!step.done && t.status === 'done') {
          patchLoopTask(tid, { status: 'doing', progressPct: 50 });
        }
      }
    }
  }

  if (existing) {
    db.update(pluginRecords)
      .set({ dataJson: studioData, version: existing.version + 1, updatedAt: ts })
      .where(eq(pluginRecords.id, existing.id))
      .run();
  } else {
    db.insert(pluginRecords)
      .values({
        id: `plr_${ulid()}`,
        pluginId: studioId,
        taskId: null,
        recordType: 'studio_pipeline',
        dataJson: studioData,
        version: 1,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();
  }

  broadcastSse('studio.updated', { studioId });
  return studioData;
}

export function pushStudioStepToHub(input: {
  studioId: string;
  stageName: string;
  stepText: string;
  mins?: number;
  goalId?: string | null;
}) {
  const categoryDir = CATEGORY_BY_STUDIO[input.studioId] || '05_开发计划';
  const created = createCategoryTask({
    categoryDir,
    title: input.stepText,
    goalNote: `完成 ${input.studioId === 'studio-video' ? '视频工作室' : '开发工坊'}「${input.stageName}」子步骤并登记产出物`,
    tags: [input.studioId === 'studio-video' ? '视频工作室' : '开发工坊'],
    estimatedMinutes: input.mins || 50,
  });

  db.update(tasks)
    .set({
      ownerPluginId: input.studioId,
      metaJson: { studioId: input.studioId, goalId: input.goalId || null, isToday: true, closureType: 'file' },
    })
    .where(eq(tasks.id, created.id))
    .run();

  if (input.goalId) {
    try {
      linkTaskToGoal({ goalId: input.goalId, taskId: created.id });
    } catch {
      // ignore if goal doesn't exist
    }
  }
  return created;
}

/* =========================================================
   7. 05 复盘评估聚合（周/月/季 + 16 周真实热点图 + 偏差与建议）
   ========================================================= */

function buildReviewDashboard() {
  const allTasks = db.select().from(tasks).all().filter((t) => !t.deletedAt && t.categoryDir !== '01_idea记录');
  const allAllocs = db.select().from(scheduleAllocations).all();
  const allTimeEntries = db.select().from(timeEntries).all();
  const allGoals = listGoals();
  const now = new Date();

  const buildPeriod = (period: 'w' | 'm' | 'q') => {
    const days = period === 'w' ? 7 : period === 'm' ? 30 : 90;
    const startMs = now.getTime() - days * 24 * 3600 * 1000;
    const startIso = new Date(startMs).toISOString();

    const scopedTasks = allTasks.filter((t) => t.updatedAt >= startIso || t.createdAt >= startIso);
    const doneTasks = scopedTasks.filter((t) => t.status === 'done');
    const pctNum = scopedTasks.length > 0 ? Math.round((doneTasks.length / scopedTasks.length) * 100) : 0;

    let bars: Array<{ label: string; plan: number; real: number }> = [];
    if (period === 'w') {
      const mon = getMondayOfWeek(now, 0);
      const labels = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
      bars = labels.map((label, i) => {
        const d = new Date(mon);
        d.setDate(mon.getDate() + i);
        const dayStr = d.toISOString().slice(0, 10);
        const planHrs = allAllocs
          .filter((a) => a.startAt.slice(0, 10) === dayStr)
          .reduce((s, a) => s + Math.max(0.25, (Date.parse(a.endAt) - Date.parse(a.startAt)) / 3600000), 0);
        const teHrs = allTimeEntries
          .filter((te) => te.startedAt.slice(0, 10) === dayStr)
          .reduce((s, te) => s + te.durationSecs / 3600, 0);
        const doneHrs =
          teHrs > 0
            ? teHrs
            : doneTasks
                .filter((t) => (t.completedAt || t.updatedAt).slice(0, 10) === dayStr)
                .reduce((s, t) => s + (t.actualMinutes || t.estimatedMinutes || 45) / 60, 0);
        return {
          label,
          plan: Number(Math.max(planHrs, 0).toFixed(1)),
          real: Number(Math.max(doneHrs, 0).toFixed(1)),
        };
      });
    } else if (period === 'm') {
      bars = [0, 1, 2, 3].map((wk) => {
        const end = new Date(now.getTime() - (3 - wk) * 7 * 24 * 3600 * 1000);
        const start = new Date(end.getTime() - 7 * 24 * 3600 * 1000);
        const sIso = start.toISOString();
        const eIso = end.toISOString();
        const plan = allAllocs
          .filter((a) => a.startAt >= sIso && a.startAt < eIso)
          .reduce((s, a) => s + Math.max(0.25, (Date.parse(a.endAt) - Date.parse(a.startAt)) / 3600000), 0);
        const teHrs = allTimeEntries
          .filter((te) => te.startedAt >= sIso && te.startedAt < eIso)
          .reduce((s, te) => s + te.durationSecs / 3600, 0);
        const doneHrs =
          teHrs > 0
            ? teHrs
            : doneTasks
                .filter((t) => (t.completedAt || t.updatedAt) >= sIso && (t.completedAt || t.updatedAt) < eIso)
                .reduce((s, t) => s + (t.actualMinutes || t.estimatedMinutes || 45) / 60, 0);
        return {
          label: `第 ${wk + 1} 周`,
          plan: Number(plan.toFixed(1)),
          real: Number(doneHrs.toFixed(1)),
        };
      });
    } else {
      bars = [2, 1, 0].map((mAgo) => {
        const d = new Date(now.getFullYear(), now.getMonth() - mAgo, 1);
        const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const plan = allAllocs
          .filter((a) => a.startAt.startsWith(ym))
          .reduce((s, a) => s + Math.max(0.25, (Date.parse(a.endAt) - Date.parse(a.startAt)) / 3600000), 0);
        const teHrs = allTimeEntries
          .filter((te) => te.startedAt.startsWith(ym))
          .reduce((s, te) => s + te.durationSecs / 3600, 0);
        const doneHrs =
          teHrs > 0
            ? teHrs
            : doneTasks
                .filter((t) => (t.completedAt || t.updatedAt).startsWith(ym))
                .reduce((s, t) => s + (t.actualMinutes || t.estimatedMinutes || 45) / 60, 0);
        return {
          label: `${d.getMonth() + 1} 月`,
          plan: Number(plan.toFixed(1)),
          real: Number(doneHrs.toFixed(1)),
        };
      });
    }

    const goalRows = allGoals.slice(0, 4).map((g, idx) => {
      const hues = ['var(--c-execute)', 'var(--c-research)', 'var(--c-plan)', 'var(--c-schedule)'];
      let exp = 50;
      if (g.startDate && g.targetDate) {
        const sMs = Date.parse(g.startDate);
        const eMs = Date.parse(g.targetDate);
        if (!Number.isNaN(sMs) && !Number.isNaN(eMs) && eMs > sMs) {
          exp = Math.max(10, Math.min(100, Math.round(((now.getTime() - sMs) / (eMs - sMs)) * 100)));
        }
      }
      return {
        id: g.id,
        name: g.title.slice(0, 22),
        real: g.progressPct,
        exp,
        hue: (getGoalMeta(g as any).hue as string) || hues[idx % hues.length],
      };
    });

    const mon = getMondayOfWeek(now, 0);
    const sun = new Date(mon);
    sun.setDate(mon.getDate() + 6);
    const eyebrow =
      period === 'w'
        ? `周复盘 · ${formatShortDate(mon.toISOString())} – ${formatShortDate(sun.toISOString())}`
        : period === 'm'
        ? `月复盘 · ${now.getFullYear()} 年 ${now.getMonth() + 1} 月`
        : `季复盘 · ${now.getFullYear()} Q${Math.floor(now.getMonth() / 3) + 1}`;

    return {
      pct: `${pctNum}%`,
      eyebrow,
      bars,
      goals: goalRows,
    };
  };

  // Real 16-week (112 days) heatmap from time_entries + tasks.completedAt
  const totalDays = 112;
  const endDay = startOfLocalDay(now);
  const dailySecs = new Map<string, number>();
  const dailyDone = new Map<string, number>();

  for (const te of allTimeEntries) {
    const key = startOfLocalDay(new Date(te.startedAt)).toISOString().slice(0, 10);
    dailySecs.set(key, (dailySecs.get(key) || 0) + te.durationSecs);
  }
  for (const t of allTasks) {
    if (t.status === 'done') {
      const ref = t.completedAt || t.updatedAt;
      const key = startOfLocalDay(new Date(ref)).toISOString().slice(0, 10);
      dailyDone.set(key, (dailyDone.get(key) || 0) + 1);
      if (!dailySecs.has(key)) {
        dailySecs.set(key, ((t.actualMinutes || t.estimatedMinutes || 30) * 60));
      }
    }
  }

  const heatmapDays: Array<{ date: string; label: string; hrs: number; tasksDone: number; lv: number }> = [];
  let totalHours = 0;
  for (let i = totalDays - 1; i >= 0; i--) {
    const d = new Date(endDay);
    d.setDate(endDay.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const hrs = Number(((dailySecs.get(key) || 0) / 3600).toFixed(1));
    const tasksDone = dailyDone.get(key) || 0;
    totalHours += hrs;
    const lv = hrs === 0 && tasksDone === 0 ? 0 : hrs < 1 ? 1 : hrs < 2.2 ? 2 : hrs < 3.6 ? 3 : 4;
    heatmapDays.push({
      date: key,
      label: `${d.getMonth() + 1} 月 ${d.getDate()} 日`,
      hrs,
      tasksDone,
      lv,
    });
  }

  let streak = 0;
  for (let i = heatmapDays.length - 1; i >= 0; i--) {
    if (heatmapDays[i].lv > 0) streak++;
    else break;
  }

  const adoptedRecs = db
    .select()
    .from(pluginRecords)
    .where(and(eq(pluginRecords.pluginId, 'loop-hub'), eq(pluginRecords.recordType, 'adopted_suggestion')))
    .all();
  const adoptedIds = adoptedRecs.map((r) => String((r.dataJson as any)?.sugId || ''));

  const blockedCount = allTasks.filter((t) => t.status === 'blocked').length;
  const rescheduled = allTasks.filter((t) => t.rescheduleCount > 0);
  const doneCount = allTasks.filter((t) => t.status === 'done').length;

  const deviations = [
    {
      cls: rescheduled.length > 0 ? 'bad' : 'good',
      num: rescheduled.length > 0 ? `${rescheduled.length} 项` : '0 改期',
      tag: '排期稳定度',
      text:
        rescheduled.length > 0
          ? `发现 ${rescheduled.length} 项任务发生改期（最高 ${Math.max(...rescheduled.map((t) => t.rescheduleCount))} 次），建议检查冲突时段与预估时长。`
          : '近期已排期任务保持 0 改期，时间块节奏稳定。',
      evidence: `证据：来自 SQLite tasks.reschedule_count 实时统计`,
    },
    {
      cls: blockedCount > 0 ? 'warn' : 'good',
      num: blockedCount > 0 ? `${blockedCount} 阻塞` : '畅通',
      tag: '执行推进',
      text:
        blockedCount > 0
          ? `当前有 ${blockedCount} 项阻塞任务，建议先补齐跟进证据或切换并行任务避免停滞。`
          : '当前无阻塞任务，推进节奏流畅。',
      evidence: `证据：执行跟踪任务状态实测（总任务 ${allTasks.length} 项）`,
    },
    {
      cls: 'good',
      num: `${doneCount} 闭环`,
      tag: '强闭环交付',
      text: `累计完成 ${doneCount} 项强闭环任务，已通过验收证据归档与时间事实追踪。`,
      evidence: `证据：SQLite acceptance_evidence 与 time_entries 事实表`,
    },
  ];

  const suggestions = [
    {
      id: 'sug-autoschedule',
      idx: '01',
      title: '为待排期任务执行一次无冲突自动排期',
      impact: '影响：03 唯一日历 · 写入新排期版本',
      actionType: 'autoschedule',
    },
    {
      id: 'sug-confirm-mem',
      idx: '02',
      title: '审阅并确认待确认候选记忆，提升 AI 上下文命中率',
      impact: '影响：06 记忆沉淀 · 同步 FTS5 索引',
      actionType: 'go-memory',
    },
    {
      id: 'sug-fix-ac',
      idx: '03',
      title: '为当前活跃目标补全缺失的验收闭环标准',
      impact: '影响：02 目标规划 · 补齐 acceptance_criteria',
      actionType: 'fix-criteria',
    },
  ];

  return {
    periods: {
      w: buildPeriod('w'),
      m: buildPeriod('m'),
      q: buildPeriod('q'),
    },
    heatmap: {
      days: heatmapDays,
      streak,
      totalHours: Number(totalHours.toFixed(1)),
    },
    deviations,
    suggestions,
    adoptedIds,
  };
}

export function adoptReviewSuggestion(sugId: string) {
  const ts = nowIso();
  db.insert(pluginRecords)
    .values({
      id: `plr_${ulid()}`,
      pluginId: 'loop-hub',
      taskId: null,
      recordType: 'adopted_suggestion',
      dataJson: { sugId, adoptedAt: ts },
      version: 1,
      createdAt: ts,
      updatedAt: ts,
    })
    .run();

  if (sugId === 'sug-autoschedule') {
    autoScheduleBacklog(0);
  } else if (sugId === 'sug-fix-ac') {
    const firstGoal = listGoals()[0];
    if (firstGoal) fixGoalMissingCriteria(firstGoal.id);
  }

  return { ok: true, sugId };
}

/* =========================================================
   8. 副驾驶对话与提案执行 (proposals)
   ========================================================= */

export function handleLoopCopilotChat(input: { text: string; route?: string; space?: string }) {
  const text = input.text.trim();
  const ts = nowIso();
  let reply = '';
  let createdProp: any = null;

  if (text.includes('周期') || text.includes('Cron') || text.includes('周一')) {
    const cron = text.includes('一二三') ? '0 21 * * 1,2,3' : '0 21 * * 1-5';
    const p = createProposal({
      operation: 'task.create',
      targetType: 'task',
      payload: {
        categoryDir: '06_个人成长',
        title: '晚间 30 分钟复盘与记忆整理',
        estimatedMinutes: 30,
        taskType: 'recurring',
        recurrenceRule: cron,
      },
      rationale: `根据指令「${text}」生成周期任务提议（Cron: ${cron}），批准后写入任务库。`,
      riskLevel: 'R2',
    });
    createdProp = p;
    reply = `已生成真实后端提案（<code>${p.proposal.id}</code>），周期规则 <code>${cron}</code>，请点击上方「批准执行」落盘至 SQLite。`;
  } else if (text.includes('排期') || text.includes('日历')) {
    const p = createProposal({
      operation: 'task.update_fields',
      targetType: 'schedule',
      payload: { action: 'run-autoschedule' },
      rationale: '一键执行跨空间无冲突确定性排期，将待排任务落位至本周日历空闲窗口。',
      riskLevel: 'R1',
    });
    createdProp = p;
    reply = `已提交排期提案（<code>${p.proposal.id}</code>），批准后将直接调用后端确定性排期引擎并落盘。`;
  } else if (text.includes('阻塞') || text.includes('状态') || text.includes('总结')) {
    const alerts = evaluateSentinelAlerts();
    const pendingMems = db
      .select()
      .from(memories)
      .where(eq(memories.confirmationStatus, 'inferred'))
      .all()
      .filter((m) => !m.validUntil).length;
    reply = `实时数据库体检：当前哨兵预警 <b>${alerts.length}</b> 条，待确认候选记忆 <b>${pendingMems}</b> 条。你可以让我发起周期任务提案或执行无冲突排期。`;
  } else {
    reply = `已结合当前上下文（${input.route || 'home'}）读取 SQLite 实时状态。你可以让我「建周期任务（Cron）」、「一键无冲突排期」或「检查当前阻塞预警」。`;
  }

  return { reply, proposal: createdProp, timestamp: ts };
}

export function decideLoopProposal(proposalId: string, action: 'approve' | 'reject', note?: string) {
  const prop = db.select().from(proposals).where(eq(proposals.id, proposalId)).get();
  if (!prop) throw new Error(`Proposal not found: ${proposalId}`);

  if (action === 'reject') {
    return rejectProposal(proposalId, note || '用户在副驾驶忽略');
  }

  const payload = (prop.payloadJson || {}) as Record<string, any>;
  if (payload.action === 'run-autoschedule') {
    const sched = autoScheduleBacklog(0);
    db.update(proposals)
      .set({ status: 'executed', decidedAt: nowIso(), executedAt: nowIso(), updatedAt: nowIso() })
      .where(eq(proposals.id, proposalId))
      .run();
    broadcastSse('proposal.executed', { proposalId, sched });
    return { proposal: { ...prop, status: 'executed' }, result: sched };
  }

  return approveProposal(proposalId, note || '用户在 Loop 副驾驶批准执行');
}

/* =========================================================
   9. 全量 Bootstrap 聚合视图 (GET /api/v1/loop/bootstrap)
   ========================================================= */

export function getLoopBootstrap(weekOffset = 0) {
  const now = new Date();
  const mon = getMondayOfWeek(now, weekOffset);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 7);
  const todayStr = startOfLocalDay(now).toISOString().slice(0, 10);

  // 1. Load core SQLite tables
  const allTasksRaw = db
    .select()
    .from(tasks)
    .orderBy(desc(tasks.updatedAt))
    .all()
    .filter((t) => !t.deletedAt);

  const allCriteria = db.select().from(acceptanceCriteria).all();
  const allEvidence = db
    .select()
    .from(acceptanceEvidence)
    .orderBy(desc(acceptanceEvidence.createdAt))
    .all();
  const allGoalTasks = db.select().from(goalTasks).all();
  const allGoalsRaw = db
    .select()
    .from(goals)
    .orderBy(asc(goals.priority), desc(goals.updatedAt))
    .all();
  const allStages = db.select().from(goalStages).orderBy(asc(goalStages.sortOrder)).all();
  const allMilestones = db.select().from(milestones).all();
  const allAllocs = db
    .select()
    .from(scheduleAllocations)
    .orderBy(asc(scheduleAllocations.startAt))
    .all();
  const allSessions = db.select().from(aiSessions).all();
  const allTopics = hydrateExploreTopicsFromDb();
  const allTimeEntries = listTimeEntries(150);

  // Lookup maps
  const criteriaByTask = new Map<string, Array<typeof acceptanceCriteria.$inferSelect>>();
  for (const c of allCriteria) {
    const arr = criteriaByTask.get(c.taskId) || [];
    arr.push(c);
    criteriaByTask.set(c.taskId, arr);
  }
  const evidenceByCriteria = new Map<string, Array<typeof acceptanceEvidence.$inferSelect>>();
  for (const ev of allEvidence) {
    const arr = evidenceByCriteria.get(ev.criteriaId) || [];
    arr.push(ev);
    evidenceByCriteria.set(ev.criteriaId, arr);
  }
  const goalMap = new Map(allGoalsRaw.map((g) => [g.id, g]));
  const goalLinkByTask = new Map<string, typeof goalTasks.$inferSelect>();
  for (const gt of allGoalTasks) {
    if (!goalLinkByTask.has(gt.taskId) || gt.isPrimary) goalLinkByTask.set(gt.taskId, gt);
  }
  const topicBySessionId = new Map(allTopics.map((tp) => [tp.sessionId, tp]));
  const topicByTaskId = new Map<string, string>();
  const topicByGoalId = new Map<string, string>();
  for (const s of allSessions) {
    const tp = topicBySessionId.get(s.id);
    if (tp && s.taskId) topicByTaskId.set(s.taskId, tp.id);
  }
  for (const tp of allTopics) {
    if (tp.goalId) topicByGoalId.set(tp.goalId, tp.id);
  }

  const spentSecsByTask = new Map<string, number>();
  for (const te of allTimeEntries) {
    if (te.taskId) spentSecsByTask.set(te.taskId, (spentSecsByTask.get(te.taskId) || 0) + te.durSecs);
  }
  const todayAllocTaskIds = new Set(
    allAllocs
      .filter((a) => startOfLocalDay(new Date(a.startAt)).toISOString().slice(0, 10) === todayStr)
      .map((a) => a.taskId)
  );

  // 2. Flashes (01_idea记录 inbox tasks)
  const flashTasks = allTasksRaw.filter(
    (t) => t.categoryDir === '01_idea记录' && t.status === 'inbox'
  );
  const flashHues = ['var(--c-explore)', 'var(--c-research)', 'var(--c-memory)', 'var(--c-review)', 'var(--c-plan)'];
  const flashes = flashTasks.slice(0, 16).map((t, idx) => ({
    id: t.id,
    text: t.title,
    tags: Array.isArray(t.tagsJson) && t.tagsJson.length ? t.tagsJson : ['闪念'],
    hue: flashHues[idx % flashHues.length],
    time: formatShortDateTime(t.createdAt),
  }));

  // 3. Execution Tasks (non-inbox tasks)
  const execTasksRaw = allTasksRaw.filter(
    (t) => !(t.categoryDir === '01_idea记录' && (t.status === 'inbox' || t.status === 'canceled'))
  );
  const totalDoneTasksInDb = execTasksRaw.filter((t) => t.status === 'done').length;

  // Keep active tasks first + up to 24 recent done tasks for crisp UI rendering
  const activeExec = execTasksRaw.filter((t) => t.status !== 'done' && t.status !== 'canceled');
  const recentDoneExec = execTasksRaw.filter((t) => t.status === 'done').slice(0, 20);
  const selectedExec = [...activeExec.slice(0, 50), ...recentDoneExec];
  const doneBaseCount = Math.max(0, totalDoneTasksInDb - recentDoneExec.length);

  let todayCountAssigned = 0;
  let aiRankSeq = 1;
  const mappedTasks = selectedExec.map((t) => {
    const meta = getTaskMeta(t);
    const gl = goalLinkByTask.get(t.id);
    const gId = gl?.goalId || (meta.goalId as string | null) || null;
    const gRow = gId ? goalMap.get(gId) : undefined;
    const gMeta = gRow ? getGoalMeta(gRow) : {};
    const critList = criteriaByTask.get(t.id) || [];
    const evList = critList.flatMap((c) => evidenceByCriteria.get(c.id) || []);

    const closureType = mapClosureType(
      (meta.closureType as string | undefined) || critList[0]?.kind
    );
    const latestEv = evList[0];
    const closureProof =
      (meta.closureProof as any) ||
      (t.status === 'done' && (latestEv || t.closureSummary)
        ? {
            type: closureType,
            value: latestEv?.evidenceRef || t.closureSummary || '已完成闭环',
            note: latestEv?.summary || '',
            time: formatShortDateTime(t.completedAt || latestEv?.createdAt),
          }
        : null);

    const studioId =
      (meta.studioId as string | null | undefined) ??
      (t.ownerPluginId === 'video-studio' || t.ownerPluginId === 'studio-video'
        ? 'studio-video'
        : t.ownerPluginId === 'dev-studio' || t.ownerPluginId === 'studio-dev'
        ? 'studio-dev'
        : STUDIO_BY_CATEGORY[t.categoryDir] || null);

    const dueIsToday = Boolean(t.dueAt && t.dueAt.slice(0, 10) === todayStr);
    let isToday =
      meta.isToday !== undefined
        ? Boolean(meta.isToday)
        : todayAllocTaskIds.has(t.id) || dueIsToday || (t.status === 'doing' && todayCountAssigned < 6) || t.status === 'blocked';
    if (t.status !== 'done' && !isToday && todayCountAssigned < 5 && activeExec.indexOf(t) < 5) {
      isToday = true;
    }
    if (isToday) todayCountAssigned++;

    const spentSecs = spentSecsByTask.get(t.id) ?? (t.actualMinutes ? t.actualMinutes * 60 : 0);
    const mappedEvidence = [
      ...evList.map((ev) => ({
        text: ev.summary || ev.evidenceRef || '验收证据已登记',
        time: formatShortDateTime(ev.createdAt),
      })),
      ...(Array.isArray(t.conclusionsJson)
        ? t.conclusionsJson.map((c) => ({ text: c, time: formatShortDateTime(t.updatedAt) }))
        : []),
    ];

    const topicId =
      (meta.topicId as string | null) ||
      topicByTaskId.get(t.id) ||
      (gId ? topicByGoalId.get(gId) || (gMeta.topicId as string | null) : null) ||
      null;

    return {
      id: t.id,
      displayCode: t.displayCode,
      categoryDir: t.categoryDir,
      version: t.version,
      title: t.title,
      goal: gRow ? gRow.title.slice(0, 26) : CATEGORY_MAP[t.categoryDir]?.label || '临时任务',
      goalId: gId,
      msId: (meta.msId as string | null) || gl?.stageId || null,
      topicId,
      studioId,
      isToday,
      aiRank: isToday && t.status !== 'done' ? aiRankSeq++ : null,
      spentSecs,
      closureType,
      closureProof,
      status: t.status === 'inbox' ? 'todo' : t.status,
      prio: t.priority <= 1 ? 'high' : t.priority === 2 ? 'mid' : 'low',
      dur: `${t.estimatedMinutes || 50}m`,
      progress: parseProgressPct(t.status, t.progress, meta),
      hue: (meta.hue as string) || CATEGORY_HUE[t.categoryDir] || 'var(--c-execute)',
      tags: Array.isArray(t.tagsJson) ? t.tagsJson : [],
      due: formatShortDate(t.dueAt) || formatShortDate(t.updatedAt),
      repeat: t.recurrenceRule ? (t.recurrenceRule.length > 14 ? '周期' : t.recurrenceRule) : '',
      cron: (meta.cron as string) || (t.taskType === 'recurring' ? t.recurrenceRule || '' : ''),
      ac: critList[0]?.title || t.goalNote || '完成任务并提交闭环证据',
      blocker: (meta.blocker as any) || null,
      evidence: mappedEvidence,
    };
  });

  const mappedTaskById = new Map(mappedTasks.map((t) => [t.id, t]));

  // 4. Goals (with stages, milestones, actions linked to real tasks)
  const goalHues = ['var(--c-plan)', 'var(--c-execute)', 'var(--c-research)', 'var(--c-explore)', 'var(--c-memory)'];
  const mappedGoals = allGoalsRaw.map((g, gIdx) => {
    const gMeta = getGoalMeta(g);
    const stages = allStages.filter((s) => s.goalId === g.id);
    const links = allGoalTasks.filter((l) => l.goalId === g.id);
    const hue = (gMeta.hue as string) || goalHues[gIdx % goalHues.length];

    const buildActionFromTask = (tid: string) => {
      const mt = mappedTaskById.get(tid);
      if (mt) {
        const critList = criteriaByTask.get(tid) || [];
        return {
          id: `act-${tid}`,
          taskId: tid,
          text: mt.title,
          ac: mt.ac,
          missingAc: !mt.ac || mt.ac.includes('待补充'),
          closureType: mt.closureType,
          closureProof: mt.closureProof,
          done: mt.status === 'done',
          criteriaId: critList[0]?.id || null,
        };
      }
      const raw = allTasksRaw.find((x) => x.id === tid);
      if (!raw) return null;
      return {
        id: `act-${tid}`,
        taskId: tid,
        text: raw.title,
        ac: raw.goalNote || '完成任务验收',
        missingAc: !raw.goalNote,
        closureType: 'check' as const,
        closureProof: null,
        done: raw.status === 'done',
      };
    };

    const effectiveStages =
      stages.length > 0
        ? stages
        : [
            {
              id: `vstage-${g.id}`,
              goalId: g.id,
              title: '核心推进阶段',
              outcome: g.description || g.title,
              sortOrder: 1,
              targetDate: g.targetDate,
              createdAt: g.createdAt,
            },
          ];

    const phaseWidth = Math.max(18, Math.floor(100 / effectiveStages.length));
    const phases = effectiveStages.map((st, sIdx) => {
      const stMilestones = allMilestones.filter((m) => m.stageId === st.id);
      const stLinks = links.filter((l) => l.stageId === st.id || (sIdx === 0 && !l.stageId));
      const actions = stLinks.map((l) => buildActionFromTask(l.taskId)).filter(Boolean) as any[];
      const allDone = actions.length > 0 && actions.every((a) => a.done);

      const msList =
        stMilestones.length > 0
          ? stMilestones.map((m, mIdx) => ({
              id: m.id,
              title: m.title,
              status: m.status === 'achieved' ? '已验收' : m.status === 'missed' ? '已延期' : '进行中',
              statusCls: m.status === 'achieved' ? 'ok' : m.status === 'missed' ? 'warn' : '',
              due: formatShortDate(m.targetDate) || formatShortDate(g.targetDate) || '进行中',
              actions: mIdx === 0 ? actions : [],
            }))
          : [
              {
                id: `vms-${st.id}`,
                title: `M${sIdx + 1} · ${st.title}`,
                status: allDone ? '已验收' : '进行中',
                statusCls: allDone ? 'ok' : '',
                due: formatShortDate(st.targetDate) || formatShortDate(g.targetDate) || '长期',
                actions,
              },
            ];

      return {
        id: st.id,
        idx: `P${sIdx + 1}`,
        title: st.title,
        range: `${formatShortDate(g.startDate || g.createdAt)} – ${formatShortDate(st.targetDate || g.targetDate) || '持续'}`,
        state: allDone ? '已完成' : sIdx === 0 ? '进行中' : '未开始',
        left: Math.min(82, sIdx * phaseWidth),
        width: Math.min(100 - Math.min(82, sIdx * phaseWidth), phaseWidth),
        current: !allDone && sIdx === 0,
        milestones: msList,
      };
    });

    const allActions = phases.flatMap((p) => p.milestones.flatMap((m) => m.actions));
    const doneActions = allActions.filter((a) => a.done).length;
    const isBehind = Boolean(g.targetDate && g.targetDate < todayStr && doneActions < allActions.length);

    return {
      id: g.id,
      code: (gMeta.code as string) || `目标 · ${g.id.slice(-6).toUpperCase()}`,
      topicId: (gMeta.topicId as string | null) || topicByGoalId.get(g.id) || null,
      title: g.title,
      desc: g.description || '已接入真实 SQLite 目标与阶段里程碑数据。',
      hue,
      deadline: formatShortDate(g.targetDate) || '长期',
      targetDate: g.targetDate || '',
      statusText: g.status === 'completed' ? '已完成' : isBehind ? '已逾期' : '正常',
      statusCls: g.status === 'completed' || !isBehind ? 'ok' : 'warn',
      studioId: (gMeta.studioId as string | null) || null,
      baseDone: 0,
      totalActions: Math.max(allActions.length, 1),
      phases,
    };
  });

  // 5. Schedule Calendar Events & Backlog (anchored to real week)
  const monMs = mon.getTime();
  const sunMs = sun.getTime();
  const calEvents = allAllocs
    .filter((a) => {
      const sMs = Date.parse(a.startAt);
      return !Number.isNaN(sMs) && sMs >= monMs && sMs < sunMs;
    })
    .map((a) => {
      const sDate = new Date(a.startAt);
      const eDate = new Date(a.endAt);
      const dayIdx = sDate.getDay() === 0 ? 6 : sDate.getDay() - 1;
      const startH = Math.max(9, Math.min(22.5, sDate.getHours() + sDate.getMinutes() / 60));
      const durH = Math.max(0.5, (eDate.getTime() - sDate.getTime()) / 3600000);
      const mt = mappedTaskById.get(a.taskId);
      const rawT = allTasksRaw.find((x) => x.id === a.taskId);
      return {
        id: a.id,
        taskId: a.taskId,
        day: dayIdx,
        start: Number(startH.toFixed(2)),
        dur: Number(durH.toFixed(2)),
        title: a.title || mt?.title || rawT?.title || '已排期任务',
        sub: a.note || `${mt?.goal || CATEGORY_MAP[rawT?.categoryDir || '']?.label || '日程'} · ${Math.round(durH * 60)}m`,
        hue: mt?.hue || CATEGORY_HUE[rawT?.categoryDir || ''] || 'var(--c-schedule)',
        fixed: Boolean(a.locked),
        ai: !a.locked,
        startAt: a.startAt,
        endAt: a.endAt,
      };
    });

  // Compute real unscheduled backlog with conflict-free suggested slots
  const scheduledIdsThisWeek = new Set(calEvents.map((e) => e.taskId));
  const todayDayIdx = now.getDay() === 0 ? 6 : now.getDay() - 1;
  const candidateHours = [10, 14, 16, 20, 21, 22];
  const dayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const virtualBusy = calEvents.map((e) => ({ day: e.day, start: e.start, end: e.start + e.dur }));

  const findFreeSlot = (durHours: number) => {
    for (let offset = 0; offset < 7; offset++) {
      const d = (todayDayIdx + offset) % 7;
      for (const h of candidateHours) {
        if (h + durHours > 23) continue;
        const hit = virtualBusy.some((b) => b.day === d && h < b.end && h + durHours > b.start);
        if (!hit) {
          virtualBusy.push({ day: d, start: h, end: h + durHours });
          return {
            day: d,
            start: h,
            dur: durHours,
            reason: `${offset === 0 ? '今天' : dayNames[d]} ${String(Math.floor(h)).padStart(2, '0')}:00 空闲窗口`,
          };
        }
      }
    }
    return { day: todayDayIdx, start: 21, dur: durHours, reason: '本周晚间窗口' };
  };

  const backlog = mappedTasks
    .filter((t) => t.status !== 'done' && !scheduledIdsThisWeek.has(t.id))
    .slice(0, 10)
    .map((t) => {
      const mins = parseInt(t.dur, 10) || 50;
      const durH = Math.max(0.5, Number((mins / 60).toFixed(2)));
      return {
        id: `bl-${t.id}`,
        taskId: t.id,
        title: t.title,
        mins,
        meta: `${mins} 分钟 · ${t.goal}${t.prio === 'high' ? ' · 高优先' : ''}`,
        hue: t.hue,
        suggest: findFreeSlot(durH),
      };
    });

  // 6. Memories (confirmed + pending inbox)
  const allMemoriesRaw = db
    .select()
    .from(memories)
    .orderBy(desc(memories.updatedAt))
    .all()
    .filter((m) => !m.validUntil);

  const mapMemory = (m: typeof memories.$inferSelect) => ({
    id: m.id,
    kind: mapMemoryKindFromBackend(m.type),
    text: m.content,
    source: m.sourceType === 'user_explicit' ? '用户手动确认' : `${m.scope} · ${m.sourceType}`,
    date: m.createdAt.slice(0, 10),
    ts: formatFullTs(m.updatedAt || m.createdAt),
    conf: Math.round((m.confidence ?? 0.85) * 100),
    confirmationStatus: m.confirmationStatus,
  });

  const confirmedMemories = allMemoriesRaw
    .filter((m) => m.confirmationStatus === 'user_confirmed')
    .map(mapMemory);
  const inboxMemories = allMemoriesRaw
    .filter((m) => m.confirmationStatus === 'inferred')
    .slice(0, 12)
    .map(mapMemory);

  // 7. Proposals (pending + recent executed)
  const allProposalsRaw = db
    .select()
    .from(proposals)
    .orderBy(desc(proposals.createdAt))
    .limit(20)
    .all();

  const mappedProposals = allProposalsRaw
    .filter((p) => p.status === 'pending_approval' || p.status === 'executed')
    .slice(0, 10)
    .map((p) => ({
      id: p.id,
      module: p.targetType === 'schedule' ? '时间安排' : p.targetType === 'goal' ? '目标规划' : '执行跟踪',
      hue:
        p.targetType === 'schedule'
          ? 'var(--c-schedule)'
          : p.targetType === 'goal'
          ? 'var(--c-plan)'
          : 'var(--c-execute)',
      title: `${p.operation} · ${(p.payloadJson as any)?.title || p.targetType}`,
      desc: p.rationale,
      status: p.status === 'pending_approval' ? 'pending' : 'approved',
      execType: 'backend-proposal',
    }));

  // 8. Studios
  const studios = {
    'studio-video': ensureStudioPipeline('studio-video'),
    'studio-dev': ensureStudioPipeline('studio-dev'),
  };

  // 9. Review Dashboard
  const review = buildReviewDashboard();

  // 10. Real Today Timeline (from today's calEvents + timeEntries + next unscheduled task)
  const todayEvents = calEvents.filter((e) => e.day === todayDayIdx).sort((a, b) => a.start - b.start);
  const nowHour = now.getHours() + now.getMinutes() / 60;
  const fmtHour = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
  let homeTimeline = todayEvents.map((e) => ({
    id: e.id,
    taskId: e.taskId,
    time: fmtHour(e.start),
    start: e.start,
    title: e.title,
    sub: e.sub,
    hue: e.hue,
    done: e.start + e.dur <= nowHour,
    next: e.start <= nowHour + 1.5 && e.start + e.dur > nowHour,
  }));
  // 今天没有显式排期时，用真实「今日关键任务」与真实「时间记录」生成时间线（绝不写死 DDIA/MCP 等示例）
  if (homeTimeline.length === 0) {
    const todayLogs = allTimeEntries.filter((te: any) => {
      const d = te.date || (te.startedAt || '').slice(0, 10) || (te.createdAt || '').slice(0, 10);
      return d === todayStr;
    });
    const fromLogs = todayLogs.slice(0, 6).map((te: any) => {
      const sh = typeof te.start === 'number' ? te.start : 9;
      return {
        id: te.id, taskId: te.taskId || null, time: fmtHour(sh), start: sh,
        title: te.title || mappedTaskById.get(te.taskId)?.title || '专注记录',
        sub: `${Math.round((te.durSecs || te.durationSecs || 0) / 60)} 分钟 · 已记录`,
        hue: mappedTaskById.get(te.taskId)?.hue || 'var(--c-execute)',
        done: true, next: false,
      };
    });
    const todayTasks = mappedTasks.filter((t) => t.isToday && t.status !== 'done');
    let cursor = 9;
    const fromTasks = todayTasks.slice(0, Math.max(0, 6 - fromLogs.length)).map((t) => {
      const sh = cursor; cursor += 1;
      return {
        id: `tl-${t.id}`, taskId: t.id, time: fmtHour(sh), start: sh,
        title: t.title, sub: `${t.dur || '50m'} · ${t.status === 'doing' ? '进行中' : '待推进'}`,
        hue: t.hue, done: false, next: sh <= nowHour + 1.5,
      };
    });
    homeTimeline = [...fromLogs, ...fromTasks].sort((a, b) => a.start - b.start);
  }

  // 11. Home AI Deck (100% live DB facts!)
  const blockedTasks = mappedTasks.filter((t) => t.status === 'blocked');
  const todayTodoCount = mappedTasks.filter((t) => t.isToday && t.status !== 'done').length;
  const aiDeck = [
    backlog.length > 0
      ? {
          id: 'ai-sched',
          module: '时间安排',
          hue: 'var(--c-schedule)',
          action: 'autoschedule',
          cta: '一键排期',
          text: `当前有 <b>${backlog.length} 项待排任务</b> 尚未落位本周日历。建议调用确定性排期引擎按精力预算无冲突排入。`,
        }
      : {
          id: 'ai-sched-ok',
          module: '时间安排',
          hue: 'var(--c-schedule)',
          action: 'schedule',
          cta: '查看日程',
          text: `本周日历已排入 <b>${calEvents.length} 个专注块</b>，当前无未排积压任务。`,
        },
    blockedTasks.length > 0
      ? {
          id: 'ai-block',
          module: '执行跟踪',
          hue: 'var(--c-execute)',
          action: 'execute',
          cta: '处理阻塞',
          text: `「${escapeHtmlBasic(blockedTasks[0].title)}」等 <b>${blockedTasks.length} 项任务</b> 当前阻塞，建议优先推进或登记跟进证据。`,
        }
      : {
          id: 'ai-exec',
          module: '执行跟踪',
          hue: 'var(--c-execute)',
          action: 'execute',
          cta: '开始推进',
          text: `今日待推进 <b>${todayTodoCount} 项关键任务</b>，点击任意任务「开始做」即可真实记录专注时间事实。`,
        },
    {
      id: 'ai-memory',
      module: '记忆沉淀',
      hue: 'var(--c-memory)',
      action: 'memory',
      cta: '去确认',
      text:
        inboxMemories.length > 0
          ? `数据库中有 <b>${inboxMemories.length} 条候选记忆</b> 待你确认（已确认 ${confirmedMemories.length} 条）。确认后才会进入 AI 长期上下文。`
          : `长期记忆库已确认 <b>${confirmedMemories.length} 条</b>，待确认列表已清空。`,
    },
    {
      id: 'ai-plan',
      module: '目标规划',
      hue: 'var(--c-plan)',
      action: 'plan',
      cta: '看目标',
      text: `当前追踪 <b>${mappedGoals.length} 个活跃目标</b>，可查看阶段里程碑、补全验收标准或回 01 探索继续优化。`,
    },
    {
      id: 'ai-review',
      module: '复盘评估',
      hue: 'var(--c-review)',
      action: 'review',
      cta: '去复盘',
      text: `本周任务闭环率 <b>${review.periods.w.pct}</b>，近 16 周累计专注 <b>${review.heatmap.totalHours}h</b>，可随时查看零幻觉 SQL 复盘。`,
    },
  ];

  // Current calendar header info
  const weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const startOfYear = new Date(now.getFullYear(), 0, 1);
  const weekNum = Math.ceil(((now.getTime() - startOfYear.getTime()) / 86400000 + startOfYear.getDay() + 1) / 7);

  // ---- 首页简报（全部由真实数据计算，前端不再写死任何文案/数字）----
  const profile = readUserProfile();
  const hour = now.getHours();
  const greeting = hour < 6 ? '夜深了' : hour < 11 ? '早上好' : hour < 13 ? '中午好' : hour < 18 ? '下午好' : '晚上好';
  const displayName = profile?.displayName || '朋友';
  const blockedRaw = mappedTasks.filter((t) => t.status === 'blocked' || (t.blocker && t.blocker.active));
  const overdueTasks = mappedTasks.filter((t) => {
    if (t.status === 'done' || !t.due || t.due === '—') return false;
    const d = new Date(`${t.due}T23:59:59`);
    return !Number.isNaN(d.getTime()) && d.getTime() < now.getTime();
  });
  const keyTasks = mappedTasks.filter((t) => t.isToday && t.status !== 'done');
  const nameForGreet = displayName;
  // 落后天数：取逾期任务中最久者；无逾期则为 0（文案改为正向）
  const lagDays = overdueTasks.reduce((max, t) => {
    const d = new Date(`${t.due}T23:59:59`);
    const days = Math.ceil((now.getTime() - d.getTime()) / 86400000);
    return days > max ? days : max;
  }, 0);
  const keyTaskTitle = keyTasks[0]?.title || overdueTasks[0]?.title || '';
  const blockingTitle = blockedRaw[0]?.title || overdueTasks[0]?.title || '';
  const pendingMemoryCount = inboxMemories.length;
  const briefing = {
    greeting,
    displayName: nameForGreet,
    avatarInitial: (displayName || 'L').slice(0, 1).toUpperCase(),
    mbti: profile?.mbti || '',
    handle: profile?.handle || '',
    keyTaskCount: keyTasks.length,
    blockedCount: blockedRaw.length,
    overdueCount: overdueTasks.length,
    pendingMemoryCount,
    activeGoalCount: mappedGoals.length,
    backlogCount: backlog.length,
    closurePct: review.periods.w.pct,
    keyTaskTitle,
    blockingTitle,
    lagDays,
    // 主标题第一行（问候 + 关键事项数）
    headline: `${greeting}，${nameForGreet}。今天还剩 ${keyTasks.length} 件关键的事。`,
    // 副标题建议（依据真实状态：优先阻塞，其次逾期，最后正向）
    lede: blockedRaw.length > 0
      ? `「${blockingTitle}」等 ${blockedRaw.length} 项任务当前阻塞，建议优先处理并登记跟进证据。`
      : overdueTasks.length > 0
      ? `「${overdueTasks[0].title}」等 ${overdueTasks.length} 项任务已逾期，建议先排期推进。`
      : `今日 ${keyTasks.length} 项关键任务待推进，节奏正常，建议按 AI 排期顺序执行。`,
    // 更新于（真实当前时间）
    updatedAt: `AI 已整理今天的上下文 · ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
  };

  return {
    briefing,
    meta: {
      nowIso: now.toISOString(),
      todayLabel: `${now.getMonth() + 1} 月 ${now.getDate()} 日 · ${weekDays[now.getDay()]} · 第 ${weekNum} 周`,
      nowTime: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
      todayDayIdx,
      weekMondayIso: mon.toISOString(),
      weekOffset,
    },
    flashes,
    tasks: mappedTasks,
    doneBaseCount,
    goals: mappedGoals,
    backlog,
    calEvents,
    homeTimeline,
    topics: allTopics,
    timeEntries: allTimeEntries,
    memories: confirmedMemories,
    inboxMemories,
    proposals: mappedProposals,
    studios,
    reviewData: review.periods,
    heatmap: review.heatmap,
    reviewDeviations: review.deviations,
    reviewSuggestions: review.suggestions,
    adoptedSugs: review.adoptedIds,
    aiDeck,
  };
}

/* =========================================================
   10. 快捷闪念 / 记忆 / 批量操作包装
   ========================================================= */

export function createFlashIdea(input: { text: string; tags?: string[]; notes?: string }) {
  const created = createIdeaTask({
    title: input.text.trim(),
    goalNote: input.notes?.trim() || undefined,
    tags: input.tags && input.tags.length ? input.tags : ['闪念'],
  });
  return {
    id: created.id,
    text: created.title,
    tags: Array.isArray(created.tagsJson) ? created.tagsJson : [],
    hue: 'var(--c-explore)',
    time: '刚刚',
  };
}

export function setFlashDismissed(flashId: string, dismissed: boolean) {
  return patchLoopTask(flashId, { status: dismissed ? 'canceled' : 'inbox' });
}

export function promoteFlashIdeaToTopic(flashId: string) {
  const flash = db.select().from(tasks).where(eq(tasks.id, flashId)).get();
  if (!flash) throw new Error(`Flash not found: ${flashId}`);
  patchLoopTask(flashId, { status: 'doing' });
  return createExploreTopicRecord({
    title: flash.title,
    initialIdea: flash.title,
    taskId: flashId,
  });
}

export function createDirectConfirmedMemory(input: {
  kind: 'pref' | 'decision' | 'lesson' | 'fact';
  text: string;
  source?: string;
}) {
  const proposed = proposeCandidateMemory({
    scope: 'global',
    type: mapMemoryTypeToBackend(input.kind),
    content: input.text.trim(),
    sourceType: input.source || 'user_explicit',
    confidence: 1.0,
  });
  const confirmed = confirmMemory({
    memoryId: proposed.memory.id,
    action: 'confirm',
  });
  return {
    id: confirmed.id,
    kind: mapMemoryKindFromBackend(confirmed.type),
    text: confirmed.content,
    source: input.source || '用户手动确认',
    date: confirmed.createdAt.slice(0, 10),
    ts: formatFullTs(confirmed.updatedAt),
    conf: 100,
  };
}

export function confirmMemoriesBatch(memoryIds: string[]) {
  const results = [];
  for (const id of memoryIds) {
    try {
      const m = confirmMemory({ memoryId: id, action: 'confirm' });
      results.push({
        id: m.id,
        kind: mapMemoryKindFromBackend(m.type),
        text: m.content,
        source: '批量确认',
        date: m.createdAt.slice(0, 10),
        ts: formatFullTs(m.updatedAt),
        conf: 100,
      });
    } catch {
      // ignore already deleted/confirmed
    }
  }
  return results;
}

export function createQuickTaskWithOptionalSlot(input: {
  title: string;
  tags?: string[];
  notes?: string;
  dueDate?: string;
  durMins?: number;
  slotVal?: string; // 'none' or 'HH:MM'
  cronExpr?: string;
  repeatLabel?: string;
  closureType?: 'check' | 'file' | 'link' | 'note';
}) {
  const tags = input.tags || [];
  const durMins = Math.max(10, Number(input.durMins) || 50);
  const closureType = input.closureType || 'check';
  const categoryDir = tags.includes('科普')
    ? '03_视频制作'
    : tags.includes('开源')
    ? '05_开发计划'
    : tags.includes('阅读')
    ? '02_阅读计划'
    : '09_其他';

  const dueAt = input.dueDate ? `${input.dueDate}T23:59:00.000Z` : undefined;
  const created = createCategoryTask({
    categoryDir,
    title: input.title.trim(),
    goalNote: input.notes?.trim() || undefined,
    tags,
    taskType: input.cronExpr ? 'recurring' : 'one_off',
    recurrenceRule: input.cronExpr || input.repeatLabel || undefined,
    plannedStartAt: input.slotVal && input.slotVal !== 'none' ? input.slotVal : undefined,
    customCriteria: [input.notes?.trim() || `完成「${input.title.trim()}」`],
    priority: tags.includes('加急') ? 1 : 2,
    estimatedMinutes: durMins,
    dueAt,
    closureType,
  });

  const todayStr = startOfLocalDay(new Date()).toISOString().slice(0, 10);
  const isToday = (input.slotVal && input.slotVal !== 'none') || input.dueDate === todayStr;

  db.update(tasks)
    .set({
      metaJson: {
        isToday,
        closureType,
        cron: input.cronExpr || '',
        progressPct: 0,
      },
    })
    .where(eq(tasks.id, created.id))
    .run();

  db.update(acceptanceCriteria)
    .set({ kind: closureType })
    .where(eq(acceptanceCriteria.taskId, created.id))
    .run();

  let allocation = null;
  if (input.slotVal && input.slotVal !== 'none' && /^\d{1,2}:\d{2}$/.test(input.slotVal)) {
    const [hh, mm] = input.slotVal.split(':').map(Number);
    const todayDayIdx = new Date().getDay() === 0 ? 6 : new Date().getDay() - 1;
    allocation = createScheduleAllocation({
      taskId: created.id,
      weekOffset: 0,
      day: todayDayIdx,
      startHour: hh + (mm || 0) / 60,
      durHours: Math.max(0.5, durMins / 60),
      title: created.title,
      note: `今日快排 · ${durMins}m`,
      locked: false,
    });
  }

  return { task: created, allocation };
}

export { deleteMemory };
