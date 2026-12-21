import { db } from '../db/index.js';
import {
  tasks,
  acceptanceEvidence,
  knowledgeSources,
  memories,
  scheduleAllocations,
  timeEntries,
} from '../db/schema.js';
import { addDaysToDateKey, dateKeyInTimeZone, zonedDateTimeToUtcIso, type ReviewWindowInput, type ReviewSuggestionItem } from '@workplatform/shared';
import { CATEGORY_MAP, config, nowIso } from '../config.js';
import { listGoals } from './goal-service.js';
import { proposeCandidateMemory } from './memory-service.js';

export interface ReviewPlanVsActualPoint {
  label: string;
  plannedHours: number;
  actualHours: number;
}

export interface ActionReviewMetrics {
  window: { startDate: string; endDate: string };
  generatedAt: string;
  summary: {
    totalTasks: number;
    completedCount: number;
    doingCount: number;
    todoCount: number;
    inboxCount: number;
    completionRatePct: number;
    verifiedEvidenceCount: number;
    knowledgeSourcesIndexed: number;
    confirmedMemoriesCount: number;
    inferredMemoriesCount: number;
  };
  timeVariance: {
    tasksWithEstimateCount: number;
    totalEstimatedMinutes: number;
    totalActualMinutes: number;
    totalPlannedMinutes: number;
    missingTimeCount: number;
    varianceMinutes: number | null;
  };
  byCategory: Array<{
    categoryDir: string;
    label: string;
    total: number;
    completed: number;
    doing: number;
    completionRatePct: number;
  }>;
  rescheduleHotspots: Array<{
    id: string;
    displayCode: string;
    title: string;
    categoryDir: string;
    rescheduleCount: number;
    status: string;
  }>;
  recentClosureHighlights: Array<{
    id: string;
    displayCode: string;
    title: string;
    categoryDir: string;
    closureSummary: string;
    completedAt: string | null;
  }>;
  goalProgress: Array<{
    id: string;
    title: string;
    status: string;
    progressPct: number;
    expectedProgressPct: number;
    linkedTaskCount: number;
  }>;
  planVsActualSeries: ReviewPlanVsActualPoint[];
  suggestions: ReviewSuggestionItem[];
}

function boundary(value: string, zone: string, inclusiveEnd = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(value).toISOString();
  const key = inclusiveEnd ? addDaysToDateKey(value, 1) : value;
  const midnight = zonedDateTimeToUtcIso(key, 0, 0, zone);
  return inclusiveEnd ? new Date(Date.parse(midnight) - 1).toISOString() : midnight;
}

type Interval = { start: number; end: number };

function minutesWithin(rows: Interval[], from: number, until: number) {
  return rows.reduce((sum, row) =>
    sum + Math.max(0, Math.min(row.end, until) - Math.max(row.start, from)), 0) / 60000;
}

function roundHours(minutes: number): number {
  return Math.round((minutes / 60) * 10) / 10;
}

function computeExpectedProgressPct(
  startDate: string | null,
  targetDate: string | null,
  nowMs: number
): number {
  if (!startDate || !targetDate) return 50;
  const s = Date.parse(startDate);
  const t = Date.parse(targetDate);
  if (!Number.isFinite(s) || !Number.isFinite(t) || t <= s) return 50;
  return Math.max(0, Math.min(100, Math.round(((nowMs - s) / (t - s)) * 100)));
}

function buildPlanVsActualSeries(
  from: number, until: number, zone: string, planned: Interval[], actual: Interval[]
): ReviewPlanVsActualPoint[] {
  const first = dateKeyInTimeZone(new Date(from), zone);
  const last = dateKeyInTimeZone(new Date(until - 1), zone);
  const days = Math.round((Date.parse(last) - Date.parse(first)) / 86400000) + 1;
  const count = days <= 10 ? days : days <= 45 ? 4 : 3;
  const edges = [from];
  for (let i = 1; i < count; i++) {
    let key = addDaysToDateKey(first, Math.floor(i * days / count));
    if (days >= 89 && days <= 92 && first.endsWith('-01')) {
      const month = new Date(first);
      month.setUTCMonth(month.getUTCMonth() + i);
      key = month.toISOString().slice(0, 10);
    }
    edges.push(Date.parse(boundary(key, zone)));
  }
  edges.push(until);
  return edges.slice(0, -1).map((start, i) => {
    const [, month, day] = dateKeyInTimeZone(new Date(start), zone).split('-').map(Number);
    return {
      label: days >= 89 && days <= 92 && first.endsWith('-01') ? month + '月' : month + '/' + day,
      plannedHours: roundHours(minutesWithin(planned, start, edges[i + 1])),
      actualHours: roundHours(minutesWithin(actual, start, edges[i + 1])),
    };
  });
}

export function aggregateActionReview(input?: ReviewWindowInput & {
  categories?: string[];
}): ActionReviewMetrics {
  const now = new Date();
  const endDate = input?.endDate || now.toISOString();
  const startDate =
    input?.startDate || new Date(now.getTime() - 30 * 24 * 3600 * 1000).toISOString();
  const zone = input?.timeZone ?? config.appTimezone;
  const startBound = boundary(startDate, zone);
  const endBound = boundary(endDate, zone, true);
  const from = Date.parse(startBound);
  const until = Date.parse(endBound) + 1;
  const inRange = (value: string | null) => !!value && Date.parse(value) >= from && Date.parse(value) < until;

  const visibleTasks = db
    .select()
    .from(tasks)
    .all()
    .filter((t) => !t.deletedAt)
    .filter((t) => {
      if (input?.categories && input.categories.length > 0) {
        return input.categories.includes(t.categoryDir);
      }
      return true;
    });
  const allTasks = visibleTasks.filter(t => t.status === 'done'
    ? inRange(t.completedAt)
    : inRange(t.createdAt) || inRange(t.updatedAt));

  const completed = allTasks.filter((t) => t.status === 'done');
  const doing = allTasks.filter((t) => t.status === 'doing');
  const todo = allTasks.filter((t) => t.status === 'todo');
  const inbox = allTasks.filter((t) => t.status === 'inbox');

  const completionRatePct =
    allTasks.length > 0 ? Math.round((completed.length / allTasks.length) * 100) : 0;

  const ids = new Set(visibleTasks.map(t => t.id));
  const included = (id: string | null) => !input?.categories?.length || (!!id && ids.has(id));
  const planned = db.select().from(scheduleAllocations).all().filter(a => included(a.taskId))
    .map(a => ({ start: Date.parse(a.startAt), end: Date.parse(a.endAt) }));
  const entries = db.select().from(timeEntries).all().filter(e => included(e.taskId) && e.durationSecs > 0);
  const recorded = new Set(entries.map(e => e.taskId));
  const actual = entries.map(e => {
    const start = Date.parse(e.startedAt);
    return { start, end: start + e.durationSecs * 1000 };
  });
  const missingTimeCount = completed.filter(t => !recorded.has(t.id)).length;
  const estCount = completed.filter(t => t.estimatedMinutes != null).length;
  const estimated = completed.reduce((sum, t) => sum + (t.estimatedMinutes ?? 0), 0);
  const plannedMinutes = Math.round(minutesWithin(planned, from, until));
  const actualMinutes = Math.round(minutesWithin(actual, from, until));
  const variance = plannedMinutes && actualMinutes && !missingTimeCount
    ? actualMinutes - plannedMinutes : null;

  const allEvidence = db.select().from(acceptanceEvidence).all();
  const verifiedEvidenceCount = allEvidence.filter(
    (e) =>
      e.verificationStatus === 'accepted' &&
      e.createdAt >= startBound &&
      e.createdAt <= endBound
  ).length;

  const kbSources = db
    .select()
    .from(knowledgeSources)
    .all()
    .filter((k) => k.createdAt >= startBound && k.createdAt <= endBound);

  const allMemories = db.select().from(memories).all();
  const confirmedMemoriesCount = allMemories.filter(
    (m) => m.confirmationStatus === 'user_confirmed'
  ).length;
  const inferredMemoriesCount = allMemories.filter(
    (m) => m.confirmationStatus === 'inferred'
  ).length;

  const byCategory = Object.entries(CATEGORY_MAP)
    .map(([catDir, meta]) => {
      const subset = allTasks.filter((t) => t.categoryDir === catDir);
      const doneSub = subset.filter((t) => t.status === 'done');
      const doingSub = subset.filter((t) => t.status === 'doing');
      return {
        categoryDir: catDir,
        label: meta.label,
        total: subset.length,
        completed: doneSub.length,
        doing: doingSub.length,
        completionRatePct: subset.length > 0 ? Math.round((doneSub.length / subset.length) * 100) : 0,
      };
    })
    .filter((row) => row.total > 0);

  const rescheduleHotspots = allTasks
    .filter((t) => t.rescheduleCount > 0)
    .sort((a, b) => b.rescheduleCount - a.rescheduleCount)
    .slice(0, 6)
    .map((t) => ({
      id: t.id,
      displayCode: t.displayCode,
      title: t.title,
      categoryDir: t.categoryDir,
      rescheduleCount: t.rescheduleCount,
      status: t.status,
    }));

  const recentClosureHighlights = completed
    .filter((t) => Boolean(t.closureSummary))
    .sort((a, b) => Date.parse(b.completedAt!) - Date.parse(a.completedAt!))
    .slice(0, 8)
    .map((t) => ({
      id: t.id,
      displayCode: t.displayCode,
      title: t.title,
      categoryDir: t.categoryDir,
      closureSummary: t.closureSummary || '',
      completedAt: t.completedAt,
    }));

  const nowMs = now.getTime();
  const goalProgress = listGoals().map((g) => ({
    id: g.id,
    title: g.title,
    status: g.status,
    progressPct: g.progressPct,
    expectedProgressPct: computeExpectedProgressPct(g.startDate, g.targetDate, nowMs),
    linkedTaskCount: g.linkedTaskCount,
  }));

  const planVsActualSeries = buildPlanVsActualSeries(from, until, zone, planned, actual);

  const suggestions: ReviewSuggestionItem[] = [];
  if (rescheduleHotspots.length > 0) {
    const top = rescheduleHotspots[0];
    suggestions.push({
      id: `sug_hotspot_${top.id}`,
      title: `拆分高频改期任务「${top.title}」为 30 分钟启动动作`,
      scope: `该任务已改期 ${top.rescheduleCount} 次 · 可沉淀为长期排期约束`,
      actionType: 'propose_memory',
      memoryContent: `遇到改期超过 ${top.rescheduleCount} 次的任务（如「${top.title}」）时，先拆分为 30 分钟最小验证动作再排入日程。`,
    });
  }
  const laggingGoal = goalProgress.find((g) => g.progressPct + 15 < g.expectedProgressPct);
  if (laggingGoal) {
    suggestions.push({
      id: `sug_goal_${laggingGoal.id}`,
      title: `为「${laggingGoal.title}」补齐本周关键行动`,
      scope: `当前进度 ${laggingGoal.progressPct}%，低于应达 ${laggingGoal.expectedProgressPct}%`,
      actionType: 'open_goals',
    });
  }
  if (variance !== null && variance > 30) {
    suggestions.push({
      id: 'sug_time_buffer',
      title: '给同类专注任务预留 20% 缓冲时间',
      scope: `实际投入比计划多出 ${Math.round(((variance) / 60) * 10) / 10} 小时`,
      actionType: 'propose_memory',
      memoryContent: `排期缓冲规则：本周期实际耗时超出计划 ${variance} 分钟，后续同类型任务估时上浮 20%。`,
    });
  }
  if (suggestions.length === 0) {
    suggestions.push({
      id: 'sug_keep_rhythm',
      title: '保持当前执行节奏，锁定本周核心专注时段',
      scope: variance === null ? '计划或计时记录不完整，建议先补录' :
        `本周期完成率 ${completionRatePct}% · 无严重改期或超支`,
      actionType: 'open_schedule',
    });
  }

  // Match the memory service's global procedural deduplication key.
  const active = allMemories.filter(m => m.scope === 'global' && m.type === 'procedural' && !m.validUntil)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  for (const suggestion of suggestions) {
    if (!suggestion.memoryContent) continue;
    const matching = active.filter(m => m.content.trim() === suggestion.memoryContent);
    const memory = matching.find(m => m.confirmationStatus !== 'rejected') ??
      matching.find(m => m.sourceType === 'action_review' && m.sourceId === suggestion.id);
    const status = memory?.confirmationStatus;
    if (memory && (status === 'inferred' || status === 'user_confirmed' || status === 'rejected')) {
      suggestion.memoryId = memory.id;
      suggestion.memoryStatus = status;
    }
  }

  return {
    window: { startDate, endDate },
    generatedAt: nowIso(),
    summary: {
      totalTasks: allTasks.length,
      completedCount: completed.length,
      doingCount: doing.length,
      todoCount: todo.length,
      inboxCount: inbox.length,
      completionRatePct,
      verifiedEvidenceCount,
      knowledgeSourcesIndexed: kbSources.length,
      confirmedMemoriesCount,
      inferredMemoriesCount,
    },
    timeVariance: {
      tasksWithEstimateCount: estCount,
      totalEstimatedMinutes: estimated,
      totalPlannedMinutes: plannedMinutes,
      missingTimeCount,
      totalActualMinutes: actualMinutes,
      varianceMinutes: variance,
    },
    byCategory,
    rescheduleHotspots,
    recentClosureHighlights,
    goalProgress,
    planVsActualSeries,
    suggestions,
  };
}

/**
 * 确定性行动复盘（Phase 1 替代旧 review_analyst_graph）：
 * - 所有数字仅来自 aggregateActionReview 的 SQL 事实；
 * - 不调用 LLM 生成指标；
 * - 仅沉淀一条 inferred 程序性记忆候选，仍需用户确认。
 */
export function generateActionReview(input?: ReviewWindowInput) {
  const metrics = aggregateActionReview(input);
  const summary = metrics.summary;
  const hotspot = metrics.rescheduleHotspots[0];
  const hotspotStr = hotspot
    ? `高频改期任务：${hotspot.displayCode}（改期 ${hotspot.rescheduleCount} 次）`
    : '本周期无多次改期积压任务';

  const narrative =
    `### 跨周期行动复盘分析（确定性 SQL 事实驱动）\n\n` +
    `- **整体闭环率**：共追踪 ${summary.totalTasks} 项任务，已完成 ${summary.completedCount} 项` +
    `（完成率 **${summary.completionRatePct}%**），累计归档验收证据 ${summary.verifiedEvidenceCount} 条。\n` +
    `- **知识与记忆沉淀**：新增知识库来源 ${summary.knowledgeSourcesIndexed} 份，当前已确认长期记忆 ${summary.confirmedMemoriesCount} 条。\n` +
    `- **风险焦点**：${hotspotStr}。建议下周期将单次专注块控制在 90 分钟以内并锁定关键路径。`;

  const proposedMemory = proposeCandidateMemory({
    scope: 'global',
    type: 'procedural',
    content:
      `周期复盘沉淀（完成率 ${summary.completionRatePct}%）：` +
      '单次排期严格限制在每日精力预算内，连续改期超过 2 次的任务必须拆分为 30 分钟最小验证动作。',
    sourceType: 'action_review',
    confidence: 0.85,
  });

  return { metrics, narrative, proposedMemory };
}
