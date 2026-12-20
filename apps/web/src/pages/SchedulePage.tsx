import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Lock,
  Sparkles,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import { Dialog, TimeField } from '../design-system';
import {
  endOfLocalWeek,
  errorMessage,
  formatClock,
  formatDateLabel,
  formatDuration,
  isWithinLocalRange,
  startOfLocalWeek,
} from '../lib/format';
import { useUiStore } from '../stores/ui-store';

type Task = Awaited<ReturnType<typeof api.listTasks>>[number];
type Allocation = Awaited<ReturnType<typeof api.getCalendarWindow>>[number];
type ScheduleProposal = Awaited<ReturnType<typeof api.proposeSchedule>>;

export const HOURS_START = 9;
export const HOURS_COUNT = 14;
export const HOUR_PX = 44;

const CATEGORY_HUES: Record<string, string> = {
  '01_idea记录': 'var(--c-explore)',
  '02_阅读计划': 'var(--c-plan)',
  '03_视频制作': 'var(--c-research)',
  '04_游戏制作': 'var(--c-research)',
  '05_开发计划': 'var(--c-schedule)',
  '06_个人成长': 'var(--c-memory)',
  '07_金融学习': 'var(--c-plan)',
  '08_财富记录': 'var(--c-review)',
  '09_其他': 'var(--c-execute)',
};

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function buildWeekDays(weekStart: Date): Date[] {
  return Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
}

export function deriveBacklog(
  tasks: Task[],
  allocations: Allocation[],
  weekStart: Date,
  weekEnd: Date
): Task[] {
  const allocatedTaskIds = new Set(allocations.map((allocation) => allocation.taskId));
  return tasks
    .filter((task) => task.status !== 'done' && task.status !== 'canceled')
    .filter((task) => !allocatedTaskIds.has(task.id))
    .filter((task) => !isWithinLocalRange(task.plannedStartAt, weekStart, weekEnd))
    .sort((a, b) => b.priority - a.priority || (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999'));
}

export function weekNumberFor(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 1);
  const days = Math.floor((date.getTime() - start.getTime()) / 86_400_000);
  return Math.ceil((days + start.getDay() + 1) / 7);
}

export function computeWeekOffsetForDate(isoDate: string, now = new Date()): number {
  const target = new Date(isoDate);
  if (Number.isNaN(target.getTime())) return 0;
  const currentWeekStart = startOfLocalWeek(now);
  const targetWeekStart = startOfLocalWeek(target);
  return Math.round((targetWeekStart.getTime() - currentWeekStart.getTime()) / (7 * 86_400_000));
}

export function findLocalAllocationConflicts(
  editingId: string,
  nextStartIso: string,
  nextEndIso: string,
  allocations: Allocation[],
  taskById: Map<string, Task>
): Array<{ id: string; title: string; startAt: string; endAt: string }> {
  const startMs = Date.parse(nextStartIso);
  const endMs = Date.parse(nextEndIso);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return [];
  return allocations
    .filter((item) => item.id !== editingId)
    .filter((item) => {
      const otherStart = Date.parse(item.startAt);
      const otherEnd = Date.parse(item.endAt);
      return otherStart < endMs && startMs < otherEnd;
    })
    .map((item) => ({
      id: item.id,
      title: item.title || taskById.get(item.taskId)?.title || '已排期任务',
      startAt: item.startAt,
      endAt: item.endAt,
    }));
}

function toLocalDateInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function toLocalTimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function combineLocalDateTime(dateStr: string, timeStr: string): string | null {
  if (!dateStr || !timeStr) return null;
  const parsed = new Date(`${dateStr}T${timeStr}:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export interface PlacedAllocation {
  allocation: Allocation;
  top: number;
  height: number;
  lane: number;
  compact: boolean;
}

export function placeAllocations(allocation: Allocation): {
  top: number;
  height: number;
  compact: boolean;
} {
  const start = new Date(allocation.startAt);
  const end = new Date(allocation.endAt);
  const startHour = start.getHours() + start.getMinutes() / 60;
  const durationHours = Math.max(0.25, (end.getTime() - start.getTime()) / 3_600_000);
  const top = Math.max(0, (startHour - HOURS_START) * HOUR_PX + 2);
  const height = Math.max(24, Math.min(HOUR_PX * HOURS_COUNT - top, durationHours * HOUR_PX - 4));
  return { top, height, compact: height < 38 };
}

export function SchedulePage() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const activeScheduleDate = useUiStore((state) => state.activeScheduleDate);
  const setActiveScheduleDate = useUiStore((state) => state.setActiveScheduleDate);
  const [weekOffset, setWeekOffset] = useState(0);
  const [proposal, setProposal] = useState<ScheduleProposal | null>(null);
  const [busy, setBusy] = useState<'propose' | 'commit' | 'save' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editingAllocation, setEditingAllocation] = useState<Allocation | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editStartTime, setEditStartTime] = useState('');
  const [editEndTime, setEditEndTime] = useState('');
  const [editLocked, setEditLocked] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeScheduleDate) return;
    setWeekOffset(computeWeekOffsetForDate(activeScheduleDate));
    setProposal(null);
    setActiveScheduleDate(null);
  }, [activeScheduleDate, setActiveScheduleDate]);

  const now = new Date();
  const anchor = useMemo(() => addDays(new Date(), weekOffset * 7), [weekOffset]);
  const weekStart = useMemo(() => startOfLocalWeek(anchor), [anchor]);
  const weekEnd = useMemo(() => endOfLocalWeek(anchor), [anchor]);
  const weekDays = useMemo(() => buildWeekDays(weekStart), [weekStart]);

  const tasksQuery = useQuery({ queryKey: ['tasks'], queryFn: api.listTasks, staleTime: 30_000 });
  const calendarQuery = useQuery({
    queryKey: ['calendar', weekStart.toISOString(), weekEnd.toISOString()],
    queryFn: () => api.getCalendarWindow(weekStart.toISOString(), weekEnd.toISOString()),
    refetchInterval: 30_000,
  });
  const memoriesQuery = useQuery({
    queryKey: ['memories', 'confirmed', 'schedule'],
    queryFn: () => api.listMemories('', { confirmedOnly: true }),
    staleTime: 30_000,
  });

  const tasks = useMemo(() => tasksQuery.data ?? [], [tasksQuery.data]);
  const allocations = useMemo(() => calendarQuery.data ?? [], [calendarQuery.data]);
  const taskById = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
  const backlog = useMemo(
    () => deriveBacklog(tasks, allocations, weekStart, weekEnd),
    [allocations, tasks, weekEnd, weekStart]
  );
  const constraints = useMemo(
    () => (memoriesQuery.data ?? []).filter((memory) => memory.confirmationStatus === 'confirmed').slice(0, 3),
    [memoriesQuery.data]
  );

  const placedByDay = useMemo(() => {
    const columns: PlacedAllocation[][] = Array.from({ length: 7 }, () => []);
    const sorted = [...allocations].sort((a, b) => a.startAt.localeCompare(b.startAt));
    for (const allocation of sorted) {
      const start = new Date(allocation.startAt);
      const end = new Date(allocation.endAt);
      const dayIndex = Math.floor(
        (new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime() -
          new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate()).getTime()) /
          86_400_000
      );
      if (dayIndex < 0 || dayIndex > 6) continue;
      const placed = placeAllocations(allocation);
      const existing = columns[dayIndex];
      const overlapCount = existing.filter(
        (item) =>
          item.allocation.startAt < allocation.endAt && allocation.startAt < item.allocation.endAt
      ).length;
      columns[dayIndex].push({ allocation, ...placed, lane: overlapCount });
      void end;
    }
    return columns;
  }, [allocations, weekStart]);

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
      queryClient.invalidateQueries({ queryKey: ['calendar'] }),
      queryClient.invalidateQueries({ queryKey: ['plans'] }),
      queryClient.invalidateQueries({ queryKey: ['review-metrics'] }),
      queryClient.invalidateQueries({ queryKey: ['global-search'] }),
    ]);
  };

  const propose = async () => {
    if (busy) return;
    setBusy('propose');
    setError(null);
    try {
      const result = await api.proposeSchedule({
        windowStart: weekStart.toISOString(),
        windowEnd: weekEnd.toISOString(),
        planTitle: `第 ${weekNumberFor(weekStart)} 周排期`,
      });
      setProposal(result);
      if (result.allocations.length === 0) {
        setError('没有可排期的任务（或所有任务已在排期约束内排满）。');
      }
    } catch (cause) {
      setError(errorMessage(cause));
      setProposal(null);
    } finally {
      setBusy(null);
    }
  };

  const commit = async () => {
    if (!proposal || busy) return;
    setBusy('commit');
    setError(null);
    try {
      const result = await api.commitSchedule({
        planVersionId: proposal.planVersionId,
        lockAllocations: true,
      });
      await invalidate();
      setProposal(null);
      pushToast({
        title: '排期已提交',
        body: `已写入 ${result.allocations.length} 条真实日历分配。`,
        tone: 'ok',
      });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  const openEditAllocation = (allocation: Allocation) => {
    setEditingAllocation(allocation);
    setEditDate(toLocalDateInput(allocation.startAt));
    setEditStartTime(toLocalTimeInput(allocation.startAt));
    setEditEndTime(toLocalTimeInput(allocation.endAt));
    setEditLocked(allocation.locked);
    setEditTitle(allocation.title ?? '');
    setEditNote(allocation.note ?? '');
    setEditError(null);
  };

  const editStartIso = combineLocalDateTime(editDate, editStartTime);
  const editEndIso = combineLocalDateTime(editDate, editEndTime);
  const localConflicts = useMemo(() => {
    if (!editingAllocation || !editStartIso || !editEndIso) return [];
    return findLocalAllocationConflicts(
      editingAllocation.id,
      editStartIso,
      editEndIso,
      allocations,
      taskById
    );
  }, [allocations, editEndIso, editStartIso, editingAllocation, taskById]);

  const saveAllocation = async () => {
    if (!editingAllocation || busy) return;
    if (!editStartIso || !editEndIso) {
      setEditError('请填写合法的日期与开始/结束时间。');
      return;
    }
    if (Date.parse(editEndIso) <= Date.parse(editStartIso)) {
      setEditError('结束时间必须晚于开始时间。');
      return;
    }
    setBusy('save');
    setEditError(null);
    try {
      const result = await api.updateScheduleAllocation(editingAllocation.id, {
        startAt: editStartIso,
        endAt: editEndIso,
        locked: editLocked,
        title: editTitle.trim() || null,
        note: editNote.trim() || null,
      });
      await invalidate();
      setEditingAllocation(null);
      pushToast({
        title: result.conflicts.length > 0 ? '日程已更新（存在时间重叠）' : '日程已更新',
        body:
          result.conflicts.length > 0
            ? `与 ${result.conflicts.length} 条既有日程重叠`
            : `${formatClock(result.allocation.startAt)} – ${formatClock(result.allocation.endAt)}`,
        tone: result.conflicts.length > 0 ? 'warn' : 'ok',
      });
    } catch (cause) {
      setEditError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  const removeAllocation = async () => {
    if (!editingAllocation || busy) return;
    setBusy('delete');
    setEditError(null);
    try {
      await api.deleteScheduleAllocation(editingAllocation.id);
      await invalidate();
      setEditingAllocation(null);
      pushToast({
        title: '已移回待排期',
        body: taskById.get(editingAllocation.taskId)?.title ?? editingAllocation.title ?? '任务',
        tone: 'ok',
      });
    } catch (cause) {
      setEditError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  const isCurrentWeek = weekOffset === 0;

  return (
    <section className="page hub-page" data-page="schedule">
      <div className="page-head">
        <div>
          <p className="eyebrow">
            第 {weekNumberFor(weekStart)} 周 · 本地日历（Core 真实分配）
          </p>
          <h1 className="h1">
            {weekDays[0].getMonth() + 1} 月 {weekDays[0].getDate()} 日 – {weekDays[6].getMonth() + 1} 月{' '}
            {weekDays[6].getDate()} 日
          </h1>
        </div>
        <div className="page-head-actions">
          <div className="btn-group">
            <button
              type="button"
              className="btn-icon"
              aria-label="上一周"
              onClick={() => {
                setWeekOffset((value) => value - 1);
                setProposal(null);
              }}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <button type="button" className="btn btn-ghost sm" onClick={() => setWeekOffset(0)}>
              本周
            </button>
            <button
              type="button"
              className="btn-icon"
              aria-label="下一周"
              onClick={() => {
                setWeekOffset((value) => value + 1);
                setProposal(null);
              }}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void propose()}
            disabled={busy !== null}
          >
            <Sparkles size={14} aria-hidden="true" className="ic" />
            {busy === 'propose' ? '排期中…' : '无冲突排期'}
          </button>
        </div>
      </div>

      {tasksQuery.isError ? (
        <p className="hub-error-line" role="alert">
          任务读取失败：{errorMessage(tasksQuery.error)}
        </p>
      ) : null}
      {calendarQuery.isError ? (
        <p className="hub-error-line" role="alert">
          日历读取失败：{errorMessage(calendarQuery.error)}
        </p>
      ) : null}
      {error ? (
        <p className="hub-error-line" role="alert">
          {error}
        </p>
      ) : null}

      {proposal ? (
        <div className="block" style={{ padding: 'var(--s-4)', marginBottom: 'var(--s-4)' }}>
          <div className="block-head">
            <h3>排期提案 · v{proposal.versionNo}</h3>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-ghost sm"
                onClick={() => setProposal(null)}
                disabled={busy !== null}
              >
                放弃
              </button>
              <button
                type="button"
                className="btn btn-primary sm"
                onClick={() => void commit()}
                disabled={busy !== null}
              >
                {busy === 'commit' ? '提交中…' : '提交排期'}
              </button>
            </div>
          </div>
          <div className="task-meta" style={{ marginTop: 10, flexWrap: 'wrap' }}>
            <span>拟排 {proposal.allocations.length} 条</span>
            <span>冲突 {proposal.conflicts.length} 条</span>
            <span>未排 {proposal.unscheduledTasks.length} 条</span>
            <span>
              窗口 {formatDateLabel(proposal.windowStart)} – {formatDateLabel(proposal.windowEnd)}
            </span>
          </div>
          {proposal.conflicts.length > 0 ? (
            <ul className="checks" style={{ marginTop: 10 }}>
              {proposal.conflicts.map((conflict) => (
                <li key={`${conflict.taskId}-${conflict.code}`} className="bad">
                  {conflict.displayCode} · {conflict.code}：{conflict.message}
                </li>
              ))}
            </ul>
          ) : null}
          {proposal.unscheduledTasks.length > 0 ? (
            <p className="hub-inline-note" style={{ marginTop: 8 }}>
              未排入：{proposal.unscheduledTasks.slice(0, 4).map((task) => task.title).join('、')}
              {proposal.unscheduledTasks.length > 4 ? ` 等 ${proposal.unscheduledTasks.length} 条` : ''}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="sched">
        <aside className="backlog">
          <div className="block-head">
            <h3>待排期</h3>
            <span className="pill">{backlog.length}</span>
          </div>
          {tasksQuery.isPending ? (
            <p className="intent-empty">正在读取待排期任务…</p>
          ) : backlog.length === 0 ? (
            <div className="sched-empty">
              <span className="success-mark">
                <svg viewBox="0 0 52 52">
                  <circle cx="26" cy="26" r="24" />
                  <path d="m15 27 7 7 15-16" />
                </svg>
              </span>
              <b>全部排好了</b>
              <small>当前周没有待排期任务</small>
            </div>
          ) : (
            <ul className="backlog-list">
              {backlog.map((task) => (
                <li
                  key={task.id}
                  className="bl-item"
                  style={{ '--hue': CATEGORY_HUES[task.categoryDir] ?? 'var(--c-execute)' } as CSSProperties}
                >
                  <b>{task.title}</b>
                  <small>
                    <Clock size={12} aria-hidden="true" className="ic" />
                    {task.estimatedMinutes ? formatDuration(task.estimatedMinutes * 60) : '未估时'} ·{' '}
                    {task.categoryDir.replace(/^\d+_/, '')} · P{task.priority}
                  </small>
                </li>
              ))}
            </ul>
          )}

          <div className="constraints">
            <small>排期约束 · 来自已确认记忆</small>
            {constraints.length === 0 ? (
              <span className="hub-inline-note">暂无已确认的排期约束记忆。</span>
            ) : (
              constraints.map((memory) => (
                <span key={memory.id} className="chip static" title={memory.content}>
                  {memory.content.length > 18 ? `${memory.content.slice(0, 18)}…` : memory.content}
                </span>
              ))
            )}
          </div>
        </aside>

        <div className="cal">
          <div className="cal-head">
            <div />
            {weekDays.map((day, index) => {
              const isToday =
                isCurrentWeek &&
                now.getFullYear() === day.getFullYear() &&
                now.getMonth() === day.getMonth() &&
                now.getDate() === day.getDate();
              return (
                <div key={day.toISOString()} className={`cal-day-hd ${isToday ? 'is-today' : ''}`}>
                  <small>{['周一', '周二', '周三', '周四', '周五', '周六', '周日'][index]}</small>
                  <b>{day.getDate()}</b>
                </div>
              );
            })}
          </div>
          <div className="cal-body">
            <div className="cal-times">
              {Array.from({ length: HOURS_COUNT }, (_, index) => (
                <div key={index} className="cal-time">
                  {String(HOURS_START + index).padStart(2, '0')}:00
                </div>
              ))}
            </div>
            <div className="cal-grid">
              {placedByDay.map((column, dayIndex) => {
                const day = weekDays[dayIndex];
                const isToday =
                  isCurrentWeek &&
                  now.getFullYear() === day.getFullYear() &&
                  now.getMonth() === day.getMonth() &&
                  now.getDate() === day.getDate();
                return (
                  <div key={day.toISOString()} className={`cal-col ${isToday ? 'is-today' : ''}`}>
                    {calendarQuery.isPending ? null : column.map(({ allocation, top, height, lane, compact }) => {
                      const task = taskById.get(allocation.taskId);
                      const title = task?.title ?? allocation.title ?? '已排期任务';
                      const hue = task
                        ? CATEGORY_HUES[task.categoryDir] ?? 'var(--c-schedule)'
                        : 'var(--c-schedule)';
                      return (
                        <button
                          key={allocation.id}
                          type="button"
                          className={`cal-event is-editable ${compact ? 'is-compact' : ''}`}
                          style={{ top, height, left: 4 + lane * 10, '--hue': hue } as CSSProperties}
                          title={`${title} · ${formatClock(allocation.startAt)} – ${formatClock(allocation.endAt)}${allocation.locked ? ' · 已锁定' : ''}（点击编辑）`}
                          onClick={() => openEditAllocation(allocation)}
                        >
                          <b>
                            {allocation.locked ? <Lock size={10} aria-hidden="true" style={{ marginRight: 3, verticalAlign: 'middle' }} /> : null}
                            {title}
                          </b>
                          <small>
                            {formatClock(allocation.startAt)} – {formatClock(allocation.endAt)}
                          </small>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
          {calendarQuery.isFetching ? (
            <div className="hub-inline-note" style={{ position: 'absolute', top: 10, right: 12 }}>
              <RefreshCw size={12} aria-hidden="true" /> 同步中…
            </div>
          ) : null}
        </div>
      </div>

      {allocations.length === 0 && !calendarQuery.isPending ? (
        <p className="hub-inline-note" style={{ marginTop: 12 }}>
          <CalendarDays size={13} aria-hidden="true" style={{ verticalAlign: 'middle' }} /> 本周还没有日历分配。点击「无冲突排期」从待排期任务生成真实排期提案，再确认提交。
        </p>
      ) : null}

      <Dialog
        open={Boolean(editingAllocation)}
        onClose={() => {
          if (busy === 'save' || busy === 'delete') return;
          setEditingAllocation(null);
        }}
        title="编辑日程安排"
        description={
          editingAllocation
            ? taskById.get(editingAllocation.taskId)?.title ?? editingAllocation.title ?? editingAllocation.taskId
            : undefined
        }
      >
        <div className="sched-edit-form">
          {editError ? (
            <p className="hub-error-line" role="alert">
              {editError}
            </p>
          ) : null}

          <div className="sched-edit-grid">
            <div className="sched-edit-field">
              <span>日期</span>
              <TimeField
                variant="date"
                compact
                label="日期"
                value={editDate}
                onChange={setEditDate}
                ariaLabel="日程日期"
              />
            </div>
            <div className="sched-edit-field">
              <span>开始时间</span>
              <TimeField
                variant="time"
                compact
                label="开始时间"
                value={editStartTime}
                onChange={setEditStartTime}
                ariaLabel="开始时间"
              />
            </div>
            <div className="sched-edit-field">
              <span>结束时间</span>
              <TimeField
                variant="time"
                compact
                label="结束时间"
                value={editEndTime}
                onChange={setEditEndTime}
                ariaLabel="结束时间"
              />
            </div>
          </div>

          <label className="sched-edit-field">
            <span>自定义标题（可选）</span>
            <input
              type="text"
              className="loop-input"
              value={editTitle}
              placeholder="留空则显示任务标题"
              onChange={(event) => setEditTitle(event.target.value)}
            />
          </label>

          <label className="sched-edit-field">
            <span>备注（可选）</span>
            <textarea
              className="loop-textarea"
              rows={2}
              value={editNote}
              onChange={(event) => setEditNote(event.target.value)}
            />
          </label>

          <label className="sched-edit-check">
            <input
              type="checkbox"
              checked={editLocked}
              onChange={(event) => setEditLocked(event.target.checked)}
            />
            锁定该时间块（自动排期时不被覆盖）
          </label>

          {localConflicts.length > 0 ? (
            <div className="sched-edit-conflicts" role="status">
              <b>检测到 {localConflicts.length} 条时间重叠：</b>
              <ul>
                {localConflicts.map((conflict) => (
                  <li key={conflict.id}>
                    {conflict.title}（{formatClock(conflict.startAt)} – {formatClock(conflict.endAt)}）
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="sched-edit-actions">
            <button
              type="button"
              className="btn btn-ghost sm"
              disabled={busy !== null}
              onClick={() => void removeAllocation()}
            >
              <Trash2 size={13} aria-hidden="true" />
              {busy === 'delete' ? '移除中…' : '移回待排期'}
            </button>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-ghost sm"
                disabled={busy !== null}
                onClick={() => setEditingAllocation(null)}
              >
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary sm"
                disabled={busy !== null}
                onClick={() => void saveAllocation()}
              >
                {busy === 'save' ? '保存中…' : '保存修改'}
              </button>
            </div>
          </div>
        </div>
      </Dialog>
    </section>
  );
}
