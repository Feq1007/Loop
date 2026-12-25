import { eq, isNull, and } from 'drizzle-orm';
import {
  dateKeyInTimeZone,
  isInboxFlash,
  type DailyPlanResult,
  type DeferralCandidate,
  type GenerateDailyPlanInput,
  type GoalHealthItem,
  type PersonaSummary,
  type PluginPulseItem,
  type TopFocusRecommendation,
  type UserLiveBrief,
} from '@workplatform/shared';
import { db } from '../db/index.js';
import {
  goals,
  goalTasks,
  memories,
  pluginRecords,
  scheduleAllocations,
  tasks,
  timeEntries,
} from '../db/schema.js';
import { config, nowIso } from '../config.js';
import { createProposal } from '../ai-control/proposals/proposal-service.js';
import { listPlugins } from '../plugins/plugin-host.js';
import { listGoals } from './goal-service.js';
import { getPersonalSchedulePrefs, proposeDeterministicSchedule } from './scheduler-service.js';
import { evaluateSentinelAlerts } from './sentinel-service.js';
import { updateTaskFields } from './task-service.js';

const PINNED_TODAY_TAG = '今日置顶';
const MAX_BRIEF_MARKDOWN_CHARS = 2600;
const HOBBY_RE = /爱好|兴趣|喜欢|热爱|摄影|阅读|读书|看书|游戏|音乐|视频|健身|运动|旅行|咖啡|电影|动漫|创作|画画|跑步|徒步/;
const HABIT_RE = /节奏|习惯|上午|下午|晚上|晚间|时段|番茄|专注|精力|不早于|作息|睡眠|早起|熬夜|工作日|周末|每周|每天|深度/;
const BOUNDARY_RE = /禁止|不要|必须|原则|雷区|红线|讨厌|拒绝|底线|审批|确认|不许|避免|严禁|不能/;

function clipLine(text: string, maxLen = 110): string {
  const oneLine = text.replace(/\s+/g, ' ').trim();
  return oneLine.length > maxLen ? `${oneLine.slice(0, maxLen - 1)}…` : oneLine;
}

function isOpenActionTask(t: typeof tasks.$inferSelect): boolean {
  return (
    !t.deletedAt &&
    !isInboxFlash(t) &&
    t.status !== 'done' &&
    t.status !== 'canceled' &&
    t.status !== 'archived'
  );
}

function buildPersonaSummary(): PersonaSummary {
  const rows = db
    .select()
    .from(memories)
    .where(and(eq(memories.confirmationStatus, 'user_confirmed'), isNull(memories.validUntil)))
    .all();

  const hobbiesAndInterests: string[] = [];
  const workHabitsAndRhythm: string[] = [];
  const boundariesAndRules: string[] = [];
  const generalFacts: string[] = [];

  for (const row of rows) {
    const line = clipLine(row.content);
    if (!line) continue;
    if (BOUNDARY_RE.test(row.content)) {
      if (boundariesAndRules.length < 6) boundariesAndRules.push(line);
    } else if (
      HOBBY_RE.test(row.content) ||
      row.scope === 'video-studio' ||
      row.scope === 'reading' ||
      row.scope === 'hobby' ||
      row.scope === 'interests'
    ) {
      if (hobbiesAndInterests.length < 6) hobbiesAndInterests.push(line);
    } else if (HABIT_RE.test(row.content) || row.type === 'procedural') {
      if (workHabitsAndRhythm.length < 6) workHabitsAndRhythm.push(line);
    } else {
      if (generalFacts.length < 6) generalFacts.push(line);
    }
  }

  return {
    totalConfirmedMemories: rows.length,
    hobbiesAndInterests,
    workHabitsAndRhythm,
    boundariesAndRules,
    generalFacts,
  };
}

function durationMinutes(startAt: string, endAt: string): number {
  const s = Date.parse(startAt);
  const e = Date.parse(endAt);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return 0;
  return Math.round((e - s) / 60_000);
}

export function buildUserLiveBrief(): UserLiveBrief {
  const nowMs = Date.now();
  const generatedAt = nowIso();
  const todayKey = dateKeyInTimeZone(new Date(nowMs), config.appTimezone);
  const threeDaysEndMs = nowMs + 3 * 24 * 3600 * 1000;
  const sevenDaysAgoMs = nowMs - 7 * 24 * 3600 * 1000;

  const prefs = getPersonalSchedulePrefs();
  const persona = buildPersonaSummary();

  const allTasks = db.select().from(tasks).all().filter((t) => !t.deletedAt);
  const taskMap = new Map(allTasks.map((t) => [t.id, t]));
  const allGoalsRaw = db.select().from(goals).all();
  const goalSummaries = listGoals();
  const goalSummaryMap = new Map(goalSummaries.map((g) => [g.id, g]));
  const allLinks = db.select().from(goalTasks).all();
  const allAllocations = db.select().from(scheduleAllocations).all();
  const allTimeEntries = db.select().from(timeEntries).all();

  const taskGoalMap = new Map<string, { id: string; title: string; priority: number }>();
  const activeGoals = allGoalsRaw.filter((g) => g.status === 'active');
  const activeGoalMap = new Map(activeGoals.map((g) => [g.id, g]));

  for (const link of allLinks) {
    const g = activeGoalMap.get(link.goalId);
    if (!g) continue;
    const prev = taskGoalMap.get(link.taskId);
    if (!prev || g.priority > prev.priority) {
      taskGoalMap.set(link.taskId, { id: g.id, title: g.title, priority: g.priority });
    }
  }

  let todayPlannedMinutes = 0;
  const scheduledTodayTaskIds = new Set<string>();
  for (const alloc of allAllocations) {
    const startMs = Date.parse(alloc.startAt);
    if (!Number.isFinite(startMs)) continue;
    const allocDay = dateKeyInTimeZone(new Date(startMs), config.appTimezone);
    if (allocDay === todayKey) {
      todayPlannedMinutes += durationMinutes(alloc.startAt, alloc.endAt);
      scheduledTodayTaskIds.add(alloc.taskId);
    }
  }

  const goalHealth: GoalHealthItem[] = activeGoals.map((g) => {
    const linkedIds = allLinks
      .filter((l) => l.goalId === g.id)
      .map((l) => l.taskId)
      .filter((tid) => taskMap.has(tid));
    const linkedIdSet = new Set(linkedIds);
    const linkedTasks = linkedIds.map((tid) => taskMap.get(tid)!);
    const openTasks = linkedTasks.filter(isOpenActionTask);

    let lastActivityMs = Date.parse(g.updatedAt) || 0;
    for (const t of linkedTasks) {
      for (const ts of [t.updatedAt, t.startedAt, t.completedAt]) {
        const ms = ts ? Date.parse(ts) : 0;
        if (Number.isFinite(ms) && ms > lastActivityMs) lastActivityMs = ms;
      }
    }
    for (const te of allTimeEntries) {
      if (te.goalId !== g.id && (!te.taskId || !linkedIdSet.has(te.taskId))) continue;
      for (const ts of [te.endedAt, te.startedAt]) {
        const ms = ts ? Date.parse(ts) : 0;
        if (Number.isFinite(ms) && ms > lastActivityMs) lastActivityMs = ms;
      }
    }

    let allocatedMinutesNext3Days = 0;
    for (const alloc of allAllocations) {
      if (!linkedIdSet.has(alloc.taskId)) continue;
      const startMs = Date.parse(alloc.startAt);
      const endMs = Date.parse(alloc.endAt);
      if (
        Number.isFinite(startMs) &&
        Number.isFinite(endMs) &&
        endMs > nowMs &&
        startMs < threeDaysEndMs
      ) {
        allocatedMinutesNext3Days += durationMinutes(alloc.startAt, alloc.endAt);
      }
    }

    const daysSinceActivity =
      lastActivityMs > 0 ? Math.max(0, Math.floor((nowMs - lastActivityMs) / 86_400_000)) : null;

    let health: GoalHealthItem['health'] = 'on_track';
    if (linkedTasks.length === 0) {
      health = 'no_tasks';
    } else if (openTasks.length > 0 && daysSinceActivity !== null && daysSinceActivity >= 5) {
      health = 'stagnant';
    } else if (g.priority >= 2 && openTasks.length > 0 && allocatedMinutesNext3Days === 0) {
      health = 'drifting';
    }

    return {
      goalId: g.id,
      title: g.title,
      priority: g.priority,
      status: g.status,
      progressPct: goalSummaryMap.get(g.id)?.progressPct ?? 0,
      linkedTaskCount: linkedTasks.length,
      openTaskCount: openTasks.length,
      lastActivityAt: lastActivityMs > 0 ? new Date(lastActivityMs).toISOString() : null,
      daysSinceActivity,
      allocatedMinutesNext3Days,
      health,
    };
  });

  const openActionTasks = allTasks.filter(isOpenActionTask);
  const scored = openActionTasks
    .map((t) => {
      let score = t.priority * 25;
      const reasons: string[] = [];
      const pinnedToday = (t.tagsJson ?? []).includes(PINNED_TODAY_TAG);
      if (pinnedToday) {
        score += 40;
        reasons.push('今日已置顶');
      }
      if (t.status === 'doing') {
        score += 30;
        reasons.push('进行中');
      }
      const linkedGoal = taskGoalMap.get(t.id) ?? null;
      if (linkedGoal) {
        if (linkedGoal.priority >= 2) {
          score += 20;
          reasons.push(`关联高优目标：${clipLine(linkedGoal.title, 20)}`);
        } else {
          score += 10;
          reasons.push(`关联目标：${clipLine(linkedGoal.title, 20)}`);
        }
      }
      if (t.dueAt) {
        const diffHours = (Date.parse(t.dueAt) - nowMs) / 3_600_000;
        if (Number.isFinite(diffHours)) {
          if (diffHours < 0) {
            score += 35;
            reasons.push('已逾期');
          } else if (diffHours <= 48) {
            score += 22;
            reasons.push('48h 内截止');
          } else if (diffHours <= 168) {
            score += 10;
            reasons.push('本周内截止');
          }
        }
      }
      const plannedToday =
        scheduledTodayTaskIds.has(t.id) ||
        Boolean(t.plannedStartAt && dateKeyInTimeZone(new Date(t.plannedStartAt), config.appTimezone) === todayKey);
      if (plannedToday) {
        score += 18;
        reasons.push('今日已排期');
      }
      if (t.rescheduleCount >= 3) {
        score += 12;
        reasons.push(`已改期 ${t.rescheduleCount} 次需破局`);
      }
      if (t.estimatedMinutes && t.estimatedMinutes > prefs.dailyFocusMinutes) {
        score -= 8;
        reasons.push('耗时超今日专注预算建议拆小');
      }
      if (reasons.length === 0) {
        reasons.push(`P${t.priority} 待推进`);
      }
      return {
        taskId: t.id,
        displayCode: t.displayCode,
        title: t.title,
        categoryDir: t.categoryDir,
        priority: t.priority,
        estimatedMinutes: t.estimatedMinutes ?? null,
        goalId: linkedGoal?.id ?? null,
        goalTitle: linkedGoal?.title ?? null,
        pinnedToday,
        score,
        reasons,
      } satisfies TopFocusRecommendation;
    })
    .sort((a, b) => b.score - a.score || b.priority - a.priority);

  const topFocus = scored.slice(0, 3);
  const topIds = new Set(topFocus.map((x) => x.taskId));

  const deferralCandidates: DeferralCandidate[] = [];
  for (const t of openActionTasks) {
    if (topIds.has(t.id)) continue;
    const dueMs = t.dueAt ? Date.parse(t.dueAt) : NaN;
    const dueSoon = Number.isFinite(dueMs) && (dueMs - nowMs) / 3_600_000 <= 72;
    if (t.priority <= 1 && !dueSoon) {
      deferralCandidates.push({
        taskId: t.id,
        displayCode: t.displayCode,
        title: t.title,
        priority: t.priority,
        rescheduleCount: t.rescheduleCount,
        reason: '低优先级且非临期，可先让位给 Top-3',
      });
    } else if (t.rescheduleCount >= 3) {
      deferralCandidates.push({
        taskId: t.id,
        displayCode: t.displayCode,
        title: t.title,
        priority: t.priority,
        rescheduleCount: t.rescheduleCount,
        reason: `已改期 ${t.rescheduleCount} 次，建议拆小或暂缓`,
      });
    }
    if (deferralCandidates.length >= 4) break;
  }

  const activeAlerts = evaluateSentinelAlerts().slice(0, 10);

  const allRecords = db.select().from(pluginRecords).all();
  const pluginPulse: PluginPulseItem[] = listPlugins().map((plugin) => {
    const recentRecordCount = allRecords.filter(
      (r) => r.pluginId === plugin.id && (Date.parse(r.updatedAt) || 0) >= sevenDaysAgoMs
    ).length;
    const openTaskCount = openActionTasks.filter((t) => t.ownerPluginId === plugin.id).length;
    return {
      pluginId: plugin.id,
      name: plugin.name,
      recentRecordCount,
      openTaskCount,
    };
  });

  const mdLines: string[] = [
    `# 个人全貌画像（Live Brief · ${todayKey}）`,
    `- 专注预算：${prefs.dailyFocusMinutes} 分钟/日（今日已排 ${todayPlannedMinutes} 分钟） | 精力预算：${prefs.dailyEnergyBudget}`,
    `- 已确认长期记忆：${persona.totalConfirmedMemories} 条`,
  ];

  if (persona.hobbiesAndInterests.length > 0) {
    mdLines.push('', '## 兴趣与爱好', ...persona.hobbiesAndInterests.map((s) => `- ${s}`));
  }
  if (persona.workHabitsAndRhythm.length > 0) {
    mdLines.push('', '## 工作节奏与习惯', ...persona.workHabitsAndRhythm.map((s) => `- ${s}`));
  }
  if (persona.boundariesAndRules.length > 0) {
    mdLines.push('', '## 原则与雷区（务必遵守）', ...persona.boundariesAndRules.map((s) => `- ${s}`));
  }
  if (persona.generalFacts.length > 0) {
    mdLines.push('', '## 其他背景事实', ...persona.generalFacts.map((s) => `- ${s}`));
  }

  mdLines.push('', '## 今日 Top-3 重点');
  if (topFocus.length === 0) {
    mdLines.push('- 暂无待办焦点任务');
  } else {
    topFocus.forEach((item, idx) => {
      mdLines.push(
        `- #${idx + 1} ${item.displayCode}《${clipLine(item.title, 48)}》${item.pinnedToday ? ' [已置顶]' : ''}（${item.reasons.join('，')}）`
      );
    });
  }

  if (goalHealth.length > 0) {
    mdLines.push('', '## 活跃目标健康度');
    for (const gh of goalHealth.slice(0, 6)) {
      const tag =
        gh.health === 'stagnant'
          ? '停滞'
          : gh.health === 'drifting'
            ? '跑偏未排期'
            : gh.health === 'no_tasks'
              ? '待拆任务'
              : '正常';
      mdLines.push(
        `- [${tag}] P${gh.priority}《${clipLine(gh.title, 36)}》进度 ${gh.progressPct}% · 未来3天已排 ${gh.allocatedMinutesNext3Days} 分钟`
      );
    }
  }

  if (deferralCandidates.length > 0) {
    mdLines.push('', '## 建议暂缓 / 砍掉');
    for (const d of deferralCandidates) {
      mdLines.push(`- ${d.displayCode}《${clipLine(d.title, 36)}》：${d.reason}`);
    }
  }

  if (activeAlerts.length > 0) {
    mdLines.push('', '## 当前主动预警');
    for (const a of activeAlerts.slice(0, 5)) {
      mdLines.push(`- [${a.rule}] ${clipLine(a.title, 60)}`);
    }
  }

  let briefMarkdown = mdLines.join('\n');
  if (briefMarkdown.length > MAX_BRIEF_MARKDOWN_CHARS) {
    briefMarkdown = `${briefMarkdown.slice(0, MAX_BRIEF_MARKDOWN_CHARS - 3)}...`;
  }

  return {
    generatedAt,
    todayKey,
    dailyFocusMinutes: prefs.dailyFocusMinutes,
    dailyEnergyBudget: prefs.dailyEnergyBudget,
    todayPlannedMinutes,
    persona,
    goalHealth,
    topFocus,
    deferralCandidates,
    activeAlerts,
    pluginPulse,
    briefMarkdown,
  };
}

export function generateDailyPinnedPlan(input?: GenerateDailyPlanInput): DailyPlanResult {
  const brief = buildUserLiveBrief();
  const topFocus = brief.topFocus;
  const shouldPin = input?.pinTopTasks !== false;
  const shouldProposeSchedule = input?.autoProposeSchedule !== false;

  const pinnedTaskIds: string[] = [];
  if (shouldPin) {
    for (const item of topFocus) {
      const task = db.select().from(tasks).where(eq(tasks.id, item.taskId)).get();
      if (!task) continue;
      const tags = Array.isArray(task.tagsJson) ? [...task.tagsJson] : [];
      if (!tags.includes(PINNED_TODAY_TAG)) {
        updateTaskFields({
          taskId: task.id,
          tags: [...tags, PINNED_TODAY_TAG],
          actorType: 'system',
        });
      }
      pinnedTaskIds.push(task.id);
    }
  }

  let scheduleProposalId: string | null = null;
  let schedulePlanVersionId: string | null = null;
  let scheduledSlotCount = 0;
  let message =
    topFocus.length === 0
      ? '当前没有可置顶的活跃任务。'
      : `已置顶 ${pinnedTaskIds.length} 项今日重点。`;

  if (shouldProposeSchedule && topFocus.length > 0) {
    const taskIds = topFocus.map((x) => x.taskId);
    try {
      const plan = proposeDeterministicSchedule({
        taskIds,
        planTitle: `今日 Top-3 置顶排期建议（${brief.todayKey}）`,
      });
      schedulePlanVersionId = plan.planVersionId;
      scheduledSlotCount = plan.allocations.length;
      if (plan.allocations.length > 0) {
        const sortedKey = [...taskIds].sort().join(',');
        const out = createProposal({
          operation: 'approval.request',
          targetType: 'task',
          targetId: taskIds[0],
          riskLevel: 'R2',
          rationale: `今日 Top-3 参谋长排期建议：为 ${plan.allocations.length} 项重点锁定未来可用时间块。`,
          payload: {
            capability: 'schedule.lock',
            title: `锁定今日 Top-3 重点排期（${plan.allocations.length} 项）`,
            planVersionId: plan.planVersionId,
            paramsSnapshot: {
              planVersionId: plan.planVersionId,
              source: 'daily_plan',
              todayKey: brief.todayKey,
              taskIds,
            },
            cardSchema: {
              type: 'schedule_lock',
              source: 'daily_plan',
              slotCount: plan.allocations.length,
            },
          },
          idempotencyKey: `daily_plan::${brief.todayKey}::${sortedKey}`,
        });
        scheduleProposalId = out.proposal.id;
        message = `已置顶 ${pinnedTaskIds.length} 项重点，并生成 ${plan.allocations.length} 个时间块的排期审批提案。`;
      } else {
        message = `已置顶 ${pinnedTaskIds.length} 项重点（这些任务当前均已排期或窗口内暂无可用空档）。`;
      }
    } catch {
      message = `已置顶 ${pinnedTaskIds.length} 项重点（暂未能生成新排期提案，可在时间安排页手动调整）。`;
    }
  }

  return {
    generatedAt: nowIso(),
    todayKey: brief.todayKey,
    pinnedTaskIds,
    topFocus: topFocus.map((item) => ({
      ...item,
      pinnedToday: item.pinnedToday || pinnedTaskIds.includes(item.taskId),
    })),
    scheduleProposalId,
    schedulePlanVersionId,
    scheduledSlotCount,
    message,
  };
}
