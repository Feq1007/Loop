import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUp, Check, Loader2, Sparkles, ShieldAlert, X } from 'lucide-react';
import { api } from '../api/client';
import { streamSessionMessage } from '../api/session-stream';
import { AutoGrowTextarea, MarkdownView, SegmentedControl } from '../design-system';
import { HarnessConsolePanel } from '../components/HarnessConsolePanel';
import { errorMessage, formatDateTime } from '../lib/format';
import { useUiStore } from '../stores/ui-store';
import { HUB_ROUTE_META } from './routes';

const STARTER_PROMPTS = [
  '帮我规划今天的 Top-3 重点并指出该先砍掉的事',
  '检查我有没有停滞或跑偏的目标',
  '基于你记住的偏好，给我一条更适合我的节奏建议',
];

const COPILOT_SESSION_KEY = 'loop.copilotSessionId';

interface StreamState {
  sessionId: string;
  assistantText: string;
  steps: string[];
  pending: boolean;
  messageId: string | null;
}

function readStepSummary(event: Record<string, unknown>): string | null {
  const step = event.step as Record<string, unknown> | undefined;
  if (step && typeof step.summary === 'string' && step.summary.trim()) return step.summary.trim();
  const run = event.run as Record<string, unknown> | undefined;
  if (run && typeof run.status === 'string') return `运行状态：${run.status}`;
  return null;
}

function loadCopilotSession(): string | null {
  try {
    return window.localStorage.getItem(COPILOT_SESSION_KEY);
  } catch {
    return null;
  }
}

function storeCopilotSession(sessionId: string | null): void {
  try {
    if (sessionId) window.localStorage.setItem(COPILOT_SESSION_KEY, sessionId);
    else window.localStorage.removeItem(COPILOT_SESSION_KEY);
  } catch {
    // 存储不可用时仅保留当前会话内存态。
  }
}

type Proposal = Awaited<ReturnType<typeof api.listPendingProposals>>[number];

export function CopilotChat() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const location = useUiStore((state) => state.location);
  const pageContextLabel =
    location.kind === 'hub'
      ? `${HUB_ROUTE_META[location.route].index ? `${HUB_ROUTE_META[location.route].index} ` : ''}${HUB_ROUTE_META[location.route].label}`
      : `工坊 ${location.spaceId}`;
  const [sessionId, setSessionId] = useState<string | null>(() => loadCopilotSession());
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState<StreamState | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyProposalId, setBusyProposalId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<'chat' | 'runs'>('chat');
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const proposalsQuery = useQuery({
    queryKey: ['proposals', 'pending'],
    queryFn: () => api.listPendingProposals(5),
    refetchInterval: 30_000,
  });
  const proposals = proposalsQuery.data ?? [];

  const detailQuery = useQuery({
    queryKey: ['session', sessionId],
    queryFn: () => api.getSession(sessionId as string),
    enabled: Boolean(sessionId),
  });

  useEffect(() => {
    if (detailQuery.isError && sessionId) {
      storeCopilotSession(null);
      setSessionId(null);
    }
  }, [detailQuery.isError, sessionId]);

  useEffect(() => {
    const scroll = scrollRef.current;
    if (scroll) scroll.scrollTop = scroll.scrollHeight;
  }, [detailQuery.data?.messages.length, streaming?.assistantText, streaming?.steps.length]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    []
  );

  const messages = useMemo(
    () =>
      (detailQuery.data?.messages ?? []).filter(
        (message) => message.role === 'user' || message.role === 'assistant'
      ),
    [detailQuery.data]
  );
  const visibleMessages = useMemo(
    () =>
      messages.filter(
        (message) => !(streaming?.messageId && message.id === streaming.messageId)
      ),
    [messages, streaming]
  );

  const ensureSession = async (): Promise<string> => {
    if (sessionId) return sessionId;
    const created = await api.createSession({ agentProfile: 'copilot' });
    storeCopilotSession(created.id);
    setSessionId(created.id);
    await queryClient.invalidateQueries({ queryKey: ['session-history'] });
    return created.id;
  };

  const send = async (event?: FormEvent<HTMLFormElement>, overrideText?: string) => {
    event?.preventDefault();
    const rawContent = (overrideText ?? input).trim();
    if (!rawContent || streaming?.pending) return;
    const content = `[当前页面：${pageContextLabel}] ${rawContent}`;
    setStreamError(null);
    setActionError(null);
    let sid: string;
    try {
      sid = await ensureSession();
    } catch (error) {
      setStreamError(`创建副驾驶会话失败：${errorMessage(error)}`);
      return;
    }
    if (overrideText === undefined) setInput('');
    const controller = new AbortController();
    abortRef.current = controller;
    let streamFailure: string | null = null;
    setStreaming({ sessionId: sid, assistantText: '', steps: [], pending: true, messageId: null });
    try {
      await streamSessionMessage(
        sid,
        { content, forceDeep: true },
        {
          onEvent: (streamEvent) => {
            setStreaming((previous) => {
              if (!previous || previous.sessionId !== sid) return previous;
              if (streamEvent.type === 'result') {
                return {
                  ...previous,
                  messageId: streamEvent.result.assistantMessage?.id ?? previous.messageId,
                };
              }
              if (streamEvent.type === 'delta') {
                return { ...previous, assistantText: previous.assistantText + streamEvent.text };
              }
              if (streamEvent.type === 'delta_reset') {
                return { ...previous, assistantText: '' };
              }
              if (streamEvent.type === 'message') {
                return {
                  ...previous,
                  assistantText: streamEvent.message.content,
                  messageId: streamEvent.message.id,
                };
              }
              if (streamEvent.type === 'step') {
                const summary = readStepSummary(streamEvent.event);
                return summary
                  ? { ...previous, steps: [...previous.steps, summary].slice(-5) }
                  : previous;
              }
              if (streamEvent.type === 'error') {
                streamFailure = streamEvent.error;
                return { ...previous, pending: false };
              }
              return { ...previous, pending: false };
            });
          },
        },
        controller.signal
      );
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        streamFailure = errorMessage(error);
      }
    } finally {
      abortRef.current = null;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['session', sid] }),
        queryClient.invalidateQueries({ queryKey: ['session-history'] }),
        queryClient.invalidateQueries({ queryKey: ['proposals'] }),
        queryClient.invalidateQueries({ queryKey: ['tasks'] }),
      ]);
      setStreaming((previous) => (previous && previous.sessionId === sid ? null : previous));
      if (streamFailure) setStreamError(streamFailure);
    }
  };

  const OPERATION_LABELS: Record<string, string> = {
    'approval.request': '权限 / 排期审批',
    'goal.create': '创建目标',
    'task.create': '创建任务',
    'task.create_batch': '批量创建任务',
    'task.update_fields': '更新任务',
    'idea.crystallize': '保存 Idea',
    'task.promote': '推进任务',
    'memory.confirm': '确认记忆',
    mcp_tool_call: '外部工具调用',
  };

  const proposalLabel = (proposal: Proposal): string => {
    const payload = proposal.payloadJson as Record<string, unknown> | null;
    if (payload && typeof payload.title === 'string' && payload.title.trim()) {
      return payload.title.trim();
    }
    return OPERATION_LABELS[proposal.operation] ?? proposal.operation;
  };

  const decide = async (proposal: Proposal, action: 'approve' | 'reject') => {
    if (busyProposalId) return;
    setBusyProposalId(proposal.id);
    setActionError(null);
    const label = proposalLabel(proposal);
    try {
      if (action === 'approve') {
        await api.approveProposal(proposal.id);
        pushToast({
          title: '提案已批准并执行',
          body: `${label} 已写入执行记录。`,
          tone: 'ok',
        });
      } else {
        await api.rejectProposal(proposal.id);
        pushToast({ title: '提案已拒绝', body: label, tone: 'warn' });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['proposals'] }),
        queryClient.invalidateQueries({ queryKey: ['tasks'] }),
        queryClient.invalidateQueries({ queryKey: ['goals'] }),
        queryClient.invalidateQueries({ queryKey: ['calendar'] }),
        queryClient.invalidateQueries({ queryKey: ['plans'] }),
        queryClient.invalidateQueries({ queryKey: ['review-metrics'] }),
        queryClient.invalidateQueries({ queryKey: ['memories'] }),
        queryClient.invalidateQueries({ queryKey: ['global-search'] }),
      ]);
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusyProposalId(null);
    }
  };

  return (
    <div className="copilot-chat">
      <div style={{ padding: '8px 12px 0' }}>
        <SegmentedControl
          ariaLabel="副驾驶视图"
          value={drawerTab}
          onChange={setDrawerTab}
          options={[
            ['chat', '对话'],
            ['runs', '运行监控'],
          ]}
        />
      </div>
      {drawerTab === 'runs' ? (
        <div className="copilot-chat__scroll">
          <HarnessConsolePanel compact />
        </div>
      ) : (
        <>
      <div className="copilot-chat__scroll" ref={scrollRef}>
        <p className="copilot-chat__hint">
          副驾驶通过统一 Python Runtime 流式回复，待决策提案来自真实 proposals；Worker 离线时会显式报错，不会回退关键词假回复。
        </p>

        {proposals.length > 0 ? (
          <div className="copilot-chat__proposals">
            <div className="copilot-chat__section-title">
              <ShieldAlert size={13} aria-hidden="true" />
              <span>待决策提案 {proposals.length}</span>
            </div>
            {proposals.map((proposal) => (
              <article key={proposal.id} className="copilot-chat__proposal">
                <div className="copilot-chat__proposal-head">
                  <b>{proposalLabel(proposal)}</b>
                  <span className="pill warn">{proposal.riskLevel}</span>
                </div>
                <p>{proposal.rationale}</p>
                <div className="copilot-chat__proposal-actions">
                  <button
                    type="button"
                    className="loop-btn loop-btn--ghost loop-btn--sm"
                    disabled={busyProposalId === proposal.id}
                    onClick={() => void decide(proposal, 'reject')}
                  >
                    <X size={13} aria-hidden="true" />
                    拒绝
                  </button>
                  <button
                    type="button"
                    className="loop-btn loop-btn--primary loop-btn--sm"
                    disabled={busyProposalId === proposal.id}
                    onClick={() => void decide(proposal, 'approve')}
                  >
                    <Check size={13} aria-hidden="true" />
                    {busyProposalId === proposal.id ? '执行中…' : '批准执行'}
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : null}

        {detailQuery.isError ? (
          <p className="loop-field__error" role="alert">
            副驾驶会话读取失败，已准备新会话。
          </p>
        ) : null}

        {visibleMessages.length === 0 && !streaming ? (
          <div className="copilot-chat__empty">
            <p style={{ margin: 0 }}>
              已连接个人全貌画像（当前：{pageContextLabel}），可以直接点一条开始：
            </p>
            <div className="copilot-chat__starters">
              {STARTER_PROMPTS.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  className="copilot-chat__starter"
                  onClick={() => void send(undefined, starter)}
                >
                  <Sparkles size={12} aria-hidden="true" />
                  <span>{starter}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {visibleMessages.map((message) => (
          <div
            key={message.id}
            className={`copilot-chat__msg ${message.role === 'user' ? 'is-user' : 'is-ai'}`}
          >
            {message.role === 'assistant' ? (
              <span className="copilot-chat__av" aria-hidden="true">
                <Sparkles size={13} />
              </span>
            ) : null}
            <div className="copilot-chat__bubble">
              {message.role === 'user' ? (
                <p>{message.content}</p>
              ) : (
                <MarkdownView content={message.content} compact />
              )}
              <small>{formatDateTime(message.createdAt)}</small>
            </div>
          </div>
        ))}

        {streaming ? (
          <div className="copilot-chat__msg is-ai">
            <span className="copilot-chat__av" aria-hidden="true">
              <Sparkles size={13} />
            </span>
            <div className="copilot-chat__bubble">
              {streaming.steps.map((step, index) => (
                <div key={`${index}-${step}`} className="copilot-chat__step">
                  <Check size={12} aria-hidden="true" />
                  <span>{step}</span>
                </div>
              ))}
              {streaming.assistantText ? (
                <MarkdownView content={streaming.assistantText} compact />
              ) : (
                <span className="copilot-chat__typing" aria-label="正在生成回复">
                  <Loader2 size={13} aria-hidden="true" />
                  等待统一 Runtime 输出…
                </span>
              )}
            </div>
          </div>
        ) : null}

        {streamError ? (
          <p className="loop-field__error" role="alert">
            {streamError}
          </p>
        ) : null}
        {actionError ? (
          <p className="loop-field__error" role="alert">
            {actionError}
          </p>
        ) : null}
      </div>

      <form className="copilot-chat__form" onSubmit={(event) => void send(event)}>
        <AutoGrowTextarea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onSubmit={() => void send()}
          placeholder="问副驾驶：今天先做什么…（Enter 发送，Shift+Enter 换行）"
          aria-label="向副驾驶提问"
          disabled={streaming?.pending}
          minHeight={28}
          maxHeight={140}
        />
        <button
          type="submit"
          className="loop-btn loop-btn--primary loop-btn--sm"
          disabled={streaming?.pending || !input.trim()}
          aria-label="发送"
        >
          <ArrowUp size={15} aria-hidden="true" />
        </button>
      </form>
        </>
      )}
    </div>
  );
}
