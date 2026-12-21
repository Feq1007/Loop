import { useMemo, useState, type CSSProperties } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, RefreshCw, Sparkles } from 'lucide-react';
import { api } from '../api/client';
import { MarkdownView, SegmentedControl } from '../design-system';
import {
  errorMessage,
  formatDateLabel,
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
    let cursor = Date.parse(entry.startedAt);
    const end = cursor + entry.durSecs * 1000;
    while (cursor < end) {
      const date = new Date(cursor);
      const key = toDateOnly(date);
      const next = Math.min(end, date.setHours(24, 0, 0, 0));
      minutesByDay.set(key, (minutesByDay.get(key) ?? 0) + (next - cursor) / 60000);
      cursor = next;
    }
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
    const label = weekIndex === 0 || weekStart.getDate() <= 7 ? `${weekStart.getMonth() + 1}月` : '';
    weeks.push({ label, days });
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
    return <p className="hub-inline-note">当前周期内还没有目标。</p>;
  }
  return (
    <ul className="goal-bars">
      {metrics.goalProgress.map((goal, index) => (
        <li key={goal.id}>
          <div className="gb-top">
            <b>{goal.title}</b>
            <span>
              实际 {goal.progressPct}% / 应达 {goal.expectedProgressPct}%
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
            <i
              className="gb-exp"
              style={{ '--w': `${Math.max(0, Math.min(100, goal.expectedProgressPct))}%` } as CSSProperties}
              data-tip={`应达进度 ${goal.expectedProgressPct}%`}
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
  const navigateHub = useUiStore((state) => state.navigateHub);
  const [period, setPeriod] = useState<ReviewPeriod>('w');
  const [generated, setGenerated] = useState<Awaited<ReturnType<typeof api.generateReview>> | null>(null);
  const [adoptedIds, setAdoptedIds] = useState<Record<string, boolean>>({});
  const [confirmedMemoryIds, setConfirmedMemoryIds] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const range = useMemo(() => reviewRange(period), [period]);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const startDate = toDateOnly(range.start);
  const endDate = toDateOnly(range.end);

  const metricsQuery = useQuery({
    queryKey: ['review-metrics', startDate, endDate, timeZone],
    queryFn: () => api.getReviewMetrics({ startDate, endDate, timeZone }),
  });
  const entriesQuery = useQuery({
    queryKey: ['time-entries', 'review'],
    queryFn: () => api.listTimeEntries(500),
  });

  const metrics = metricsQuery.data ?? null;
  const heatmap = useMemo(() => buildHeatmap(entriesQuery.data ?? []), [entriesQuery.data]);
  const periodLabel = period === 'w' ? '周复盘' : period === 'm' ? '月复盘' : '季复盘';

  const maxSeriesHours = useMemo(() => {
    const pts = metrics?.planVsActualSeries ?? [];
    return Math.max(1, ...pts.flatMap((p) => [p.plannedHours, p.actualHours]));
  }, [metrics?.planVsActualSeries]);

  const generate = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.generateReview({ startDate, endDate, timeZone });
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
    if (!proposed || busy || confirmedMemoryIds[proposed.id]) return;
    setBusy(true);
    setError(null);
    try {
      await api.confirmMemory(proposed.id, { action: 'confirm' });
      setConfirmedMemoryIds((prev) => ({ ...prev, [proposed.id]: true }));
      await queryClient.invalidateQueries({ queryKey: ['memories'] });
      pushToast({ title: '复盘记忆已确认', body: proposed.content.slice(0, 60), tone: 'ok' });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const adoptSuggestion = async (suggestion: ReviewMetrics['suggestions'][number]) => {
    if (busy || adoptedIds[suggestion.id]) return;
    setError(null);
    if (suggestion.actionType === 'open_schedule') {
      setAdoptedIds((prev) => ({ ...prev, [suggestion.id]: true }));
      navigateHub('schedule');
      return;
    }
    if (suggestion.actionType === 'open_goals') {
      setAdoptedIds((prev) => ({ ...prev, [suggestion.id]: true }));
      navigateHub('goals');
      return;
    }
    if (suggestion.actionType === 'open_execute') {
      setAdoptedIds((prev) => ({ ...prev, [suggestion.id]: true }));
      navigateHub('execute');
      return;
    }
    setBusy(true);
    try {
      await api.proposeMemoryCandidate({
        scope: 'global',
        type: 'procedural',
        content: suggestion.memoryContent || suggestion.title,
        sourceType: 'action_review',
        confidence: 0.85,
      });
      setAdoptedIds((prev) => ({ ...prev, [suggestion.id]: true }));
      await queryClient.invalidateQueries({ queryKey: ['memories'] });
      pushToast({ title: '已采纳并写入待确认记忆', body: suggestion.title, tone: 'ok' });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const metricsUnavailable = metricsQuery.isError;
  const topHotspot = metrics?.rescheduleHotspots[0] ?? null;
  const rankedCategories = metrics
    ? [...metrics.byCategory].filter((c) => c.total > 0).sort((a, b) => a.completionRatePct - b.completionRatePct)
    : [];
  const weakestCategory = rankedCategories[0] ?? null;
  const proposedMem = generated?.proposedMemory?.memory ?? null;
  const proposedConfirmed = proposedMem ? Boolean(confirmedMemoryIds[proposedMem.id]) : false;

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
          <SegmentedControl
            ariaLabel="复盘周期"
            value={period}
            onChange={(value) => {
              setPeriod(value);
              setGenerated(null);
            }}
            options={
              [
                ['w', '本周'],
                ['m', '本月'],
                ['q', '本季'],
              ] as Array<[ReviewPeriod, string]>
            }
          />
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
                    <span key={`m-${index}`}>{week.label}</span>
                  ))}
                </div>
                <div className="hm-grid">
                  {heatmap.weeks.flatMap((week, weekIndex) =>
                    week.days.map((day, dayIndex) => (
                      <i
                        key={day.key}
                        className={`hm-cell hm-lv${day.level}`}
                        style={{ '--hi': weekIndex * 7 + dayIndex } as CSSProperties}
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
              <div className="chart">
                {metrics.planVsActualSeries.map((pt, idx) => {
                  const planPct = pt.plannedHours > 0 ? Math.max(4, Math.round((pt.plannedHours / maxSeriesHours) * 100)) : 0;
                  const realPct = pt.actualHours > 0 ? Math.max(4, Math.round((pt.actualHours / maxSeriesHours) * 100)) : 0;
                  return (
                    <div key={pt.label} className="ch-group">
                      <div className="ch-bars">
                        <div
                          className="ch-bar plan"
                          style={{ '--h': `${planPct}%`, '--bi': idx } as CSSProperties}
                          data-tip={`${pt.label} · 计划 ${pt.plannedHours}h`}
                        />
                        <div
                          className="ch-bar real"
                          style={{ '--h': `${realPct}%`, '--bi': idx } as CSSProperties}
                          data-tip={`${pt.label} · 实际 ${pt.actualHours}h`}
                        />
                      </div>
                      <span className="ch-lbl">{pt.label}</span>
                    </div>
                  );
                })}
              </div>
              <p className="review-chart-meta">
                已完成任务预计 {hours(metrics.timeVariance.totalEstimatedMinutes)} · 日历计划{' '}
                {hours(metrics.timeVariance.totalPlannedMinutes)} · 已记录 {hours(metrics.timeVariance.totalActualMinutes)}
                {metrics.timeVariance.missingTimeCount > 0 && ` · ${metrics.timeVariance.missingTimeCount} 项完成任务未计时`}
              </p>
            </>
          ) : (
            <p className="muted">{metricsQuery.isPending ? '正在读取复盘指标…' : '暂无指标数据'}</p>
          )}
        </div>

        <div className="block">
          <div className="block-head">
            <h3>目标进展</h3>
            <small className="muted">实际 / 应达进度</small>
          </div>
          {metrics ? <GoalBars metrics={metrics} /> : null}
        </div>
      </div>

      {metrics ? (
        <>
          <div className="section-title">
            <h3>偏差分析</h3>
            <small>基于本周期真实任务、排期与专注记录</small>
          </div>
          <div className="devs">
            {topHotspot ? (
              <article className="dev warn">
                <div className="dev-top">
                  <span className="dev-num">×{topHotspot.rescheduleCount}</span>
                  <span className="tag">反复改期</span>
                </div>
                <p>高频重排任务：{topHotspot.title}</p>
                <small>建议拆分为 30 分钟最小启动动作</small>
              </article>
            ) : (
              <article className="dev good">
                <div className="dev-top">
                  <span className="dev-num">0 次</span>
                  <span className="tag">排期稳定</span>
                </div>
                <p>本周期没有被反复重排的任务，执行节奏稳健。</p>
                <small>保持固定专注时段</small>
              </article>
            )}

            {weakestCategory ? (
              <article className={`dev ${weakestCategory.completionRatePct >= 70 ? 'good' : 'bad'}`}>
                <div className="dev-top">
                  <span className="dev-num">{weakestCategory.completionRatePct}%</span>
                  <span className="tag">{weakestCategory.label}</span>
                </div>
                <p>
                  该领域共 {weakestCategory.total} 项任务，已完成 {weakestCategory.completed} 项，进行中 {weakestCategory.doing} 项。
                </p>
                <small>完成率最低的活跃领域</small>
              </article>
            ) : (
              <article className="dev good">
                <div className="dev-top">
                  <span className="dev-num">{metrics.summary.completedCount}</span>
                  <span className="tag">任务完成</span>
                </div>
                <p>本周期暂无分类积压任务，可以开启新的探索课题。</p>
                <small>当前共追踪 {metrics.summary.totalTasks} 项</small>
              </article>
            )}

            <article className={`dev ${(metrics.timeVariance.varianceMinutes ?? 0) > 30 ? 'bad' : 'good'}`}>
              <div className="dev-top">
                <span className="dev-num">
                  {metrics.timeVariance.varianceMinutes === null ? '—' :
                    `${metrics.timeVariance.varianceMinutes > 0 ? '+' : ''}${metrics.timeVariance.varianceMinutes} 分钟`}
                </span>
                <span className="tag">时间偏差</span>
              </div>
              <p>
                计划投入 {hours(metrics.timeVariance.totalPlannedMinutes)}，已记录{' '}
                {hours(metrics.timeVariance.totalActualMinutes)}。
              </p>
              <small>
                {metrics.timeVariance.varianceMinutes === null ? '计划或计时记录不完整，暂不评估偏差' :
                  metrics.timeVariance.varianceMinutes > 30 ? '建议后续排期预留缓冲' : '按本周期计划与计时记录计算'}
              </small>
            </article>
          </div>

          <div className="section-title">
            <h3>调整建议</h3>
            <small>采纳后会沉淀为待确认记忆或直达对应工作台</small>
          </div>
          <div className="suggests">
            {metrics.suggestions.map((sug, idx) => {
              const adopted = Boolean(adoptedIds[sug.id]);
              return (
                <div key={sug.id} className={`sug ${adopted ? 'is-adopted' : ''}`}>
                  <span className="sug-idx">{adopted ? <Check size={14} aria-hidden="true" /> : pad(idx + 1)}</span>
                  <div>
                    <b>{sug.title}</b>
                    <small>{sug.scope}</small>
                  </div>
                  <button
                    type="button"
                    className={`btn ${adopted ? 'btn-ghost' : 'btn-primary'} sm`}
                    disabled={busy || adopted}
                    onClick={() => void adoptSuggestion(sug)}
                  >
                    {adopted ? '已采纳 ✓' : sug.actionType === 'propose_memory' ? '采纳' : '前往处理'}
                  </button>
                </div>
              );
            })}
          </div>

          {metrics.recentClosureHighlights.length > 0 ? (
            <>
              <div className="section-title">
                <h3>最近闭环</h3>
                <small>已完成并记录证据的行动</small>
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
        <h3>复盘纪要</h3>
        <small>基于本周期事实生成总结并提炼记忆候选</small>
      </div>
      <div className="block" style={{ padding: 'var(--s-4)', display: 'grid', gap: 'var(--s-3)' }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" className="btn btn-primary sm" onClick={() => void generate()} disabled={busy}>
            <Sparkles size={13} aria-hidden="true" />
            {busy ? '生成中…' : '生成本周期复盘'}
          </button>
          <span className="hub-inline-note">基于本周期任务、排期与专注记录汇总。</span>
        </div>
        {generated ? (
          <div className="review-generated">
            <div className="review-narrative">
              <MarkdownView content={generated.narrative} compact />
            </div>
            {proposedMem ? (
              <div className="review-memory-candidate">
                <div className="review-memory-candidate__head">
                  <b>记忆候选</b>
                  <span className={`pill ${proposedConfirmed ? 'ok' : 'warn'}`}>
                    {proposedConfirmed ? '已确认' : '待确认'}
                  </span>
                </div>
                <p>{proposedMem.content}</p>
                <small>
                  {generated.proposedMemory.deduplicated
                    ? '已存在相同候选（去重）'
                    : `置信度 ${Math.round(proposedMem.confidence * 100)}%`}
                </small>
                <button
                  type="button"
                  className={`btn ${proposedConfirmed ? 'btn-ghost' : 'btn-primary'} sm`}
                  onClick={() => void confirmProposedMemory()}
                  disabled={busy || proposedConfirmed}
                >
                  <Check size={13} aria-hidden="true" /> {proposedConfirmed ? '已确认 ✓' : '确认这条记忆'}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
