import path from 'node:path';
import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import {
  addDaysToDateKey,
  dateKeyInTimeZone,
  ERROR_CODES,
  isClosureType,
  WorkPlatformError,
  zonedDateTimeToUtcIso,
  type ClosureType,
  type CreateSpokeTaskInput,
  type PushSpokeTaskScheduleInput,
  type RegisterSpokeArtifactInput,
  type SpokeStageState,
  type SpokeTaskItem,
  type SpokeWorkspace,
  type TriggerSpokeStageAiInput,
  type UpdateSpokeStageInput,
} from '@workplatform/shared';
import { CATEGORY_MAP, config, isInsideDir, nowIso } from '../config.js';
import { db } from '../db/index.js';
import {
  aiSessions,
  artifacts,
  goalTasks,
  pluginRecords,
  scheduleAllocations,
  tasks,
} from '../db/schema.js';
import { getPluginById, type PluginManifestV3 } from '../plugins/plugin-registry.js';
import { broadcastSse } from './events.js';
import { linkTaskToGoal } from './goal-service.js';
import { getPluginRecord, patchPluginRecord } from './plugin-record-service.js';
import { listRuntimeAgents, listRuntimeSkills } from './runtime-registry-service.js';
import {
  createScheduleAllocation,
  getCalendarWindow,
  getPersonalSchedulePrefs,
} from './scheduler-service.js';
import { createSession, handleUserChatTurn } from './session-service.js';
import {
  createCategoryTask,
  registerArtifact,
  saveTaskMarkdownArtifact,
} from './task-service.js';
import { projectTaskToVault } from './vault-projector.js';

const PIPELINE_RECORD_TYPE = 'pipeline_state';
const SAFE_ARTIFACT_FILENAME_RE = /^[A-Za-z0-9\u4e00-\u9fff._-]{1,120}$/;

type RawStageEntry = {
  done?: boolean;
  completedAt?: string | null;
  closureType?: string;
  summary?: string | null;
  evidenceRef?: string | null;
  artifactId?: string | null;
  updatedAt?: string | null;
};

function requirePlugin(pluginId: string): PluginManifestV3 {
  const plugin = getPluginById(pluginId);
  if (!plugin) {
    throw new WorkPlatformError(ERROR_CODES.NOT_FOUND, `PLUGIN_NOT_FOUND: ${pluginId}`, 404);
  }
  return plugin;
}

function stripPluginDir(plugin: PluginManifestV3) {
  const { pluginDir: _d, ...rest } = plugin;
  return rest;
}

function taskBelongsToPlugin(
  task: typeof tasks.$inferSelect,
  plugin: PluginManifestV3
): boolean {
  if (task.deletedAt) return false;
  if (task.ownerPluginId === plugin.id) return true;
  if (!task.ownerPluginId && plugin.categoryDir && task.categoryDir === plugin.categoryDir) {
    return true;
  }
  return false;
}

function requirePluginTask(
  plugin: PluginManifestV3,
  taskId: string
): typeof tasks.$inferSelect {
  const task = db.select().from(tasks).where(eq(tasks.id, taskId)).get();
  if (!task || task.deletedAt) {
    throw new WorkPlatformError(ERROR_CODES.NOT_FOUND, `TASK_NOT_FOUND: ${taskId}`, 404);
  }
  if (!taskBelongsToPlugin(task, plugin)) {
    throw new WorkPlatformError(
      ERROR_CODES.VALIDATION_ERROR,
      `TASK_NOT_IN_PLUGIN: task ${taskId} does not belong to plugin ${plugin.id}`,
      400
    );
  }
  return task;
}

function readStageMap(
  record: typeof pluginRecords.$inferSelect | null
): Record<string, RawStageEntry> {
  const raw = record?.dataJson?.stages;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as Record<string, RawStageEntry>;
}

function buildSpokeTaskItem(
  plugin: PluginManifestV3,
  task: typeof tasks.$inferSelect,
  pipelineRecord: typeof pluginRecords.$inferSelect | null,
  taskArtifacts: Array<typeof artifacts.$inferSelect>,
  linkedGoalIds: string[],
  taskAllocations: Array<typeof scheduleAllocations.$inferSelect>
): SpokeTaskItem {
  const stageDefs = plugin.pipeline?.stages ?? [];
  const stageMap = readStageMap(pipelineRecord);

  const stages: SpokeStageState[] = stageDefs.map((def) => {
    const entry = stageMap[def.stageId];
    const closureType: ClosureType = isClosureType(entry?.closureType)
      ? entry.closureType
      : def.defaultClosureType;
    return {
      stageId: def.stageId,
      done: Boolean(entry?.done),
      completedAt: typeof entry?.completedAt === 'string' ? entry.completedAt : null,
      closureType,
      summary: typeof entry?.summary === 'string' ? entry.summary : null,
      evidenceRef: typeof entry?.evidenceRef === 'string' ? entry.evidenceRef : null,
      artifactId: typeof entry?.artifactId === 'string' ? entry.artifactId : null,
      updatedAt: typeof entry?.updatedAt === 'string' ? entry.updatedAt : null,
    };
  });

  const totalStages = stages.length;
  const completedStages = stages.filter((s) => s.done).length;
  const progressPct = totalStages > 0 ? Math.round((completedStages / totalStages) * 100) : task.status === 'done' ? 100 : 0;
  const currentStageId = stages.find((s) => !s.done)?.stageId ?? null;

  const now = nowIso();
  const sortedAllocs = [...taskAllocations].sort((a, b) => a.startAt.localeCompare(b.startAt));
  const nextAlloc =
    sortedAllocs.find((a) => a.endAt >= now) ?? sortedAllocs[sortedAllocs.length - 1] ?? null;

  return {
    task: {
      id: task.id,
      displayCode: task.displayCode,
      title: task.title,
      categoryDir: task.categoryDir,
      ownerPluginId: task.ownerPluginId,
      status: task.status,
      closureStatus: task.closureStatus,
      closureType: isClosureType(task.closureType) ? task.closureType : 'check',
      progress: task.progress,
      goalNote: task.goalNote,
      vaultPath: task.vaultPath,
      plannedStartAt: task.plannedStartAt,
      dueAt: task.dueAt,
      estimatedMinutes: task.estimatedMinutes,
      actualMinutes: task.actualMinutes,
      priority: task.priority,
      updatedAt: task.updatedAt,
    },
    stages,
    completedStages,
    totalStages,
    progressPct,
    currentStageId,
    artifacts: taskArtifacts.map((a) => ({
      id: a.id,
      artifactType: a.artifactType,
      title: a.title,
      vaultPath: a.vaultPath,
      mimeType: a.mimeType,
      createdAt: a.createdAt,
    })),
    linkedGoalIds,
    nextAllocation: nextAlloc
      ? {
          id: nextAlloc.id,
          startAt: nextAlloc.startAt,
          endAt: nextAlloc.endAt,
          locked: Boolean(nextAlloc.locked),
        }
      : null,
    recordVersion: pipelineRecord?.version ?? 0,
  };
}

function loadSpokeTaskItem(plugin: PluginManifestV3, taskId: string): SpokeTaskItem {
  const task = requirePluginTask(plugin, taskId);
  const record = getPluginRecord(plugin.id, PIPELINE_RECORD_TYPE, task.id);
  const taskArtifacts = db
    .select()
    .from(artifacts)
    .where(eq(artifacts.taskId, task.id))
    .orderBy(desc(artifacts.createdAt))
    .all();
  const goalLinks = db
    .select({ goalId: goalTasks.goalId })
    .from(goalTasks)
    .where(eq(goalTasks.taskId, task.id))
    .all();
  const taskAllocations = db
    .select()
    .from(scheduleAllocations)
    .where(eq(scheduleAllocations.taskId, task.id))
    .orderBy(asc(scheduleAllocations.startAt))
    .all();

  return buildSpokeTaskItem(
    plugin,
    task,
    record,
    taskArtifacts,
    goalLinks.map((g) => g.goalId),
    taskAllocations
  );
}

function parseHHMM(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

function dayOfWeekFromDateKey(dayKey: string): number {
  const [y, m, d] = dayKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function findNextAvailableSlot(durationMinutes: number): { startAt: string; endAt: string } {
  const prefs = getPersonalSchedulePrefs();
  const tz = config.appTimezone;
  const nowMs = Date.now();
  const roundedNowMs = Math.ceil(nowMs / 900_000) * 900_000;
  const windowStartIso = new Date(nowMs - 86_400_000).toISOString();
  const windowEndIso = new Date(nowMs + 15 * 86_400_000).toISOString();
  const existing = getCalendarWindow(windowStartIso, windowEndIso).map((a) => ({
    start: Date.parse(a.startAt),
    end: Date.parse(a.endAt),
  }));

  const todayKey = dateKeyInTimeZone(new Date(nowMs), tz);
  for (let dayOffset = 0; dayOffset < 14; dayOffset += 1) {
    const dayKey = addDaysToDateKey(todayKey, dayOffset);
    const dow = dayOfWeekFromDateKey(dayKey);
    const slots = dow === 0 || dow === 6 ? prefs.weekendSlots : prefs.weekdaySlots;
    for (const slot of slots) {
      const startMin = parseHHMM(slot.start);
      const endMin = parseHHMM(slot.end);
      for (let m = startMin; m + durationMinutes <= endMin; m += 15) {
        const candStartIso = zonedDateTimeToUtcIso(dayKey, Math.floor(m / 60), m % 60, tz);
        const candStartMs = Date.parse(candStartIso);
        if (candStartMs < roundedNowMs) continue;
        const candEndMs = candStartMs + durationMinutes * 60_000;
        const conflicts = existing.some((o) => o.start < candEndMs && candStartMs < o.end);
        if (!conflicts) {
          return {
            startAt: candStartIso,
            endAt: new Date(candEndMs).toISOString(),
          };
        }
      }
    }
  }

  throw new WorkPlatformError(
    ERROR_CODES.VALIDATION_ERROR,
    'NO_AVAILABLE_SCHEDULE_SLOT: 未来 14 天可支配时段内未找到无冲突空档',
    400
  );
}

export function getSpokeWorkspace(pluginId: string): SpokeWorkspace {
  const plugin = requirePlugin(pluginId);
  const allActiveTasks = db
    .select()
    .from(tasks)
    .where(isNull(tasks.deletedAt))
    .orderBy(desc(tasks.updatedAt))
    .all();
  const pluginTasks = allActiveTasks.filter((t) => taskBelongsToPlugin(t, plugin));

  const records = db
    .select()
    .from(pluginRecords)
    .where(
      and(
        eq(pluginRecords.pluginId, plugin.id),
        eq(pluginRecords.recordType, PIPELINE_RECORD_TYPE)
      )
    )
    .all();
  const recordByTask = new Map<string, typeof pluginRecords.$inferSelect>();
  for (const r of records) {
    if (r.taskId) recordByTask.set(r.taskId, r);
  }

  const allArtifacts = db.select().from(artifacts).orderBy(desc(artifacts.createdAt)).all();
  const artifactsByTask = new Map<string, Array<typeof artifacts.$inferSelect>>();
  for (const art of allArtifacts) {
    const arr = artifactsByTask.get(art.taskId) ?? [];
    arr.push(art);
    artifactsByTask.set(art.taskId, arr);
  }

  const allGoalLinks = db.select().from(goalTasks).all();
  const goalsByTask = new Map<string, string[]>();
  for (const link of allGoalLinks) {
    const arr = goalsByTask.get(link.taskId) ?? [];
    arr.push(link.goalId);
    goalsByTask.set(link.taskId, arr);
  }

  const allAllocations = db
    .select()
    .from(scheduleAllocations)
    .orderBy(asc(scheduleAllocations.startAt))
    .all();
  const allocsByTask = new Map<string, Array<typeof scheduleAllocations.$inferSelect>>();
  for (const alloc of allAllocations) {
    const arr = allocsByTask.get(alloc.taskId) ?? [];
    arr.push(alloc);
    allocsByTask.set(alloc.taskId, arr);
  }

  const items = pluginTasks.map((task) =>
    buildSpokeTaskItem(
      plugin,
      task,
      recordByTask.get(task.id) ?? null,
      artifactsByTask.get(task.id) ?? [],
      goalsByTask.get(task.id) ?? [],
      allocsByTask.get(task.id) ?? []
    )
  );

  const metrics = {
    totalTasks: items.length,
    activeTasks: items.filter((i) => !['done', 'canceled'].includes(i.task.status)).length,
    doneTasks: items.filter((i) => i.task.status === 'done').length,
    scheduledTasks: items.filter((i) => Boolean(i.nextAllocation)).length,
    totalArtifacts: items.reduce((sum, i) => sum + i.artifacts.length, 0),
  };

  const runtimeAgents = listRuntimeAgents()
    .filter((a) => a.pluginId === plugin.id)
    .map((a) => a.id);
  const runtimeSkills = listRuntimeSkills()
    .filter((s) => s.pluginId === plugin.id)
    .map((s) => s.id);

  return {
    plugin: stripPluginDir(plugin),
    metrics,
    tasks: items,
    runtimeAgents,
    runtimeSkills,
  };
}

export function createSpokeTask(pluginId: string, input: CreateSpokeTaskInput): SpokeTaskItem {
  const plugin = requirePlugin(pluginId);
  const categoryDir =
    plugin.categoryDir && CATEGORY_MAP[plugin.categoryDir] ? plugin.categoryDir : '09_其他';

  const created = createCategoryTask({
    categoryDir,
    title: input.title,
    goalNote: input.goalNote,
    priority: input.priority,
    estimatedMinutes: input.estimatedMinutes,
    dueAt: input.dueAt,
    tags: input.tags,
    ownerPluginId: plugin.id,
    actorType: 'user',
  });

  if (input.goalId) {
    linkTaskToGoal({ goalId: input.goalId, taskId: created.id });
  }

  if (plugin.pipeline?.stages?.length) {
    patchPluginRecord({
      pluginId: plugin.id,
      taskId: created.id,
      recordType: PIPELINE_RECORD_TYPE,
      patchJson: { stages: {} },
    });
  }

  projectTaskToVault(created.id);
  broadcastSse('plugin.pipeline_updated', {
    pluginId: plugin.id,
    taskId: created.id,
    action: 'task_created',
  });

  return loadSpokeTaskItem(plugin, created.id);
}

export function updateSpokeStage(
  pluginId: string,
  taskId: string,
  stageId: string,
  input: UpdateSpokeStageInput
): SpokeTaskItem {
  const plugin = requirePlugin(pluginId);
  const task = requirePluginTask(plugin, taskId);
  const stageDefs = plugin.pipeline?.stages ?? [];
  const stageDef = stageDefs.find((s) => s.stageId === stageId);
  if (!stageDef) {
    throw new WorkPlatformError(
      ERROR_CODES.NOT_FOUND,
      `STAGE_NOT_FOUND: ${stageId} in plugin ${plugin.id}`,
      404
    );
  }

  const closureType: ClosureType = input.closureType ?? stageDef.defaultClosureType ?? 'check';
  const trimmedRef = input.evidenceRef?.trim() ?? '';
  const trimmedSummary = input.summary?.trim() ?? '';

  if (input.done) {
    if (closureType === 'link') {
      let valid = false;
      try {
        const parsed = new URL(trimmedRef);
        valid = parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        valid = false;
      }
      if (!valid) {
        throw new WorkPlatformError(
          ERROR_CODES.VALIDATION_ERROR,
          'INVALID_STAGE_LINK_EVIDENCE: link 阶段完成必须提供合法的 http:// 或 https:// 链接',
          400
        );
      }
    } else if (closureType === 'file' && !trimmedRef) {
      throw new WorkPlatformError(
        ERROR_CODES.VALIDATION_ERROR,
        'STAGE_FILE_EVIDENCE_REQUIRED: file 阶段完成必须提供文件路径或产物引用',
        400
      );
    }
  }

  const existingRecord = getPluginRecord(plugin.id, PIPELINE_RECORD_TYPE, task.id);
  const prevStages = readStageMap(existingRecord);
  const prevEntry = prevStages[stageId] ?? {};
  const ts = nowIso();

  const nextStages: Record<string, RawStageEntry> = {
    ...prevStages,
    [stageId]: {
      ...prevEntry,
      done: input.done,
      completedAt: input.done ? prevEntry.completedAt ?? ts : null,
      closureType,
      summary: input.summary !== undefined ? trimmedSummary || null : prevEntry.summary ?? null,
      evidenceRef: input.evidenceRef !== undefined ? trimmedRef || null : prevEntry.evidenceRef ?? null,
      artifactId: prevEntry.artifactId ?? null,
      updatedAt: ts,
    },
  };

  try {
    patchPluginRecord({
      pluginId: plugin.id,
      taskId: task.id,
      recordType: PIPELINE_RECORD_TYPE,
      patchJson: { stages: nextStages },
      expectedVersion: input.expectedVersion,
    });
  } catch (err) {
    const msg = (err as Error).message;
    if (msg.startsWith('VERSION_CONFLICT')) {
      throw new WorkPlatformError(ERROR_CODES.CONFLICT, msg, 409);
    }
    throw err;
  }

  const completedCount = stageDefs.filter((s) => Boolean(nextStages[s.stageId]?.done)).length;
  const totalCount = stageDefs.length;
  const nextPending = stageDefs.find((s) => !nextStages[s.stageId]?.done) ?? null;

  const progressText =
    totalCount > 0
      ? `[${plugin.name}] 已完成 ${completedCount}/${totalCount} 阶段${
          nextPending ? `（下一步：${nextPending.name}）` : '（阶段全部完成，可提交任务闭环）'
        }`
      : task.progress;

  const nextConclusions = [...(task.conclusionsJson ?? [])];
  if (input.done && trimmedSummary) {
    const line = `[${stageDef.name}] ${trimmedSummary}`;
    if (!nextConclusions.includes(line)) {
      nextConclusions.push(line);
    }
  }

  const nextStatus = completedCount > 0 && task.status === 'todo' ? 'doing' : task.status;
  const updatedTask = db
    .update(tasks)
    .set({
      ownerPluginId: task.ownerPluginId ?? plugin.id,
      progress: progressText,
      status: nextStatus,
      startedAt: nextStatus === 'doing' ? task.startedAt ?? ts : task.startedAt,
      conclusionsJson: nextConclusions,
      version: task.version + 1,
      updatedAt: ts,
    })
    .where(eq(tasks.id, task.id))
    .returning()
    .get();

  projectTaskToVault(task.id);
  broadcastSse('task.updated', { taskId: task.id, task: updatedTask });
  broadcastSse('plugin.pipeline_updated', {
    pluginId: plugin.id,
    taskId: task.id,
    stageId,
    action: 'stage_updated',
  });

  return loadSpokeTaskItem(plugin, task.id);
}

export function pushSpokeTaskToSchedule(
  pluginId: string,
  taskId: string,
  input: PushSpokeTaskScheduleInput
) {
  const plugin = requirePlugin(pluginId);
  const task = requirePluginTask(plugin, taskId);
  const stageDef = input.stageId
    ? plugin.pipeline?.stages?.find((s) => s.stageId === input.stageId) ?? null
    : null;
  if (input.stageId && !stageDef) {
    throw new WorkPlatformError(
      ERROR_CODES.NOT_FOUND,
      `STAGE_NOT_FOUND: ${input.stageId} in plugin ${plugin.id}`,
      404
    );
  }

  const durationMinutes =
    input.durationMinutes ?? stageDef?.estimatedMinutes ?? task.estimatedMinutes ?? 60;

  let startAt: string;
  let endAt: string;
  if (input.startAt) {
    const startMs = Date.parse(input.startAt);
    if (!Number.isFinite(startMs)) {
      throw new WorkPlatformError(
        ERROR_CODES.VALIDATION_ERROR,
        'INVALID_START_AT: startAt must be a valid ISO datetime',
        400
      );
    }
    startAt = new Date(startMs).toISOString();
    endAt = new Date(startMs + durationMinutes * 60_000).toISOString();
  } else {
    const found = findNextAvailableSlot(durationMinutes);
    startAt = found.startAt;
    endAt = found.endAt;
  }

  const result = createScheduleAllocation({
    taskId: task.id,
    startAt,
    endAt,
    title: input.title ?? (stageDef ? `${task.title} · ${stageDef.name}` : task.title),
    note:
      input.note ??
      (stageDef
        ? `来自工坊「${plugin.name}」阶段：${stageDef.name}`
        : `来自工坊「${plugin.name}」`),
  });

  broadcastSse('plugin.pipeline_updated', {
    pluginId: plugin.id,
    taskId: task.id,
    stageId: stageDef?.stageId ?? null,
    action: 'schedule_pushed',
  });

  return {
    taskId: task.id,
    stageId: stageDef?.stageId ?? null,
    stageName: stageDef?.name ?? null,
    allocation: {
      id: result.allocation.id,
      taskId: result.allocation.taskId,
      startAt: result.allocation.startAt,
      endAt: result.allocation.endAt,
      locked: Boolean(result.allocation.locked),
    },
    conflicts: result.conflicts,
  };
}

export function registerSpokeArtifact(
  pluginId: string,
  taskId: string,
  input: RegisterSpokeArtifactInput
) {
  const plugin = requirePlugin(pluginId);
  const task = requirePluginTask(plugin, taskId);

  const stageDef = input.stageId
    ? plugin.pipeline?.stages?.find((s) => s.stageId === input.stageId) ?? null
    : null;
  if (input.stageId && !stageDef) {
    throw new WorkPlatformError(
      ERROR_CODES.NOT_FOUND,
      `STAGE_NOT_FOUND: ${input.stageId} in plugin ${plugin.id}`,
      404
    );
  }

  const artifactType = input.artifactType ?? stageDef?.artifactType ?? 'spoke_artifact';
  let createdArtifact: typeof artifacts.$inferSelect;

  if (input.fileName && input.content !== undefined) {
    const cleanName = input.fileName.trim();
    if (
      cleanName.includes('..') ||
      cleanName.startsWith('.') ||
      !SAFE_ARTIFACT_FILENAME_RE.test(cleanName)
    ) {
      throw new WorkPlatformError(
        ERROR_CODES.VALIDATION_ERROR,
        `INVALID_ARTIFACT_FILENAME: ${cleanName}`,
        400
      );
    }
    try {
      createdArtifact = saveTaskMarkdownArtifact({
        taskId: task.id,
        relFileName: cleanName,
        title: input.title,
        content: input.content,
        artifactType,
      });
    } catch (err) {
      throw new WorkPlatformError(ERROR_CODES.VALIDATION_ERROR, (err as Error).message, 400);
    }
  } else {
    const rawPath = (input.vaultPath ?? '').replaceAll('\\', '/').trim();
    if (!rawPath || rawPath.startsWith('/') || /^[A-Za-z]:/.test(rawPath) || rawPath.includes('..')) {
      throw new WorkPlatformError(
        ERROR_CODES.VALIDATION_ERROR,
        `INVALID_ARTIFACT_VAULT_PATH: ${rawPath}`,
        400
      );
    }
    const resolved = path.resolve(config.vaultRoot, rawPath);
    if (!isInsideDir(config.vaultRoot, resolved)) {
      throw new WorkPlatformError(
        ERROR_CODES.VALIDATION_ERROR,
        `Security violation: artifact path escapes VAULT_ROOT (${rawPath})`,
        400
      );
    }
    try {
      createdArtifact = registerArtifact({
        taskId: task.id,
        artifactType,
        title: input.title,
        vaultPath: rawPath,
        createdBy: 'user',
      });
    } catch (err) {
      throw new WorkPlatformError(ERROR_CODES.VALIDATION_ERROR, (err as Error).message, 400);
    }
  }

  if (stageDef) {
    const existingRecord = getPluginRecord(plugin.id, PIPELINE_RECORD_TYPE, task.id);
    const prevStages = readStageMap(existingRecord);
    const prevEntry = prevStages[stageDef.stageId] ?? {};
    patchPluginRecord({
      pluginId: plugin.id,
      taskId: task.id,
      recordType: PIPELINE_RECORD_TYPE,
      patchJson: {
        stages: {
          ...prevStages,
          [stageDef.stageId]: {
            ...prevEntry,
            artifactId: createdArtifact.id,
            evidenceRef: prevEntry.evidenceRef ?? createdArtifact.vaultPath,
            closureType: prevEntry.closureType ?? stageDef.defaultClosureType,
            done: prevEntry.done ?? false,
            updatedAt: nowIso(),
          },
        },
      },
    });
  }

  projectTaskToVault(task.id);
  broadcastSse('plugin.pipeline_updated', {
    pluginId: plugin.id,
    taskId: task.id,
    stageId: stageDef?.stageId ?? null,
    action: 'artifact_registered',
  });

  return {
    artifact: {
      id: createdArtifact.id,
      artifactType: createdArtifact.artifactType,
      title: createdArtifact.title,
      vaultPath: createdArtifact.vaultPath,
      mimeType: createdArtifact.mimeType,
      createdAt: createdArtifact.createdAt,
    },
    item: loadSpokeTaskItem(plugin, task.id),
  };
}

export async function triggerSpokeStageAi(
  pluginId: string,
  taskId: string,
  input: TriggerSpokeStageAiInput
) {
  const plugin = requirePlugin(pluginId);
  const task = requirePluginTask(plugin, taskId);
  const stageDef = plugin.pipeline?.stages?.find((s) => s.stageId === input.stageId);
  if (!stageDef) {
    throw new WorkPlatformError(
      ERROR_CODES.NOT_FOUND,
      `STAGE_NOT_FOUND: ${input.stageId} in plugin ${plugin.id}`,
      404
    );
  }

  const agentId =
    stageDef.agentId ?? plugin.events?.onTaskPromoted?.agentProfile ?? 'general_executor_agent';
  const skillId = stageDef.skillId ?? null;

  const existingSession = db
    .select()
    .from(aiSessions)
    .where(and(eq(aiSessions.taskId, task.id), eq(aiSessions.status, 'active')))
    .orderBy(desc(aiSessions.updatedAt))
    .get();

  const session =
    existingSession ??
    createSession({
      taskId: task.id,
      agentProfile: agentId,
      title: `[${plugin.name}] ${task.title} · ${stageDef.name}`,
      topicGroup: plugin.name,
    });

  projectTaskToVault(task.id);

  const prompt = [
    `请作为工坊「${plugin.name}」的协作助手，协助推进以下流水线阶段：`,
    `- 任务：${task.displayCode} · ${task.title}`,
    `- 阶段：${stageDef.name} (${stageDef.stageId})`,
    stageDef.description ? `- 阶段目标：${stageDef.description}` : '',
    skillId ? `- 参考技能：${skillId}` : '',
    `- 上下文路径：${task.vaultPath}/CONTEXT.md`,
    input.prompt?.trim() ? `\n补充说明：\n${input.prompt.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  let workerDispatched = false;
  let workerError: string | null = null;
  if (input.runTurn !== false) {
    try {
      await handleUserChatTurn({
        sessionId: session.id,
        content: prompt,
        agentId,
      });
      workerDispatched = true;
    } catch (err) {
      workerDispatched = false;
      workerError = (err as Error).message;
    }
  }

  broadcastSse('plugin.pipeline_updated', {
    pluginId: plugin.id,
    taskId: task.id,
    stageId: stageDef.stageId,
    action: 'ai_prep_triggered',
  });

  return {
    sessionId: session.id,
    taskId: task.id,
    stageId: stageDef.stageId,
    agentId,
    skillId,
    prompt,
    workerDispatched,
    workerError,
  };
}
