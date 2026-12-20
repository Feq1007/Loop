import { db } from '../db/index.js';
import {
  tasks,
  acceptanceEvidence,
  knowledgeSources,
  memories,
  scheduleAllocations,
  timeEntries,
} from '../db/schema.js';
import { CATEGORY_MAP, nowIso } from '../config.js';
import { listGoals } from './goal-service.js';
import { proposeCandidateMemory } from './memory-service.js';

export interface ReviewPlanVsActualPoint {
  label: string;
  plannedHours: number;
  actualHours: number;
}

export interface ReviewSuggestionItem {
  id: string;
  title: string;
  scope: string;
  actionType: 'propose_memory' | 'open_schedule' | 'open_goals' | 'open_execute';
  memoryContent?: string;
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
    varianceMinutes: number;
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

function normalizeStartBound(value: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00.000Z` : value;
}

function normalizeEndBound(value: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T23:59:59.999Z` : value;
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
  startBound: string,
  endBound: string,
  allocs: Array<{ startAt: string; endAt: string }>,
  entries: Array<{ startedAt: string; durationSecs: number }>
): ReviewPlanVsActualPoint[] {
  const startMs = Date.parse(startBound);
  const endMs = Date.parse(endBound);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return [];

  const spanDays = (endMs - startMs) / 86_400_000;
  const bucketCount = spanDays <= 10 ? 7 : spanDays <= 45 ? 4 : 3;
  const bucketMs = (endMs - startMs) / bucketCount;

  const points: Array<{ label: string; plannedMins: number; actualMins: number }> = [];
  for (let i = 0; i < bucketCount; i += 1) {
    const bStart = new Date(startMs + i * bucketMs);
    let label: string;
    if (bucketCount === 7) {
      label = `${bStart.getUTCMonth() + 1}/${bStart.getUTCDate()}`;
    } else if (bucketCount === 4) {
      label = `第${i + 1}周`;
    } else {
      label = `${bStart.getUTCMonth() + 1}月`;
    }
    points.push({ label, plannedMins: 0, actualMins: 0 });
  }

  for (const a of allocs) {
    const aStart = Date.parse(a.startAt);
    const aEnd = Date.parse(a.endAt);
    if (!Number.isFinite(aStart) || !Number.isFinite(aEnd) || aEnd <= aStart) continue;
    const idx = Math.max(0, Math.min(bucketCount - 1, Math.floor((aStart - startMs) / bucketMs)));
    points[idx].plannedMins += Math.max(0, (aEnd - aStart) / 60_000);
  }

  for (const e of entries) {
    const eStart = Date.parse(e.startedAt);
    if (!Number.isFinite(eStart)) continue;
    const idx = Math.max(0, Math.min(bucketCount - 1, Math.floor((eStart - startMs) / bucketMs)));
    points[idx].actualMins += Math.max(0, (e.durationSecs || 0) / 60);
  }

  return points.map((p) => ({
    label: p.label,
    plannedHours: roundHours(p.plannedMins),
    actualHours: roundHours(p.actualMins),
  }));
}

/**
 * 零幻觉确定性 SQL 跨周期行动复盘聚合器
 * 所有数字均直接来自 SQLite 业务事实表，严禁大模型凭空估算指标。
 */
export function aggregateActionReview(input?: {
  startDate?: string;
  endDate?: string;
  categories?: string[];
}): ActionReviewMetrics {
  const now = new Date();
  const endDate = input?.endDate || now.toISOString();
  const startDate =
    input?.startDate || new Date(now.getTime() - 30 * 24 * 3600 * 1000).toISOString();
  const startBound = normalizeStartBound(startDate);
  const endBound = normalizeEndBound(endDate);

  const allTasks = db
    .select()
    .from(tasks)
    .all()
    .filter((t) => !t.deletedAt)
    .filter((t) => {
      if (input?.categories && input.categories.length > 0) {
        return input.categories.includes(t.categoryDir);
      }
      return true;
    })
    .filter(
      (t) =>
        (t.updatedAt >= startBound && t.updatedAt <= endBound) ||
        (t.createdAt >= startBound && t.createdAt <= endBound)
    );

  const completed = allTasks.filter((t) => t.status === 'done');
  const doing = allTasks.filter((t) => t.status === 'doing');
  const todo = allTasks.filter((t) => t.status === 'todo');
  const inbox = allTasks.filter((t) => t.status === 'inbox');

  const completionRatePct =
    allTasks.length > 0 ? Math.round((completed.length / allTasks.length) * 100) : 0;

  const windowAllocs = db
    .select()
    .from(scheduleAllocations)
    .all()
    .filter((a) => a.startAt >= startBound && a.startAt <= endBound);
  const windowTimeEntries = db
    .select()
    .from(timeEntries)
    .all()
    .filter((e) => e.startedAt >= startBound && e.startedAt <= endBound);

  let estCount = 0;
  let totalEst = 0;
  let totalAct = 0;
  for (const t of completed) {
    if (t.estimatedMinutes) {
      estCount++;
      totalEst += t.estimatedMinutes;
      totalAct += t.actualMinutes ?? t.estimatedMinutes;
    }
  }
  const plannedFromAllocs = windowAllocs.reduce((sum, a) => {
    const mins = Math.max(0, (Date.parse(a.endAt) - Date.parse(a.startAt)) / 60_000);
    return sum + mins;
  }, 0);
  const actualFromEntries = windowTimeEntries.reduce((sum, e) => sum + (e.durationSecs || 0) / 60, 0);
  const effectiveEst = Math.round(plannedFromAllocs > 0 ? plannedFromAllocs : totalEst);
  const effectiveAct = Math.round(actualFromEntries > 0 ? actualFromEntries : totalAct);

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

  const planVsActualSeries = buildPlanVsActualSeries(
    startBound,
    endBound,
    windowAllocs,
    windowTimeEntries
  );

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
  if (effectiveAct - effectiveEst > 30) {
    suggestions.push({
      id: 'sug_time_buffer',
      title: '给同类专注任务预留 20% 缓冲时间',
      scope: `实际投入比计划多出 ${Math.round(((effectiveAct - effectiveEst) / 60) * 10) / 10} 小时`,
      actionType: 'propose_memory',
      memoryContent: `排期缓冲规则：本周期实际耗时超出计划 ${effectiveAct - effectiveEst} 分钟，后续同类型任务估时上浮 20%。`,
    });
  }
  if (suggestions.length === 0) {
    suggestions.push({
      id: 'sug_keep_rhythm',
      title: '保持当前执行节奏，锁定本周核心专注时段',
      scope: `本周期完成率 ${completionRatePct}% · 无严重改期或超支`,
      actionType: 'open_schedule',
    });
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
      totalEstimatedMinutes: effectiveEst,
      totalActualMinutes: effectiveAct,
      varianceMinutes: effectiveAct - effectiveEst,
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
export function generateActionReview(input?: { startDate?: string; endDate?: string }) {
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
