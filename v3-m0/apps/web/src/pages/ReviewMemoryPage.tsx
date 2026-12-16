import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, Sparkles, Brain, Check, X, History } from 'lucide-react';
import { api } from '../api/client';
import { useUiStore } from '../stores/ui-store';
import { MarkdownBlock } from '../components/MarkdownBlock';

const SCOPES = [
  { key: '', label: '全部 Scope' },
  { key: 'global', label: 'global' },
  { key: 'video-studio', label: 'video-studio' },
  { key: 'dev-studio', label: 'dev-studio' },
  { key: 'reading', label: 'reading' },
  { key: 'wealth-ledger', label: 'wealth-ledger' },
];

export function ReviewMemoryPage() {
  const queryClient = useQueryClient();
  const navigateTask = useUiStore((s) => s.navigateTask);
  const pushToast = useUiStore((s) => s.pushToast);

  const [scope, setScope] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'inferred' | 'user_confirmed'>('all');
  const [aiNarrative, setAiNarrative] = useState<string | null>(null);

  const { data: metrics } = useQuery({
    queryKey: ['review-metrics'],
    queryFn: () => api.getReviewMetrics(),
  });

  const { data: memories = [] } = useQuery({
    queryKey: ['memories', scope, statusFilter],
    queryFn: () =>
      api.listMemories({
        scope: scope || undefined,
        confirmedOnly: statusFilter === 'user_confirmed',
      }),
  });

  const generateReviewMut = useMutation({
    mutationFn: () => api.generateAiReview({}),
    onSuccess: (res) => {
      setAiNarrative(res.narrative);
      void queryClient.invalidateQueries({ queryKey: ['memories'] });
      void queryClient.invalidateQueries({ queryKey: ['review-metrics'] });
      pushToast({
        title: 'AI 行动复盘已生成（基于确定性 SQL 事实）',
        body: '已附带 1 条候选程序性记忆待你确认',
        tone: 'pine',
      });
    },
    onError: (err) => pushToast({ title: '复盘分析失败', body: (err as Error).message, tone: 'terra' }),
  });

  const confirmMemMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'confirm' | 'reject' }) =>
      api.confirmMemory(id, { action }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['memories'] });
      pushToast({ title: '记忆库已更新', tone: 'pine' });
    },
  });

  const visibleMemories = memories.filter((m) =>
    statusFilter === 'inferred' ? m.confirmationStatus === 'inferred' : true
  );

  return (
    <>
      <div className="wp-page-header">
        <div>
          <h1 className="wp-page-title">跨周期行动复盘 & 个人记忆库</h1>
          <div className="wp-page-sub">
            场景 4 · 零幻觉确定性 SQL 统计事实 + review_analyst_agent 带证据归因 + 作用域隔离记忆修订链
          </div>
        </div>
        <button
          className="wp-btn wp-btn-primary"
          disabled={generateReviewMut.isPending}
          onClick={() => generateReviewMut.mutate()}
        >
          <Sparkles size={14} />
          {generateReviewMut.isPending ? 'AI 归因分析中...' : '生成 AI 周期复盘洞察'}
        </button>
      </div>

      {/* Zero-Hallucination SQL KPIs */}
      {metrics ? (
        <>
          <div className="wp-grid-4">
            <div className="wp-kpi">
              <div className="wp-kpi-label">周期追踪任务</div>
              <div className="wp-kpi-val">{metrics.summary.totalTasks}</div>
            </div>
            <div className="wp-kpi">
              <div className="wp-kpi-label">确定性闭环率</div>
              <div className="wp-kpi-val" style={{ color: 'var(--pine)' }}>
                {metrics.summary.completionRatePct}%
              </div>
            </div>
            <div className="wp-kpi">
              <div className="wp-kpi-label">已验收证据条数</div>
              <div className="wp-kpi-val">{metrics.summary.verifiedEvidenceCount}</div>
            </div>
            <div className="wp-kpi">
              <div className="wp-kpi-label">已确认长期记忆</div>
              <div className="wp-kpi-val">{metrics.summary.confirmedMemoriesCount}</div>
            </div>
          </div>

          {aiNarrative ? (
            <div className="wp-card" style={{ borderColor: 'var(--pine-border)', background: 'var(--pine-soft)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <strong style={{ fontSize: 14.5 }}>AI 复盘参谋归因报告</strong>
                <span className="wp-badge wp-badge-pine">严格绑定 SQL 指标</span>
              </div>
              <MarkdownBlock content={aiNarrative} />
            </div>
          ) : null}

          <div className="wp-grid-2">
            {/* By Category Bars */}
            <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14.5 }}>
                <BarChart3 size={15} color="var(--cobalt)" /> 9 大分类闭环完成率
              </strong>
              {metrics.byCategory.map((row) => (
                <div key={row.categoryDir} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                    <span>
                      <strong>{row.label}</strong> ({row.completed}/{row.total})
                    </span>
                    <span style={{ fontWeight: 700, color: 'var(--pine)' }}>{row.completionRatePct}%</span>
                  </div>
                  <div className="wp-progress-track">
                    <div className="wp-progress-fill" style={{ width: `${row.completionRatePct}%` }} />
                  </div>
                </div>
              ))}
            </div>

            {/* Reschedule Hotspots & Closure Highlights */}
            <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <strong style={{ fontSize: 14.5 }}>近期高价值闭环摘要 & 改期热点</strong>
              {metrics.rescheduleHotspots.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ochre)' }}>频繁改期热点</div>
                  {metrics.rescheduleHotspots.map((h) => (
                    <div
                      key={h.id}
                      className="wp-row wp-row-clickable"
                      style={{ padding: '7px 10px' }}
                      onClick={() => navigateTask(h.id)}
                    >
                      <span style={{ fontSize: 12.5 }}>
                        [{h.displayCode}] {h.title}
                      </span>
                      <span className="wp-badge wp-badge-ochre">改期 {h.rescheduleCount} 次</span>
                    </div>
                  ))}
                </div>
              ) : null}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--pine)' }}>最近验收闭环</div>
                {metrics.recentClosureHighlights.slice(0, 5).map((c) => (
                  <div
                    key={c.id}
                    className="wp-row wp-row-clickable"
                    style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2, padding: '8px 10px' }}
                    onClick={() => navigateTask(c.id)}
                  >
                    <strong style={{ fontSize: 12.5 }}>
                      [{c.displayCode}] {c.title}
                    </strong>
                    <div style={{ fontSize: 12, color: 'var(--ink-2)' }}>{c.closureSummary}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      ) : null}

      {/* Personal Memory Library */}
      <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15 }}>
            <Brain size={16} color="var(--terra)" /> 个人分层记忆库 ({visibleMemories.length})
          </strong>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <select value={scope} onChange={(e) => setScope(e.target.value)} style={{ fontSize: 12 }}>
              {SCOPES.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
            <div className="wp-tabs">
              <button
                className={`wp-tab ${statusFilter === 'all' ? 'active' : ''}`}
                onClick={() => setStatusFilter('all')}
              >
                全部
              </button>
              <button
                className={`wp-tab ${statusFilter === 'inferred' ? 'active' : ''}`}
                onClick={() => setStatusFilter('inferred')}
              >
                待确认
              </button>
              <button
                className={`wp-tab ${statusFilter === 'user_confirmed' ? 'active' : ''}`}
                onClick={() => setStatusFilter('user_confirmed')}
              >
                已确认入库
              </button>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {visibleMemories.map((m) => (
            <div key={m.id} className="wp-row">
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
                  <span className="wp-badge wp-badge-cobalt">{m.scope}</span>
                  <span className="wp-badge wp-badge-muted">{m.type}</span>
                  <span
                    className={`wp-badge ${
                      m.confirmationStatus === 'user_confirmed'
                        ? 'wp-badge-pine'
                        : m.confirmationStatus === 'inferred'
                          ? 'wp-badge-ochre'
                          : 'wp-badge-muted'
                    }`}
                  >
                    {m.confirmationStatus}
                  </span>
                  {m.supersedesMemoryId ? (
                    <span className="wp-badge wp-badge-terra">
                      <History size={11} /> 修订自 {m.supersedesMemoryId.slice(-6)}
                    </span>
                  ) : null}
                  {m.validUntil ? (
                    <span className="wp-badge wp-badge-muted">已被后续修订覆盖</span>
                  ) : null}
                </div>
                <div style={{ fontSize: 13 }}>{m.content}</div>
              </div>
              {m.confirmationStatus === 'inferred' ? (
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    className="wp-btn wp-btn-pine wp-btn-sm"
                    onClick={() => confirmMemMut.mutate({ id: m.id, action: 'confirm' })}
                  >
                    <Check size={13} /> 确认
                  </button>
                  <button
                    className="wp-btn wp-btn-sm"
                    onClick={() => confirmMemMut.mutate({ id: m.id, action: 'reject' })}
                  >
                    <X size={13} /> 驳回
                  </button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
