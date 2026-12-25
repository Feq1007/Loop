import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  ChevronDown,
  ChevronRight,
  Copy,
  RefreshCw,
  Send,
  Square,
  Star,
  Terminal,
} from 'lucide-react';
import { api } from '../api/client';
import { copyTextWithFallback } from './ExternalAgentHandoffDialog';
import { errorMessage, formatClock } from '../lib/format';
import { useUiStore } from '../stores/ui-store';
import './harness-console.css';

interface HarnessConsolePanelProps {
  compact?: boolean;
}

const ACTIVE_STATUSES = new Set(['queued', 'preparing', 'running', 'paused', 'waiting_approval', 'recovering']);

function statusTone(status: string): string {
  if (status === 'succeeded' || status === 'completed') return 'ok';
  if (status === 'failed' || status === 'timed_out') return 'err';
  if (ACTIVE_STATUSES.has(status)) return 'warn';
  return 'info';
}

export function HarnessConsolePanel({ compact = false }: HarnessConsolePanelProps) {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);
  const [steerDrafts, setSteerDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);

  const executorsQuery = useQuery({
    queryKey: ['orchestrator-executors'],
    queryFn: () => api.listExecutors(false),
    refetchInterval: 20_000,
  });

  const prefsQuery = useQuery({
    queryKey: ['orchestrator-harness-prefs'],
    queryFn: api.getHarnessPrefs,
    staleTime: 15_000,
  });

  const runsQuery = useQuery({
    queryKey: ['orchestrator-runs', compact ? 10 : 25],
    queryFn: () => api.listUnifiedRuns({ limit: compact ? 10 : 25 }),
    refetchInterval: 5_000,
  });

  const timelineQuery = useQuery({
    queryKey: ['orchestrator-run-timeline', expandedRunId],
    queryFn: () => api.getUnifiedRunTimeline(expandedRunId as string),
    enabled: Boolean(expandedRunId),
    refetchInterval: expandedRunId ? 3_500 : false,
  });

  const executors = executorsQuery.data ?? [];
  const prefs = prefsQuery.data;
  const runs = runsQuery.data ?? [];

  const handleSetDefault = async (executorId: string) => {
    setPanelError(null);
    setBusyId(executorId);
    try {
      await api.updateHarnessPrefs({
        defaultExternalExecutorId: executorId as
          | 'agy-cli-harness'
          | 'codex-cli-harness'
          | 'builtin-python-langgraph'
          | 'deepseek-coding-harness',
      });
      await queryClient.invalidateQueries({ queryKey: ['orchestrator-harness-prefs'] });
      pushToast({ title: '已切换默认执行器', body: executorId, tone: 'ok' });
    } catch (err) {
      setPanelError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyAgyMcp = async () => {
    const cmd = 'agy mcp add workplatform node D:\\WorkPlatform\\apps\\server\\src\\mcp\\stdio-bridge.mjs';
    try {
      await copyTextWithFallback(cmd);
      pushToast({ title: '已复制 agy MCP 注册命令', body: '可在终端执行一次完成挂载', tone: 'ok' });
    } catch (err) {
      pushToast({ title: '复制失败', body: errorMessage(err), tone: 'err' });
    }
  };

  const handleCancel = async (runId: string) => {
    setPanelError(null);
    setBusyId(runId);
    try {
      await api.cancelOrchestratedRun(runId, 'Cancelled from Harness console');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['orchestrator-runs'] }),
        queryClient.invalidateQueries({ queryKey: ['orchestrator-run-timeline', runId] }),
      ]);
      pushToast({ title: '已中止运行', body: runId, tone: 'warn' });
    } catch (err) {
      setPanelError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleSteer = async (runId: string) => {
    const message = (steerDrafts[runId] || '').trim();
    if (!message) return;
    setPanelError(null);
    setBusyId(runId);
    try {
      await api.steerOrchestratedRun(runId, message);
      setSteerDrafts((prev) => ({ ...prev, [runId]: '' }));
      await queryClient.invalidateQueries({ queryKey: ['orchestrator-run-timeline', runId] });
      pushToast({ title: '已发送纠偏指令', body: message.slice(0, 48), tone: 'ok' });
    } catch (err) {
      setPanelError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className={`harness-console ${compact ? 'is-compact' : ''}`} aria-label="AI 运行与 Harness 控制台">
      <header className="harness-console__head">
        <div>
          <span className="loop-eyebrow">CLI Harness & Runs</span>
          <h2>{compact ? '运行监控与执行器' : 'AI 运行与 Harness 控制台'}</h2>
        </div>
        <div className="harness-console__head-actions">
          {!compact ? (
            <button type="button" className="loop-btn loop-btn--ghost loop-btn--sm" onClick={() => void handleCopyAgyMcp()}>
              <Copy size={13} aria-hidden="true" />
              复制 agy MCP 命令
            </button>
          ) : null}
          <button
            type="button"
            className="loop-btn loop-btn--ghost loop-btn--sm"
            onClick={() => {
              void executorsQuery.refetch();
              void runsQuery.refetch();
            }}
          >
            <RefreshCw size={13} aria-hidden="true" />
            刷新
          </button>
        </div>
      </header>

      {panelError ? (
        <p className="hub-error-line" role="alert">
          {panelError}
        </p>
      ) : null}

      <div className="harness-exec-grid">
        {executors.map((exec) => {
          const isDefault = prefs?.defaultExternalExecutorId === exec.id;
          return (
            <article key={exec.id} className={`harness-exec-card ${isDefault ? 'is-default' : ''}`}>
              <div className="harness-exec-card__top">
                <span className="harness-exec-card__name">
                  <Terminal size={13} aria-hidden="true" />
                  <strong>{exec.name}</strong>
                </span>
                <span className={`loop-pill loop-pill--${exec.healthy ? 'ok' : 'warn'}`}>
                  {exec.healthy ? '就绪' : '未就绪'}
                </span>
              </div>
              <p className="harness-exec-card__detail">
                {exec.detail || exec.binaryPath || exec.id}
              </p>
              <div className="harness-exec-card__foot">
                <span className="harness-exec-card__meta">活跃 {exec.activeRuns}</span>
                <button
                  type="button"
                  className={`loop-btn loop-btn--sm ${isDefault ? 'loop-btn--primary' : 'loop-btn--ghost'}`}
                  disabled={busyId === exec.id || isDefault}
                  onClick={() => void handleSetDefault(exec.id)}
                >
                  <Star size={12} aria-hidden="true" />
                  {isDefault ? '默认' : '设为默认'}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <div className="harness-runs">
        <div className="harness-runs__title">
          <Activity size={13} aria-hidden="true" />
          <span>最近运行（{runs.length}）</span>
        </div>

        {runs.length === 0 ? (
          <p className="harness-empty">暂无运行记录。在任务交接弹窗选择 agy / codex 一键派发，或直接在副驾驶提问即可在此监控。</p>
        ) : (
          <ul className="harness-run-list">
            {runs.map((run) => {
              const isExpanded = expandedRunId === run.id;
              const isActive = ACTIVE_STATUSES.has(run.status);
              return (
                <li key={run.id} className="harness-run-item">
                  <div className="harness-run-row">
                    <button
                      type="button"
                      className="harness-run-toggle"
                      onClick={() => setExpandedRunId(isExpanded ? null : run.id)}
                    >
                      {isExpanded ? (
                        <ChevronDown size={14} aria-hidden="true" />
                      ) : (
                        <ChevronRight size={14} aria-hidden="true" />
                      )}
                      <span className={`loop-pill loop-pill--${statusTone(run.status)}`}>
                        {run.status}
                      </span>
                      <span className="harness-run-executor">{run.executorId}</span>
                      <span className="harness-run-prompt">{run.prompt.slice(0, 72)}</span>
                    </button>
                    <div className="harness-run-actions">
                      <small>{formatClock(run.startedAt)}</small>
                      {isActive ? (
                        <button
                          type="button"
                          className="loop-btn loop-btn--ghost loop-btn--sm"
                          disabled={busyId === run.id}
                          onClick={() => void handleCancel(run.id)}
                        >
                          <Square size={11} aria-hidden="true" />
                          中止
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {isExpanded ? (
                    <div className="harness-timeline">
                      {run.errorMessage ? (
                        <p className="harness-timeline__err">{run.errorMessage}</p>
                      ) : null}
                      {isActive && run.steerable ? (
                        <form
                          className="harness-steer-form"
                          onSubmit={(ev) => {
                            ev.preventDefault();
                            void handleSteer(run.id);
                          }}
                        >
                          <input
                            className="loop-input"
                            placeholder="中途纠偏指令（Steer）…"
                            value={steerDrafts[run.id] ?? ''}
                            onChange={(ev) =>
                              setSteerDrafts((prev) => ({ ...prev, [run.id]: ev.target.value }))
                            }
                          />
                          <button
                            type="submit"
                            className="loop-btn loop-btn--primary loop-btn--sm"
                            disabled={busyId === run.id || !(steerDrafts[run.id] || '').trim()}
                          >
                            <Send size={12} aria-hidden="true" />
                            发送
                          </button>
                        </form>
                      ) : null}

                      {timelineQuery.isPending ? (
                        <p className="harness-empty">加载时间线…</p>
                      ) : (timelineQuery.data ?? []).length === 0 ? (
                        <p className="harness-empty">暂无工具调用或事件明细。</p>
                      ) : (
                        <ol className="harness-timeline__list">
                          {(timelineQuery.data ?? []).map((item) => (
                            <li key={`${item.source}-${item.id}`}>
                              <span className="harness-timeline__type">
                                {item.toolName || item.type}
                              </span>
                              <span className="harness-timeline__sum">{item.summary}</span>
                              <small>{formatClock(item.timestamp)}</small>
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
