import { db } from '../db/index.js';
import {
  tasks,
  acceptanceEvidence,
  knowledgeSources,
  memories,
} from '../db/schema.js';
import { CATEGORY_MAP, nowIso } from '../config.js';
import { listGoals } from './goal-service.js';
import { proposeCandidateMemory } from './memory-service.js';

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
    linkedTaskCount: number;
  }>;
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
    .filter((t) => t.updatedAt >= startDate || t.createdAt >= startDate);

  const completed = allTasks.filter((t) => t.status === 'done');
  const doing = allTasks.filter((t) => t.status === 'doing');
  const todo = allTasks.filter((t) => t.status === 'todo');
  const inbox = allTasks.filter((t) => t.status === 'inbox');

  const completionRatePct =
    allTasks.length > 0 ? Math.round((completed.length / allTasks.length) * 100) : 0;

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

  const allEvidence = db.select().from(acceptanceEvidence).all();
  const verifiedEvidenceCount = allEvidence.filter(
    (e) => e.verificationStatus === 'accepted' && e.createdAt >= startDate
  ).length;

  const kbSources = db
    .select()
    .from(knowledgeSources)
    .all()
    .filter((k) => k.createdAt >= startDate);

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

  const goalProgress = listGoals().map((g) => ({
    id: g.id,
    title: g.title,
    status: g.status,
    progressPct: g.progressPct,
    linkedTaskCount: g.linkedTaskCount,
  }));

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
      totalEstimatedMinutes: totalEst,
      totalActualMinutes: totalAct,
      varianceMinutes: totalAct - totalEst,
    },
    byCategory,
    rescheduleHotspots,
    recentClosureHighlights,
    goalProgress,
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
