import { isInboxFlash } from '@workplatform/shared';
import { useMemo, useState, type CSSProperties } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Clock,
  FileText,
  Link2,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../api/client';
import { ExternalAgentHandoffDialog } from '../components/ExternalAgentHandoffDialog';
import { TaskJumpCapsules, resolveTaskJumpTargets } from '../components/TaskJumpCapsules';
import { ClosureProofDialog, SegmentedControl, SelectMenu, SkeletonGroup } from '../design-system';
import {
  endOfLocalDay,
  endOfLocalWeek,
  errorMessage,
  formatClock,
  formatDateLabel,
  formatDuration,
  isSameLocalDay,
  isWithinLocalRange,
  startOfLocalDay,
  startOfLocalWeek,
} from '../lib/format';
import { useUiStore } from '../stores/ui-store';

type Task = Awaited<ReturnType<typeof api.listTasks>>[number];
type Dependency = Awaited<ReturnType<typeof api.listDependencies>>[number];

export type ExecuteScope = 'today' | 'all' | 'week' | 'cron';
export type ExecuteStatusFilter = 'all' | 'doing' | 'blocked' | 'todo' | 'done';
export type ExecutePriorityFilter = 'all' | 'high' | 'mid' | 'low';

export interface ExecuteFilters {
  scope: ExecuteScope;
  status: ExecuteStatusFilter;
  priority: ExecutePriorityFilter;
  space: string;
  search: string;
}

export function isOpenTask(task: Task): boolean {
  return !isInboxFlash(task) && task.status !== 'done' && task.status !== 'canceled';
}

/**
 * 阻塞是派生状态：未完成的任务依赖了另一个尚未完成的任务。
 * 不新增后端状态枚举，完全由真实 dependency 列表 + 任务状态推导。
 */
export function isBlockedTask(
  task: Task,
  taskById: Map<string, Task>,
  dependencies: Dependency[]
): boolean {
  if (!isOpenTask(task)) return false;
  return dependencies.some((dependency) => {
    if (dependency.taskId !== task.id) return false;
    const upstream = taskById.get(dependency.dependsOnTaskId);
    return Boolean(upstream) && upstream?.status !== 'done';
  });
}

export function computeExecuteStats(
  tasks: Task[],
  taskById: Map<string, Task>,
  dependencies: Dependency[],
  now = new Date()
): { todo: number; doing: number; blocked: number; doneThisWeek: number } {
  const weekStart = startOfLocalWeek(now);
  const weekEnd = endOfLocalWeek(now);
  return {
    todo: tasks.filter((task) => task.status === 'todo').length,
    doing: tasks.filter((task) => task.status === 'doing').length,
    blocked: tasks.filter((task) => isBlockedTask(task, taskById, dependencies)).length,
    doneThisWeek: tasks.filter(
      (task) =>
        task.status === 'done' &&
        isWithinLocalRange(task.completedAt ?? task.updatedAt, weekStart, weekEnd)
    ).length,
  };
}

export function filterExecuteTasks(
  tasks: Task[],
  filters: ExecuteFilters,
  blockedIds: Set<string>,
  now = new Date()
): Task[] {
  const query = filters.search.trim().toLowerCase();
  const dayStart = startOfLocalDay(now);
  const dayEnd = endOfLocalDay(now);
  const weekStart = startOfLocalWeek(now);
  const weekEnd = endOfLocalWeek(now);

  const matchesScope = (task: Task): boolean => {
    if (filters.scope === 'all') return true;
    if (filters.scope === 'cron') return Boolean(task.recurrenceRule);
    if (filters.scope === 'today') {
      return (
        task.status === 'doing' ||
        isSameLocalDay(task.dueAt) ||
        isSameLocalDay(task.plannedStartAt) ||
        Boolean(
          task.dueAt &&
            isOpenTask(task) &&
            new Date(task.dueAt).getTime() < dayStart.getTime()
        )
      );
    }
    return (
      isWithinLocalRange(task.dueAt, weekStart, weekEnd) ||
      isWithinLocalRange(task.plannedStartAt, weekStart, weekEnd) ||
      isWithinLocalRange(task.completedAt, weekStart, weekEnd) ||
      isWithinLocalRange(task.updatedAt, weekStart, weekEnd)
    );
  };

  const matchesStatus = (task: Task): boolean => {
    if (filters.status === 'all') return true;
    if (filters.status === 'blocked') return blockedIds.has(task.id);
    return task.status === filters.status;
  };

  const matchesPriority = (task: Task): boolean => {
    if (filters.priority === 'all') return true;
    if (filters.priority === 'high') return task.priority >= 4;
    if (filters.priority === 'mid') return task.priority === 3;
    return task.priority <= 2;
  };

  const matchesSpace = (task: Task): boolean => {
    if (filters.space === 'all') return true;
    if (filters.space === 'hub') return !task.ownerPluginId;
    return task.ownerPluginId === filters.space;
  };

  const matchesSearch = (task: Task): boolean => {
    if (!query) return true;
    return [task.title, task.goalNote ?? '', task.displayCode, ...task.tagsJson]
      .join(' ')
      .toLowerCase()
      .includes(query);
  };

  // 提醒保底：避免 dayEnd 未使用触发 TS 未使用变量（本地日边界也是「今日」口径的一部分）
  void dayEnd;

  return tasks
    .filter(
      (task) => matchesScope(task) && matchesStatus(task) && matchesPriority(task)
        && matchesSpace(task) && matchesSearch(task)
    )
    .sort((a, b) => {
      if (isOpenTask(a) !== isOpenTask(b)) return isOpenTask(a) ? -1 : 1;
      if (b.priority !== a.priority) return b.priority - a.priority;
      return (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999');
    });
}

function taskProgress(task: Task): number {
  if (task.status === 'done') return 100;
  if (task.estimatedMinutes && task.estimatedMinutes > 0) {
    return Math.max(0, Math.min(100, Math.round(((task.actualMinutes ?? 0) / task.estimatedMinutes) * 100)));
  }
  return 0;
}

const STATUS_LABEL: Record<string, string> = {
  inbox: '待处理',
  todo: '待开始',
  doing: '进行中',
  done: '已完成',
  canceled: '已取消',
};

const CLOSURE_LABEL: Record<string, string> = {
  check: '直接勾选',
  file: '文件产物',
  link: '链接证据',
  note: '文字说明',
};

const PRIORITY_LABEL: Record<string, string> = { all: '全部优先级', high: '高优先', mid: '中优先', low: '低优先' };

export function ExecutePage() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const [filters, setFilters] = useState<ExecuteFilters>({
    scope: 'all',
    status: 'all',
    priority: 'all',
    space: 'all',
    search: '',
  });
  const [proofTask, setProofTask] = useState<Task | null>(null);
  const [handoffTask, setHandoffTask] = useState<Task | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const tasksQuery = useQuery({
    queryKey: ['tasks'],
    queryFn: api.listTasks,
    refetchInterval: 30_000,
  });
  const dependenciesQuery = useQuery({
    queryKey: ['dependencies'],
    queryFn: api.listDependencies,
    staleTime: 30_000,
  });
  const pluginsQuery = useQuery({ queryKey: ['plugins'], queryFn: api.listPlugins, staleTime: 30_000 });
  const goalsQuery = useQuery({ queryKey: ['goals'], queryFn: api.listGoals, staleTime: 30_000 });
  const sessionsQuery = useQuery({
    queryKey: ['sessions', 'history', 'jump'],
    queryFn: () => api.listSessionHistory(100),
    staleTime: 30_000,
  });
  const calendarQuery = useQuery({
    queryKey: ['calendar', 'all', 'jump'],
    queryFn: () => api.getCalendarWindow(),
    staleTime: 30_000,
  });

  const tasks = useMemo(() => (tasksQuery.data ?? []).filter((task) => !isInboxFlash(task)), [tasksQuery.data]);
  const dependencies = useMemo(() => dependenciesQuery.data ?? [], [dependenciesQuery.data]);
  const goals = useMemo(() => goalsQuery.data ?? [], [goalsQuery.data]);
  const sessions = useMemo(() => sessionsQuery.data ?? [], [sessionsQuery.data]);
  const allocations = useMemo(() => calendarQuery.data ?? [], [calendarQuery.data]);
  const taskById = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
  const blockedIds = useMemo(
    () => new Set(tasks.filter((task) => isBlockedTask(task, taskById, dependencies)).map((task) => task.id)),
    [dependencies, taskById, tasks]
  );
  const stats = useMemo(
    () => computeExecuteStats(tasks, taskById, dependencies),
    [dependencies, taskById, tasks]
  );
  const filtered = useMemo(
    () => filterExecuteTasks(tasks, filters, blockedIds),
    [blockedIds, filters, tasks]
  );
  const blockedTasks = tasks.filter((task) => blockedIds.has(task.id));
  const pluginIds = useMemo(
    () => new Set((pluginsQuery.data ?? []).map((plugin) => plugin.id)),
    [pluginsQuery.data]
  );
  const spaceOptions = useMemo(
    () => Array.from(new Set(tasks.map((task) => task.ownerPluginId).filter((id): id is string => Boolean(id)))),
    [tasks]
  );

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
      queryClient.invalidateQueries({ queryKey: ['user-live-brief'] }),
      queryClient.invalidateQueries({ queryKey: ['dependencies'] }),
      queryClient.invalidateQueries({ queryKey: ['review-metrics'] }),
      queryClient.invalidateQueries({ queryKey: ['goals'] }),
      queryClient.invalidateQueries({ queryKey: ['calendar'] }),
      queryClient.invalidateQueries({ queryKey: ['global-search'] }),
    ]);
  };

  const startTask = async (task: Task) => {
    if (busyTaskId) return;
    setBusyTaskId(task.id);
    setActionError(null);
    try {
      await api.updateTask(task.id, { status: 'doing' });
      await invalidate();
      pushToast({ title: '任务已开始', body: task.title, tone: 'ok' });
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusyTaskId(null);
    }
  };

  const quickCompleteCheckTask = async (task: Task) => {
    if (busyTaskId) return;
    setBusyTaskId(task.id);
    setActionError(null);
    try {
      await api.submitClosureProof(task.id, {
        closureType: 'check',
        proofValue: '已完成',
        note: '执行页一键勾选完成',
      });
      await invalidate();
      await queryClient.invalidateQueries({ queryKey: ['task', task.id] });
      pushToast({ title: '已完成闭环', body: task.title, tone: 'ok' });
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusyTaskId(null);
    }
  };

  const submitProof = async (draft: {
    closureType: 'check' | 'file' | 'link' | 'note';
    summary: string;
    evidenceRef?: string;
  }) => {
    if (!proofTask) return;
    const ref = draft.evidenceRef?.trim() ?? '';
    await api.submitClosureProof(proofTask.id, {
      closureType: draft.closureType,
      proofValue: ref || draft.summary,
      note: draft.summary,
    });
    await invalidate();
    await queryClient.invalidateQueries({ queryKey: ['task', proofTask.id] });
    pushToast({ title: '闭环证明已提交', body: proofTask.title, tone: 'ok' });
    setProofTask(null);
  };

  const refreshAll = () => {
    void tasksQuery.refetch();
    void dependenciesQuery.refetch();
    void pluginsQuery.refetch();
    void goalsQuery.refetch();
    void sessionsQuery.refetch();
    void calendarQuery.refetch();
  };

  const isPending = tasksQuery.isPending || dependenciesQuery.isPending;

  return (
    <section className="page hub-page" data-page="execute">
      <div className="page-head">
        <div>
          <p className="eyebrow">执行跟踪 · 真实任务与依赖</p>
          <h1 className="h1">本周推进</h1>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-ghost" onClick={refreshAll}>
            <RefreshCw size={15} aria-hidden="true" className="ic" /> 同步
          </button>
        </div>
      </div>

      {actionError ? (
        <p className="hub-error-line" role="alert">
          操作失败：{actionError}
        </p>
      ) : null}
      {tasksQuery.isError ? (
        <p className="hub-error-line" role="alert">
          任务读取失败：{errorMessage(tasksQuery.error)}
        </p>
      ) : null}
      {dependenciesQuery.isError ? (
        <p className="hub-error-line" role="alert">
          依赖读取失败（阻塞统计可能不完整）：{errorMessage(dependenciesQuery.error)}
        </p>
      ) : null}

      <div className="exec-stats">
        <div className="estat">
          <small>待开始</small>
          <b>{isPending ? '—' : stats.todo}</b>
        </div>
        <div className="estat">
          <small>进行中</small>
          <b>{isPending ? '—' : stats.doing}</b>
        </div>
        <div className="estat warn">
          <small>阻塞</small>
          <b>{isPending ? '—' : stats.blocked}</b>
        </div>
        <div className="estat ok">
          <small>本周完成</small>
          <b>{isPending ? '—' : stats.doneThisWeek}</b>
        </div>
      </div>

      <div className={`blocker ${blockedTasks.length === 0 ? 'is-clear' : ''}`}>
        <span className="blocker-ic">
          {blockedTasks.length === 0 ? (
            <ShieldCheck size={18} aria-hidden="true" className="ic" />
          ) : (
            <AlertTriangle size={18} aria-hidden="true" className="ic" />
          )}
        </span>
        <div>
          <b>
            {blockedTasks.length === 0
              ? '当前没有阻塞任务'
              : `${blockedTasks.length} 个任务被未完成的依赖阻塞`}
          </b>
          <small>
            {blockedTasks.length === 0
              ? '阻塞由真实的未完成依赖推导，不新增状态字段。'
              : blockedTasks.slice(0, 3).map((task) => task.title).join('；')}
          </small>
        </div>
        {blockedTasks.length > 0 ? (
          <button
            type="button"
            className="btn btn-ghost sm"
            onClick={() => setFilters((previous) => ({ ...previous, scope: 'all', status: 'blocked' }))}
          >
            只看阻塞
          </button>
        ) : null}
      </div>

      <div className="exec-toolbar exec-filters">
        <div className="exec-filter-row">
          <SegmentedControl
            ariaLabel="时间范围"
            value={filters.scope}
            onChange={(value) => setFilters((previous) => ({ ...previous, scope: value }))}
            options={
              [
                ['today', '今日'],
                ['all', '全部'],
                ['week', '本周'],
                ['cron', '周期 Cron'],
              ] as Array<[ExecuteScope, string]>
            }
          />
          <SegmentedControl
            ariaLabel="任务状态"
            value={filters.status}
            onChange={(value) => setFilters((previous) => ({ ...previous, status: value }))}
            options={
              [
                ['all', '全部状态'],
                ['doing', '进行中'],
                ['blocked', '阻塞'],
                ['todo', '待开始'],
                ['done', '已完成'],
              ] as Array<[ExecuteStatusFilter, string]>
            }
          />
        </div>
        <div className="exec-filter-row">
          <div className="exec-sub-pills">
            <SelectMenu
              variant="pill"
              ariaLabel="按优先级筛选"
              value={filters.priority}
              onChange={(value) =>
                setFilters((previous) => ({
                  ...previous,
                  priority: value as ExecutePriorityFilter,
                }))
              }
              options={Object.entries(PRIORITY_LABEL).map(([value, label]) => ({
                value,
                label,
              }))}
            />
            <SelectMenu
              variant="pill"
              ariaLabel="按空间筛选"
              value={filters.space}
              onChange={(value) => setFilters((previous) => ({ ...previous, space: value }))}
              options={[
                { value: 'all', label: '全部空间/工坊' },
                { value: 'hub', label: '仅个人主控台' },
                ...spaceOptions.map((id) => ({ value: id, label: id })),
              ]}
            />
            <div className="exec-search-box">
              <Search size={14} aria-hidden="true" />
              <input
                value={filters.search}
                onChange={(event) =>
                  setFilters((previous) => ({ ...previous, search: event.target.value }))
                }
                placeholder="搜索任务标题、标签或验收标准…"
                aria-label="搜索任务"
                autoComplete="off"
              />
            </div>
          </div>
          <button type="button" className="btn btn-ghost sm" onClick={refreshAll}>
            <RefreshCw size={14} aria-hidden="true" className="ic" /> 重新加载
          </button>
        </div>
      </div>

      <div className="task-list">
        {isPending ? (
          <div className="task-card task-skel">
            <SkeletonGroup rows={4} />
          </div>
        ) : filtered.length === 0 ? (
          <div className="block" style={{ padding: 'var(--s-6)', textAlign: 'center' }}>
            <p className="muted" style={{ margin: 0 }}>
              {tasks.length === 0
                ? '还没有任务。可以在今日页或「探索与设计」确认立项后创建真实任务。'
                : '没有符合当前筛选条件的任务。'}
            </p>
          </div>
        ) : (
          filtered.map((task) => {
            const blocked = blockedIds.has(task.id);
            const progress = taskProgress(task);
            const jumpTargets = resolveTaskJumpTargets(task, goals, sessions, allocations, pluginIds);
            const canStart = task.status === 'todo' || task.status === 'inbox';
            return (
              <article
                key={task.id}
                className={`task-card ${blocked ? 'is-blocked' : ''} ${task.status === 'done' ? 'is-done' : ''}`}
              >
                <div className="task-head">
                  <div className="task-main">
                    <div className="task-title-row">
                      <span className="pill">{task.displayCode}</span>
                      <span className="task-title">{task.title}</span>
                      <span className={`pill ${task.status === 'done' ? 'ok' : task.status === 'doing' ? 'warn' : ''}`}>
                        {STATUS_LABEL[task.status] ?? task.status}
                      </span>
                      {blocked ? <span className="pill warn">阻塞</span> : null}
                      {task.closureType ? <span className="tag">{CLOSURE_LABEL[task.closureType] ?? task.closureType}</span> : null}
                      {task.priority >= 4 ? <span className="pill err">P{task.priority}</span> : null}
                    </div>
                    <div className="task-meta">
                      <span>
                        <FileText size={13} aria-hidden="true" className="ic" />
                        {task.categoryDir}
                      </span>
                      {task.dueAt ? (
                        <span>
                          <Clock size={13} aria-hidden="true" className="ic" />
                          截止 {isSameLocalDay(task.dueAt) ? formatClock(task.dueAt) : formatDateLabel(task.dueAt)}
                        </span>
                      ) : null}
                      {task.plannedStartAt ? (
                        <span>
                          <Clock size={13} aria-hidden="true" className="ic" />
                          计划 {formatClock(task.plannedStartAt)}
                        </span>
                      ) : null}
                      <span>
                        预计 {task.estimatedMinutes ? formatDuration(task.estimatedMinutes * 60) : '未估时'}
                      </span>
                      <span>已用 {task.actualMinutes ? formatDuration(task.actualMinutes * 60) : '0m'}</span>
                      {task.ownerPluginId ? (
                        <span>
                          <Link2 size={13} aria-hidden="true" className="ic" />
                          {task.ownerPluginId}
                        </span>
                      ) : null}
                    </div>
                    {task.goalNote ? (
                      <p className="hub-inline-note" style={{ marginTop: 6 }}>
                        {task.goalNote}
                      </p>
                    ) : null}
                    {task.tagsJson.length > 0 ? (
                      <div className="task-foot-left" style={{ marginTop: 6 }}>
                        {task.tagsJson.slice(0, 4).map((tag) => (
                          <span key={tag} className="tag">
                            {tag}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    <TaskJumpCapsules
                      task={task}
                      targets={jumpTargets}
                      onHandoff={(selected) => setHandoffTask(selected)}
                    />
                  </div>
                  <div className="task-right">
                    <div className="task-prog" aria-label={`进度 ${progress}%`}>
                      <div className="task-prog-bar">
                        <i style={{ '--w': `${progress}%` } as CSSProperties} />
                      </div>
                      <b>{progress}%</b>
                    </div>
                    {canStart ? (
                      <button
                        type="button"
                        className="btn btn-ghost sm"
                        disabled={busyTaskId === task.id}
                        onClick={() => void startTask(task)}
                      >
                        <Play size={13} aria-hidden="true" /> {busyTaskId === task.id ? '开始中…' : '开始'}
                      </button>
                    ) : null}
                    {isOpenTask(task) ? (
                      (task.closureType ?? 'check') === 'check' ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-primary sm"
                            disabled={busyTaskId === task.id}
                            onClick={() => void quickCompleteCheckTask(task)}
                          >
                            <Check size={13} aria-hidden="true" />{' '}
                            {busyTaskId === task.id ? '完成中…' : '一键完成'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost sm"
                            disabled={busyTaskId === task.id}
                            onClick={() => setProofTask(task)}
                          >
                            填证明
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-primary sm"
                          onClick={() => setProofTask(task)}
                        >
                          <Check size={13} aria-hidden="true" /> 提交闭环
                        </button>
                      )
                    ) : (
                      <span className="pill ok" title={task.closureSummary ?? undefined}>
                        <Check size={12} aria-hidden="true" /> 已闭环
                      </span>
                    )}
                  </div>
                </div>
                {task.status === 'done' && task.closureSummary ? (
                  <div className="task-foot">
                    <div className="task-foot-left">
                      <span className="task-ac">
                        <small>闭环证明</small> {task.closureSummary}
                      </span>
                    </div>
                    <ChevronDown size={14} aria-hidden="true" className="ic" />
                  </div>
                ) : null}
              </article>
            );
          })
        )}
      </div>

      <ClosureProofDialog
        open={Boolean(proofTask)}
        onClose={() => setProofTask(null)}
        defaultType={proofTask?.closureType ?? 'check'}
        onSubmit={submitProof}
      />

      <ExternalAgentHandoffDialog
        task={handoffTask}
        onClose={() => setHandoffTask(null)}
      />
    </section>
  );
}
