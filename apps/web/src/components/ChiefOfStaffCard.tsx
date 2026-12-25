import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Compass, Pin, Radar, Sparkles, Target } from 'lucide-react';
import { api } from '../api/client';
import { errorMessage } from '../lib/format';
import { useUiStore } from '../stores/ui-store';
import './chief-of-staff.css';

const RULE_LABELS: Record<string, string> = {
  GOAL_STAGNANT: '目标停滞',
  PRIORITY_DRIFT: '优先级跑偏',
  DEADLINE_AT_RISK: '逾期/临期',
  CHRONIC_RESCHEDULE: '频繁改期',
  DEPENDENCY_BLOCKED: '依赖阻塞',
  SCHEDULE_CONFLICT: '日程冲突',
  DUE_SOON_UNSCHEDULED: '临期未排期',
  APPROVAL_STALE: '审批挂起',
};

export function ChiefOfStaffCard() {
  const queryClient = useQueryClient();
  const navigateHub = useUiStore((state) => state.navigateHub);
  const pushToast = useUiStore((state) => state.pushToast);
  const [pinBusy, setPinBusy] = useState(false);
  const [sweepBusy, setSweepBusy] = useState(false);

  const briefQuery = useQuery({
    queryKey: ['user-live-brief'],
    queryFn: api.getUserLiveBrief,
    refetchInterval: 60_000,
  });

  const brief = briefQuery.data;

  const refreshAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['user-live-brief'] }),
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
      queryClient.invalidateQueries({ queryKey: ['goals'] }),
      queryClient.invalidateQueries({ queryKey: ['proposals'] }),
      queryClient.invalidateQueries({ queryKey: ['calendar'] }),
      queryClient.invalidateQueries({ queryKey: ['plans'] }),
    ]);
  };

  const handlePinTop3 = async () => {
    if (pinBusy) return;
    setPinBusy(true);
    try {
      const result = await api.generateDailyPlan({
        pinTopTasks: true,
        autoProposeSchedule: true,
      });
      await refreshAll();
      pushToast({
        title: '今日 Top-3 参谋规划已生成',
        body: result.message,
        tone: 'ok',
      });
    } catch (err) {
      pushToast({
        title: '生成 Top-3 规划失败',
        body: errorMessage(err),
        tone: 'err',
      });
    } finally {
      setPinBusy(false);
    }
  };

  const handleSweep = async () => {
    if (sweepBusy) return;
    setSweepBusy(true);
    try {
      const result = await api.runSentinelSweep({
        generateProposals: true,
        notifyMobile: false,
        force: true,
      });
      await refreshAll();
      pushToast({
        title: `主动巡检完成（${result.totalActiveAlerts} 项预警）`,
        body:
          (result.createdProposalsCount ?? 0) > 0
            ? `已克制生成 ${result.createdProposalsCount} 条待决策纠偏提案。`
            : '当前已无新增纠偏提案。',
        tone: result.totalActiveAlerts > 0 ? 'warn' : 'ok',
      });
    } catch (err) {
      pushToast({
        title: '主动巡检失败',
        body: errorMessage(err),
        tone: 'err',
      });
    } finally {
      setSweepBusy(false);
    }
  };

  const budgetPct = brief
    ? Math.min(100, Math.round((brief.todayPlannedMinutes / Math.max(brief.dailyFocusMinutes, 1)) * 100))
    : 0;
  const overBudget = brief ? brief.todayPlannedMinutes > brief.dailyFocusMinutes : false;

  const driftingGoals = brief?.goalHealth.filter((g) => g.health === 'stagnant' || g.health === 'drifting') ?? [];
  const topAlerts = brief?.activeAlerts.slice(0, 3) ?? [];

  return (
    <section className="cos-card" aria-labelledby="cos-card-title">
      <header className="cos-card__head">
        <div className="cos-card__title-wrap">
          <div className="cos-card__eyebrow">
            <Sparkles size={12} aria-hidden="true" />
            <span>AI 参谋长 · 个人全貌画像已实时同步至副驾驶与外部 CLI</span>
          </div>
          <h2 id="cos-card-title" className="cos-card__title">
            今日 Top-3 重点与目标纠偏
          </h2>
          {brief ? (
            <div className="cos-card__meta-row">
              <span className="loop-pill loop-pill--info">
                已懂你 {brief.persona.totalConfirmedMemories} 条记忆
              </span>
              <span className="cos-budget">
                <span>
                  今日已排 {brief.todayPlannedMinutes} / {brief.dailyFocusMinutes} 分钟
                </span>
                <span className="cos-budget__bar" aria-hidden="true">
                  <span
                    className={`cos-budget__fill ${overBudget ? 'is-over' : ''}`}
                    style={{ width: `${budgetPct}%` }}
                  />
                </span>
              </span>
              {driftingGoals.length > 0 ? (
                <span className="loop-pill loop-pill--warn">
                  {driftingGoals.length} 个目标需关注
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="cos-card__actions">
          <button
            type="button"
            className="loop-btn loop-btn--ghost loop-btn--sm"
            onClick={() => void handleSweep()}
            disabled={sweepBusy}
          >
            <Radar size={13} aria-hidden="true" />
            {sweepBusy ? '巡检中…' : '主动巡检'}
          </button>
          <button
            type="button"
            className="loop-btn loop-btn--primary loop-btn--sm"
            onClick={() => void handlePinTop3()}
            disabled={pinBusy || (brief?.topFocus.length ?? 0) === 0}
          >
            <Pin size={13} aria-hidden="true" />
            {pinBusy ? '规划中…' : '一键置顶并排期 Top-3'}
          </button>
        </div>
      </header>

      {briefQuery.isPending ? (
        <p className="cos-empty">正在读取你的偏好记忆、目标健康度与今日焦点…</p>
      ) : briefQuery.isError ? (
        <p className="cos-empty" role="alert">
          读取参谋长画像失败：{errorMessage(briefQuery.error)}
        </p>
      ) : !brief || brief.topFocus.length === 0 ? (
        <p className="cos-empty">
          目前还没有待推进的行动任务；先在下方记下闪念或去「02 目标规划」拆解一个目标。
        </p>
      ) : (
        <div className="cos-top-grid">
          {brief.topFocus.map((item, idx) => (
            <button
              key={item.taskId}
              type="button"
              className={`cos-focus-item ${item.pinnedToday ? 'is-pinned' : ''}`}
              onClick={() => navigateHub('execute')}
            >
              <div className="cos-focus-item__top">
                <span className="cos-focus-item__rank">
                  <Target size={12} aria-hidden="true" />
                  重点 #{idx + 1} · {item.displayCode}
                </span>
                {item.pinnedToday ? (
                  <span className="loop-pill loop-pill--ok">已置顶</span>
                ) : (
                  <span className="loop-pill loop-pill--info">P{item.priority}</span>
                )}
              </div>
              <span className="cos-focus-item__title">{item.title}</span>
              <div className="cos-focus-item__reasons">
                {item.goalTitle ? (
                  <span className="loop-tag loop-tag--hue">{item.goalTitle}</span>
                ) : null}
                {item.reasons.slice(0, 2).map((reason) => (
                  <span key={reason} className="loop-tag">
                    {reason}
                  </span>
                ))}
              </div>
            </button>
          ))}
        </div>
      )}

      {topAlerts.length > 0 ? (
        <div className="cos-alert-strip" role="status">
          {topAlerts.map((alert) => (
            <div key={alert.id} className="cos-alert-row">
              <AlertTriangle size={12} aria-hidden="true" />
              <span className="loop-pill loop-pill--warn">
                {RULE_LABELS[alert.rule] ?? alert.rule}
              </span>
              <strong>{alert.title}</strong>
              <span>{alert.suggestedAction}</span>
            </div>
          ))}
        </div>
      ) : null}

      {brief && brief.deferralCandidates.length > 0 ? (
        <div className="cos-defer-row">
          <Compass size={12} aria-hidden="true" />
          <span>建议先让位 / 暂缓：</span>
          {brief.deferralCandidates.slice(0, 3).map((d) => (
            <span key={d.taskId} className="loop-tag">
              {d.displayCode} {d.title}
            </span>
          ))}
        </div>
      ) : null}
    </section>
  );
}
