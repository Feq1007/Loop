import { describe, expect, it } from 'vitest';
import {
  computeExecuteStats,
  filterExecuteTasks,
  isBlockedTask,
  type ExecuteFilters,
} from '../src/pages/ExecutePage';
import { filterGoals } from '../src/pages/GoalsPage';
import {
  addDays,
  buildWeekDays,
  deriveBacklog,
  placeAllocations,
  weekNumberFor,
} from '../src/pages/SchedulePage';
import { buildHeatmap, reviewRange, toDateOnly } from '../src/pages/ReviewPage';
import { filterMemories } from '../src/pages/MemoryPage';

type Task = Parameters<typeof computeExecuteStats>[0][number];
type Dependency = Parameters<typeof computeExecuteStats>[2][number];

function task(partial: Record<string, unknown>): Task {
  return {
    id: 'task-1',
    displayCode: 'DEV-0001',
    categoryDir: '05_开发计划',
    title: '任务',
    goalNote: null,
    tagsJson: [],
    status: 'todo',
    priority: 3,
    estimatedMinutes: null,
    actualMinutes: null,
    dueAt: null,
    plannedStartAt: null,
    completedAt: null,
    updatedAt: '2026-12-19T00:00:00.000Z',
    recurrenceRule: null,
    closureType: 'check',
    closureSummary: null,
    ownerPluginId: null,
    version: 1,
    ...partial,
  } as unknown as Task;
}

describe('Phase 3 pure helpers', () => {
  it('derives blocked tasks only from unmet real dependencies', () => {
    const open = task({ id: 'open', status: 'doing' });
    const upstream = task({ id: 'up', status: 'todo' });
    const done = task({ id: 'done', status: 'done' });
    const map = new Map([
      ['open', open],
      ['up', upstream],
      ['done', done],
    ]);
    const deps = [
      { id: 'd1', taskId: 'open', dependsOnTaskId: 'up', depType: 'blocks', createdAt: '2026-12-19T00:00:00.000Z' },
      { id: 'd2', taskId: 'done', dependsOnTaskId: 'up', depType: 'blocks', createdAt: '2026-12-19T00:00:00.000Z' },
    ] as Dependency[];
    expect(isBlockedTask(open, map, deps)).toBe(true);
    expect(isBlockedTask(done, map, deps)).toBe(false);
    const stats = computeExecuteStats([open, upstream, done], map, deps);
    expect(stats).toMatchObject({ todo: 1, doing: 1, blocked: 1 });
  });

  it('filters execute tasks by status, priority search and scope', () => {
    const tasks = [
      task({ id: 'a', title: '写测试', status: 'doing', priority: 5, tagsJson: ['web'] }),
      task({ id: 'b', title: '看文档', status: 'todo', priority: 2 }),
      task({ id: 'c', title: '重复任务', status: 'todo', priority: 4, recurrenceRule: 'FREQ=DAILY' }),
    ];
    const filters: ExecuteFilters = {
      scope: 'all',
      status: 'all',
      priority: 'all',
      space: 'all',
      search: '',
    };
    expect(filterExecuteTasks(tasks, { ...filters, search: 'web' }, new Set()).map((t) => t.id)).toEqual(['a']);
    expect(filterExecuteTasks(tasks, { ...filters, scope: 'cron' }, new Set()).map((t) => t.id)).toEqual(['c']);
    expect(filterExecuteTasks(tasks, { ...filters, status: 'blocked' }, new Set(['b'])).map((t) => t.id)).toEqual(['b']);
    const sorted = filterExecuteTasks(tasks, filters, new Set());
    expect(sorted[0].id).toBe('a');
  });

  it('filters goals by search, risk and linked actions', () => {
    const goals = [
      { id: 'g1', title: '转岗计划', description: 'x', targetDate: '2020-01-01', progressPct: 10, linkedTaskCount: 3 },
      { id: 'g2', title: '健康', description: null, targetDate: null, progressPct: 100, linkedTaskCount: 0 },
      { id: 'g3', title: '阅读', description: null, targetDate: '2099-01-01', progressPct: 0, linkedTaskCount: 2 },
    ] as Parameters<typeof filterGoals>[0];
    expect(filterGoals(goals, 'all', '阅读').map((g) => g.id)).toEqual(['g3']);
    expect(filterGoals(goals, 'risk', '')).toEqual([goals[0], goals[1]]);
    expect(filterGoals(goals, 'studio', '')).toEqual([goals[0], goals[2]]);
  });

  it('computes week helpers, backlog and calendar placement from real allocations', () => {
    const wednesday = new Date(2026, 11, 16, 10, 0, 0);
    expect(weekNumberFor(wednesday)).toBeGreaterThan(0);
    expect(addDays(wednesday, 1).getDate()).toBe(17);
    const days = buildWeekDays(new Date(2026, 11, 14));
    expect(days.map((d) => d.getDate())).toEqual([14, 15, 16, 17, 18, 19, 20]);

    const tasks = [
      task({ id: 'open-1', status: 'todo', priority: 4 }),
      task({ id: 'allocated', status: 'todo', priority: 5 }),
      task({ id: 'done', status: 'done' }),
    ];
    const allocations = [
      {
        id: 'al1',
        taskId: 'allocated',
        startAt: new Date(2026, 11, 16, 10, 0, 0).toISOString(),
        endAt: new Date(2026, 11, 16, 11, 0, 0).toISOString(),
      },
    ] as unknown as Parameters<typeof deriveBacklog>[1];
    const backlog = deriveBacklog(
      tasks,
      allocations,
      new Date(2026, 11, 14),
      new Date(2026, 11, 20, 23, 59, 59)
    );
    expect(backlog.map((t) => t.id)).toEqual(['open-1']);
    const placed = placeAllocations(allocations[0]);
    expect(placed.top).toBe(46);
    expect(placed.height).toBe(40);
    expect(placed.compact).toBe(false);
  });

  it('builds review ranges and a 16-week heatmap from time entries', () => {
    const now = new Date(2026, 11, 19, 12, 0, 0);
    const week = reviewRange('w', now);
    expect(toDateOnly(week.start)).toBe('2026-12-14');
    expect(toDateOnly(week.end)).toBe('2026-12-20');
    expect(toDateOnly(reviewRange('m', now).start)).toBe('2026-12-01');
    expect(toDateOnly(reviewRange('q', now).start)).toBe('2026-10-01');

    const entries = [
      { startedAt: new Date(2026, 11, 19, 9, 0, 0).toISOString(), durSecs: 5400 },
      { startedAt: new Date(2026, 11, 18, 9, 0, 0).toISOString(), durSecs: 3600 },
      { startedAt: new Date(2026, 11, 17, 9, 0, 0).toISOString(), durSecs: 600 },
    ] as unknown as Parameters<typeof buildHeatmap>[0];
    const heatmap = buildHeatmap(entries, now);
    expect(heatmap.weeks).toHaveLength(16);
    expect(heatmap.weeks.flatMap((w) => w.days)).toHaveLength(112);
    expect(heatmap.totalMinutes).toBe(160);
    expect(heatmap.streak).toBe(3);
    const todayCell = heatmap.weeks.at(-1)?.days[5];
    expect(todayCell?.minutes).toBe(90);
    expect(todayCell?.level).toBe(3);
  });

  it('filters and sorts memories by type, search and confidence', () => {
    const memories = [
      { id: 'm1', type: 'semantic', content: '偏好简洁', sourceType: 'session', sourceId: 's1', scope: 'global', confidence: 0.6, createdAt: '2026-12-17T00:00:00.000Z' },
      { id: 'm2', type: 'procedural', content: '先跑通流程', sourceType: 'review', sourceId: 'r1', scope: 'global', confidence: 0.9, createdAt: '2026-12-19T00:00:00.000Z' },
    ] as unknown as Parameters<typeof filterMemories>[0];
    expect(filterMemories(memories, 'all', '', 'newest').map((m) => m.id)).toEqual(['m2', 'm1']);
    expect(filterMemories(memories, 'semantic', '', 'newest').map((m) => m.id)).toEqual(['m1']);
    expect(filterMemories(memories, 'all', 'review', 'newest').map((m) => m.id)).toEqual(['m2']);
    expect(filterMemories(memories, 'all', '', 'conf').map((m) => m.id)).toEqual(['m2', 'm1']);
  });
});
