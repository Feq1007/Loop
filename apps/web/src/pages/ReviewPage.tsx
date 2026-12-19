import { useMemo, useState, type CSSProperties } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, RefreshCw, Sparkles } from 'lucide-react';
import { api } from '../api/client';
import {
  errorMessage,
  formatDateLabel,
  localDayKey,
  startOfLocalDay,
  startOfLocalWeek,
  endOfLocalWeek,
} from '../lib/format';
import { useUiStore } from '../stores/ui-store';
import './review-memory.css';

type ReviewMetrics = Awaited<ReturnType<typeof api.getReviewMetrics>>;
type TimeEntry = Awaited<ReturnType<typeof api.listTimeEntries>>[number];
export type ReviewPeriod = 'w' | 'm' | 'q';

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function toDateOnly(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function reviewRange(period: ReviewPeriod, now = new Date()): { start: Date; end: Date } {
  if (period === 'w') {
    // endOfLocalWeek 是下周一 00:00（排他边界）；复盘指标按包含式日期，需要回退 1ms 到周日。
    return { start: startOfLocalWeek(now), end: new Date(endOfLocalWeek(now).getTime() - 1) };
  }
  if (period === 'm') {
    return {
      start: new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0),
      end: new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999),
    };
  }
  const quarterStartMonth = Math.floor(now.getMonth() / 3) * 3;
  return {
    start: new Date(now.getFullYear(), quarterStartMonth, 1, 0, 0, 0, 0),
    end: new Date(now.getFullYear(), quarterStartMonth + 3, 0, 23, 59, 59, 999),
  };
}

export interface HeatmapDay {
  date: Date;
  key: string;
  minutes: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface HeatmapWeek {
  label: string;
  days: HeatmapDay[];
}

export interface HeatmapData {
  weeks: HeatmapWeek[];
  totalMinutes: number;
  streak: number;
}

function levelFor(minutes: number): 0 | 1 | 2 | 3 | 4 {
  if (minutes <= 0) return 0;
  if (minutes <= 30) return 1;
  if (minutes <= 60) return 2;
  if (minutes <= 120) return 3;
  return 4;
}

/** 近 16 周（以本地周一对齐），按真实 time_entries 的时长计分钟。 */
export function buildHeatmap(entries: TimeEntry[], now = new Date()): HeatmapData {
  const minutesByDay = new Map<string, number>();
  for (const entry of entries) {
    const key = localDayKey(entry.startedAt);
    if (!key) continue;
    minutesByDay.set(key, (minutesByDay.get(key) ?? 0) + entry.durSecs / 60);
  }
  const currentWeekStart = startOfLocalWeek(now);
  const firstWeekStart = new Date(currentWeekStart);
  firstWeekStart.setDate(firstWeekStart.getDate() - 15 * 7);

  const weeks: HeatmapWeek[] = [];
  let totalMinutes = 0;
  for (let weekIndex = 0; weekIndex < 16; weekIndex += 1) {
    const weekStart = new Date(firstWeekStart);
    weekStart.setDate(weekStart.getDate() + weekIndex * 7);
    const days: HeatmapDay[] = [];
    for (let dayIndex = 0; dayIndex < 7; dayIndex += 1) {
      const date = new Date(weekStart);
      date.setDate(date.getDate() + dayIndex);
      const key = toDateOnly(date);
      const minutes = Math.round(minutesByDay.get(key) ?? 0);
      totalMinutes += minutes;
      days.push({ date, key, minutes, level: levelFor(minutes) });
    }
    weeks.push({ label: `${weekStart.getMonth() + 1}月`, days });
  }

  let streak = 0;
  const cursor = startOfLocalDay(now);
  const todayKey = toDateOnly(cursor);
  const yesterday = new Date(cursor);
  yesterday.setDate(yesterday.getDate() - 1);
  let startDay = cursor;
  if ((minutesByDay.get(todayKey) ?? 0) <= 0 && (minutesByDay.get(toDateOnly(yesterday)) ?? 0) > 0) {
    startDay = yesterday;
  }
  for (let index = 0; index < 16 * 7; index += 1) {
    const key = toDateOnly(startDay);
    if ((minutesByDay.get(key) ?? 0) > 0) {
      streak += 1;
      startDay = new Date(startDay);
      startDay.setDate(startDay.getDate() - 1);
    } else {
      break;
    }
  }

  return { weeks, totalMinutes: Math.round(totalMinutes), streak };
}

function hours(minutes: number): string {
  return `${(minutes / 60).toFixed(1)}h`;
}

function GoalBars({ metrics }: { metrics: ReviewMetrics }) {
  if (metrics.goalProgress.length === 0) {
    return <p className="hub-inline-note">当前窗口内还没有目标。</p>;
  }
  return (
    <ul className="goal-bars">
      {metrics.goalProgress.map((goal, index) => (
        <li key={goal.id}>
          <div className="gb-top">
            <b>{goal.title}</b>
            <span>
              {goal.progressPct}% · {goal.linkedTaskCount} 行动
            </span>
          </div>
          <div className="gb">
            <i
              className="gb-real"
              style={
                {
                  '--w': `${Math.max(0, Math.min(100, goal.progressPct))}%`,
                  '--hue': ['var(--c-execute)', 'var(--c-research)', 'var(--c-plan)', 'var(--c-schedule)'][
                    index % 4
                  ],
                } as CSSProperties
              }
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ReviewPage() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const [period, setPeriod] = useState<ReviewPeriod>('w');
  const [generated, setGenerated] = useState<Awaited<ReturnType<typeof api.generateReview>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const range = useMemo(() => reviewRange(period), [period]);
  const startDate = toDateOnly(range.start);
  const endDate = toDateOnly(range.end);

  const metricsQuery = useQuery({
    queryKey: ['review-metrics', startDate, endDate],
    queryFn: () => api.getReviewMetrics({ startDate, endDate }),
  });
  const entriesQuery = useQuery({
    queryKey: ['time-entries', 'review'],
    queryFn: () => api.listTimeEntries(500),
  });

  const metrics = metricsQuery.data ?? null;
  const heatmap = useMemo(() => buildHeatmap(entriesQuery.data ?? []), [entriesQuery.data]);
  const periodLabel = period === 'w' ? '周复盘' : period === 'm' ? '月复盘' : '季复盘';

  const generate = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.generateReview({ startDate, endDate });
      setGenerated(result);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['memories'] }),
        queryClient.invalidateQueries({ queryKey: ['review-metrics'] }),
        queryClient.invalidateQueries({ queryKey: ['global-search'] }),
      ]);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const confirmProposedMemory = async () => {
    const proposed = generated?.proposedMemory?.memory;
    if (!proposed || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.confirmMemory(proposed.id, { action: 'confirm' });
      await queryClient.invalidateQueries({ queryKey: ['memories'] });
      pushToast({ title: '复盘记忆已确认', body: proposed.content.slice(0, 60), tone: 'ok' });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const metricsUnavailable = metricsQuery.isError;

  return (
    <section className="page hub-page" data-page="review">
      <div className="page-head">
        <div>
          <p className="eyebrow">
            {periodLabel} · {formatDateLabel(range.start)} – {formatDateLabel(range.end)}
          </p>
          <h1 className="h1">
            {period === 'w' ? '本周' : period === 'm' ? '本月' : '本季'}{' '}
            <em className="hl">{metrics ? `${metrics.summary.completionRatePct}%` : '—'}</em> 的任务完成率。
          </h1>
        </div>
        <div className="page-head-actions">
          <div className="seg" role="group" aria-label="复盘周期">
            {(
              [
                ['w', '本周'],
                ['m', '本月'],
                ['q', '本季'],
              ] as Array<[ReviewPeriod, string]>
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={period === value ? 'is-active' : ''}
                aria-pressed={period === value}
                onClick={() => {
                  setPeriod(value);
                  setGenerated(null);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-ghost sm" onClick={() => void metricsQuery.refetch()}>
            <RefreshCw size={13} aria-hidden="true" /> 刷新
          </button>
        </div>
      </div>

      {error ? (
        <p className="review-error" role="alert">
          {error}
        </p>
      ) : null}
      {metricsUnavailable ? (
        <div className="review-error-block" role="alert">
          <Sparkles size={18} aria-hidden="true" />
          <div>
            <b>复盘指标读取失败</b>
            <p>{errorMessage(metricsQuery.error)}</p>
          </div>
          <button type="button" className="btn btn-ghost sm" onClick={() => void metricsQuery.refetch()}>
            重试
          </button>
        </div>
      ) : null}

      <div className="block heatmap-block">
        <div className="block-head">
          <div>
            <h3>专注与行动热点图</h3>
            <small className="muted">
              近 16 周 · 连续打卡 {heatmap.streak} 天 · 累计专注 {hours(heatmap.totalMinutes)}
            </small>
          </div>
          <div className="hm-legend">
            <span>少</span>
            <i className="hm-lv0" />
            <i className="hm-lv1" />
            <i className="hm-lv2" />
            <i className="hm-lv3" />
            <i className="hm-lv4" />
            <span>多</span>
          </div>
        </div>
        {entriesQuery.isPending ? (
          <p className="muted">正在读取时间记录…</p>
        ) : entriesQuery.isError ? (
          <p className="review-error" role="alert">
            时间记录读取失败：{errorMessage(entriesQuery.error)}
          </p>
        ) : (
          <div className="heatmap-wrap">
            <div className="hm-layout">
              <div className="hm-days">
                <span />
                <span>一</span>
                <span />
                <span>三</span>
                <span />
                <span>五</span>
                <span />
                <span>日</span>
              </div>
              <div>
                <div className="hm-months">
                  {heatmap.weeks.map((week, index) => (
                    <span key={`${week.label}-${index}`}>{week.label}</span>
                  ))}
                </div>
                <div className="hm-grid">
                  {heatmap.weeks.flatMap((week) =>
                    week.days.map((day) => (
                      <i
                        key={day.key}
                        className={`hm-cell hm-lv${day.level}`}
                        data-tip={`${day.key} · ${Math.round(day.minutes)} 分钟`}
                      />
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="review-grid">
        <div className="block chart-block">
          <div className="block-head">
            <h3>计划 vs 实际 · 专注小时</h3>
            <div className="legend">
              <span>
                <i className="lg-plan" />
                计划
              </span>
              <span>
                <i className="lg-real" />
                实际
              </span>
            </div>
          </div>
          {metrics ? (
            <>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-end',
                  justifyContent: 'center',
                  gap: 48,
                  height: 180,
                  paddingTop: 16,
                }}
              >
                {[
                  { label: '计划', minutes: metrics.timeVariance.totalEstimatedMinutes, tone: 'var(--ink-3)' },
                  { label: '实际', minutes: metrics.timeVariance.totalActualMinutes, tone: 'var(--c-review)' },
                ].map((bar) => {
                  const max = Math.max(
                    1,
                    metrics.timeVariance.totalEstimatedMinutes,
                    metrics.timeVariance.totalActualMinutes
                  );
                  const height = Math.max(4, Math.round((bar.minutes / max) * 150));
                  return (
                    <div key={bar.label} style={{ display: 'grid', justifyItems: 'center', gap: 6 }}>
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-2)' }}>
                        {hours(bar.minutes)}
                      </span>
                      <div
                        style={{
                          width: 42,
                          height,
                          borderRadius: '8px 8px 0 0',
                          background: bar.tone,
                          opacity: 0.82,
                        }}
                      />
                      <small style={{ color: 'var(--ink-3)', fontSize: 11 }}>{bar.label}</small>
                    </div>
                  );
                })}
              </div>
              <p className="review-chart-meta">
                {metrics.timeVariance.tasksWithEstimateCount} 条有估时任务 · 偏差{' '}
                {metrics.timeVariance.varianceMinutes >= 0 ? '+' : ''}
                {metrics.timeVariance.varianceMinutes} 分钟
              </p>
            </>
          ) : (
            <p className="muted">{metricsQuery.isPending ? '正在读取复盘指标…' : '暂无指标数据'}</p>
          )}
        </div>

        <div className="block">
          <div className="block-head">
            <h3>目标进展</h3>
            <small className="muted">真实 progressPct / 关联行动</small>
          </div>
          {metrics ? <GoalBars metrics={metrics} /> : null}
        </div>
      </div>

      {metrics ? (
        <>
          <div className="section-title">
            <h3>复盘事实</h3>
            <small>来自 review/metrics 的真实聚合</small>
          </div>
          <div className="exec-stats" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
            <div className="estat">
              <small>窗口任务</small>
              <b>{metrics.summary.totalTasks}</b>
            </div>
            <div className="estat ok">
              <small>完成</small>
              <b>{metrics.summary.completedCount}</b>
            </div>
            <div className="estat">
              <small>已核验证据</small>
              <b>{metrics.summary.verifiedEvidenceCount}</b>
            </div>
            <div className="estat warn">
              <small>待确认记忆</small>
              <b>{metrics.summary.inferredMemoriesCount}</b>
            </div>
          </div>

          <div className="devs">
            {metrics.rescheduleHotspots.slice(0, 1).map((hotspot) => (
              <article key={hotspot.id} className="dev warn">
                <div className="dev-top">
                  <span className="dev-num">×{hotspot.rescheduleCount}</span>
                  <span className="tag">{hotspot.categoryDir}</span>
                </div>
                <p>被反复重排的任务：{hotspot.title}</p>
                <small>证据：{hotspot.displayCode} · {hotspot.status}</small>
              </article>
            ))}
            {[...metrics.byCategory]
              .filter((category) => category.total > 0)
              .sort((a, b) => a.completionRatePct - b.completionRatePct)
              .slice(0, 1)
              .map((category) => (
                <article key={category.categoryDir} className="dev bad">
                  <div className="dev-top">
                    <span className="dev-num">{category.completionRatePct}%</span>
                    <span className="tag">{category.label}</span>
                  </div>
                  <p>
                    本窗口共 {category.total} 条任务，完成 {category.completed}，进行中 {category.doing}。
                  </p>
                  <small>证据：review/metrics byCategory · {category.categoryDir}</small>
                </article>
              ))}
            <article className={`dev ${metrics.timeVariance.varianceMinutes > 0 ? 'bad' : 'good'}`}>
              <div className="dev-top">
                <span className="dev-num">
                  {metrics.timeVariance.varianceMinutes >= 0 ? '+' : ''}
                  {Math.round((metrics.timeVariance.varianceMinutes / 60) * 10) / 10}h
                </span>
                <span className="tag">时间偏差</span>
              </div>
              <p>
                计划 {hours(metrics.timeVariance.totalEstimatedMinutes)} · 实际{' '}
                {hours(metrics.timeVariance.totalActualMinutes)}
              </p>
              <small>证据：{metrics.timeVariance.tasksWithEstimateCount} 条有估时任务</small>
            </article>
          </div>

          {metrics.byCategory.length > 0 ? (
            <>
              <div className="section-title">
                <h3>分类完成情况</h3>
                <small>真实任务分类聚合</small>
              </div>
              <div className="suggests">
                {metrics.byCategory.map((category) => (
                  <div key={category.categoryDir} className="sug">
                    <span className="sug-idx">{category.completionRatePct}%</span>
                    <div>
                      <b>{category.label}</b>
                      <small>
                        共 {category.total} 条 · 完成 {category.completed} · 进行中 {category.doing}
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : null}

          {metrics.recentClosureHighlights.length > 0 ? (
            <>
              <div className="section-title">
                <h3>最近闭环</h3>
                <small>来自 verified 闭环任务</small>
              </div>
              <div className="suggests">
                {metrics.recentClosureHighlights.map((item) => (
                  <div key={item.id} className="sug">
                    <span className="sug-idx">
                      <Check size={14} aria-hidden="true" />
                    </span>
                    <div>
                      <b>{item.title}</b>
                      <small>{item.closureSummary}</small>
                    </div>
                    <span className="muted" style={{ fontSize: 11 }}>
                      {item.completedAt ? formatDateLabel(item.completedAt) : item.displayCode}
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : null}
        </>
      ) : null}

      <div className="section-title">
        <h3>生成复盘</h3>
        <small>服务端确定性复盘（narrative + 记忆候选），不会伪造 AI 归因</small>
      </div>
      <div className="block" style={{ padding: 'var(--s-4)', display: 'grid', gap: 'var(--s-3)' }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" className="btn btn-primary sm" onClick={() => void generate()} disabled={busy}>
            <Sparkles size={13} aria-hidden="true" />
            {busy ? '生成中…' : '生成本周期复盘'}
          </button>
          <span className="hub-inline-note">调用 POST /api/v1/review/generate，结果来自服务端。</span>
        </div>
        {generated ? (
          <div className="review-generated">
            <p className="review-narrative">{generated.narrative}</p>
            {generated.proposedMemory ? (
              <div className="review-memory-candidate">
                <div className="review-memory-candidate__head">
                  <b>记忆候选</b>
                  <span className="pill warn">{generated.proposedMemory.memory.confirmationStatus}</span>
                </div>
                <p>{generated.proposedMemory.memory.content}</p>
                <small>
                  {generated.proposedMemory.deduplicated
                    ? '已存在相同候选（去重）'
                    : `置信度 ${Math.round(generated.proposedMemory.memory.confidence * 100)}%`}
                </small>
                <button
                  type="button"
                  className="btn btn-primary sm"
                  onClick={() => void confirmProposedMemory()}
                  disabled={busy}
                >
                  <Check size={13} aria-hidden="true" /> 确认这条记忆
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
