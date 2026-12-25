import { ulid } from 'ulid';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  aiSessions,
  artifacts,
  goals,
  goalTasks,
  tasks,
  taskDependencies,
} from '../db/schema.js';
import { nowIso } from '../config.js';
import { appendDomainEventTx, broadcastSse } from './events.js';

interface StoredMilestone {
  id: string;
  stageId: string;
  title: string;
  status: string;
  targetDate: string | null;
  achievedAt: string | null;
}

interface StoredStage {
  id: string;
  goalId: string;
  title: string;
  outcome: string;
  sortOrder: number;
  targetDate: string | null;
  createdAt: string;
  milestones: StoredMilestone[];
}

function stagesFromGoal(goal: {
  id: string;
  metaJson: Record<string, unknown> | null;
}): StoredStage[] {
  const raw = goal.metaJson?.stages;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => {
      const stageId = String(item.id || '');
      const rawMilestones = Array.isArray(item.milestones) ? item.milestones : [];
      return {
        id: stageId,
        goalId: String(item.goalId || goal.id),
        title: String(item.title || ''),
        outcome: String(item.outcome || ''),
        sortOrder: Number(item.sortOrder) || 0,
        targetDate: item.targetDate ? String(item.targetDate) : null,
        createdAt: String(item.createdAt || ''),
        milestones: rawMilestones
          .filter((ms): ms is Record<string, unknown> => Boolean(ms) && typeof ms === 'object')
          .map((ms) => ({
            id: String(ms.id || ''),
            stageId: String(ms.stageId || stageId),
            title: String(ms.title || ''),
            status: String(ms.status || 'pending'),
            targetDate: ms.targetDate ? String(ms.targetDate) : null,
            achievedAt: ms.achievedAt ? String(ms.achievedAt) : null,
          }))
          .filter((ms) => Boolean(ms.id && ms.title)),
      };
    })
    .filter((stage) => Boolean(stage.id && stage.title))
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

function publicGoal<T extends { metaJson: Record<string, unknown> | null }>(goal: T): T {
  const { stages: _stages, ...rest } = goal.metaJson || {};
  return { ...goal, metaJson: Object.keys(rest).length > 0 ? rest : null };
}

export function listGoals() {
  const allGoals = db.select().from(goals).orderBy(asc(goals.priority), desc(goals.updatedAt)).all();
  const allLinks = db.select().from(goalTasks).all();
  const allTasks = db.select().from(tasks).all();
  const taskMap = new Map(allTasks.map((t) => [t.id, t]));

  return allGoals.map((g) => {
    const links = allLinks.filter((l) => l.goalId === g.id);
    const linkedTaskIds: string[] = [];
    let totalWeight = 0;
    let doneWeight = 0;
    for (const l of links) {
      const t = taskMap.get(l.taskId);
      if (!t || t.deletedAt) continue;
      linkedTaskIds.push(l.taskId);
      totalWeight += l.weight;
      if (t.status === 'done') doneWeight += l.weight;
    }
    const progressPct = totalWeight > 0 ? Math.round((doneWeight / totalWeight) * 100) : 0;
    const workspacePath =
      typeof g.metaJson?.workspacePath === 'string' && g.metaJson.workspacePath.trim()
        ? g.metaJson.workspacePath.trim()
        : null;
    return {
      ...publicGoal(g),
      linkedTaskCount: linkedTaskIds.length,
      linkedTaskIds,
      progressPct,
      workspacePath,
    };
  });
}

export function getGoalDetail(goalId: string) {
  const goal = db.select().from(goals).where(eq(goals.id, goalId)).get();
  if (!goal) return null;

  const stages = stagesFromGoal(goal);

  const links = db.select().from(goalTasks).where(eq(goalTasks.goalId, goalId)).all();
  const linkedTasks = links
    .map((l) => {
      const t = db.select().from(tasks).where(eq(tasks.id, l.taskId)).get();
      return t ? { ...t, weight: l.weight, stageId: l.stageId, isPrimary: l.isPrimary } : null;
    })
    .filter((t): t is NonNullable<typeof t> => t !== null);

  const materialTaskIds = new Set<string>();
  const taskInfoMap = new Map<string, { displayCode: string; title: string }>();
  for (const t of linkedTasks) {
    materialTaskIds.add(t.id);
    taskInfoMap.set(t.id, { displayCode: t.displayCode, title: t.title });
    if (t.sourceTaskId) {
      materialTaskIds.add(t.sourceTaskId);
      if (!taskInfoMap.has(t.sourceTaskId)) {
        const srcTask = db.select().from(tasks).where(eq(tasks.id, t.sourceTaskId)).get();
        if (srcTask) {
          taskInfoMap.set(srcTask.id, { displayCode: srcTask.displayCode, title: srcTask.title });
        }
      }
    }
  }

  const materialTaskIdList = Array.from(materialTaskIds);
  const materials =
    materialTaskIdList.length > 0
      ? db
          .select()
          .from(artifacts)
          .where(inArray(artifacts.taskId, materialTaskIdList))
          .orderBy(desc(artifacts.createdAt))
          .all()
          .map((art) => {
            const info = taskInfoMap.get(art.taskId);
            return {
              id: art.id,
              taskId: art.taskId,
              taskDisplayCode: info?.displayCode ?? '',
              taskTitle: info?.title ?? '',
              artifactType: art.artifactType,
              title: art.title,
              vaultPath: art.vaultPath,
              mimeType: art.mimeType ?? null,
              metaJson: art.metaJson ?? null,
              createdAt: art.createdAt,
            };
          })
      : [];

  let sourceSessionId: string | null =
    typeof goal.metaJson?.sourceSessionId === 'string' && goal.metaJson.sourceSessionId.trim()
      ? goal.metaJson.sourceSessionId.trim()
      : null;
  if (!sourceSessionId && materialTaskIdList.length > 0) {
    const linkedSession = db
      .select({ id: aiSessions.id })
      .from(aiSessions)
      .where(inArray(aiSessions.taskId, materialTaskIdList))
      .orderBy(desc(aiSessions.updatedAt))
      .get();
    sourceSessionId = linkedSession?.id ?? null;
  }

  const workspacePath =
    typeof goal.metaJson?.workspacePath === 'string' && goal.metaJson.workspacePath.trim()
      ? goal.metaJson.workspacePath.trim()
      : null;

  return {
    goal: publicGoal(goal),
    stages,
    tasks: linkedTasks,
    materials,
    sourceSessionId,
    workspacePath,
  };
}

export function createGoal(input: {
  title: string;
  description?: string;
  priority?: number;
  startDate?: string;
  targetDate?: string;
  stages?: Array<{
    title: string;
    outcome: string;
    targetDate?: string;
    milestones?: Array<{ title: string; targetDate?: string }>;
  }>;
  idempotencyKey?: string;
}) {
  const goalId = `gol_${ulid()}`;
  const ts = nowIso();

  const stages: StoredStage[] = (input.stages || []).map((st, idx) => {
    const stageId = `stg_${ulid()}`;
    return {
      id: stageId,
      goalId,
      title: st.title,
      outcome: st.outcome,
      sortOrder: idx + 1,
      targetDate: st.targetDate || null,
      createdAt: ts,
      milestones: (st.milestones || []).map((ms) => ({
        id: `mst_${ulid()}`,
        stageId,
        title: ms.title,
        status: 'pending',
        targetDate: ms.targetDate || null,
        achievedAt: null,
      })),
    };
  });

  const created = db.transaction((tx) => {
    tx.insert(goals)
      .values({
        id: goalId,
        title: input.title,
        description: input.description || null,
        status: 'active',
        priority: input.priority ?? 2,
        startDate: input.startDate || ts.slice(0, 10),
        targetDate: input.targetDate || null,
        metricsJson: [],
        metaJson: stages.length > 0 ? { stages } : null,
        version: 1,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();

    appendDomainEventTx(tx, {
      aggregateType: 'goal',
      aggregateId: goalId,
      aggregateVersion: 1,
      eventType: 'goal.created',
      actorType: 'user',
      actorId: 'user',
      idempotencyKey: input.idempotencyKey,
      payload: { goalId, title: input.title },
    });

    return tx.select().from(goals).where(eq(goals.id, goalId)).get()!;
  });

  broadcastSse('goal.created', { goal: created });
  return getGoalDetail(goalId)!;
}

export function updateGoal(input: {
  goalId: string;
  title?: string;
  description?: string | null;
  priority?: number;
  startDate?: string | null;
  targetDate?: string | null;
  stages?: Array<{
    id?: string;
    title: string;
    outcome: string;
    targetDate?: string;
    milestones?: Array<{
      id?: string;
      title: string;
      targetDate?: string;
      status?: string;
    }>;
  }>;
  expectedVersion?: number;
}) {
  const goal = db.select().from(goals).where(eq(goals.id, input.goalId)).get();
  if (!goal) throw new Error(`GOAL_NOT_FOUND: ${input.goalId}`);
  if (
    input.expectedVersion !== undefined &&
    input.expectedVersion !== null &&
    goal.version !== input.expectedVersion
  ) {
    throw new Error(`GOAL_STALE_VERSION: expected ${input.expectedVersion}, actual ${goal.version}`);
  }

  const ts = nowIso();
  const nextVersion = goal.version + 1;
  const existingStages = stagesFromGoal(goal);
  const existingStageMap = new Map(existingStages.map((st) => [st.id, st]));
  const nextMetaJson =
    input.stages !== undefined
      ? {
          ...(goal.metaJson || {}),
          stages: input.stages.map((st, idx) => {
            const stageId = st.id?.trim() || `stg_${ulid()}`;
            const prevStage = existingStageMap.get(stageId);
            const prevMsMap = new Map((prevStage?.milestones || []).map((m) => [m.id, m]));
            return {
              id: stageId,
              goalId: goal.id,
              title: st.title,
              outcome: st.outcome,
              sortOrder: idx + 1,
              targetDate: st.targetDate || null,
              createdAt: prevStage?.createdAt || ts,
              milestones: (st.milestones || []).map((ms) => {
                const msId = ms.id?.trim() || `mst_${ulid()}`;
                const prevMs = prevMsMap.get(msId);
                return {
                  id: msId,
                  stageId,
                  title: ms.title,
                  status: ms.status || prevMs?.status || 'pending',
                  targetDate: ms.targetDate ?? prevMs?.targetDate ?? null,
                  achievedAt: prevMs?.achievedAt ?? null,
                };
              }),
            };
          }),
        }
      : goal.metaJson;

  const updated = db.transaction((tx) => {
    tx.update(goals)
      .set({
        title: input.title ?? goal.title,
        description: input.description !== undefined ? input.description : goal.description,
        priority: input.priority ?? goal.priority,
        startDate: input.startDate !== undefined ? input.startDate : goal.startDate,
        targetDate: input.targetDate !== undefined ? input.targetDate : goal.targetDate,
        metaJson: nextMetaJson,
        version: nextVersion,
        updatedAt: ts,
      })
      .where(eq(goals.id, goal.id))
      .run();

    appendDomainEventTx(tx, {
      aggregateType: 'goal',
      aggregateId: goal.id,
      aggregateVersion: nextVersion,
      eventType: 'goal.updated',
      actorType: 'user',
      actorId: 'user',
      payload: {
        goalId: goal.id,
        title: input.title ?? goal.title,
        changedFields: Object.keys(input).filter(
          (key) => !['goalId', 'expectedVersion'].includes(key) && input[key as keyof typeof input] !== undefined
        ),
      },
    });

    return tx.select().from(goals).where(eq(goals.id, goal.id)).get()!;
  });

  broadcastSse('goal.updated', { goal: updated });
  return getGoalDetail(goal.id)!;
}

export function linkTaskToGoal(input: {
  goalId: string;
  taskId: string;
  stageId?: string;
  isPrimary?: boolean;
  weight?: number;
}) {
  const goal = db.select().from(goals).where(eq(goals.id, input.goalId)).get();
  if (!goal) throw new Error(`Goal not found: ${input.goalId}`);
  const task = db.select().from(tasks).where(eq(tasks.id, input.taskId)).get();
  if (!task) throw new Error(`Task not found: ${input.taskId}`);

  db.insert(goalTasks)
    .values({
      goalId: input.goalId,
      taskId: input.taskId,
      stageId: input.stageId || null,
      isPrimary: input.isPrimary ?? true,
      weight: input.weight ?? 1.0,
    })
    .onConflictDoUpdate({
      target: [goalTasks.goalId, goalTasks.taskId],
      set: {
        stageId: input.stageId || null,
        isPrimary: input.isPrimary ?? true,
        weight: input.weight ?? 1.0,
      },
    })
    .run();

  return { ok: true, goalId: input.goalId, taskId: input.taskId };
}

/**
 * 确定性 DAG 环路检测：若添加 taskId -> dependsOnTaskId 会导致环路，立即拒绝写入
 */
export function assertDagAcyclic(
  edges: Array<{ taskId: string; dependsOnTaskId: string }>,
  candidate?: { taskId: string; dependsOnTaskId: string }
) {
  if (candidate && candidate.taskId === candidate.dependsOnTaskId) {
    throw new Error('DAG_CYCLE_DETECTED: task cannot depend on itself');
  }

  const adj = new Map<string, string[]>();
  const allEdges = candidate ? [...edges, candidate] : edges;
  for (const e of allEdges) {
    const list = adj.get(e.taskId) || [];
    list.push(e.dependsOnTaskId);
    adj.set(e.taskId, list);
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();

  function dfs(node: string) {
    if (visiting.has(node)) {
      throw new Error(`DAG_CYCLE_DETECTED: circular dependency involving ${node}`);
    }
    if (visited.has(node)) return;
    visiting.add(node);
    for (const next of adj.get(node) || []) {
      dfs(next);
    }
    visiting.delete(node);
    visited.add(node);
  }

  for (const node of adj.keys()) {
    dfs(node);
  }
}

export function addTaskDependency(input: {
  taskId: string;
  dependsOnTaskId: string;
  depType?: 'finish_to_start' | 'start_to_start' | 'finish_to_finish';
}) {
  const t1 = db.select().from(tasks).where(eq(tasks.id, input.taskId)).get();
  const t2 = db.select().from(tasks).where(eq(tasks.id, input.dependsOnTaskId)).get();
  if (!t1) throw new Error(`Task not found: ${input.taskId}`);
  if (!t2) throw new Error(`Dependency task not found: ${input.dependsOnTaskId}`);

  const existingEdges = db.select().from(taskDependencies).all();
  assertDagAcyclic(existingEdges, {
    taskId: input.taskId,
    dependsOnTaskId: input.dependsOnTaskId,
  });

  const id = `dep_${ulid()}`;
  const ts = nowIso();
  db.insert(taskDependencies)
    .values({
      id,
      taskId: input.taskId,
      dependsOnTaskId: input.dependsOnTaskId,
      depType: input.depType || 'finish_to_start',
      createdAt: ts,
    })
    .onConflictDoNothing()
    .run();

  return db.select().from(taskDependencies).where(eq(taskDependencies.taskId, input.taskId)).all();
}

export function listAllDependencies() {
  return db.select().from(taskDependencies).all();
}
