import { useMemo, useState, type CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Clock, RotateCcw } from 'lucide-react';
import { api } from '../api/client';
import { Dialog } from '../design-system';
import {
  endOfLocalWeek,
  formatClock,
  formatDateLabel,
  formatDuration,
  isSameLocalDay,
  isWithinLocalRange,
  localDayKey,
  startOfLocalWeek,
} from '../lib/format';
import './time-records.css';

interface TimeRecordsDialogProps {
  open: boolean;
  onClose: () => void;
}

type Range = 'today' | 'week' | 'all';

const RANGE_LABELS: Record<Range, string> = {
  today: '今天',
  week: '本周',
  all: '全部',
};

const SOURCE_LABELS: Record<string, string> = {
  timer: '专注计时',
  manual: '手动记录',
  import: '导入',
};

function groupByDay(entries: Awaited<ReturnType<typeof api.listTimeEntries>>) {
  const groups = new Map<string, typeof entries>();
  for (const entry of entries) {
    const key = localDayKey(entry.startedAt) || 'unknown';
    const list = groups.get(key);
    if (list) list.push(entry);
    else groups.set(key, [entry]);
  }
  return Array.from(groups.entries()).sort(([a], [b]) => (a < b ? 1 : -1));
}

export function TimeRecordsDialog({ open, onClose }: TimeRecordsDialogProps) {
  const [range, setRange] = useState<Range>('today');
  const { data: entries = [], isPending, isError, refetch } = useQuery({
    queryKey: ['time-entries', 'all'],
    queryFn: () => api.listTimeEntries(500),
    enabled: open,
    staleTime: 15_000,
  });

  const today = useMemo(() => entries.filter((entry) => isSameLocalDay(entry.startedAt)), [entries]);
  const weekStart = useMemo(() => startOfLocalWeek(), []);
  const weekEnd = useMemo(() => endOfLocalWeek(), []);
  const weekly = useMemo(
    () => entries.filter((entry) => isWithinLocalRange(entry.startedAt, weekStart, weekEnd)),
    [entries, weekEnd, weekStart]
  );

  const filtered = range === 'today' ? today : range === 'week' ? weekly : entries;
  const groups = useMemo(() => groupByDay(filtered), [filtered]);
  const todayTotal = today.reduce((sum, entry) => sum + entry.durSecs, 0);
  const weekTotal = weekly.reduce((sum, entry) => sum + entry.durSecs, 0);
  const allTotal = entries.reduce((sum, entry) => sum + entry.durSecs, 0);

  const composition = useMemo(() => {
    const parts = new Map<string, { key: string; title: string; hue: string; seconds: number }>();
    for (const entry of today) {
      const key = entry.taskId ?? entry.title;
      const current = parts.get(key);
      if (current) current.seconds += entry.durSecs;
      else parts.set(key, { key, title: entry.title, hue: entry.hue, seconds: entry.durSecs });
    }
    return Array.from(parts.values()).sort((a, b) => b.seconds - a.seconds);
  }, [today]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="任务执行时间记录"
      description="来自本地 Core 的真实时间事实。按天回看专注记录与每日时长构成。"
      size="lg"
    >
      <div className="loop-tr-summary">
        <div className="loop-tr-metric">
          <small>今日</small>
          <b>{todayTotal > 0 ? formatDuration(todayTotal) : '0m'}</b>
          <span>{today.length} 条记录</span>
        </div>
        <div className="loop-tr-metric">
          <small>本周</small>
          <b>{weekTotal > 0 ? formatDuration(weekTotal) : '0m'}</b>
          <span>{weekly.length} 条记录</span>
        </div>
        <div className="loop-tr-metric">
          <small>全部</small>
          <b>{allTotal > 0 ? formatDuration(allTotal) : '0m'}</b>
          <span>{entries.length} 条记录</span>
        </div>
      </div>

      <div className="loop-tr-composition">
        <div className="loop-tr-section-head">
          <div>
            <b>今日时间构成</b>
            <small>{composition.length > 0 ? '按任务分段 · 悬停查看时长' : '今天还没有已落盘的时间记录'}</small>
          </div>
          <button
            type="button"
            className="loop-btn loop-btn--quiet loop-btn--sm"
            onClick={() => setRange('today')}
          >
            <Clock size={14} aria-hidden="true" />
            今日
          </button>
        </div>
        <div className="loop-time-strip" role="img" aria-label="今日时间构成">
          {composition.length === 0 ? (
            <span className="loop-time-strip__empty">尚无时间事实</span>
          ) : (
            composition.map((part, index) => (
              <span
                key={part.key}
                className="loop-time-strip__seg"
                style={
                  {
                    '--hue': part.hue,
                    '--i': index,
                    flexGrow: part.seconds,
                    flexBasis: 0,
                  } as CSSProperties
                }
                title={`${part.title} · ${formatDuration(part.seconds)}`}
              />
            ))
          )}
        </div>
        {composition.length > 0 ? (
          <div className="loop-tr-legend">
            {composition.map((part) => (
              <span key={part.key} className="loop-tr-legend__item" style={{ '--hue': part.hue } as CSSProperties}>
                <i aria-hidden="true" />
                <span className="loop-tr-legend__title">{part.title}</span>
                <b>{formatDuration(part.seconds)}</b>
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <div className="loop-tr-filter">
        <div className="loop-seg" role="group" aria-label="时间范围">
          {(Object.keys(RANGE_LABELS) as Range[]).map((option) => (
            <button
              key={option}
              type="button"
              className="loop-seg__btn"
              aria-pressed={range === option}
              onClick={() => setRange(option)}
            >
              {RANGE_LABELS[option]}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="loop-btn loop-btn--ghost loop-btn--sm"
          onClick={() => void refetch()}
        >
          <RotateCcw size={14} aria-hidden="true" />
          刷新
        </button>
      </div>

      {isError ? (
        <div className="loop-tr-empty">
          <b>时间记录读取失败</b>
          <span>请确认本地 Core 正在运行后重试。</span>
        </div>
      ) : isPending ? (
        <div className="loop-tr-empty">
          <b>正在读取时间记录…</b>
          <span>数据只会来自本地 SQLite。</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="loop-tr-empty">
          <b>还没有时间记录</b>
          <span>在阶段 3.2 接入专注计时后，这里会自动出现真实记录。</span>
        </div>
      ) : (
        <div className="loop-tr-list">
          {groups.map(([day, dayEntries]) => {
            const total = dayEntries.reduce((sum, entry) => sum + entry.durSecs, 0);
            return (
              <section key={day}>
                <header className="loop-tr-day-head">
                  <b>{isSameLocalDay(dayEntries[0].startedAt) ? '今天' : formatDateLabel(dayEntries[0].startedAt)}</b>
                  <span>{formatDuration(total)}</span>
                </header>
                <div className="loop-tr-day-list">
                  {dayEntries.map((entry) => (
                    <article
                      key={entry.id}
                      className="loop-tr-row"
                      style={{ '--hue': entry.hue } as CSSProperties}
                    >
                      <span className="loop-tr-row__hue" aria-hidden="true" />
                      <div className="loop-tr-row__main">
                        <b>{entry.title}</b>
                        <small>
                          {entry.goal} · {SOURCE_LABELS[entry.source] ?? entry.source} ·{' '}
                          {formatClock(entry.startedAt)} – {formatClock(entry.endedAt)}
                        </small>
                      </div>
                      <div className="loop-tr-row__time">
                        <b>{formatDuration(entry.durSecs)}</b>
                        <small>{entry.day === 0 ? '今天' : entry.day === -1 ? '昨天' : entry.day > 0 ? `${entry.day} 天后` : `${Math.abs(entry.day)} 天前`}</small>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </Dialog>
  );
}
