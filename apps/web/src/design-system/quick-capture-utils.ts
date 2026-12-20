export interface TodayAllocationLike {
  id: string;
  taskId: string;
  title: string | null;
  startAt: string;
  endAt: string;
}

export interface SlotRange {
  startMinutes: number;
  endMinutes: number;
  label: string;
  startTime: string;
}

export type RepeatMode = 'none' | 'daily' | 'weekday' | 'weekly' | 'monthly' | 'custom';

export const PRESET_TAGS = ['加急', '开源', '科普', '阅读', '杂事'] as const;

export const TASK_CATEGORY_OPTIONS = [
  { value: '09_其他', label: '其他 / 临时事务' },
  { value: '05_开发计划', label: '开发计划' },
  { value: '02_阅读计划', label: '阅读计划' },
  { value: '03_视频制作', label: '视频制作' },
  { value: '06_个人成长', label: '个人成长' },
  { value: '07_金融学习', label: '金融学习' },
  { value: '08_财富记录', label: '财富记录' },
] as const;

export const REPEAT_OPTIONS: Array<{ value: RepeatMode; label: string; description?: string }> = [
  { value: 'none', label: '不重复', description: '一次性临时任务' },
  { value: 'daily', label: '每天', description: '每日固定时刻' },
  { value: 'weekday', label: '工作日', description: '周一至周五' },
  { value: 'weekly', label: '每周', description: '可多选周几' },
  { value: 'monthly', label: '每月', description: '每月同日触发' },
  { value: 'custom', label: '自定义 Cron', description: '手动编辑 5 段表达式' },
];

export const DOW_OPTIONS = [
  { value: 1, label: '一' },
  { value: 2, label: '二' },
  { value: 3, label: '三' },
  { value: 4, label: '四' },
  { value: 5, label: '五' },
  { value: 6, label: '六' },
  { value: 0, label: '日' },
] as const;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function minutesToClock(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

export function clockToMinutes(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return hour * 60 + minute;
}

export function normalizeTagInput(raw: string): string {
  return raw.replace(/^#+/, '').trim().slice(0, 16);
}

export function extractBusyHours(
  allocations: TodayAllocationLike[],
  dayDate: Date = new Date()
): Set<number> {
  const busy = new Set<number>();
  const dayStart = new Date(dayDate.getFullYear(), dayDate.getMonth(), dayDate.getDate()).getTime();
  const dayEnd = dayStart + 24 * 60 * 60 * 1000;

  for (const item of allocations) {
    const startMs = Date.parse(item.startAt);
    const endMs = Date.parse(item.endAt);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;
    const clippedStart = Math.max(startMs, dayStart);
    const clippedEnd = Math.min(endMs, dayEnd);
    if (clippedEnd <= clippedStart) continue;

    const startMin = Math.floor((clippedStart - dayStart) / 60_000);
    const endMin = Math.ceil((clippedEnd - dayStart) / 60_000);
    const startHour = Math.floor(startMin / 60);
    const endHour = Math.floor(Math.max(startMin, endMin - 1) / 60);
    for (let h = startHour; h <= endHour && h <= 23; h += 1) {
      if (h >= 0) busy.add(h);
    }
  }
  return busy;
}

export function buildLocalDaySlotIso(
  startTime: string,
  durationMinutes: number,
  dayDate: Date = new Date()
): { startIso: string; endIso: string; startMinutes: number; endMinutes: number } | null {
  const startMinutes = clockToMinutes(startTime);
  if (startMinutes === null) return null;
  const safeDuration = Math.max(5, Math.round(durationMinutes));
  const endMinutes = startMinutes + safeDuration;
  const base = new Date(dayDate.getFullYear(), dayDate.getMonth(), dayDate.getDate());
  const start = new Date(base.getTime() + startMinutes * 60_000);
  const end = new Date(base.getTime() + endMinutes * 60_000);
  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    startMinutes,
    endMinutes,
  };
}

export function findSlotConflicts(
  startIso: string,
  endIso: string,
  allocations: TodayAllocationLike[]
): TodayAllocationLike[] {
  const startMs = Date.parse(startIso);
  const endMs = Date.parse(endIso);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return [];
  return allocations.filter((item) => {
    const s = Date.parse(item.startAt);
    const e = Date.parse(item.endAt);
    return Number.isFinite(s) && Number.isFinite(e) && s < endMs && startMs < e;
  });
}

export function suggestFreeSlots(
  durationMinutes: number,
  allocations: TodayAllocationLike[],
  options?: {
    dayDate?: Date;
    preferredStartMinutes?: number;
    dayStartMinutes?: number;
    dayEndMinutes?: number;
    maxSuggestions?: number;
  }
): SlotRange[] {
  const dayDate = options?.dayDate ?? new Date();
  const dayStartMin = options?.dayStartMinutes ?? 8 * 60;
  const dayEndMin = options?.dayEndMinutes ?? 22 * 60 + 30;
  const maxSuggestions = options?.maxSuggestions ?? 3;
  const duration = Math.max(5, Math.round(durationMinutes));
  const baseMs = new Date(dayDate.getFullYear(), dayDate.getMonth(), dayDate.getDate()).getTime();

  const occupied = allocations
    .map((item) => {
      const s = Date.parse(item.startAt);
      const e = Date.parse(item.endAt);
      if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return null;
      return {
        start: Math.floor((s - baseMs) / 60_000),
        end: Math.ceil((e - baseMs) / 60_000),
      };
    })
    .filter((entry): entry is { start: number; end: number } => entry !== null);

  const startSearch = Math.max(
    dayStartMin,
    options?.preferredStartMinutes !== undefined
      ? Math.floor(options.preferredStartMinutes / 30) * 30
      : dayStartMin
  );

  const results: SlotRange[] = [];
  const tryRange = (candidateStart: number) => {
    const candidateEnd = candidateStart + duration;
    if (candidateEnd > dayEndMin) return;
    if (results.some((r) => Math.abs(r.startMinutes - candidateStart) < 30)) return;
    const overlaps = occupied.some((occ) => occ.start < candidateEnd && candidateStart < occ.end);
    if (!overlaps) {
      const startTime = minutesToClock(candidateStart);
      results.push({
        startMinutes: candidateStart,
        endMinutes: candidateEnd,
        startTime,
        label: `${startTime}–${minutesToClock(candidateEnd)}`,
      });
    }
  };

  for (let m = startSearch; m + duration <= dayEndMin && results.length < maxSuggestions; m += 30) {
    tryRange(m);
  }
  for (let m = dayStartMin; m < startSearch && m + duration <= dayEndMin && results.length < maxSuggestions; m += 30) {
    tryRange(m);
  }
  return results;
}

export function buildCronExpression(
  mode: RepeatMode,
  options: { time?: string; daysOfWeek?: number[]; dayOfMonth?: number }
): string {
  const parsed = clockToMinutes(options.time ?? '09:00');
  const hour = parsed !== null ? Math.floor(parsed / 60) : 9;
  const minute = parsed !== null ? parsed % 60 : 0;
  if (mode === 'daily') return `${minute} ${hour} * * *`;
  if (mode === 'weekday') return `${minute} ${hour} * * 1-5`;
  if (mode === 'weekly') {
    const days = [...new Set(options.daysOfWeek ?? [1])].sort((a, b) => a - b);
    return `${minute} ${hour} * * ${days.length > 0 ? days.join(',') : '1'}`;
  }
  if (mode === 'monthly') {
    const dom = Math.max(1, Math.min(28, options.dayOfMonth ?? new Date().getDate()));
    return `${minute} ${hour} ${dom} * *`;
  }
  return '';
}

const DOW_LABELS: Record<string, string> = {
  '0': '周日',
  '1': '周一',
  '2': '周二',
  '3': '周三',
  '4': '周四',
  '5': '周五',
  '6': '周六',
  '7': '周日',
};

export function describeCronExpression(expr: string): { valid: boolean; text: string } {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) {
    return { valid: false, text: '需要 5 段表达式（分 时 日 月 周）' };
  }
  const [minStr, hourStr, domStr, monStr, dowStr] = parts;
  const tokenOk = /^[0-9*,/-]+$/;
  if (!parts.every((part) => tokenOk.test(part))) {
    return { valid: false, text: '包含非法 Cron 字符' };
  }

  const isSimpleNum = (s: string, min: number, max: number) =>
    /^\d+$/.test(s) && Number(s) >= min && Number(s) <= max;

  if (!isSimpleNum(minStr, 0, 59) && minStr !== '*' && !minStr.includes('/')) {
    return { valid: false, text: '分钟字段取值应为 0–59' };
  }
  if (!isSimpleNum(hourStr, 0, 23) && hourStr !== '*' && !hourStr.includes('/')) {
    return { valid: false, text: '小时字段取值应为 0–23' };
  }

  const timePart =
    isSimpleNum(hourStr, 0, 23) && isSimpleNum(minStr, 0, 59)
      ? `${pad2(Number(hourStr))}:${pad2(Number(minStr))}`
      : `${hourStr}时 ${minStr}分`;

  if (domStr === '*' && monStr === '*' && dowStr === '*') {
    return { valid: true, text: `每天 ${timePart} 触发` };
  }
  if (domStr === '*' && monStr === '*' && dowStr === '1-5') {
    return { valid: true, text: `每个工作日 ${timePart} 触发` };
  }
  if (domStr === '*' && monStr === '*' && /^[0-7](,[0-7])*$/.test(dowStr)) {
    const names = dowStr
      .split(',')
      .map((d) => DOW_LABELS[d] ?? d)
      .join('、');
    return { valid: true, text: `每${names} ${timePart} 触发` };
  }
  if (isSimpleNum(domStr, 1, 31) && monStr === '*' && dowStr === '*') {
    return { valid: true, text: `每月 ${domStr} 日 ${timePart} 触发` };
  }
  return { valid: true, text: `自定义规则：${expr.trim()}` };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
