import { isInboxFlash } from '@workplatform/shared';
import { useEffect, useMemo, useState, type CSSProperties, type MouseEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Lock,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api, ApiClientError } from '../api/client';
import { Dialog, SegmentedControl, TimeField } from '../design-system';
import {
  endOfLocalDay,
  endOfLocalWeek,
  errorMessage,
  formatClock,
  formatDateLabel,
  formatDuration,
  isWithinLocalRange,
  localDayKey,
  startOfLocalDay,
  startOfLocalWeek,
} from '../lib/format';
import { useUiStore } from '../stores/ui-store';

type Task = Awaited<ReturnType<typeof api.listTasks>>[number];
type Allocation = Awaited<ReturnType<typeof api.getCalendarWindow>>[number];
type ScheduleProposal = Awaited<ReturnType<typeof api.proposeSchedule>>;

export type ScheduleViewMode = 'day' | 'week' | 'month' | 'year';

export const HOURS_START = 9;
export const HOURS_COUNT = 14;
export const HOUR_PX = 44;

const WEEKDAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const SHORT_WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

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

const VIEW_OPTIONS: ReadonlyArray<readonly [ScheduleViewMode, string]> = [
  ['day', '日'],
  ['week', '周'],
  ['month', '月'],
  ['year', '年'],
];

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function addMonths(date: Date, months: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth() + months, 1);
  return next;
}

export function startOfLocalMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0);
}

export function endOfLocalMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999);
}

export function startOfLocalYear(date: Date): Date {
  return new Date(date.getFullYear(), 0, 1, 0, 0, 0, 0);
}

export function endOfLocalYear(date: Date): Date {
  return new Date(date.getFullYear(), 11, 31, 23, 59, 59, 999);
}

export function buildWeekDays(weekStart: Date): Date[] {
  return Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
}

export interface MonthGridCell {
  date: Date;
  key: string;
  inCurrentMonth: boolean;
}

export function buildMonthGridDays(anchor: Date): MonthGridCell[] {
  const monthStart = startOfLocalMonth(anchor);
  const monthEnd = endOfLocalMonth(anchor);
  const gridStart = startOfLocalWeek(monthStart);
  const gridEnd = endOfLocalWeek(monthEnd);
  const cells: MonthGridCell[] = [];
  let cursor = new Date(gridStart);
  while (cursor < gridEnd) {
    cells.push({
      date: new Date(cursor),
      key: localDayKey(cursor),
      inCurrentMonth: cursor.getMonth() === anchor.getMonth() && cursor.getFullYear() === anchor.getFullYear(),
    });
    cursor = addDays(cursor, 1);
  }
  return cells;
}

export interface YearMonthItem {
  month: number;
  label: string;
  start: Date;
  end: Date;
  leadingBlanks: number;
  daysInMonth: number;
}

export function buildYearMonths(year: number): YearMonthItem[] {
  return Array.from({ length: 12 }, (_, month) => {
    const start = new Date(year, month, 1, 0, 0, 0, 0);
    const end = new Date(year, month + 1, 0, 23, 59, 59, 999);
    const jsDay = start.getDay();
    const leadingBlanks = (jsDay + 6) % 7;
    return {
      month,
      label: `${month + 1} 月`,
      start,
      end,
      leadingBlanks,
      daysInMonth: end.getDate(),
    };
  });
}

export function deriveBacklog(
  tasks: Task[],
  allocations: Allocation[],
  windowStart: Date,
  windowEnd: Date
): Task[] {
  const allocatedTaskIds = new Set(allocations.map((allocation) => allocation.taskId));
  return tasks
    .filter((task) => !isInboxFlash(task) && task.status !== 'done' && task.status !== 'canceled')
    .filter((task) => !allocatedTaskIds.has(task.id))
    .filter((task) => !isWithinLocalRange(task.plannedStartAt, windowStart, windowEnd))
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

export function findFreeSlotsForDay(
  dateStr: string,
  durationMinutes: number,
  allocations: Allocation[],
  excludeId?: string,
  limit = 4
): Array<{ startTime: string; endTime: string; label: string }> {
  if (!dateStr) return [];
  const dur = Math.max(30, Math.min(240, durationMinutes || 60));
  const dayStart = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(dayStart.getTime())) return [];

  const busy = allocations
    .filter((item) => item.id !== excludeId)
    .map((item) => ({ start: Date.parse(item.startAt), end: Date.parse(item.endAt) }))
    .filter((iv) => Number.isFinite(iv.start) && Number.isFinite(iv.end) && iv.end > iv.start);

  const results: Array<{ startTime: string; endTime: string; label: string }> = [];
  for (let sm = HOURS_START * 60; sm + dur <= 22 * 60 + 30; sm += 15) {
    const candStart = dayStart.getTime() + sm * 60_000;
    const candEnd = candStart + dur * 60_000;
    if (busy.some((iv) => iv.start < candEnd && candStart < iv.end)) continue;
    const sh = String(Math.floor(sm / 60)).padStart(2, '0');
    const smin = String(sm % 60).padStart(2, '0');
    const em = sm + dur;
    const eh = String(Math.floor(em / 60)).padStart(2, '0');
    const emin = String(em % 60).padStart(2, '0');
    results.push({
      startTime: `${sh}:${smin}`,
      endTime: `${eh}:${emin}`,
      label: `${sh}:${smin}–${eh}:${emin}`,
    });
    if (results.length >= limit) break;
  }
  return results;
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

function dateToInput(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function combineLocalDateTime(dateStr: string, timeStr: string): string | null {
  if (!dateStr || !timeStr) return null;
  const parsed = new Date(`${dateStr}T${timeStr}:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function addMinutesToTime(timeStr: string, minutes: number): string {
  const [h, m] = timeStr.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return '20:00';
  const total = Math.min(23 * 60 + 30, h * 60 + m + minutes);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function isSameCalendarDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export interface PlacedAllocation {
  allocation: Allocation;
  top: number;
  height: number;
  lane: number;
  compact: boolean;
}

export function placeAllocations(allocation: Pick<Allocation, 'startAt' | 'endAt'>): {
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
  const navigateHub = useUiStore((state) => state.navigateHub);
  const activeScheduleDate = useUiStore((state) => state.activeScheduleDate);
  const setActiveScheduleDate = useUiStore((state) => state.setActiveScheduleDate);

  const [viewMode, setViewMode] = useState<ScheduleViewMode>('week');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [selectedBacklogTaskId, setSelectedBacklogTaskId] = useState<string | null>(null);
  const [proposal, setProposal] = useState<ScheduleProposal | null>(null);
  const [busy, setBusy] = useState<'propose' | 'commit' | 'create' | 'save' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Create allocation dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const [createTaskId, setCreateTaskId] = useState('');
  const [createDate, setCreateDate] = useState('');
  const [createStartTime, setCreateStartTime] = useState('09:00');
  const [createEndTime, setCreateEndTime] = useState('20:00');
  const [createLocked, setCreateLocked] = useState(true);
  const [createTitle, setCreateTitle] = useState('');
  const [createNote, setCreateNote] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit allocation dialog state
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
    const target = new Date(activeScheduleDate);
    if (!Number.isNaN(target.getTime())) {
      setAnchorDate(target);
      setViewMode('week');
    }
    setProposal(null);
    setActiveScheduleDate(null);
  }, [activeScheduleDate, setActiveScheduleDate]);

  const now = new Date();
  const nowMinutes = now.getHours() + now.getMinutes() / 60;
  const nowLineTop =
    nowMinutes >= HOURS_START && nowMinutes <= HOURS_START + HOURS_COUNT
      ? (nowMinutes - HOURS_START) * HOUR_PX
      : null;

  const { windowStart, windowEnd, displayDays, monthCells, yearMonths } = useMemo(() => {
    if (viewMode === 'day') {
      const s = startOfLocalDay(anchorDate);
      const e = endOfLocalDay(anchorDate);
      return { windowStart: s, windowEnd: e, displayDays: [s], monthCells: [] as MonthGridCell[], yearMonths: [] as YearMonthItem[] };
    }
    if (viewMode === 'month') {
      const cells = buildMonthGridDays(anchorDate);
      return {
        windowStart: startOfLocalDay(cells[0].date),
        windowEnd: endOfLocalDay(cells[cells.length - 1].date),
        displayDays: [] as Date[],
        monthCells: cells,
        yearMonths: [] as YearMonthItem[],
      };
    }
    if (viewMode === 'year') {
      const s = startOfLocalYear(anchorDate);
      const e = endOfLocalYear(anchorDate);
      return {
        windowStart: s,
        windowEnd: e,
        displayDays: [] as Date[],
        monthCells: [] as MonthGridCell[],
        yearMonths: buildYearMonths(anchorDate.getFullYear()),
      };
    }
    const ws = startOfLocalWeek(anchorDate);
    const we = endOfLocalWeek(anchorDate);
    return {
      windowStart: ws,
      windowEnd: we,
      displayDays: buildWeekDays(ws),
      monthCells: [] as MonthGridCell[],
      yearMonths: [] as YearMonthItem[],
    };
  }, [anchorDate, viewMode]);

  const tasksQuery = useQuery({ queryKey: ['tasks'], queryFn: api.listTasks, staleTime: 30_000 });
  const calendarQuery = useQuery({
    queryKey: ['calendar', viewMode, windowStart.toISOString(), windowEnd.toISOString()],
    queryFn: () => api.getCalendarWindow(windowStart.toISOString(), windowEnd.toISOString()),
    refetchInterval: 30_000,
  });
  const memoriesQuery = useQuery({
    queryKey: ['memories', 'confirmed', 'schedule'],
    queryFn: () => api.listMemories('', { confirmedOnly: true }),
    staleTime: 30_000,
  });
  const prefsQuery = useQuery({
    queryKey: ['schedule-prefs'],
    queryFn: api.getSchedulePrefs,
    staleTime: 30_000,
  });

  const tasks = useMemo(() => tasksQuery.data ?? [], [tasksQuery.data]);
  const allocations = useMemo(() => calendarQuery.data ?? [], [calendarQuery.data]);
  const taskById = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
  const schedulableTasks = useMemo(
    () =>
      tasks
        .filter((task) => !isInboxFlash(task) && task.status !== 'done' && task.status !== 'canceled')
        .sort((a, b) => b.priority - a.priority),
    [tasks]
  );
  const backlog = useMemo(
    () => deriveBacklog(tasks, allocations, windowStart, windowEnd),
    [allocations, tasks, windowEnd, windowStart]
  );
  const selectedBacklogTask = useMemo(
    () => backlog.find((task) => task.id === selectedBacklogTaskId) ?? null,
    [backlog, selectedBacklogTaskId]
  );
  const constraints = useMemo(
    () =>
      (memoriesQuery.data ?? [])
        .filter(
          (memory) =>
            memory.confirmationStatus === 'user_confirmed' || memory.confirmationStatus === 'confirmed'
        )
        .slice(0, 4),
    [memoriesQuery.data]
  );

  const allocationsByDayKey = useMemo(() => {
    const map = new Map<string, Allocation[]>();
    const sorted = [...allocations].sort((a, b) => a.startAt.localeCompare(b.startAt));
    for (const allocation of sorted) {
      const key = localDayKey(allocation.startAt);
      const list = map.get(key) ?? [];
      list.push(allocation);
      map.set(key, list);
    }
    return map;
  }, [allocations]);

  const placedByDay = useMemo(() => {
    return displayDays.map((day) => {
      const dayKey = localDayKey(day);
      const dayAllocs = allocationsByDayKey.get(dayKey) ?? [];
      const column: PlacedAllocation[] = [];
      for (const allocation of dayAllocs) {
        const placed = placeAllocations(allocation);
        const overlapCount = column.filter(
          (item) =>
            item.allocation.startAt < allocation.endAt && allocation.startAt < item.allocation.endAt
        ).length;
        column.push({ allocation, ...placed, lane: overlapCount });
      }
      return column;
    });
  }, [allocationsByDayKey, displayDays]);

  const proposalByDayKey = useMemo(() => {
    const map = new Map<string, ScheduleProposal['allocations']>();
    if (!proposal) return map;
    for (const slot of proposal.allocations) {
      const key = localDayKey(slot.startAt);
      const list = map.get(key) ?? [];
      list.push(slot);
      map.set(key, list);
    }
    return map;
  }, [proposal]);

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
      queryClient.invalidateQueries({ queryKey: ['calendar'] }),
      queryClient.invalidateQueries({ queryKey: ['plans'] }),
      queryClient.invalidateQueries({ queryKey: ['review-metrics'] }),
      queryClient.invalidateQueries({ queryKey: ['global-search'] }),
    ]);
  };

  const stepAnchor = (direction: -1 | 1) => {
    setProposal(null);
    setAnchorDate((prev) => {
      if (viewMode === 'day') return addDays(prev, direction);
      if (viewMode === 'month') return addMonths(prev, direction);
      if (viewMode === 'year') return new Date(prev.getFullYear() + direction, prev.getMonth(), 1);
      return addDays(prev, direction * 7);
    });
  };

  const goToday = () => {
    setProposal(null);
    setAnchorDate(new Date());
  };

  const propose = async () => {
    if (busy) return;
    setBusy('propose');
    setError(null);
    try {
      const propStart =
        viewMode === 'year'
          ? startOfLocalWeek(new Date())
          : viewMode === 'month'
            ? startOfLocalMonth(anchorDate)
            : windowStart;
      const propEnd =
        viewMode === 'year'
          ? endOfLocalWeek(new Date())
          : viewMode === 'month'
            ? new Date(Math.min(endOfLocalMonth(anchorDate).getTime(), propStart.getTime() + 29 * 86_400_000))
            : windowEnd;
      const result = await api.proposeSchedule({
        windowStart: propStart.toISOString(),
        windowEnd: propEnd.toISOString(),
        planTitle:
          viewMode === 'day'
            ? `${formatDateLabel(propStart)} 排期`
            : `第 ${weekNumberFor(propStart)} 周排期`,
      });
      setProposal(result);
      if (viewMode === 'year' || viewMode === 'month') {
        setAnchorDate(propStart);
        setViewMode('week');
      }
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
      setSelectedBacklogTaskId(null);
      pushToast({
        title: '排期已提交',
        body: `已写入 ${result.allocations.length} 条真实日历分配。`,
        tone: 'ok',
      });
    } catch (cause) {
      if (cause instanceof ApiClientError && cause.status === 409) {
        setProposal(null);
        setError('日历或任务已变化，请重新生成排期草案。');
        await invalidate();
      } else {
        setError(errorMessage(cause));
      }
    } finally {
      setBusy(null);
    }
  };

  const openCreateDialog = (opts?: { taskId?: string; date?: Date; startTime?: string }) => {
    const taskId = opts?.taskId ?? selectedBacklogTaskId ?? backlog[0]?.id ?? schedulableTasks[0]?.id ?? '';
    const task = taskId ? taskById.get(taskId) : undefined;
    const targetDate = opts?.date ?? (viewMode === 'day' ? anchorDate : now);
    const dateStr = dateToInput(targetDate);
    const est = Math.max(30, Math.min(240, task?.estimatedMinutes || 60));
    const freeSlots = findFreeSlotsForDay(dateStr, est, allocations);
    const startTime = opts?.startTime ?? freeSlots[0]?.startTime ?? '09:00';
    const endTime = addMinutesToTime(startTime, est);

    setCreateTaskId(taskId);
    setCreateDate(dateStr);
    setCreateStartTime(startTime);
    setCreateEndTime(endTime);
    setCreateLocked(true);
    setCreateTitle('');
    setCreateNote('');
    setCreateError(null);
    setCreateOpen(true);
  };

  const quickPlaceOnSlot = async (task: Task, dateStr: string, startTime: string, endTime: string) => {
    if (busy) return;
    const startIso = combineLocalDateTime(dateStr, startTime);
    const endIso = combineLocalDateTime(dateStr, endTime);
    if (!startIso || !endIso) return;
    setBusy('create');
    setError(null);
    try {
      const res = await api.createScheduleAllocation({
        taskId: task.id,
        startAt: startIso,
        endAt: endIso,
        locked: true,
      });
      await invalidate();
      setSelectedBacklogTaskId(null);
      pushToast({
        title: res.conflicts.length > 0 ? '已安排（存在重叠）' : '已安排日程',
        body: `${task.title} · ${startTime}–${endTime}`,
        tone: res.conflicts.length > 0 ? 'warn' : 'ok',
      });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  const handleColumnClick = (event: MouseEvent<HTMLDivElement>, day: Date) => {
    const target = event.target as HTMLElement;
    if (target.closest('button')) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const y = Math.max(0, Math.min(rect.height - 1, event.clientY - rect.top));
    const halfHourSteps = Math.floor((y / HOUR_PX) * 2);
    const totalMinutes = HOURS_START * 60 + halfHourSteps * 30;
    const clampedStart = Math.min((HOURS_START + HOURS_COUNT - 1) * 60, totalMinutes);
    const startTime = `${String(Math.floor(clampedStart / 60)).padStart(2, '0')}:${String(clampedStart % 60).padStart(2, '0')}`;

    if (selectedBacklogTask) {
      const est = Math.max(30, Math.min(240, selectedBacklogTask.estimatedMinutes || 60));
      void quickPlaceOnSlot(selectedBacklogTask, dateToInput(day), startTime, addMinutesToTime(startTime, est));
      return;
    }
    openCreateDialog({ date: day, startTime });
  };

  const createStartIso = combineLocalDateTime(createDate, createStartTime);
  const createEndIso = combineLocalDateTime(createDate, createEndTime);
  const createConflicts = useMemo(() => {
    if (!createOpen || !createStartIso || !createEndIso) return [];
    return findLocalAllocationConflicts('', createStartIso, createEndIso, allocations, taskById);
  }, [allocations, createEndIso, createOpen, createStartIso, taskById]);

  const createFreeSlots = useMemo(() => {
    if (!createOpen || !createDate) return [];
    const task = taskById.get(createTaskId);
    const dur =
      createStartIso && createEndIso && Date.parse(createEndIso) > Date.parse(createStartIso)
        ? Math.round((Date.parse(createEndIso) - Date.parse(createStartIso)) / 60_000)
        : task?.estimatedMinutes || 60;
    return findFreeSlotsForDay(createDate, dur, allocations);
  }, [allocations, createDate, createEndIso, createOpen, createStartIso, createTaskId, taskById]);

  const submitCreateAllocation = async () => {
    if (busy) return;
    if (!createTaskId) {
      setCreateError('请选择要安排的任务。');
      return;
    }
    if (!createStartIso || !createEndIso) {
      setCreateError('请填写合法的日期与开始/结束时间。');
      return;
    }
    if (Date.parse(createEndIso) <= Date.parse(createStartIso)) {
      setCreateError('结束时间必须晚于开始时间。');
      return;
    }
    setBusy('create');
    setCreateError(null);
    try {
      const task = taskById.get(createTaskId);
      const res = await api.createScheduleAllocation({
        taskId: createTaskId,
        startAt: createStartIso,
        endAt: createEndIso,
        locked: createLocked,
        title: createTitle.trim() || null,
        note: createNote.trim() || null,
      });
      await invalidate();
      setCreateOpen(false);
      setSelectedBacklogTaskId(null);
      pushToast({
        title: res.conflicts.length > 0 ? '已安排日程（存在时间重叠）' : '已安排日程',
        body: `${task?.title ?? '任务'} · ${createStartTime}–${createEndTime}`,
        tone: res.conflicts.length > 0 ? 'warn' : 'ok',
      });
    } catch (cause) {
      setCreateError(errorMessage(cause));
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

  const editFreeSlots = useMemo(() => {
    if (!editingAllocation || !editDate) return [];
    const dur =
      editStartIso && editEndIso && Date.parse(editEndIso) > Date.parse(editStartIso)
        ? Math.round((Date.parse(editEndIso) - Date.parse(editStartIso)) / 60_000)
        : 60;
    return findFreeSlotsForDay(editDate, dur, allocations, editingAllocation.id);
  }, [allocations, editDate, editEndIso, editStartIso, editingAllocation]);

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

  const navMeta =
    viewMode === 'day'
      ? { prev: '上一天', today: '今天', next: '下一天' }
      : viewMode === 'month'
        ? { prev: '上一月', today: '本月', next: '下一月' }
        : viewMode === 'year'
          ? { prev: '上一年', today: '今年', next: '下一年' }
          : { prev: '上一周', today: '本周', next: '下一周' };

  const headerEyebrow =
    viewMode === 'day'
      ? `${anchorDate.getFullYear()} 年 ${anchorDate.getMonth() + 1} 月 · 日视图`
      : viewMode === 'month'
        ? `${anchorDate.getFullYear()} 年 · 月视图`
        : viewMode === 'year'
          ? `${anchorDate.getFullYear()} 年 · 年视图`
          : `第 ${weekNumberFor(windowStart)} 周 · 周视图`;

  const headerTitle =
    viewMode === 'day'
      ? `${anchorDate.getMonth() + 1} 月 ${anchorDate.getDate()} 日（${WEEKDAY_LABELS[(anchorDate.getDay() + 6) % 7]}）`
      : viewMode === 'month'
        ? `${anchorDate.getFullYear()} 年 ${anchorDate.getMonth() + 1} 月`
        : viewMode === 'year'
          ? `${anchorDate.getFullYear()} 年日程总览`
          : `${displayDays[0].getMonth() + 1} 月 ${displayDays[0].getDate()} 日 – ${displayDays[6].getMonth() + 1} 月 ${displayDays[6].getDate()} 日`;

  const taskOptions = useMemo(
    () =>
      schedulableTasks.map((task) => ({
        value: task.id,
        label: task.title,
        hint: `P${task.priority} · ${task.estimatedMinutes ? `${task.estimatedMinutes}m` : '60m'}`,
      })),
    [schedulableTasks]
  );

  return (
    <section className="page hub-page" data-page="schedule">
      <div className="page-head">
        <div>
          <p className="eyebrow">{headerEyebrow}</p>
          <h1 className="h1">{headerTitle}</h1>
        </div>
        <div className="page-head-actions">
          <div className="sched-view-wrap">
            <SegmentedControl
              options={VIEW_OPTIONS}
              value={viewMode}
              onChange={(next) => {
                setViewMode(next);
                setProposal(null);
              }}
              ariaLabel="切换日历视图"
            />
            <div className="btn-group">
              <button
                type="button"
                className="btn-icon"
                aria-label={navMeta.prev}
                onClick={() => stepAnchor(-1)}
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <button type="button" className="btn btn-ghost sm" onClick={goToday}>
                {navMeta.today}
              </button>
              <button
                type="button"
                className="btn-icon"
                aria-label={navMeta.next}
                onClick={() => stepAnchor(1)}
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => openCreateDialog()}
            disabled={busy !== null}
          >
            <Plus size={14} aria-hidden="true" className="ic" />
            安排日程
          </button>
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
        <div className="block sched-proposal-banner">
          <div className="block-head">
            <h3>排期提案 · v{proposal.versionNo}</h3>
            <div className="sched-proposal-actions">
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
                  {conflict.displayCode} · {conflict.message}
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
          {selectedBacklogTask ? (
            <p className="bl-item-tip">
              已选中「{selectedBacklogTask.title}」，点击右侧空闲时段即可落盘
            </p>
          ) : null}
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
              <small>当前视图窗口没有待排期任务</small>
            </div>
          ) : (
            <ul className="backlog-list">
              {backlog.map((task) => {
                const isSelected = task.id === selectedBacklogTaskId;
                return (
                  <li
                    key={task.id}
                    className={`bl-item ${isSelected ? 'is-selected' : ''}`}
                    style={{ '--hue': CATEGORY_HUES[task.categoryDir] ?? 'var(--c-execute)' } as CSSProperties}
                    onClick={() => setSelectedBacklogTaskId(isSelected ? null : task.id)}
                  >
                    <div className="bl-item-head">
                      <b>{task.title}</b>
                      <button
                        type="button"
                        className="bl-item-action"
                        onClick={(event) => {
                          event.stopPropagation();
                          openCreateDialog({ taskId: task.id });
                        }}
                      >
                        + 排期
                      </button>
                    </div>
                    <small>
                      <Clock size={12} aria-hidden="true" className="ic" />
                      {task.estimatedMinutes ? formatDuration(task.estimatedMinutes * 60) : '未估时'} ·{' '}
                      {task.categoryDir.replace(/^\d+_/, '')} · P{task.priority}
                    </small>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="constraints">
            <div className="pref-constraints-hd">
              <small>个人可支配时间与约束</small>
              <button
                type="button"
                className="link-btn"
                onClick={() => navigateHub('system')}
              >
                配置 ↗
              </button>
            </div>
            {prefsQuery.data ? (
              <>
                <span className="chip static" title="工作日可用时段">
                  工作日 {prefsQuery.data.weekdaySlots.map((s) => `${s.start}–${s.end}`).join(' / ')}
                </span>
                <span className="chip static" title="周末可用时段">
                  周末 {prefsQuery.data.weekendSlots.map((s) => `${s.start}–${s.end}`).join(' / ')}
                </span>
                <span className="chip static">
                  每日上限 {Math.round((prefsQuery.data.dailyFocusMinutes / 60) * 10) / 10}h · 精力 {prefsQuery.data.dailyEnergyBudget}
                </span>
              </>
            ) : null}
            {constraints.length === 0 ? (
              <span className="hub-inline-note">暂无额外的排期约束记忆。</span>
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
          {viewMode === 'day' || viewMode === 'week' ? (
            <>
              <div className={`cal-head ${viewMode === 'day' ? 'is-day' : ''}`}>
                <div />
                {displayDays.map((day) => {
                  const isToday = isSameCalendarDay(day, now);
                  const wdLabel = WEEKDAY_LABELS[(day.getDay() + 6) % 7];
                  return (
                    <div key={localDayKey(day)} className={`cal-day-hd ${isToday ? 'is-today' : ''}`}>
                      <small>{wdLabel}</small>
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
                <div className={`cal-grid ${viewMode === 'day' ? 'is-day' : ''}`}>
                  {placedByDay.map((column, dayIndex) => {
                    const day = displayDays[dayIndex];
                    const dayKey = localDayKey(day);
                    const isToday = isSameCalendarDay(day, now);
                    const ghostSlots = proposalByDayKey.get(dayKey) ?? [];
                    const freeCandidates =
                      selectedBacklogTask && !calendarQuery.isPending
                        ? findFreeSlotsForDay(
                            dateToInput(day),
                            selectedBacklogTask.estimatedMinutes || 60,
                            allocations,
                            undefined,
                            1
                          )
                        : [];

                    return (
                      <div
                        key={dayKey}
                        className={`cal-col is-interactive ${isToday ? 'is-today' : ''}`}
                        title={
                          selectedBacklogTask
                            ? `点击空白处将「${selectedBacklogTask.title}」排入 ${day.getMonth() + 1}/${day.getDate()}`
                            : '点击空白时段手动安排日程'
                        }
                        onClick={(event) => handleColumnClick(event, day)}
                      >
                        {isToday && nowLineTop !== null ? (
                          <div className="cal-now-line" style={{ top: nowLineTop }} />
                        ) : null}

                        {calendarQuery.isPending
                          ? null
                          : column.map(({ allocation, top, height, lane, compact }) => {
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
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    openEditAllocation(allocation);
                                  }}
                                >
                                  <b>
                                    {allocation.locked ? (
                                      <Lock size={10} aria-hidden="true" style={{ marginRight: 3, verticalAlign: 'middle' }} />
                                    ) : null}
                                    {title}
                                  </b>
                                  <small>
                                    {formatClock(allocation.startAt)} – {formatClock(allocation.endAt)}
                                  </small>
                                </button>
                              );
                            })}

                        {ghostSlots.map((slot) => {
                          const placed = placeAllocations(slot);
                          const hue = CATEGORY_HUES[slot.categoryDir] ?? 'var(--c-schedule)';
                          return (
                            <div
                              key={`ghost-${slot.taskId}-${slot.startAt}`}
                              className={`cal-event is-ai is-ghost ${placed.compact ? 'is-compact' : ''}`}
                              style={{ top: placed.top, height: placed.height, '--hue': hue } as CSSProperties}
                            >
                              <b>{slot.title}</b>
                              <small>
                                {formatClock(slot.startAt)} – {formatClock(slot.endAt)}
                              </small>
                            </div>
                          );
                        })}

                        {selectedBacklogTask &&
                          freeCandidates.map((cand) => {
                            const startIso = combineLocalDateTime(dateToInput(day), cand.startTime);
                            const endIso = combineLocalDateTime(dateToInput(day), cand.endTime);
                            if (!startIso || !endIso) return null;
                            const placed = placeAllocations({ startAt: startIso, endAt: endIso });
                            return (
                              <button
                                key={`slot-${dayKey}-${cand.startTime}`}
                                type="button"
                                className="cal-slot"
                                style={{ top: placed.top, height: placed.height }}
                                disabled={busy !== null}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  void quickPlaceOnSlot(selectedBacklogTask, dateToInput(day), cand.startTime, cand.endTime);
                                }}
                              >
                                <span>+ 放入此处</span>
                                <small>{cand.label} · 0 冲突</small>
                              </button>
                            );
                          })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : viewMode === 'month' ? (
            <div className="cal-month">
              <div className="cal-month-head">
                {WEEKDAY_LABELS.map((label) => (
                  <div key={label} className="cal-month-wd">
                    {label}
                  </div>
                ))}
              </div>
              <div className="cal-month-grid">
                {monthCells.map((cell) => {
                  const isToday = isSameCalendarDay(cell.date, now);
                  const dayAllocs = allocationsByDayKey.get(cell.key) ?? [];
                  const visible = dayAllocs.slice(0, 3);
                  const overflow = dayAllocs.length - visible.length;
                  return (
                    <div
                      key={cell.key}
                      className={`cal-month-cell ${cell.inCurrentMonth ? '' : 'is-muted'} ${isToday ? 'is-today' : ''}`}
                      onClick={() => openCreateDialog({ date: cell.date })}
                    >
                      <div className="cal-month-day-row">
                        <button
                          type="button"
                          className="cal-month-num"
                          title={`切换到 ${cell.date.getMonth() + 1} 月 ${cell.date.getDate()} 日视图`}
                          onClick={(event) => {
                            event.stopPropagation();
                            setAnchorDate(cell.date);
                            setViewMode('day');
                          }}
                        >
                          {cell.date.getDate()}
                        </button>
                        <span className="cal-month-add">+ 排期</span>
                      </div>
                      {visible.map((alloc) => {
                        const task = taskById.get(alloc.taskId);
                        const title = task?.title ?? alloc.title ?? '日程';
                        const hue = task ? CATEGORY_HUES[task.categoryDir] ?? 'var(--c-schedule)' : 'var(--c-schedule)';
                        return (
                          <button
                            key={alloc.id}
                            type="button"
                            className="cal-month-chip"
                            style={{ '--hue': hue } as CSSProperties}
                            onClick={(event) => {
                              event.stopPropagation();
                              openEditAllocation(alloc);
                            }}
                          >
                            {formatClock(alloc.startAt)} {title}
                          </button>
                        );
                      })}
                      {overflow > 0 ? <span className="cal-month-more">+{overflow} 项</span> : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="cal-year-grid">
              {yearMonths.map((item) => {
                const isCurrentMonth =
                  item.start.getFullYear() === now.getFullYear() && item.month === now.getMonth();
                let monthCount = 0;
                let monthMinutes = 0;
                const countByDay = new Map<number, number>();
                for (let d = 1; d <= item.daysInMonth; d += 1) {
                  const dk = `${item.start.getFullYear()}-${String(item.month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                  const list = allocationsByDayKey.get(dk);
                  if (!list || list.length === 0) continue;
                  countByDay.set(d, list.length);
                  monthCount += list.length;
                  for (const a of list) {
                    monthMinutes += Math.max(0, Math.round((Date.parse(a.endAt) - Date.parse(a.startAt)) / 60_000));
                  }
                }
                return (
                  <button
                    key={item.month}
                    type="button"
                    className={`cal-year-card ${isCurrentMonth ? 'is-current' : ''}`}
                    onClick={() => {
                      setAnchorDate(item.start);
                      setViewMode('month');
                    }}
                  >
                    <div className="cal-year-hd">
                      <b>{item.label}</b>
                      <small>
                        {monthCount > 0 ? `${monthCount} 项 · ${(monthMinutes / 60).toFixed(1)}h` : '空闲'}
                      </small>
                    </div>
                    <div className="cal-year-mini" aria-hidden="true">
                      {SHORT_WEEKDAYS.map((wd) => (
                        <span key={wd} className="cal-year-dot is-blank">
                          {wd}
                        </span>
                      ))}
                      {Array.from({ length: item.leadingBlanks }, (_, idx) => (
                        <span key={`blank-${idx}`} className="cal-year-dot is-blank" />
                      ))}
                      {Array.from({ length: item.daysInMonth }, (_, idx) => {
                        const dayNum = idx + 1;
                        const cnt = countByDay.get(dayNum) ?? 0;
                        const levelClass = cnt >= 3 ? 'lvl-3' : cnt === 2 ? 'lvl-2' : cnt === 1 ? 'lvl-1' : '';
                        const isTodayCell =
                          isCurrentMonth && now.getDate() === dayNum;
                        return (
                          <span
                            key={dayNum}
                            className={`cal-year-dot ${levelClass} ${isTodayCell ? 'is-today' : ''}`}
                          >
                            {dayNum}
                          </span>
                        );
                      })}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {calendarQuery.isFetching ? (
            <div className="hub-inline-note" style={{ position: 'absolute', top: 10, right: 12 }}>
              <RefreshCw size={12} aria-hidden="true" /> 同步中…
            </div>
          ) : null}
        </div>
      </div>

      {allocations.length === 0 && !calendarQuery.isPending ? (
        <p className="hub-inline-note" style={{ marginTop: 12 }}>
          <CalendarDays size={13} aria-hidden="true" style={{ verticalAlign: 'middle' }} /> 当前窗口还没有日历分配。你可以直接点击空白时段或待排期任务的「+ 排期」手动安排，或点击「无冲突排期」自动生成草案。
        </p>
      ) : null}

      {/* 新建日程分配 */}
      <Dialog
        open={createOpen}
        onClose={() => {
          if (busy === 'create') return;
          setCreateOpen(false);
        }}
        title="安排日程"
        description="将任务写入真实日历分配，并自动检测时间重叠。"
      >
        <div className="sched-edit-form">
          {createError ? (
            <p className="hub-error-line" role="alert">
              {createError}
            </p>
          ) : null}

          <div className="sched-edit-field">
            <span>选择任务</span>
            {taskOptions.length === 0 ? (
              <p className="hub-inline-note">当前没有可排期的未完成任务，请先在快速记录或目标规划中创建任务。</p>
            ) : (
              <TimeField
                variant="options"
                compact
                label="选择任务"
                value={createTaskId}
                onChange={(nextTaskId) => {
                  setCreateTaskId(nextTaskId);
                  const nextTask = taskById.get(nextTaskId);
                  if (nextTask && createStartTime) {
                    const est = Math.max(30, Math.min(240, nextTask.estimatedMinutes || 60));
                    setCreateEndTime(addMinutesToTime(createStartTime, est));
                  }
                }}
                options={taskOptions}
                ariaLabel="选择要排期的任务"
              />
            )}
          </div>

          <div className="sched-edit-grid">
            <div className="sched-edit-field">
              <span>日期</span>
              <TimeField
                variant="date"
                compact
                label="日期"
                value={createDate}
                onChange={setCreateDate}
                ariaLabel="日程日期"
              />
            </div>
            <div className="sched-edit-field">
              <span>开始时间</span>
              <TimeField
                variant="time"
                compact
                label="开始时间"
                value={createStartTime}
                onChange={(nextStart) => {
                  setCreateStartTime(nextStart);
                  const task = taskById.get(createTaskId);
                  const est = Math.max(30, Math.min(240, task?.estimatedMinutes || 60));
                  setCreateEndTime(addMinutesToTime(nextStart, est));
                }}
                ariaLabel="开始时间"
              />
            </div>
            <div className="sched-edit-field">
              <span>结束时间</span>
              <TimeField
                variant="time"
                compact
                label="结束时间"
                value={createEndTime}
                onChange={setCreateEndTime}
                ariaLabel="结束时间"
              />
            </div>
          </div>

          {createFreeSlots.length > 0 ? (
            <div className="sched-edit-field">
              <span>当日推荐空闲时段</span>
              <div className="sched-free-slots">
                {createFreeSlots.map((slot) => (
                  <button
                    key={slot.label}
                    type="button"
                    className="sched-free-chip"
                    onClick={() => {
                      setCreateStartTime(slot.startTime);
                      setCreateEndTime(slot.endTime);
                    }}
                  >
                    {slot.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <label className="sched-edit-field">
            <span>自定义标题（可选）</span>
            <input
              type="text"
              className="loop-input"
              value={createTitle}
              placeholder="留空则显示任务标题"
              onChange={(event) => setCreateTitle(event.target.value)}
            />
          </label>

          <label className="sched-edit-field">
            <span>备注（可选）</span>
            <textarea
              className="loop-textarea"
              rows={2}
              value={createNote}
              onChange={(event) => setCreateNote(event.target.value)}
            />
          </label>

          <label className="sched-edit-check">
            <input
              type="checkbox"
              checked={createLocked}
              onChange={(event) => setCreateLocked(event.target.checked)}
            />
            锁定该时间块（自动排期时不被覆盖）
          </label>

          {createConflicts.length > 0 ? (
            <div className="sched-edit-conflicts" role="status">
              <b>检测到 {createConflicts.length} 条时间重叠：</b>
              <ul>
                {createConflicts.map((conflict) => (
                  <li key={conflict.id}>
                    {conflict.title}（{formatClock(conflict.startAt)} – {formatClock(conflict.endAt)}）
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="sched-edit-actions">
            <span />
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-ghost sm"
                disabled={busy !== null}
                onClick={() => setCreateOpen(false)}
              >
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary sm"
                disabled={busy !== null || taskOptions.length === 0}
                onClick={() => void submitCreateAllocation()}
              >
                {busy === 'create' ? '安排中…' : '确认安排'}
              </button>
            </div>
          </div>
        </div>
      </Dialog>

      {/* 编辑日程分配 */}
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
              {editFreeSlots.length > 0 ? (
                <div className="sched-free-slots">
                  <span>改到空闲：</span>
                  {editFreeSlots.map((slot) => (
                    <button
                      key={slot.label}
                      type="button"
                      className="sched-free-chip"
                      onClick={() => {
                        setEditStartTime(slot.startTime);
                        setEditEndTime(slot.endTime);
                      }}
                    >
                      {slot.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="sched-edit-actions">
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-ghost sm"
                disabled={busy !== null}
                onClick={() => void removeAllocation()}
              >
                <Trash2 size={13} aria-hidden="true" />
                {busy === 'delete' ? '移除中…' : '移回待排期'}
              </button>
              <button
                type="button"
                className="btn btn-ghost sm"
                disabled={busy !== null}
                onClick={() => {
                  setEditingAllocation(null);
                  navigateHub('execute');
                }}
              >
                <ExternalLink size={13} aria-hidden="true" />
                查看原任务
              </button>
            </div>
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
