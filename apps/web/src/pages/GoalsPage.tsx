import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  FileArchive,
  Flag,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { api } from '../api/client';
import { Dialog, SegmentedControl, SelectMenu, TimeField } from '../design-system';
import { errorMessage, formatDateLabel } from '../lib/format';
import { useUiStore } from '../stores/ui-store';

type GoalItem = Awaited<ReturnType<typeof api.listGoals>>[number];
type GoalDetail = Awaited<ReturnType<typeof api.getGoal>>;
type LinkedTask = GoalDetail['tasks'][number];

export type GoalFilter = 'all' | 'risk' | 'studio';

export function filterGoals(goals: GoalItem[], filter: GoalFilter, search: string): GoalItem[] {
  const query = search.trim().toLowerCase();
  return goals.filter((goal) => {
    if (query && !`${goal.title} ${goal.id} ${goal.description ?? ''}`.toLowerCase().includes(query)) {
      return false;
    }
    if (filter === 'risk') {
      const overdue =
        Boolean(goal.targetDate) &&
        new Date(goal.targetDate as string).getTime() < Date.now() &&
        goal.progressPct < 100;
      const stalled = goal.linkedTaskCount === 0;
      return overdue || stalled;
    }
    if (filter === 'studio') return goal.linkedTaskCount > 0;
    return true;
  });
}

export function isOverdueTask(task: LinkedTask): boolean {
  return task.status !== 'done' && task.status !== 'canceled' && Boolean(task.dueAt) && new Date(task.dueAt as string).getTime() < Date.now();
}

function goalTone(goal: GoalItem): { label: string; cls: string } {
  if (goal.progressPct >= 100) return { label: '已完成', cls: 'ok' };
  if (goal.targetDate && new Date(goal.targetDate).getTime() < Date.now()) return { label: '已到期', cls: 'warn' };
  if (goal.linkedTaskCount === 0) return { label: '未拆解', cls: 'warn' };
  return { label: '正常', cls: '' };
}

function TaskActionRow({ task }: { task: LinkedTask }) {
  const navigateHub = useUiStore((state) => state.navigateHub);
  const done = task.status === 'done';
  return (
    <li className={`action ${done ? 'is-done' : ''}`}>
      <span className={`check-box ${done ? 'is-on' : ''}`} aria-hidden="true">
        {done ? <Check size={13} /> : null}
      </span>
      <span className="action-text">{task.title}</span>
      <span className={`closure-badge ${done ? 'is-proved' : ''}`}>
        {done ? '已闭环' : task.closureType}
      </span>
      <em className={`ac ${task.goalNote ? '' : 'is-missing'}`}>
        {task.goalNote || '验收标准缺失'}
      </em>
      <span className="action-links">
        <button
          type="button"
          className="ent-link"
          style={{ '--hue': 'var(--c-execute)' } as CSSProperties}
          onClick={() => navigateHub('execute')}
        >
          去执行 ↗
        </button>
      </span>
    </li>
  );
}

function GoalDetailView({
  detail,
  activeId,
  view,
  busy,
  onLinkTask,
  allTasks,
}: {
  detail: GoalDetail;
  activeId: string;
  view: 'split' | 'timeline' | 'list';
  busy: boolean;
  onLinkTask: (taskId: string, stageId: string | null) => Promise<void>;
  allTasks: Awaited<ReturnType<typeof api.listTasks>>;
}) {
  const [stageId, setStageId] = useState<string | null>(null);
  const [linkTaskId, setLinkTaskId] = useState('');
  const [linkStageId, setLinkStageId] = useState<string>('');
  const stages = detail.stages;
  const effectiveStageId = stageId ?? stages[0]?.id ?? null;
  const stagedTasks = detail.tasks.filter((task) =>
    effectiveStageId ? task.stageId === effectiveStageId : true
  );
  const linkedIds = new Set(detail.tasks.map((task) => task.id));
  const candidates = allTasks.filter((task) => !linkedIds.has(task.id) && task.status !== 'canceled');
  const [filter, setFilter] = useState<'all' | 'todo' | 'missing'>('all');

  useEffect(() => {
    setStageId(null);
    setLinkTaskId('');
    setLinkStageId('');
  }, [activeId]);

  const visibleList = detail.tasks.filter((task) => {
    if (filter === 'todo') return task.status !== 'done';
    if (filter === 'missing') return !task.goalNote;
    return true;
  });

  if (view === 'timeline') {
    return (
      <div className="plan-timeline">
        <div className="tl-grid-head">
          <span>阶段 / 目标日期</span>
          <span>任务完成情况</span>
        </div>
        {stages.length === 0 ? (
          <p className="muted">还没有阶段。目标详情中暂无可视化时间轴。</p>
        ) : (
          stages.map((stage) => {
            const tasks = detail.tasks.filter((task) => task.stageId === stage.id);
            const done = tasks.filter((task) => task.status === 'done').length;
            const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
            return (
              <div key={stage.id} className="tl-row">
                <div className="tl-row-lbl">
                  <b>{stage.title}</b>
                  <small>{stage.targetDate ? formatDateLabel(stage.targetDate) : '未设日期'}</small>
                </div>
                <div className="tl-track">
                  <div
                    className="tl-bar"
                    style={{ '--width': `${Math.max(6, pct)}%`, '--hue': 'var(--c-plan)' } as CSSProperties}
                  >
                    <span>{stage.outcome}</span>
                    <span>
                      {done}/{tasks.length}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    );
  }

  if (view === 'list') {
    return (
      <div className="plan-flat">
        <SegmentedControl
          ariaLabel="行动筛选"
          value={filter}
          onChange={setFilter}
          style={{ marginBottom: 'var(--s-3)' }}
          options={
            [
              ['all', '全部行动'],
              ['todo', '仅看未完成'],
              ['missing', '缺验收标准'],
            ] as Array<[typeof filter, string]>
          }
        />
        <ul className="actions">
          {visibleList.length === 0 ? (
            <li className="muted" style={{ textAlign: 'center', padding: 24 }}>
              没有匹配的行动
            </li>
          ) : (
            visibleList.map((task) => <TaskActionRow key={task.id} task={task} />)
          )}
        </ul>
      </div>
    );
  }

  return (
    <div className="plan-split">
      <nav className="plan-nav" aria-label="阶段与里程碑">
        {stages.length === 0 ? (
          <p className="muted" style={{ fontSize: 12 }}>
            该目标尚未规划阶段，下面显示未分组行动。
          </p>
        ) : (
          stages.map((stage, index) => {
            const tasks = detail.tasks.filter((task) => task.stageId === stage.id);
            const done = tasks.filter((task) => task.status === 'done').length;
            return (
              <div key={stage.id} className="pnav-phase">
                <div className="pnav-phase-hd">
                  <span className={`phase-idx ${effectiveStageId === stage.id ? 'is-current' : ''}`}>
                    {index + 1}
                  </span>
                  <b>{stage.title}</b>
                  <small className="muted">{stage.outcome}</small>
                </div>
                <button
                  type="button"
                  className={`pnav-ms ${effectiveStageId === stage.id ? 'is-active' : ''}`}
                  onClick={() => setStageId(stage.id)}
                >
                  <Flag size={14} aria-hidden="true" className="ic" />
                  <span>
                    {stage.milestones.length > 0 ? stage.milestones[0].title : stage.title}
                  </span>
                  <em>
                    {done}/{tasks.length}
                  </em>
                </button>
                {stage.milestones.length > 1 ? (
                  <ul className="intent-verify-list" style={{ marginTop: 6 }}>
                    {stage.milestones.slice(1).map((milestone) => (
                      <li key={milestone.id} className="intent-verify-item">
                        <span className="verify-mark" aria-hidden="true" />
                        <div className="verify-body">
                          <p>{milestone.title}</p>
                          <small>
                            {milestone.status} · {milestone.targetDate ? formatDateLabel(milestone.targetDate) : '未设日期'}
                          </small>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            );
          })
        )}
      </nav>

      <div className="plan-detail">
        <div className="pdet-head">
          <div>
            <span className="eyebrow" style={{ marginBottom: 4 }}>
              {stages.find((stage) => stage.id === effectiveStageId)?.title ?? '未分组行动'}
            </span>
            <h3>
              {detail.tasks.length} 条关联行动 · {detail.tasks.filter((task) => task.status === 'done').length} 条已完成
            </h3>
            <small>全部来自真实任务与 goal-task 关联</small>
          </div>
        </div>

        <ul className="actions">
          {stagedTasks.length === 0 ? (
            <li className="muted" style={{ textAlign: 'center', padding: 24 }}>
              这个阶段还没有行动，可在下方关联已有任务或去执行跟踪新建。
            </li>
          ) : (
            stagedTasks.map((task) => <TaskActionRow key={task.id} task={task} />)
          )}
        </ul>

        <form
          className="pdet-add"
          onSubmit={(event) => {
            event.preventDefault();
            if (!linkTaskId) return;
            void onLinkTask(linkTaskId, linkStageId || effectiveStageId).then(() => {
              setLinkTaskId('');
            });
          }}
        >
          <SelectMenu
            variant="pill"
            ariaLabel="选择要关联的真实任务"
            placeholder="关联已有任务…"
            value={linkTaskId}
            onChange={setLinkTaskId}
            disabled={busy || candidates.length === 0}
            options={[
              { value: '', label: '关联已有任务…' },
              ...candidates.map((task) => ({
                value: task.id,
                label: `${task.displayCode} · ${task.title}`,
              })),
            ]}
          />
          {stages.length > 0 ? (
            <SelectMenu
              variant="pill"
              ariaLabel="挂载阶段"
              value={linkStageId}
              onChange={setLinkStageId}
              disabled={busy}
              options={[
                { value: '', label: '未分组' },
                ...stages.map((stage) => ({
                  value: stage.id,
                  label: stage.title,
                })),
              ]}
            />
          ) : null}
          <button type="submit" className="btn btn-ghost sm" disabled={busy || !linkTaskId}>
            <Link2 size={13} aria-hidden="true" /> 关联任务
          </button>
        </form>
      </div>
    </div>
  );
}

export function GoalsPage() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const navigateHub = useUiStore((state) => state.navigateHub);
  const setActiveSessionId = useUiStore((state) => state.setActiveSessionId);
  const activeGoalId = useUiStore((state) => state.activeGoalId);
  const setActiveGoalId = useUiStore((state) => state.setActiveGoalId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<GoalFilter>('all');
  const [search, setSearch] = useState('');
  const [view, setView] = useState<'split' | 'timeline' | 'list'>('split');
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editTargetDate, setEditTargetDate] = useState('');
  const [editPriority, setEditPriority] = useState('2');
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newTargetDate, setNewTargetDate] = useState('');
  const [newPriority, setNewPriority] = useState('2');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [healthOpen, setHealthOpen] = useState(false);

  const goalsQuery = useQuery({
    queryKey: ['goals'],
    queryFn: api.listGoals,
    refetchInterval: 30_000,
  });
  const tasksQuery = useQuery({ queryKey: ['tasks'], queryFn: api.listTasks, staleTime: 30_000 });
  const goals = useMemo(() => goalsQuery.data ?? [], [goalsQuery.data]);
  const filteredGoals = useMemo(() => filterGoals(goals, filter, search), [filter, goals, search]);
  const activeId = selectedId ?? filteredGoals[0]?.id ?? goals[0]?.id ?? null;
  const detailQuery = useQuery({
    queryKey: ['goal', activeId],
    queryFn: () => api.getGoal(activeId as string),
    enabled: Boolean(activeId),
  });
  const detail = detailQuery.data ?? null;

  useEffect(() => {
    if (!activeGoalId) return;
    setSelectedId(activeGoalId);
    setActiveGoalId(null);
  }, [activeGoalId, setActiveGoalId]);

  useEffect(() => {
    setEditing(false);
    setError(null);
  }, [activeId]);

  useEffect(() => {
    if (!detail) return;
    setEditTitle(detail.goal.title);
    setEditDescription(detail.goal.description ?? '');
    setEditTargetDate(detail.goal.targetDate ?? '');
    setEditPriority(String(detail.goal.priority));
  }, [detail]);

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['goals'] }),
      queryClient.invalidateQueries({ queryKey: ['goal'] }),
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
      queryClient.invalidateQueries({ queryKey: ['review-metrics'] }),
      queryClient.invalidateQueries({ queryKey: ['global-search'] }),
    ]);
  };

  const saveEdit = async () => {
    if (!detail || busy) return;
    const title = editTitle.trim();
    if (!title) {
      setError('目标标题不能为空');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.updateGoal(detail.goal.id, {
        title,
        description: editDescription.trim() || null,
        targetDate: editTargetDate || null,
        priority: Number(editPriority) || 2,
        expectedVersion: detail.goal.version,
      });
      await invalidate();
      setEditing(false);
      pushToast({ title: '目标已更新', body: title, tone: 'ok' });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const createGoal = async () => {
    const title = newTitle.trim();
    if (!title || busy) {
      if (!title) setError('请填写目标标题');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await api.createGoal({
        title,
        description: newDescription.trim() || undefined,
        targetDate: newTargetDate || undefined,
        priority: Number(newPriority) || 2,
      });
      await invalidate();
      setSelectedId(created.goal.id);
      setCreating(false);
      setNewTitle('');
      setNewDescription('');
      setNewTargetDate('');
      setNewPriority('2');
      pushToast({ title: '目标已创建', body: title, tone: 'ok' });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const linkTask = async (taskId: string, stageId: string | null) => {
    if (!activeId || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.linkTaskToGoal(activeId, {
        taskId,
        stageId: stageId || undefined,
      });
      await invalidate();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const continueDiscussion = async () => {
    if (!detail || busy) return;
    setBusy(true);
    setError(null);
    try {
      const session = await api.createSession({ agentProfile: 'explore' });
      setActiveSessionId(session.id);
      navigateHub('explore');
    } catch (cause) {
      setError(`创建课题会话失败：${errorMessage(cause)}`);
    } finally {
      setBusy(false);
    }
  };

  const activeGoalItem = goals.find((goal) => goal.id === activeId) ?? null;
  const overdueActions = detail ? detail.tasks.filter(isOverdueTask) : [];
  const scrollGoals = (direction: number) => {
    const container = document.getElementById('goal-switcher');
    container?.scrollBy({ left: direction * 280, behavior: 'smooth' });
  };

  return (
    <section className="page hub-page" data-page="plan">
      <div className="goal-bar-head">
        <div className="exec-search-box" style={{ maxWidth: 260 }}>
          <Search size={14} aria-hidden="true" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="快速搜索目标名称或编号…"
            aria-label="搜索目标"
            autoComplete="off"
          />
        </div>
        <SegmentedControl
          ariaLabel="目标筛选"
          value={filter}
          onChange={setFilter}
          options={
            [
              ['all', '全部目标'],
              ['risk', '有风险/落后'],
              ['studio', '有行动'],
            ] as Array<[GoalFilter, string]>
          }
        />
        <div className="goal-scroll-ctrl">
          <span className="muted" style={{ fontSize: 11 }}>
            按住鼠标可横向拖动
          </span>
          <button type="button" className="btn-icon sm" aria-label="向左滚动" onClick={() => scrollGoals(-1)}>
            <ChevronLeft size={15} aria-hidden="true" />
          </button>
          <button type="button" className="btn-icon sm" aria-label="向右滚动" onClick={() => scrollGoals(1)}>
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      {goalsQuery.isError ? (
        <p className="hub-error-line" role="alert">
          目标读取失败：{errorMessage(goalsQuery.error)}
        </p>
      ) : null}
      {error ? (
        <p className="hub-error-line" role="alert">
          {error}
        </p>
      ) : null}

      <div className="goal-switcher" id="goal-switcher">
        {goalsQuery.isPending ? (
          <p className="muted" style={{ padding: 12 }}>
            正在读取目标…
          </p>
        ) : filteredGoals.length === 0 ? (
          <p className="muted" style={{ padding: 12 }}>
            {goals.length === 0 ? '还没有目标，点击 + 新建第一个目标。' : '没有匹配的目标。'}
          </p>
        ) : (
          filteredGoals.map((goal) => {
            const tone = goalTone(goal);
            return (
              <button
                key={goal.id}
                type="button"
                className={`goal-tab ${goal.id === activeId ? 'is-active' : ''}`}
                style={{ '--hue': 'var(--c-plan)' } as CSSProperties}
                onClick={() => setSelectedId(goal.id)}
              >
                <span className="big-ring" style={{ '--p': String(goal.progressPct) } as CSSProperties}>
                  <b>{goal.progressPct}</b>
                </span>
                <span className="goal-tab-info">
                  <b>{goal.title}</b>
                  <small>
                    <span className={`pill ${tone.cls}`}>{tone.label}</span>
                    {goal.targetDate ? `截止 ${formatDateLabel(goal.targetDate)}` : '未设日期'}
                  </small>
                </span>
              </button>
            );
          })
        )}
        <button
          type="button"
          className="goal-tab goal-tab-add"
          onClick={() => {
            setError(null);
            setEditing(false);
            setCreating(true);
          }}
        >
          <Plus size={16} aria-hidden="true" /> 新建目标
        </button>
      </div>

      {!activeId || !detail ? (
        <div className="goal-hero compact">
          <div className="goal-main">
            <p className="eyebrow" style={{ margin: 0 }}>
              目标规划
            </p>
            <h2 className="h1">{goalsQuery.isPending ? '正在读取真实目标…' : '还没有目标'}</h2>
            <p className="lede">
              {goalsQuery.isPending
                ? '目标详情来自 Core 的真实 goals 接口。'
                : '新建一个目标并把真实任务关联进来，就能看到真实的阶段、里程碑与行动进度。'}
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="goal-hero compact">
            <div className="goal-main">
              <div className="goal-meta-row">
                <p className="eyebrow" style={{ margin: 0 }}>
                  目标 · {detail.goal.id}
                </p>
                <button
                  type="button"
                  className={`health-pill ${overdueActions.length > 0 ? 'warn' : ''}`}
                  onClick={() => setHealthOpen((value) => !value)}
                  data-tip="查看真实规划体检"
                >
                  <Sparkles size={13} aria-hidden="true" className="ic" />
                  <span>
                    {overdueActions.length > 0 ? `规划体检：${overdueActions.length} 项逾期行动` : '规划体检：暂无逾期'}
                  </span>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost sm"
                  onClick={() => {
                    setError(null);
                    setCreating(false);
                    setEditTitle(detail.goal.title);
                    setEditDescription(detail.goal.description ?? '');
                    setEditTargetDate(detail.goal.targetDate ?? '');
                    setEditPriority(String(detail.goal.priority));
                    setEditing(true);
                  }}
                >
                  <Pencil size={13} aria-hidden="true" /> 编辑目标
                </button>
                <button type="button" className="btn btn-ghost sm" onClick={() => void continueDiscussion()} disabled={busy}>
                  <ArrowLeft size={13} aria-hidden="true" /> 回 01 继续讨论优化
                </button>
              </div>
              <h2 className="h1">{detail.goal.title}</h2>
              <p className="lede">{detail.goal.description || '这个目标还没有说明。'}</p>
            </div>
            <div className="goal-stats">
              <div className="big-ring" style={{ '--p': String(activeGoalItem?.progressPct ?? 0) } as CSSProperties}>
                <svg viewBox="0 0 120 120">
                  <circle cx="60" cy="60" r="52" className="br-track" />
                  <circle cx="60" cy="60" r="52" className="br-fill" pathLength="100" />
                </svg>
                <b>
                  <span>{activeGoalItem?.progressPct ?? 0}</span>
                  <i>%</i>
                </b>
              </div>
              <dl className="goal-kv">
                <div>
                  <dt>阶段</dt>
                  <dd>{detail.stages.length}</dd>
                </div>
                <div>
                  <dt>里程碑</dt>
                  <dd>
                    {detail.stages.reduce((sum, stage) => sum + stage.milestones.length, 0)}
                  </dd>
                </div>
                <div>
                  <dt>行动</dt>
                  <dd>
                    {detail.tasks.filter((task) => task.status === 'done').length} / {detail.tasks.length}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {healthOpen ? (
            <div className="health-panel" style={{ marginBottom: 'var(--s-4)' }}>
              <ul className="checks">
                <li className={overdueActions.length === 0 ? 'ok' : 'bad'}>
                  <Check size={16} aria-hidden="true" />
                  {overdueActions.length === 0
                    ? '没有逾期的未完成行动'
                    : `${overdueActions.length} 项未完成行动已逾期：${overdueActions
                        .slice(0, 3)
                        .map((task) => task.title)
                        .join('、')}`}
                </li>
                <li className={detail.stages.length > 0 ? 'ok' : 'bad'}>
                  <Check size={16} aria-hidden="true" />
                  {detail.stages.length > 0 ? `已设置 ${detail.stages.length} 个阶段` : '还没有设置阶段'}
                </li>
                <li className={detail.tasks.length > 0 ? 'ok' : 'bad'}>
                  <Check size={16} aria-hidden="true" />
                  {detail.tasks.length > 0 ? `已关联 ${detail.tasks.length} 条真实行动` : '还没有关联行动'}
                </li>
              </ul>
            </div>
          ) : null}

          <div className="plan-toolbar">
            <SegmentedControl
              ariaLabel="目标视图"
              value={view}
              onChange={setView}
              options={
                [
                  ['split', '主从分栏'],
                  ['timeline', '时间轴'],
                  ['list', '精简清单'],
                ] as Array<[typeof view, string]>
              }
            />
            <div className="plan-principle">
              <RefreshCw size={14} aria-hidden="true" className="ic" />
              <span>真实数据：阶段来自目标 meta，行动来自 goal-task 关联。</span>
            </div>
          </div>

          <GoalDetailView
            detail={detail}
            activeId={activeId}
            view={view}
            busy={busy}
            onLinkTask={linkTask}
            allTasks={tasksQuery.data ?? []}
          />

          <section className="goal-materials" aria-label="目标资料">
            <div className="goal-materials__head">
              <div>
                <h3>目标资料</h3>
                <small>
                  汇总关联任务及来源会话的附件、解析报告与代码仓源码包（共 {detail.materials.length} 项）
                </small>
              </div>
              <FileArchive size={16} aria-hidden="true" />
            </div>
            {detail.materials.length === 0 ? (
              <p className="goal-materials__empty">
                暂无资料。在「探索与设计」中下载 GitHub 源码包或解析链接后，立项并归入此目标即可自动汇聚到这里。
              </p>
            ) : (
              <ul className="goal-materials__list">
                {detail.materials.map((item) => {
                  const typeLabel =
                    item.artifactType === 'repo_archive'
                      ? '代码仓源码包'
                      : item.artifactType === 'parse_result'
                        ? '解析结果'
                        : item.artifactType === 'parse_json'
                          ? '结构化数据'
                          : item.artifactType === 'analysis'
                            ? '分析报告'
                            : item.artifactType === 'attachment'
                              ? '附件'
                              : item.artifactType === 'transcript'
                                ? '转写文本'
                                : '资料';
                  const pillTone =
                    item.artifactType === 'repo_archive'
                      ? 'ok'
                      : item.artifactType === 'parse_result' || item.artifactType === 'analysis'
                        ? 'warn'
                        : '';
                  return (
                    <li key={item.id} className="goal-materials__item">
                      <div className="goal-materials__title">
                        <span className={`pill ${pillTone}`}>{typeLabel}</span>
                        <b>{item.title}</b>
                        {item.taskDisplayCode ? (
                          <small className="goal-materials__code">{item.taskDisplayCode}</small>
                        ) : null}
                      </div>
                      <small className="goal-materials__path">{item.vaultPath}</small>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}

      <Dialog
        open={creating || (editing && Boolean(detail))}
        onClose={() => {
          if (busy) return;
          setCreating(false);
          setEditing(false);
          setError(null);
        }}
        title={creating ? '新建目标' : '编辑目标'}
        description={
          creating
            ? '设置清晰的目标标题、说明、截止日期与优先级，创建后即可关联真实任务与阶段。'
            : `正在编辑目标 ${detail?.goal.id ?? ''}`
        }
        size="md"
        dismissible={!busy}
      >
        <form
          className="loop-form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            if (creating) void createGoal();
            else void saveEdit();
          }}
        >
          {error ? (
            <p className="hub-error-line" role="alert" style={{ margin: 0 }}>
              {error}
            </p>
          ) : null}

          <label className="loop-field">
            <span className="loop-field__label">目标标题</span>
            <input
              className="loop-input"
              value={creating ? newTitle : editTitle}
              onChange={(event) =>
                creating ? setNewTitle(event.target.value) : setEditTitle(event.target.value)
              }
              placeholder="例如：2027 年 5 月前完成转岗准备"
              aria-label={creating ? '新目标标题' : '目标标题'}
              maxLength={120}
              data-autofocus
            />
          </label>

          <label className="loop-field">
            <span className="loop-field__label">目标说明（可选）</span>
            <textarea
              className="loop-textarea"
              rows={3}
              value={creating ? newDescription : editDescription}
              onChange={(event) =>
                creating
                  ? setNewDescription(event.target.value)
                  : setEditDescription(event.target.value)
              }
              placeholder="写清楚衡量标准、背景或关键约束…"
              aria-label={creating ? '新目标说明' : '目标说明'}
              maxLength={2000}
            />
          </label>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: 'var(--s-3)',
              alignItems: 'end',
            }}
          >
            <div className="loop-field">
              <span className="loop-field__label">截止日期</span>
              <TimeField
                variant="date"
                label="截止"
                allowClear
                emptyLabel="暂不设截止日"
                value={creating ? newTargetDate : editTargetDate}
                onChange={(val) =>
                  creating ? setNewTargetDate(val) : setEditTargetDate(val)
                }
                ariaLabel="目标截止日期"
              />
            </div>

            <div className="loop-field">
              <span className="loop-field__label">优先级</span>
              <SelectMenu
                variant="field"
                ariaLabel="目标优先级"
                value={creating ? newPriority : editPriority}
                onChange={(val) =>
                  creating ? setNewPriority(val) : setEditPriority(val)
                }
                options={[
                  { value: '1', label: 'P1 · 较低优先级', description: '长期储备，随时可调整' },
                  { value: '2', label: 'P2 · 中优先级', description: '常规推进目标' },
                  { value: '3', label: 'P3 · 较高优先级', description: '近期重点关注' },
                  { value: '4', label: 'P4 · 高优先级', description: '需要优先投入时间' },
                  { value: '5', label: 'P5 · 最高优先级', description: '核心攻坚目标' },
                ]}
              />
            </div>
          </div>

          <div className="loop-actions" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-ghost sm"
              disabled={busy}
              onClick={() => {
                setCreating(false);
                setEditing(false);
                setError(null);
              }}
            >
              取消
            </button>
            <button type="submit" className="btn btn-primary sm" disabled={busy}>
              {creating ? <Plus size={13} aria-hidden="true" /> : <Check size={13} aria-hidden="true" />}
              {busy ? '保存中…' : creating ? '创建目标' : '保存修改'}
            </button>
          </div>
        </form>
      </Dialog>
    </section>
  );
}
