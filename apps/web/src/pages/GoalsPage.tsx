import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  ExternalLink,
  FileArchive,
  FileText,
  Flag,
  FolderOpen,
  Link2,
  Paperclip,
  Pencil,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { ClosureType } from '@workplatform/shared';
import { api } from '../api/client';
import {
  ClosureProofDialog,
  Dialog,
  SegmentedControl,
  SelectMenu,
  TimeField,
  type ClosureProofDraft,
} from '../design-system';
import { errorMessage, formatDateLabel } from '../lib/format';
import { useUiStore } from '../stores/ui-store';

type GoalItem = Awaited<ReturnType<typeof api.listGoals>>[number];
type GoalDetail = Awaited<ReturnType<typeof api.getGoal>>;
type LinkedTask = GoalDetail['tasks'][number];

export type GoalFilter = 'all' | 'risk' | 'studio';

interface StageDraft {
  id?: string;
  title: string;
  outcome: string;
  targetDate: string;
  milestonesText: string;
  rawMilestones?: Array<{ id?: string; title: string; targetDate?: string; status?: string }>;
}

const GOAL_HUES = ['var(--c-plan)', 'var(--c-execute)', 'var(--c-research)', 'var(--c-schedule)'];

const CLOSURE_LABELS: Record<ClosureType, string> = {
  check: '勾选确认',
  file: '文件产物',
  link: '链接证据',
  note: '文字说明',
};

function closureClass(task: LinkedTask): string {
  if (task.status === 'done') return 'is-proved';
  if (task.closureType === 'file') return 'is-file';
  if (task.closureType === 'link') return 'is-link';
  if (task.closureType === 'note') return 'is-note';
  return '';
}

function ClosureIcon({ type }: { type: string }) {
  if (type === 'file') return <Paperclip size={11} aria-hidden="true" />;
  if (type === 'link') return <Link2 size={11} aria-hidden="true" />;
  if (type === 'note') return <FileText size={11} aria-hidden="true" />;
  return <Check size={11} aria-hidden="true" />;
}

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
  return (
    task.status !== 'done' &&
    task.status !== 'canceled' &&
    Boolean(task.dueAt) &&
    new Date(task.dueAt as string).getTime() < Date.now()
  );
}

function goalTone(goal: GoalItem): { label: string; cls: string } {
  if (goal.progressPct >= 100) return { label: '已完成', cls: 'ok' };
  if (goal.targetDate && new Date(goal.targetDate).getTime() < Date.now()) return { label: '已到期', cls: 'warn' };
  if (goal.linkedTaskCount === 0) return { label: '未拆解', cls: 'warn' };
  return { label: '推进中', cls: '' };
}

function toStageDrafts(detail: GoalDetail | null): StageDraft[] {
  if (!detail) return [];
  return detail.stages.map((stage) => ({
    id: stage.id,
    title: stage.title,
    outcome: stage.outcome,
    targetDate: stage.targetDate ?? '',
    milestonesText: stage.milestones.map((m) => m.title).join('、'),
    rawMilestones: stage.milestones.map((m) => ({
      id: m.id,
      title: m.title,
      targetDate: m.targetDate ?? undefined,
      status: m.status,
    })),
  }));
}

function buildStagePayload(drafts: StageDraft[]) {
  return drafts
    .filter((d) => d.title.trim())
    .map((d) => {
      const names = d.milestonesText
        .split(/[、,，;；\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const prevByTitle = new Map((d.rawMilestones ?? []).map((m) => [m.title, m]));
      return {
        ...(d.id ? { id: d.id } : {}),
        title: d.title.trim(),
        outcome: d.outcome.trim() || d.title.trim(),
        ...(d.targetDate ? { targetDate: d.targetDate } : {}),
        milestones: names.map((name) => {
          const prev = prevByTitle.get(name);
          return {
            ...(prev?.id ? { id: prev.id } : {}),
            title: name,
            ...(prev?.targetDate ? { targetDate: prev.targetDate } : {}),
            ...(prev?.status ? { status: prev.status } : {}),
          };
        }),
      };
    });
}

function buildTimelineMonths(detail: GoalDetail): Date[] {
  const candidates: number[] = [];
  if (detail.goal.startDate) {
    const t = Date.parse(detail.goal.startDate);
    if (Number.isFinite(t)) candidates.push(t);
  }
  for (const st of detail.stages) {
    if (st.targetDate) {
      const t = Date.parse(st.targetDate);
      if (Number.isFinite(t)) candidates.push(t);
    }
  }
  const baseDate = candidates.length > 0 ? new Date(Math.min(...candidates)) : new Date();
  const startMonth = new Date(baseDate.getFullYear(), baseDate.getMonth(), 1);
  return Array.from({ length: 8 }, (_, idx) => new Date(startMonth.getFullYear(), startMonth.getMonth() + idx, 1));
}

function TaskActionRow({
  task,
  busy,
  onToggleCheck,
  onPushSchedule,
}: {
  task: LinkedTask;
  busy: boolean;
  onToggleCheck: (task: LinkedTask) => void;
  onPushSchedule: (task: LinkedTask) => void;
}) {
  const navigateHub = useUiStore((state) => state.navigateHub);
  const done = task.status === 'done';
  const closureLabel =
    done ? '已闭环' : CLOSURE_LABELS[task.closureType as ClosureType] ?? '勾选确认';

  return (
    <li className={`action ${done ? 'is-done' : ''}`}>
      <button
        type="button"
        className={`check-box ${done ? 'is-on' : ''}`}
        aria-label={done ? `重开「${task.title}」` : `完成「${task.title}」`}
        disabled={busy}
        onClick={() => onToggleCheck(task)}
      >
        {done ? <Check size={13} aria-hidden="true" /> : null}
      </button>
      <span className="action-text">{task.title}</span>
      <span className={`closure-badge ${closureClass(task)}`}>
        <ClosureIcon type={done ? 'check' : task.closureType} />
        {closureLabel}
      </span>
      <em className={`ac ${task.goalNote ? '' : 'is-missing'}`}>
        {task.goalNote || '验收标准缺失'}
      </em>
      <span className="action-links">
        <button
          type="button"
          className="push-sched-btn"
          onClick={() => onPushSchedule(task)}
        >
          <CalendarPlus size={11} aria-hidden="true" style={{ marginRight: 3, verticalAlign: 'middle' }} />
          推入排期
        </button>
        <button
          type="button"
          className="ent-link"
          style={{ '--hue': 'var(--c-execute)' } as CSSProperties}
          onClick={() => navigateHub('execute')}
        >
          去执行 ↗
        </button>
      </span>
      {done && task.closureSummary ? (
        <div className="action-proof-line">
          <Check size={12} aria-hidden="true" />
          <span>{task.closureSummary}</span>
        </div>
      ) : null}
    </li>
  );
}

function GoalDetailView({
  detail,
  activeId,
  view,
  listFilter,
  busy,
  onSwitchToSplit,
  onLinkTask,
  onCreateAction,
  onToggleTask,
  onPushSchedule,
  allTasks,
}: {
  detail: GoalDetail;
  activeId: string;
  view: 'split' | 'timeline' | 'list';
  listFilter: 'all' | 'todo' | 'missing';
  busy: boolean;
  onSwitchToSplit: (stageId: string) => void;
  onLinkTask: (taskId: string, stageId: string | null) => Promise<void>;
  onCreateAction: (input: {
    title: string;
    goalNote: string;
    closureType: ClosureType;
    stageId: string | null;
  }) => Promise<void>;
  onToggleTask: (task: LinkedTask) => void;
  onPushSchedule: (task: LinkedTask) => void;
  allTasks: Awaited<ReturnType<typeof api.listTasks>>;
}) {
  const [stageId, setStageId] = useState<string | null>(null);
  const [milestoneId, setMilestoneId] = useState<string | null>(null);
  const [linkTaskId, setLinkTaskId] = useState('');
  const [newActionTitle, setNewActionTitle] = useState('');
  const [newActionAc, setNewActionAc] = useState('');
  const [newActionClosure, setNewActionClosure] = useState<ClosureType>('check');

  const stages = detail.stages;
  const effectiveStageId = stageId ?? stages[0]?.id ?? null;
  const activeStage = stages.find((st) => st.id === effectiveStageId) ?? null;
  const stagedTasks = detail.tasks.filter((task) =>
    effectiveStageId ? task.stageId === effectiveStageId : true
  );
  const stagedDone = stagedTasks.filter((task) => task.status === 'done').length;
  const linkedIds = new Set(detail.tasks.map((task) => task.id));
  const candidates = allTasks.filter((task) => !linkedIds.has(task.id) && task.status !== 'canceled');

  useEffect(() => {
    setStageId(null);
    setMilestoneId(null);
    setLinkTaskId('');
  }, [activeId]);

  useEffect(() => {
    const handler = (event: Event) => {
      const targetStageId = (event as CustomEvent<string>).detail;
      if (targetStageId) setStageId(targetStageId);
    };
    window.addEventListener('wp-goal-select-stage', handler);
    return () => window.removeEventListener('wp-goal-select-stage', handler);
  }, []);

  const visibleList = detail.tasks.filter((task) => {
    if (listFilter === 'todo') return task.status !== 'done';
    if (listFilter === 'missing') return !task.goalNote;
    return true;
  });

  if (view === 'timeline') {
    const months = buildTimelineMonths(detail);
    const rangeStartMs = months[0].getTime();
    const rangeEndMs = new Date(months[7].getFullYear(), months[7].getMonth() + 1, 0, 23, 59, 59).getTime();
    const spanMs = Math.max(1, rangeEndMs - rangeStartMs);
    const nowPct = ((Date.now() - rangeStartMs) / spanMs) * 100;
    const showToday = nowPct >= 0 && nowPct <= 100;

    return (
      <div className="plan-timeline">
        <div className="tl-grid-head">
          <span>阶段 / 交付物</span>
          {months.map((m) => (
            <span key={`${m.getFullYear()}-${m.getMonth()}`}>
              {m.getMonth() === 0 ? `${m.getFullYear()}年1月` : `${m.getMonth() + 1}月`}
            </span>
          ))}
        </div>
        {stages.length === 0 ? (
          <p className="muted" style={{ padding: '16px 0' }}>
            还没有阶段。点击「编辑目标」添加阶段与目标日期即可生成时间轴。
          </p>
        ) : (
          stages.map((stage, idx) => {
            const stageTasks = detail.tasks.filter((task) => task.stageId === stage.id);
            const done = stageTasks.filter((task) => task.status === 'done').length;
            const prevDateMs =
              idx > 0 && stages[idx - 1].targetDate
                ? Date.parse(stages[idx - 1].targetDate as string)
                : detail.goal.startDate
                  ? Date.parse(detail.goal.startDate)
                  : NaN;
            const curDateMs = stage.targetDate ? Date.parse(stage.targetDate) : NaN;
            let leftPct: number;
            let widthPct: number;
            if (Number.isFinite(curDateMs)) {
              const sMs = Number.isFinite(prevDateMs) && prevDateMs < curDateMs
                ? prevDateMs
                : Math.max(rangeStartMs, curDateMs - 28 * 86_400_000);
              leftPct = Math.max(0, Math.min(88, ((sMs - rangeStartMs) / spanMs) * 100));
              const endPct = Math.max(leftPct + 10, Math.min(100, ((curDateMs - rangeStartMs) / spanMs) * 100));
              widthPct = endPct - leftPct;
            } else {
              const slice = 100 / Math.max(1, stages.length);
              leftPct = idx * slice;
              widthPct = Math.max(14, slice - 2);
            }

            return (
              <div key={stage.id} className="tl-row">
                <div className="tl-row-lbl">
                  <b>{stage.title}</b>
                  <small>{stage.targetDate ? formatDateLabel(stage.targetDate) : '未设日期'}</small>
                </div>
                <div className="tl-track">
                  {showToday ? (
                    <span className="tl-today-mark" style={{ left: `${nowPct}%` }} />
                  ) : null}
                  <button
                    type="button"
                    className="tl-bar"
                    style={
                      {
                        '--left': `${leftPct}%`,
                        '--width': `${widthPct}%`,
                        '--hue': GOAL_HUES[idx % GOAL_HUES.length],
                      } as CSSProperties
                    }
                    title={`点击查看「${stage.title}」的拆解行动`}
                    onClick={() => onSwitchToSplit(stage.id)}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {stage.outcome}
                    </span>
                    <span style={{ flex: 'none', marginLeft: 8 }}>
                      {done}/{stageTasks.length}
                    </span>
                  </button>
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
        <ul className="actions">
          {visibleList.length === 0 ? (
            <li className="muted" style={{ textAlign: 'center', padding: 24 }}>
              没有匹配的行动
            </li>
          ) : (
            visibleList.map((task) => (
              <TaskActionRow
                key={task.id}
                task={task}
                busy={busy}
                onToggleCheck={onToggleTask}
                onPushSchedule={onPushSchedule}
              />
            ))
          )}
        </ul>
      </div>
    );
  }

  return (
    <div className="plan-split">
      <nav className="plan-nav" aria-label="阶段与里程碑">
        {stages.length === 0 ? (
          <p className="muted" style={{ fontSize: 12, padding: 10 }}>
            该目标尚未规划阶段，右侧显示全部关联行动。点击「编辑目标」即可添加阶段与里程碑。
          </p>
        ) : (
          stages.map((stage, index) => {
            const stageTasks = detail.tasks.filter((task) => task.stageId === stage.id);
            const done = stageTasks.filter((task) => task.status === 'done').length;
            const stageActive = effectiveStageId === stage.id;
            return (
              <div key={stage.id} className="pnav-phase">
                <div className="pnav-phase-hd">
                  <span className={`phase-idx ${stageActive ? 'is-current' : ''}`}>
                    {index + 1}
                  </span>
                  <b>{stage.title}</b>
                  <small className="muted">{done}/{stageTasks.length}</small>
                </div>
                {stage.milestones.length === 0 ? (
                  <button
                    type="button"
                    className={`pnav-ms ${stageActive && !milestoneId ? 'is-active' : ''}`}
                    onClick={() => {
                      setStageId(stage.id);
                      setMilestoneId(null);
                    }}
                  >
                    <Flag size={14} aria-hidden="true" className="ic" />
                    <span>{stage.outcome || stage.title}</span>
                    <em>
                      {done}/{stageTasks.length}
                    </em>
                  </button>
                ) : (
                  stage.milestones.map((milestone) => (
                    <button
                      key={milestone.id}
                      type="button"
                      className={`pnav-ms ${
                        stageActive && (milestoneId === milestone.id || (!milestoneId && stage.milestones[0]?.id === milestone.id))
                          ? 'is-active'
                          : ''
                      }`}
                      onClick={() => {
                        setStageId(stage.id);
                        setMilestoneId(milestone.id);
                      }}
                    >
                      <Flag size={14} aria-hidden="true" className="ic" />
                      <span>{milestone.title}</span>
                      <em>
                        {milestone.status === 'achieved'
                          ? '✓'
                          : milestone.targetDate
                            ? formatDateLabel(milestone.targetDate)
                            : `${done}/${stageTasks.length}`}
                      </em>
                    </button>
                  ))
                )}
              </div>
            );
          })
        )}
      </nav>

      <div className="plan-detail">
        <div className="pdet-head">
          <div>
            <span className="eyebrow" style={{ marginBottom: 4 }}>
              {activeStage?.title ?? '全部行动'}
            </span>
            <h3>
              {activeStage?.outcome || detail.goal.title}
            </h3>
            <small>
              当前阶段 {stagedDone}/{stagedTasks.length} 已完成
              {activeStage?.targetDate ? ` · 目标日 ${formatDateLabel(activeStage.targetDate)}` : ''}
            </small>
          </div>
          {activeStage && effectiveStageId ? (
            <span className="pill">{stagedTasks.length} 项</span>
          ) : null}
        </div>

        <ul className="actions">
          {stagedTasks.length === 0 ? (
            <li className="muted" style={{ textAlign: 'center', padding: 24 }}>
              这个阶段还没有行动，可以直接在下方新建或关联已有任务。
            </li>
          ) : (
            stagedTasks.map((task) => (
              <TaskActionRow
                key={task.id}
                task={task}
                busy={busy}
                onToggleCheck={onToggleTask}
                onPushSchedule={onPushSchedule}
              />
            ))
          )}
        </ul>

        <form
          className="pdet-add"
          onSubmit={(event) => {
            event.preventDefault();
            const title = newActionTitle.trim();
            if (!title) return;
            void onCreateAction({
              title,
              goalNote: newActionAc.trim(),
              closureType: newActionClosure,
              stageId: effectiveStageId,
            }).then(() => {
              setNewActionTitle('');
              setNewActionAc('');
              setNewActionClosure('check');
            });
          }}
        >
          <input
            className="loop-input"
            value={newActionTitle}
            onChange={(event) => setNewActionTitle(event.target.value)}
            placeholder="新增一条具体行动…"
            aria-label="新行动标题"
            disabled={busy}
          />
          <input
            className="loop-input"
            value={newActionAc}
            onChange={(event) => setNewActionAc(event.target.value)}
            placeholder="验收标准（如：产出可读文档）"
            aria-label="验收标准"
            disabled={busy}
          />
          <SelectMenu
            variant="pill"
            ariaLabel="闭环证据类型"
            value={newActionClosure}
            onChange={(val) => setNewActionClosure(val as ClosureType)}
            disabled={busy}
            options={[
              { value: 'check', label: '勾选确认' },
              { value: 'file', label: '文件产物' },
              { value: 'link', label: '链接证据' },
              { value: 'note', label: '文字说明' },
            ]}
          />
          <button type="submit" className="btn btn-primary sm" disabled={busy || !newActionTitle.trim()}>
            <Plus size={13} aria-hidden="true" /> 添加行动
          </button>
        </form>

        {candidates.length > 0 ? (
          <div className="goal-link-existing">
            <SelectMenu
              variant="pill"
              ariaLabel="关联已有任务"
              placeholder="或关联已有任务…"
              value={linkTaskId}
              onChange={setLinkTaskId}
              disabled={busy}
              options={[
                { value: '', label: '或关联已有任务…' },
                ...candidates.map((task) => ({
                  value: task.id,
                  label: `${task.displayCode} · ${task.title}`,
                })),
              ]}
            />
            <button
              type="button"
              className="btn btn-ghost sm"
              disabled={busy || !linkTaskId}
              onClick={() => {
                if (!linkTaskId) return;
                void onLinkTask(linkTaskId, effectiveStageId).then(() => setLinkTaskId(''));
              }}
            >
              <Link2 size={13} aria-hidden="true" /> 关联
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function GoalsPage() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const navigateHub = useUiStore((state) => state.navigateHub);
  const setActiveScheduleDate = useUiStore((state) => state.setActiveScheduleDate);
  const activeGoalId = useUiStore((state) => state.activeGoalId);
  const setActiveGoalId = useUiStore((state) => state.setActiveGoalId);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<GoalFilter>('all');
  const [search, setSearch] = useState('');
  const [view, setView] = useState<'split' | 'timeline' | 'list'>('split');
  const [listFilter, setListFilter] = useState<'all' | 'todo' | 'missing'>('all');
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editTargetDate, setEditTargetDate] = useState('');
  const [editPriority, setEditPriority] = useState('2');
  const [editStages, setEditStages] = useState<StageDraft[]>([]);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newTargetDate, setNewTargetDate] = useState('');
  const [newPriority, setNewPriority] = useState('2');
  const [newStages, setNewStages] = useState<StageDraft[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [healthOpen, setHealthOpen] = useState(false);
  const [proofTask, setProofTask] = useState<LinkedTask | null>(null);

  const switcherRef = useRef<HTMLDivElement>(null);
  const dragState = useRef<{ active: boolean; startX: number; scrollLeft: number }>({
    active: false,
    startX: 0,
    scrollLeft: 0,
  });

  const goalsQuery = useQuery({
    queryKey: ['goals'],
    queryFn: api.listGoals,
    refetchInterval: 30_000,
  });
  const tasksQuery = useQuery({ queryKey: ['tasks'], queryFn: api.listTasks, staleTime: 30_000 });
  const memoriesQuery = useQuery({
    queryKey: ['memories', 'confirmed', 'goals'],
    queryFn: () => api.listMemories('', { confirmedOnly: true }),
    staleTime: 30_000,
  });

  const goals = useMemo(() => goalsQuery.data ?? [], [goalsQuery.data]);
  const filteredGoals = useMemo(() => filterGoals(goals, filter, search), [filter, goals, search]);
  const activeId = selectedId ?? filteredGoals[0]?.id ?? goals[0]?.id ?? null;
  const detailQuery = useQuery({
    queryKey: ['goal', activeId],
    queryFn: () => api.getGoal(activeId as string),
    enabled: Boolean(activeId),
  });
  const detail = detailQuery.data ?? null;

  const principleMemory = useMemo(() => {
    const confirmed = (memoriesQuery.data ?? []).filter(
      (m) => m.confirmationStatus === 'user_confirmed' || m.confirmationStatus === 'confirmed'
    );
    return confirmed[0]?.content ?? null;
  }, [memoriesQuery.data]);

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
    setEditStages(toStageDrafts(detail));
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
        stages: buildStagePayload(editStages),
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
      const stagesPayload = buildStagePayload(newStages);
      const created = await api.createGoal({
        title,
        description: newDescription.trim() || undefined,
        targetDate: newTargetDate || undefined,
        priority: Number(newPriority) || 2,
        ...(stagesPayload.length > 0 ? { stages: stagesPayload } : {}),
      });
      await invalidate();
      setSelectedId(created.goal.id);
      setCreating(false);
      setNewTitle('');
      setNewDescription('');
      setNewTargetDate('');
      setNewPriority('2');
      setNewStages([]);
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
      pushToast({ title: '已关联任务', body: '已归入当前目标', tone: 'ok' });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const createAction = async (input: {
    title: string;
    goalNote: string;
    closureType: ClosureType;
    stageId: string | null;
  }) => {
    if (!activeId || busy) return;
    setBusy(true);
    setError(null);
    try {
      const task = await api.createTask({
        categoryDir: '05_开发计划',
        title: input.title,
        closureType: input.closureType,
        goalNote: input.goalNote || undefined,
      });
      await api.linkTaskToGoal(activeId, {
        taskId: task.id,
        stageId: input.stageId || undefined,
      });
      await invalidate();
      pushToast({ title: '已添加行动', body: input.title, tone: 'ok' });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleTask = async (task: LinkedTask) => {
    if (busy) return;
    if (task.status === 'done') {
      setBusy(true);
      setError(null);
      try {
        await api.updateTask(task.id, { status: 'todo' });
        await invalidate();
        pushToast({ title: '已重开行动', body: task.title, tone: 'ok' });
      } catch (cause) {
        setError(errorMessage(cause));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (task.closureType === 'file' || task.closureType === 'link' || task.closureType === 'note') {
      setProofTask(task);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.submitClosureProof(task.id, {
        closureType: 'check',
        proofValue: '在目标规划中确认完成',
        note: '在目标规划中确认完成',
      });
      await invalidate();
      pushToast({ title: '行动已闭环', body: task.title, tone: 'ok' });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const submitClosureProof = async (draft: ClosureProofDraft) => {
    if (!proofTask || busy) return;
    setBusy(true);
    setError(null);
    try {
      const ref = draft.evidenceRef?.trim() ?? '';
      await api.submitClosureProof(proofTask.id, {
        closureType: draft.closureType,
        proofValue: ref || draft.summary,
        note: draft.summary,
      });
      await invalidate();
      setProofTask(null);
      pushToast({ title: '已提交闭环证据', body: proofTask.title, tone: 'ok' });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const fillMissingAc = async () => {
    if (!detail || busy) return;
    const missing = detail.tasks.filter((task) => !task.goalNote);
    if (missing.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      for (const task of missing) {
        await api.updateTask(task.id, {
          goalNote: `完成「${task.title}」并提交${CLOSURE_LABELS[task.closureType as ClosureType] ?? '确认证据'}`,
        });
      }
      await invalidate();
      pushToast({ title: '已补全验收标准', body: `已更新 ${missing.length} 条行动`, tone: 'ok' });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const launchGoalSession = async (opts: {
    launcher?: 'explorer';
    newSession?: boolean;
  }) => {
    if (!detail || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.launchWorkspace({
        targetType: 'goal',
        targetId: detail.goal.id,
        launcher: opts.launcher,
        newSession: opts.newSession,
      });
      await invalidate();
      pushToast({
        title:
          opts.launcher === 'explorer'
            ? '已打开目标专属目录'
            : opts.newSession
              ? '已新开目标会话'
              : '已继续目标会话',
        body: res.relativePath,
        tone: 'ok',
      });
    } catch (cause) {
      setError(`启动目标目录失败：${errorMessage(cause)}`);
    } finally {
      setBusy(false);
    }
  };

  const handlePushSchedule = (task: LinkedTask) => {
    setActiveScheduleDate(task.dueAt ?? new Date().toISOString());
    navigateHub('schedule');
  };

  const onSwitcherMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    const el = switcherRef.current;
    if (!el) return;
    dragState.current = { active: true, startX: event.pageX - el.offsetLeft, scrollLeft: el.scrollLeft };
  };
  const onSwitcherMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    if (!dragState.current.active || !switcherRef.current) return;
    const x = event.pageX - switcherRef.current.offsetLeft;
    switcherRef.current.scrollLeft = dragState.current.scrollLeft - (x - dragState.current.startX);
  };
  const stopSwitcherDrag = () => {
    dragState.current.active = false;
  };

  const activeGoalItem = goals.find((goal) => goal.id === activeId) ?? null;
  const overdueActions = detail ? detail.tasks.filter(isOverdueTask) : [];
  const missingAcActions = detail ? detail.tasks.filter((task) => !task.goalNote) : [];
  const healthIssuesCount = detail
    ? (overdueActions.length > 0 ? 1 : 0) +
      (missingAcActions.length > 0 ? 1 : 0) +
      (detail.stages.length === 0 ? 1 : 0) +
      (detail.tasks.length === 0 ? 1 : 0)
    : 0;

  const scrollGoals = (direction: number) => {
    switcherRef.current?.scrollBy({ left: direction * 280, behavior: 'smooth' });
  };

  const stageDrafts = creating ? newStages : editStages;
  const setStageDrafts = creating ? setNewStages : setEditStages;

  return (
    <section className="page hub-page" data-page="plan">
      <div className="goal-bar-head">
        <div className="exec-search-box" style={{ maxWidth: 260 }}>
          <Search size={14} aria-hidden="true" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="快速搜索目标名称…"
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

      <div
        className="goal-switcher"
        id="goal-switcher"
        ref={switcherRef}
        onMouseDown={onSwitcherMouseDown}
        onMouseMove={onSwitcherMouseMove}
        onMouseUp={stopSwitcherDrag}
        onMouseLeave={stopSwitcherDrag}
      >
        {goalsQuery.isPending ? (
          <p className="muted" style={{ padding: 12 }}>
            正在读取目标…
          </p>
        ) : filteredGoals.length === 0 ? (
          <p className="muted" style={{ padding: 12 }}>
            {goals.length === 0 ? '还没有目标，点击右侧新建或从探索页立项。' : '没有匹配的目标。'}
          </p>
        ) : (
          filteredGoals.map((goal, idx) => {
            const tone = goalTone(goal);
            const hue = GOAL_HUES[idx % GOAL_HUES.length];
            return (
              <button
                key={goal.id}
                type="button"
                className={`goal-tab ${goal.id === activeId ? 'is-active' : ''}`}
                style={{ '--hue': hue } as CSSProperties}
                onClick={() => setSelectedId(goal.id)}
              >
                <span className="ring" style={{ '--p': String(goal.progressPct), '--hue': hue } as CSSProperties}>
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
            setNewStages([]);
            setCreating(true);
          }}
        >
          <Plus size={16} aria-hidden="true" /> 新建目标
        </button>
        <button
          type="button"
          className="goal-tab goal-tab-add"
          onClick={() => navigateHub('explore')}
        >
          <Compass size={15} aria-hidden="true" /> 从 01 探索立项
        </button>
      </div>

      {!activeId || !detail ? (
        <div className="goal-hero compact">
          <div className="goal-main">
            <p className="eyebrow" style={{ margin: 0 }}>
              目标规划
            </p>
            <h2 className="h1">{goalsQuery.isPending ? '正在读取目标…' : '还没有目标'}</h2>
            <p className="lede">
              {goalsQuery.isPending
                ? '正在加载你的目标与阶段规划。'
                : '新建一个目标并拆分阶段与行动，或前往「01 探索与设计」讨论立项。'}
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="goal-hero compact">
            <div className="goal-main">
              <div className="goal-meta-row">
                <p className="eyebrow" style={{ margin: 0 }}>
                  目标 · 优先级 P{detail.goal.priority}
                </p>
                <button
                  type="button"
                  className={`health-pill ${healthIssuesCount === 0 ? 'ok' : ''}`}
                  onClick={() => setHealthOpen((value) => !value)}
                  data-tip="查看规划体检详情"
                >
                  <Sparkles size={13} aria-hidden="true" className="ic" />
                  <span>
                    {healthIssuesCount === 0 ? '规划体检：健康' : `规划体检：${healthIssuesCount} 项待完善`}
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
                    setEditStages(toStageDrafts(detail));
                    setEditing(true);
                  }}
                >
                  <Pencil size={13} aria-hidden="true" /> 编辑目标
                </button>
                <button
                  type="button"
                  className="btn btn-primary sm"
                  onClick={() => void launchGoalSession({ newSession: false })}
                  disabled={busy}
                >
                  <Play size={13} aria-hidden="true" /> 继续会话
                </button>
                <button
                  type="button"
                  className="btn btn-ghost sm"
                  onClick={() => void launchGoalSession({ newSession: true })}
                  disabled={busy}
                >
                  <ExternalLink size={13} aria-hidden="true" /> 新开会话
                </button>
                <button
                  type="button"
                  className="btn btn-ghost sm"
                  onClick={() => void launchGoalSession({ launcher: 'explorer' })}
                  disabled={busy}
                >
                  <FolderOpen size={13} aria-hidden="true" /> 打开目录
                </button>
              </div>
              <h2 className="h1">{detail.goal.title}</h2>
              <p className="lede">{detail.goal.description || '这个目标还没有说明。'}</p>
              {detail.workspacePath ? (
                <p className="muted" style={{ margin: '4px 0 0', fontSize: 12, fontFamily: 'var(--font-mono)' }}>
                  专属目录：{detail.workspacePath}
                </p>
              ) : null}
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
            <div className="health-panel">
              <ul className="checks">
                <li className={overdueActions.length === 0 ? 'ok' : 'bad'}>
                  {overdueActions.length === 0 ? (
                    <Check size={16} aria-hidden="true" className="ic" />
                  ) : (
                    <AlertTriangle size={16} aria-hidden="true" className="ic" />
                  )}
                  {overdueActions.length === 0
                    ? '没有逾期的未完成行动'
                    : `${overdueActions.length} 项未完成行动已逾期`}
                </li>
                <li className={missingAcActions.length === 0 ? 'ok' : 'bad'}>
                  {missingAcActions.length === 0 ? (
                    <Check size={16} aria-hidden="true" className="ic" />
                  ) : (
                    <AlertTriangle size={16} aria-hidden="true" className="ic" />
                  )}
                  {missingAcActions.length === 0
                    ? '所有行动均已明确验收标准'
                    : `${missingAcActions.length} 项行动缺少验收标准`}
                </li>
                <li className={detail.stages.length > 0 ? 'ok' : 'bad'}>
                  {detail.stages.length > 0 ? (
                    <Check size={16} aria-hidden="true" className="ic" />
                  ) : (
                    <AlertTriangle size={16} aria-hidden="true" className="ic" />
                  )}
                  {detail.stages.length > 0 ? `已设置 ${detail.stages.length} 个阶段` : '还没有设置阶段'}
                </li>
                <li className={detail.tasks.length > 0 ? 'ok' : 'bad'}>
                  {detail.tasks.length > 0 ? (
                    <Check size={16} aria-hidden="true" className="ic" />
                  ) : (
                    <AlertTriangle size={16} aria-hidden="true" className="ic" />
                  )}
                  {detail.tasks.length > 0 ? `已关联 ${detail.tasks.length} 条行动` : '还没有关联行动'}
                </li>
              </ul>
              {missingAcActions.length > 0 ? (
                <button
                  type="button"
                  className="btn btn-primary sm"
                  disabled={busy}
                  onClick={() => void fillMissingAc()}
                >
                  <Sparkles size={13} aria-hidden="true" /> 一键补全验收标准
                </button>
              ) : null}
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
            {view === 'list' ? (
              <SegmentedControl
                ariaLabel="行动筛选"
                value={listFilter}
                onChange={setListFilter}
                options={
                  [
                    ['all', '全部行动'],
                    ['todo', '仅看未完成'],
                    ['missing', '缺验收标准'],
                  ] as Array<[typeof listFilter, string]>
                }
              />
            ) : null}
            <div className="plan-principle" title={principleMemory ?? undefined}>
              <Sparkles size={14} aria-hidden="true" className="ic" />
              <span>
                {principleMemory
                  ? principleMemory.length > 34
                    ? `${principleMemory.slice(0, 34)}…`
                    : principleMemory
                  : '每条行动需明确验收标准与闭环证据'}
              </span>
            </div>
          </div>

          <GoalDetailView
            detail={detail}
            activeId={activeId}
            view={view}
            listFilter={listFilter}
            busy={busy}
            onSwitchToSplit={(targetStageId) => {
              setView('split');
              setTimeout(() => {
                const evt = new CustomEvent('wp-goal-select-stage', { detail: targetStageId });
                window.dispatchEvent(evt);
              }, 0);
            }}
            onLinkTask={linkTask}
            onCreateAction={createAction}
            onToggleTask={(task) => void handleToggleTask(task)}
            onPushSchedule={handlePushSchedule}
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
            ? '设置目标标题、说明、截止日期与阶段拆解，创建后即可关联真实行动。'
            : '更新目标信息、阶段与里程碑。'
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
              rows={2}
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

          <div className="goal-stage-editor">
            <div className="goal-stage-editor__head">
              <span className="loop-field__label">阶段与里程碑（可选）</span>
              <button
                type="button"
                className="btn btn-ghost sm"
                onClick={() =>
                  setStageDrafts((prev) => [
                    ...prev,
                    { title: '', outcome: '', targetDate: '', milestonesText: '' },
                  ])
                }
              >
                <Plus size={12} aria-hidden="true" /> 添加阶段
              </button>
            </div>
            {stageDrafts.length === 0 ? (
              <p className="hub-inline-note">暂无阶段。点击右上角「添加阶段」进行拆分。</p>
            ) : (
              stageDrafts.map((stage, idx) => (
                <div key={stage.id ?? `draft-${idx}`} className="goal-stage-row">
                  <div className="goal-stage-row__top">
                    <input
                      className="loop-input"
                      value={stage.title}
                      placeholder={`阶段 ${idx + 1} 名称`}
                      onChange={(event) => {
                        const val = event.target.value;
                        setStageDrafts((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, title: val } : item))
                        );
                      }}
                    />
                    <TimeField
                      variant="date"
                      compact
                      label="日期"
                      allowClear
                      emptyLabel="目标日"
                      value={stage.targetDate}
                      onChange={(val) =>
                        setStageDrafts((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, targetDate: val } : item))
                        )
                      }
                      ariaLabel={`阶段 ${idx + 1} 目标日`}
                    />
                    <button
                      type="button"
                      className="btn-icon sm"
                      aria-label={`删除阶段 ${idx + 1}`}
                      onClick={() => setStageDrafts((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                  <input
                    className="loop-input"
                    value={stage.outcome}
                    placeholder="阶段交付物 / 目标成果"
                    onChange={(event) => {
                      const val = event.target.value;
                      setStageDrafts((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, outcome: val } : item))
                      );
                    }}
                  />
                  <input
                    className="loop-input"
                    value={stage.milestonesText}
                    placeholder="里程碑（多个用顿号或逗号分隔）"
                    onChange={(event) => {
                      const val = event.target.value;
                      setStageDrafts((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, milestonesText: val } : item))
                      );
                    }}
                  />
                </div>
              ))
            )}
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

      <ClosureProofDialog
        open={Boolean(proofTask)}
        onClose={() => {
          if (busy) return;
          setProofTask(null);
        }}
        onSubmit={submitClosureProof}
        defaultType={(proofTask?.closureType as ClosureType) ?? 'check'}
      />
    </section>
  );
}
