import fs from 'node:fs';
import path from 'node:path';
import { ulid } from 'ulid';
import { and, desc, eq } from 'drizzle-orm';
import { db, sqlite } from '../db/index.js';
import {
  tasks,
  goalTasks,
  acceptanceCriteria,
  acceptanceEvidence,
  artifacts,
  scheduleAllocations,
} from '../db/schema.js';
import { CATEGORY_MAP, config, isInsideDir, nowIso, sanitizeFolderPart } from '../config.js';
import { findPluginByCategory } from '../plugins/plugin-registry.js';
import { appendDomainEventTx, broadcastSse } from './events.js';
import { isClosureType, type ClosureType } from '@workplatform/shared';

function generateNextDisplayCode(categoryDir: string): string {
  const cat = CATEGORY_MAP[categoryDir] || CATEGORY_MAP['09_其他'];
  const d = new Date();
  const yyyymm = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`;
  const prefix = `${cat.prefix}-${yyyymm}-`;

  const rows = sqlite
    .prepare('SELECT display_code FROM tasks WHERE display_code LIKE ?')
    .all(`${prefix}%`) as Array<{ display_code: string }>;

  let maxSeq = 0;
  for (const r of rows) {
    const num = Number(r.display_code.slice(prefix.length));
    if (!Number.isNaN(num) && num > maxSeq) maxSeq = num;
  }
  return `${prefix}${String(maxSeq + 1).padStart(2, '0')}`;
}

export function listTasks(filters?: { categoryDir?: string; status?: string }) {
  const all = db.select().from(tasks).orderBy(desc(tasks.updatedAt)).all();
  const linked = new Set(db.select({ id: goalTasks.taskId }).from(goalTasks).all().map((row) => row.id));
  return all.filter((t) => {
    if (filters?.categoryDir && t.categoryDir !== filters.categoryDir) return false;
    if (filters?.status && t.status !== filters.status) return false;
    return !t.deletedAt;
  }).map((task) => ({ ...task, hasGoal: linked.has(task.id) }));
}

export function getTaskDetail(taskId: string) {
  const task = db.select().from(tasks).where(eq(tasks.id, taskId)).get();
  if (!task) return null;

  const criteria = db
    .select()
    .from(acceptanceCriteria)
    .where(eq(acceptanceCriteria.taskId, taskId))
    .all();

  const criteriaWithEvidence = criteria.map((c) => ({
    ...c,
    evidence: db
      .select()
      .from(acceptanceEvidence)
      .where(eq(acceptanceEvidence.criteriaId, c.id))
      .all(),
  }));

  const taskArtifacts = db
    .select()
    .from(artifacts)
    .where(eq(artifacts.taskId, taskId))
    .all();

  return { task, criteria: criteriaWithEvidence, artifacts: taskArtifacts };
}

export function createIdeaTask(input: {
  sourceTaskId?: string;
  title: string;
  goalNote?: string;
  tags?: string[];
  references?: Array<{ title?: string; url: string; note?: string }>;
  taskType?: 'one_off' | 'recurring';
  recurrenceRule?: string;
  plannedStartAt?: string;
  dueAt?: string;
  recommendedCategoryDir?: string;
  priority?: number;
  energyCost?: number;
  estimatedMinutes?: number;
  customCriteria?: string[];
  closureType?: ClosureType;
  actorType?: 'user' | 'agent';
  idempotencyKey?: string;
}) {
  const categoryDir = '01_idea记录';
  const taskId = `tsk_${ulid()}`;
  const displayCode = generateNextDisplayCode(categoryDir);
  const folderName = `${displayCode}_${sanitizeFolderPart(input.title)}`;
  const vaultPath = path.join(categoryDir, folderName).replace(/\\/g, '/');
  const ts = nowIso();

  const fullDir = path.resolve(config.vaultRoot, vaultPath);
  if (!isInsideDir(config.vaultRoot, fullDir)) {
    throw new Error('Invalid vault path');
  }
  fs.mkdirSync(fullDir, { recursive: true });

  const criteriaTitles =
    input.customCriteria && input.customCriteria.filter((c) => c.trim()).length > 0
      ? input.customCriteria.map((c) => c.trim()).filter(Boolean)
      : CATEGORY_MAP[categoryDir].defaultClosure;

  const result = db.transaction((tx) => {
    tx.insert(tasks)
      .values({
        id: taskId,
        displayCode,
        sourceTaskId: input.sourceTaskId,
        categoryDir,
        vaultPath,
        title: input.title,
        goalNote: input.goalNote || null,
        tagsJson: input.tags || [],
        referencesJson: input.references || [],
        taskType: input.taskType || 'one_off',
        recurrenceRule: input.recurrenceRule?.trim() || null,
        plannedStartAt: input.plannedStartAt?.trim() || null,
        dueAt: input.dueAt ?? null,
        recommendedCategoryDir: input.recommendedCategoryDir?.trim() || null,
        priority: input.priority ?? 2,
        energyCost: input.energyCost ?? 2,
        estimatedMinutes: input.estimatedMinutes ?? 60,
        status: 'inbox',
        closureStatus: 'pending_evidence',
        closureType: input.closureType || 'check',
        version: 1,
        createdBy: input.actorType || 'user',
        createdAt: ts,
        updatedAt: ts,
      })
      .run();

    for (const cTitle of criteriaTitles) {
      tx.insert(acceptanceCriteria)
        .values({
          id: `crt_${ulid()}`,
          taskId,
          criteriaVersion: 1,
          kind: 'checklist',
          title: cTitle,
          required: true,
          createdAt: ts,
          updatedAt: ts,
        })
        .run();
    }

    appendDomainEventTx(tx, {
      aggregateType: 'task',
      aggregateId: taskId,
      aggregateVersion: 1,
      eventType: 'task.created',
      actorType: input.actorType || 'user',
      actorId: input.actorType || 'user',
      idempotencyKey: input.idempotencyKey,
      payload: { taskId, displayCode, categoryDir, title: input.title },
    });

    return tx.select().from(tasks).where(eq(tasks.id, taskId)).get()!;
  });

  broadcastSse('task.created', { task: result });
  return result;
}

export function promoteIdeaTask(input: {
  ideaTaskId: string;
  targetCategoryDir: string;
  title?: string;
  taskType?: 'one_off' | 'recurring';
  recurrenceRule?: string;
  plannedStartAt?: string;
  customCriteria?: string[];
  closureType?: ClosureType;
  ownerPluginId?: string;
  expectedVersion?: number;
  actorType?: 'user' | 'agent';
  idempotencyKey?: string;
}) {
  if (!CATEGORY_MAP[input.targetCategoryDir]) {
    throw new Error(`Unsupported target category: ${input.targetCategoryDir}`);
  }

  const idea = db.select().from(tasks).where(eq(tasks.id, input.ideaTaskId)).get();
  if (!idea) throw new Error(`Idea task not found: ${input.ideaTaskId}`);
  if (input.expectedVersion !== undefined && idea.version !== input.expectedVersion) {
    throw new Error(`VERSION_CONFLICT: expected ${input.expectedVersion}, actual ${idea.version}`);
  }
  if (idea.promotedToTaskId) {
    const existing = db.select().from(tasks).where(eq(tasks.id, idea.promotedToTaskId)).get();
    if (existing) return { idea, promotedTask: existing, alreadyPromoted: true };
  }

  const newTaskId = `tsk_${ulid()}`;
  const newTitle = input.title || idea.title;
  const displayCode = generateNextDisplayCode(input.targetCategoryDir);
  const folderName = `${displayCode}_${sanitizeFolderPart(newTitle)}`;
  const vaultPath = path.join(input.targetCategoryDir, folderName).replace(/\\/g, '/');
  const ts = nowIso();

  const fullDir = path.resolve(config.vaultRoot, vaultPath);
  if (!isInsideDir(config.vaultRoot, fullDir)) throw new Error('Invalid vault path');
  fs.mkdirSync(fullDir, { recursive: true });

  // 如果 Idea 已配置了自定义闭环标准（不同于收集箱默认标准），或转化时指定了标准，自动继承到正式任务
  const existingIdeaCriteria = db
    .select()
    .from(acceptanceCriteria)
    .where(eq(acceptanceCriteria.taskId, idea.id))
    .all()
    .map((c) => c.title);
  const defaultIdeaCriteria = new Set(CATEGORY_MAP['01_idea记录'].defaultClosure);
  const customIdeaCriteria = existingIdeaCriteria.filter((t) => !defaultIdeaCriteria.has(t));

  const targetCriteriaTitles =
    input.customCriteria && input.customCriteria.filter((c) => c.trim()).length > 0
      ? input.customCriteria.map((c) => c.trim()).filter(Boolean)
      : customIdeaCriteria.length > 0
        ? customIdeaCriteria
        : CATEGORY_MAP[input.targetCategoryDir].defaultClosure;

  const resolvedTaskType = input.taskType || (idea.taskType as 'one_off' | 'recurring') || 'one_off';
  const resolvedRecurrence = input.recurrenceRule?.trim() || idea.recurrenceRule || null;
  const resolvedPlannedStart = input.plannedStartAt?.trim() || idea.plannedStartAt || null;
  const resolvedClosureType: ClosureType =
    input.closureType || (isClosureType(idea.closureType) ? idea.closureType : 'check');

  const resolvedOwnerPluginId =
    input.ownerPluginId ?? findPluginByCategory(input.targetCategoryDir)?.id ?? null;

  const out = db.transaction((tx) => {
    tx.insert(tasks)
      .values({
        id: newTaskId,
        displayCode,
        categoryDir: input.targetCategoryDir,
        vaultPath,
        title: newTitle,
        goalNote: idea.goalNote,
        tagsJson: idea.tagsJson,
        todosJson: idea.todosJson,
        conclusionsJson: idea.conclusionsJson,
        referencesJson: idea.referencesJson,
        taskType: resolvedTaskType,
        recurrenceRule: resolvedRecurrence,
        plannedStartAt: resolvedPlannedStart,
        priority: idea.priority,
        energyCost: idea.energyCost,
        estimatedMinutes: idea.estimatedMinutes,
        status: 'doing',
        closureStatus: 'pending_evidence',
        closureType: resolvedClosureType,
        sourceTaskId: idea.id,
        ownerPluginId: resolvedOwnerPluginId,
        startedAt: ts,
        version: 1,
        createdBy: input.actorType || 'user',
        createdAt: ts,
        updatedAt: ts,
      })
      .run();

    for (const cTitle of targetCriteriaTitles) {
      tx.insert(acceptanceCriteria)
        .values({
          id: `crt_${ulid()}`,
          taskId: newTaskId,
          criteriaVersion: 1,
          kind: 'artifact',
          title: cTitle,
          required: true,
          createdAt: ts,
          updatedAt: ts,
        })
        .run();
    }

    const nextIdeaVer = idea.version + 1;
    tx.update(tasks)
      .set({
        status: 'done',
        closureStatus: 'verified',
        closureSummary: `已转化为正式任务 ${displayCode} (${input.targetCategoryDir})`,
        promotedToTaskId: newTaskId,
        completedAt: ts,
        version: nextIdeaVer,
        updatedAt: ts,
      })
      .where(and(eq(tasks.id, idea.id), eq(tasks.version, idea.version)))
      .run();

    appendDomainEventTx(tx, {
      aggregateType: 'task',
      aggregateId: newTaskId,
      aggregateVersion: 1,
      eventType: 'task.promoted',
      actorType: input.actorType || 'user',
      actorId: input.actorType || 'user',
      idempotencyKey: input.idempotencyKey,
      payload: {
        ideaTaskId: idea.id,
        newTaskId,
        displayCode,
        categoryDir: input.targetCategoryDir,
        title: newTitle,
      },
    });

    return {
      idea: tx.select().from(tasks).where(eq(tasks.id, idea.id)).get()!,
      promotedTask: tx.select().from(tasks).where(eq(tasks.id, newTaskId)).get()!,
      alreadyPromoted: false,
    };
  });

  broadcastSse('task.promoted', {
    ideaTaskId: out.idea.id,
    promotedTask: out.promotedTask,
  });
  return out;
}

export function updateTaskProgress(input: {
  taskId: string;
  progress?: string;
  addConclusions?: string[];
  expectedVersion?: number;
  actorType?: 'user' | 'agent';
  idempotencyKey?: string;
}) {
  const task = db.select().from(tasks).where(eq(tasks.id, input.taskId)).get();
  if (!task) throw new Error(`Task not found: ${input.taskId}`);
  if (input.expectedVersion !== undefined && task.version !== input.expectedVersion) {
    throw new Error(`VERSION_CONFLICT: expected ${input.expectedVersion}, actual ${task.version}`);
  }

  const nextVer = task.version + 1;
  const ts = nowIso();
  const nextConclusions = [...(task.conclusionsJson || []), ...(input.addConclusions || [])];

  const updated = db.transaction((tx) => {
    tx.update(tasks)
      .set({
        progress: input.progress ?? task.progress,
        conclusionsJson: nextConclusions,
        version: nextVer,
        updatedAt: ts,
      })
      .where(and(eq(tasks.id, task.id), eq(tasks.version, task.version)))
      .run();

    appendDomainEventTx(tx, {
      aggregateType: 'task',
      aggregateId: task.id,
      aggregateVersion: nextVer,
      eventType: 'task.updated',
      actorType: input.actorType || 'agent',
      actorId: input.actorType || 'agent',
      idempotencyKey: input.idempotencyKey,
      payload: { taskId: task.id, progress: input.progress },
    });

    return tx.select().from(tasks).where(eq(tasks.id, task.id)).get()!;
  });

  broadcastSse('task.updated', { task: updated });
  return updated;
}

export function registerArtifact(input: {
  taskId: string;
  artifactType: string;
  title: string;
  vaultPath: string;
  mimeType?: string;
  meta?: Record<string, unknown>;
  createdBy?: string;
  idempotencyKey?: string;
}) {
  const task = db.select().from(tasks).where(eq(tasks.id, input.taskId)).get();
  if (!task) throw new Error(`Task not found: ${input.taskId}`);

  const fullPath = path.resolve(config.vaultRoot, input.vaultPath);
  if (!isInsideDir(config.vaultRoot, fullPath)) {
    throw new Error(`Security violation: artifact path escapes VAULT_ROOT (${input.vaultPath})`);
  }

  const artId = `art_${ulid()}`;
  const ts = nowIso();

  const art = db.transaction((tx) => {
    tx.insert(artifacts)
      .values({
        id: artId,
        taskId: input.taskId,
        artifactType: input.artifactType,
        title: input.title,
        vaultPath: input.vaultPath.replace(/\\/g, '/'),
        mimeType: input.mimeType || 'text/markdown',
        metaJson: input.meta || {},
        createdBy: input.createdBy || 'agent',
        createdAt: ts,
      })
      .run();

    appendDomainEventTx(tx, {
      aggregateType: 'task',
      aggregateId: input.taskId,
      aggregateVersion: task.version,
      eventType: 'artifact.registered',
      actorType: 'agent',
      actorId: input.createdBy || 'agent',
      idempotencyKey: input.idempotencyKey,
      payload: { taskId: input.taskId, artifactId: artId, title: input.title, vaultPath: input.vaultPath },
    });

    return tx.select().from(artifacts).where(eq(artifacts.id, artId)).get()!;
  });

  broadcastSse('artifact.registered', { artifact: art });
  return art;
}

export function addAcceptanceEvidence(input: {
  taskId: string;
  criteriaId?: string;
  evidenceType: string;
  evidenceRef?: string;
  summary: string;
  source: 'user' | 'plugin' | 'agent' | 'system';
  idempotencyKey?: string;
}, notify = broadcastSse) {
  const criteriaList = db
    .select()
    .from(acceptanceCriteria)
    .where(eq(acceptanceCriteria.taskId, input.taskId))
    .all();
  if (criteriaList.length === 0) throw new Error(`No criteria found for task ${input.taskId}`);

  const targetCriteria = input.criteriaId
    ? criteriaList.find((c) => c.id === input.criteriaId)
    : criteriaList[0];
  if (!targetCriteria) throw new Error(`Criteria not found: ${input.criteriaId}`);

  const evId = `evd_${ulid()}`;
  const ts = nowIso();

  const ev = db.transaction((tx) => {
    tx.insert(acceptanceEvidence)
      .values({
        id: evId,
        criteriaId: targetCriteria.id,
        criteriaVersion: targetCriteria.criteriaVersion,
        evidenceType: input.evidenceType,
        evidenceRef: input.evidenceRef || null,
        summary: input.summary,
        source: input.source,
        verificationStatus: 'accepted',
        verifiedBy: input.source,
        verifiedAt: ts,
        createdAt: ts,
      })
      .run();

    appendDomainEventTx(tx, {
      aggregateType: 'task',
      aggregateId: input.taskId,
      aggregateVersion: 1,
      eventType: 'evidence.added',
      actorType: input.source,
      actorId: input.source,
      idempotencyKey: input.idempotencyKey,
      payload: { taskId: input.taskId, criteriaId: targetCriteria.id, evidenceId: evId },
    });

    return tx.select().from(acceptanceEvidence).where(eq(acceptanceEvidence.id, evId)).get()!;
  });

  notify('evidence.added', { taskId: input.taskId, evidence: ev });
  return ev;
}

export function completeTaskClosure(input: {
  taskId: string;
  closureSummary: string;
  autoAcceptPendingCriteria?: boolean;
  expectedVersion?: number;
  actorType?: 'user' | 'agent' | 'system';
  idempotencyKey?: string;
}, notify = broadcastSse) {
  if (!input.closureSummary || input.closureSummary.trim().length < 2) {
    throw new Error('CLOSURE_REJECTED: closureSummary is required');
  }

  const task = db.select().from(tasks).where(eq(tasks.id, input.taskId)).get();
  if (!task) throw new Error(`Task not found: ${input.taskId}`);
  if (input.expectedVersion !== undefined && task.version !== input.expectedVersion) {
    throw new Error(`VERSION_CONFLICT: expected ${input.expectedVersion}, actual ${task.version}`);
  }

  const criteriaList = db
    .select()
    .from(acceptanceCriteria)
    .where(eq(acceptanceCriteria.taskId, task.id))
    .all();

  if (criteriaList.length === 0) {
    throw new Error('CLOSURE_REJECTED: at least 1 acceptance criteria is required');
  }

  if (task.deletedAt || task.status === 'done' || task.status === 'canceled') {
    throw new Error('CLOSURE_REJECTED: task is closed');
  }
  const ts = nowIso();
  const nextVer = task.version + 1;

  const updated = db.transaction((tx) => {
    let typedProof = !task.closureType || task.closureType === 'check';
    for (const c of criteriaList) {
      if (!c.required) continue;
      const evs = tx
        .select()
        .from(acceptanceEvidence)
        .where(eq(acceptanceEvidence.criteriaId, c.id))
        .all();
      const accepted = evs.filter(e => e.verificationStatus === 'accepted' && e.criteriaVersion === c.criteriaVersion);
      if (accepted.some(e => e.evidenceType === task.closureType && e.evidenceRef?.trim())) typedProof = true;
      const hasAccepted = accepted.length > 0;
      if (!hasAccepted) {
        if (input.autoAcceptPendingCriteria && input.actorType === 'user') {
          const note = task.closureType === 'note' ? input.closureSummary.trim() : null;
          if (note) typedProof = true;
          tx.insert(acceptanceEvidence)
            .values({
              id: `evd_${ulid()}`,
              criteriaId: c.id,
              criteriaVersion: c.criteriaVersion,
              evidenceType: note ? 'note' : 'manual_confirm',
              evidenceRef: note,
              summary: note ?? '用户闭环时手动确认通过',
              source: 'user',
              verificationStatus: 'accepted',
              verifiedBy: 'user',
              verifiedAt: ts,
              createdAt: ts,
            })
            .run();
        } else {
          throw new Error(`CLOSURE_REJECTED: required criteria "${c.title}" lacks accepted evidence`);
        }
      }
    }

    if (!typedProof) throw new Error('CLOSURE_REJECTED: missing required proof');
    const changed = tx.update(tasks)
      .set({
        status: 'done',
        closureStatus: 'verified',
        closureSummary: input.closureSummary.trim(),
        completedAt: ts,
        version: nextVer,
        updatedAt: ts,
      })
      .where(and(eq(tasks.id, task.id), eq(tasks.version, task.version)))
      .run();

    if (changed.changes !== 1) throw new Error('VERSION_CONFLICT: task changed during closure');
    appendDomainEventTx(tx, {
      aggregateType: 'task',
      aggregateId: task.id,
      aggregateVersion: nextVer,
      eventType: 'task.completed',
      actorType: input.actorType || 'user',
      actorId: input.actorType || 'user',
      idempotencyKey: input.idempotencyKey,
      payload: {
        taskId: task.id,
        displayCode: task.displayCode,
        categoryDir: task.categoryDir,
        closureSummary: input.closureSummary.trim(),
      },
    });

    return tx.select().from(tasks).where(eq(tasks.id, task.id)).get()!;
  });

  notify('task.completed', { task: updated });
  return updated;
}

type ClosureSubmission = {
  taskId: string;
  closureType: ClosureType;
  proofValue?: string;
  note?: string;
  idempotencyKey?: string;
};

export function submitTypedTaskClosure(input: ClosureSubmission) {
  // Nested Drizzle transactions use SQLite savepoints. Publish only after the outer commit.
  const pending: Parameters<typeof broadcastSse>[] = [];
  const result = db.transaction(() => persistClosure(input, (...event) => {
    pending.push(event);
  }), { behavior: 'immediate' });
  for (const [type, data] of pending) {
    broadcastSse(type, type === 'task.completed' ? { task: result.task } : data);
  }
  return result;
}

function persistClosure(
  input: ClosureSubmission,
  notify: typeof broadcastSse
) {
  const task = db.select().from(tasks).where(eq(tasks.id, input.taskId)).get();
  if (!task || task.deletedAt) throw new Error(`Task not found: ${input.taskId}`);
  if (task.status === 'done' || task.status === 'canceled') throw new Error('CLOSURE_REJECTED: task is closed');
  if (task.closureType && task.closureType !== 'check' && task.closureType !== input.closureType) {
    throw new Error('CLOSURE_REJECTED: required proof type is ' + task.closureType);
  }

  const proofValue =
    (input.proofValue || '').trim() ||
    (input.closureType === 'check' ? '直接勾选闭环' : '');
  if (!proofValue) throw new Error('CLOSURE_PROOF_REQUIRED');

  let criteriaList = db
    .select()
    .from(acceptanceCriteria)
    .where(eq(acceptanceCriteria.taskId, task.id))
    .all();
  if (criteriaList.length === 0) {
    const cid = `crt_${ulid()}`;
    const ts = nowIso();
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
    ? `${proofValue} · 备注：${input.note}`
    : proofValue;

  addAcceptanceEvidence({
    taskId: task.id,
    criteriaId: (criteriaList.find(c => c.required) ?? criteriaList[0]).id,
    evidenceType: input.closureType,
    evidenceRef: proofValue,
    summary: proofSummary,
    source: 'user',
    idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}:evidence` : undefined,
  }, notify);

  completeTaskClosure({
    taskId: task.id,
    closureSummary: proofSummary,
    autoAcceptPendingCriteria: true,
    actorType: 'user',
    idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}:closure` : undefined,
  }, notify);

  const current = db.select().from(tasks).where(eq(tasks.id, task.id)).get()!;
  const prevMeta =
    current.metaJson && typeof current.metaJson === 'object' && !Array.isArray(current.metaJson)
      ? current.metaJson
      : {};
  const proof = {
    type: input.closureType,
    value: proofValue,
    note: input.note?.trim() || '',
    time: nowIso(),
  };

  const updated = db.transaction((tx) => {
    tx.update(tasks)
      .set({
        metaJson: {
          ...prevMeta,
          progressPct: 100,
          closureType: input.closureType,
          closureProof: proof,
        },
        progress: '100%',
        closureType: input.closureType,
        version: current.version + 1,
        updatedAt: nowIso(),
      })
      .where(and(eq(tasks.id, task.id), eq(tasks.version, current.version)))
      .run();
    return tx.select().from(tasks).where(eq(tasks.id, task.id)).get()!;
  });

  notify('task.updated', { task: updated });
  return { task: updated, proof };
}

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
  return { deleted: true as const, taskId };
}

export function createCategoryTask(input: {
  categoryDir: string;
  title: string;
  goalNote?: string;
  tags?: string[];
  taskType?: 'one_off' | 'recurring';
  recurrenceRule?: string;
  plannedStartAt?: string;
  recommendedCategoryDir?: string;
  customCriteria?: string[];
  priority?: number;
  estimatedMinutes?: number;
  energyCost?: number;
  dueAt?: string;
  references?: Array<{ title?: string; url: string; note?: string }>;
  closureType?: ClosureType;
  ownerPluginId?: string;
  actorType?: 'user' | 'agent' | 'system';
  idempotencyKey?: string;
}) {
  if (!CATEGORY_MAP[input.categoryDir]) {
    throw new Error(`Unsupported category: ${input.categoryDir}`);
  }
  if (input.categoryDir === '01_idea记录') {
    return createIdeaTask({
      title: input.title,
      goalNote: input.goalNote,
      tags: input.tags,
      references: input.references,
      taskType: input.taskType,
      recurrenceRule: input.recurrenceRule,
      plannedStartAt: input.plannedStartAt,
      recommendedCategoryDir: input.recommendedCategoryDir,
      priority: input.priority,
      energyCost: input.energyCost,
      estimatedMinutes: input.estimatedMinutes,
      customCriteria: input.customCriteria,
      closureType: input.closureType,
      actorType: input.actorType === 'agent' ? 'agent' : 'user',
      idempotencyKey: input.idempotencyKey,
    });
  }

  const taskId = `tsk_${ulid()}`;
  const displayCode = generateNextDisplayCode(input.categoryDir);
  const folderName = `${displayCode}_${sanitizeFolderPart(input.title)}`;
  const vaultPath = path.join(input.categoryDir, folderName).replace(/\\/g, '/');
  const ts = nowIso();

  const fullDir = path.resolve(config.vaultRoot, vaultPath);
  if (!isInsideDir(config.vaultRoot, fullDir)) {
    throw new Error('Invalid vault path');
  }
  fs.mkdirSync(fullDir, { recursive: true });

  const criteriaTitles =
    input.customCriteria && input.customCriteria.filter((c) => c.trim()).length > 0
      ? input.customCriteria.map((c) => c.trim()).filter(Boolean)
      : CATEGORY_MAP[input.categoryDir].defaultClosure;

  const resolvedOwnerPluginId =
    input.ownerPluginId ?? findPluginByCategory(input.categoryDir)?.id ?? null;

  const result = db.transaction((tx) => {
    tx.insert(tasks)
      .values({
        id: taskId,
        displayCode,
        categoryDir: input.categoryDir,
        vaultPath,
        title: input.title,
        goalNote: input.goalNote || null,
        tagsJson: input.tags || [],
        referencesJson: input.references || [],
        taskType: input.taskType || 'one_off',
        recurrenceRule: input.recurrenceRule?.trim() || null,
        plannedStartAt: input.plannedStartAt?.trim() || null,
        status: 'todo',
        closureStatus: 'pending_evidence',
        closureType: input.closureType || 'check',
        priority: input.priority ?? 2,
        estimatedMinutes: input.estimatedMinutes ?? 60,
        energyCost: input.energyCost ?? 2,
        dueAt: input.dueAt || null,
        ownerPluginId: resolvedOwnerPluginId,
        version: 1,
        createdBy: input.actorType || 'user',
        createdAt: ts,
        updatedAt: ts,
      })
      .run();

    for (const cTitle of criteriaTitles) {
      tx.insert(acceptanceCriteria)
        .values({
          id: `crt_${ulid()}`,
          taskId,
          criteriaVersion: 1,
          kind: 'checklist',
          title: cTitle,
          required: true,
          createdAt: ts,
          updatedAt: ts,
        })
        .run();
    }

    appendDomainEventTx(tx, {
      aggregateType: 'task',
      aggregateId: taskId,
      aggregateVersion: 1,
      eventType: 'task.created',
      actorType: input.actorType || 'user',
      actorId: input.actorType || 'user',
      idempotencyKey: input.idempotencyKey,
      payload: { taskId, displayCode, categoryDir: input.categoryDir, title: input.title },
    });

    return tx.select().from(tasks).where(eq(tasks.id, taskId)).get()!;
  });

  broadcastSse('task.created', { task: result });
  return result;
}

export function updateTaskFields(input: {
  taskId: string;
  title?: string;
  goalNote?: string;
  progress?: string;
  status?: 'inbox' | 'todo' | 'doing' | 'canceled';
  priority?: number;
  energyCost?: number;
  estimatedMinutes?: number | null;
  actualMinutes?: number | null;
  dueAt?: string | null;
  tags?: string[];
  todos?: Array<{ id: string; text: string; done: boolean }>;
  conclusions?: string[];
  closureType?: ClosureType;
  expectedVersion?: number;
  actorType?: 'user' | 'agent' | 'system';
  idempotencyKey?: string;
}) {
  const task = db.select().from(tasks).where(eq(tasks.id, input.taskId)).get();
  if (!task) throw new Error(`Task not found: ${input.taskId}`);
  if (input.expectedVersion !== undefined && task.version !== input.expectedVersion) {
    throw new Error(`VERSION_CONFLICT: expected ${input.expectedVersion}, actual ${task.version}`);
  }

  const nextVer = task.version + 1;
  const ts = nowIso();

  const updated = db.transaction((tx) => {
    const info = tx
      .update(tasks)
      .set({
        title: input.title !== undefined ? input.title.trim() || task.title : task.title,
        goalNote: input.goalNote !== undefined ? input.goalNote : task.goalNote,
        progress: input.progress !== undefined ? input.progress : task.progress,
        status: input.status !== undefined ? input.status : task.status,
        startedAt: input.status === 'doing' && !task.startedAt ? ts : task.startedAt,
        priority: input.priority !== undefined ? input.priority : task.priority,
        energyCost: input.energyCost !== undefined ? input.energyCost : task.energyCost,
        estimatedMinutes: input.estimatedMinutes !== undefined ? input.estimatedMinutes : task.estimatedMinutes,
        actualMinutes: input.actualMinutes !== undefined ? input.actualMinutes : task.actualMinutes,
        dueAt: input.dueAt !== undefined ? input.dueAt : task.dueAt,
        tagsJson: input.tags !== undefined ? input.tags : task.tagsJson,
        todosJson: input.todos !== undefined ? input.todos : task.todosJson,
        conclusionsJson: input.conclusions !== undefined ? input.conclusions : task.conclusionsJson,
        closureType: input.closureType !== undefined ? input.closureType : task.closureType,
        version: nextVer,
        updatedAt: ts,
      })
      .where(and(eq(tasks.id, task.id), eq(tasks.version, task.version)))
      .run();

    if (info.changes === 0) {
      throw new Error('VERSION_CONFLICT: concurrent update detected');
    }

    appendDomainEventTx(tx, {
      aggregateType: 'task',
      aggregateId: task.id,
      aggregateVersion: nextVer,
      eventType: 'task.updated',
      actorType: input.actorType || 'user',
      actorId: input.actorType || 'user',
      idempotencyKey: input.idempotencyKey,
      payload: { taskId: task.id },
    });

    return tx.select().from(tasks).where(eq(tasks.id, task.id)).get()!;
  });

  broadcastSse('task.updated', { task: updated });
  return updated;
}

export function saveTaskMarkdownArtifact(input: {
  taskId: string;
  relFileName: string;
  title: string;
  content: string;
  artifactType?: string;
}) {
  const task = db.select().from(tasks).where(eq(tasks.id, input.taskId)).get();
  if (!task) throw new Error(`Task not found: ${input.taskId}`);

  const safeName = input.relFileName
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  if (safeName.includes('..')) {
    throw new Error('Security violation: invalid relative file path');
  }

  const relVaultPath = `${task.vaultPath}/${safeName}`.replace(/\\/g, '/');
  const fullPath = path.resolve(config.vaultRoot, relVaultPath);
  if (!isInsideDir(config.vaultRoot, fullPath)) {
    throw new Error('Security violation: file path escapes VAULT_ROOT');
  }

  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, input.content, 'utf-8');

  const existing = db
    .select()
    .from(artifacts)
    .where(and(eq(artifacts.taskId, task.id), eq(artifacts.vaultPath, relVaultPath)))
    .get();

  if (existing) {
    broadcastSse('artifact.registered', { artifact: existing });
    return existing;
  }

  return registerArtifact({
    taskId: task.id,
    artifactType: input.artifactType || 'script_markdown',
    title: input.title,
    vaultPath: relVaultPath,
    mimeType: 'text/markdown',
    createdBy: 'user',
  });
}
