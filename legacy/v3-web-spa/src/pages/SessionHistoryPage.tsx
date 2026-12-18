import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  History,
  Search,
  MessageSquare,
  Sparkles,
  ArrowUpRight,
  FolderOpen,
  Wrench,
  Clock,
  ExternalLink,
} from 'lucide-react';
import { api } from '../api/client';
import { useUiStore } from '../stores/ui-store';
import { MarkdownBlock } from '../components/MarkdownBlock';

export function SessionHistoryPage() {
  const openSessionInIncubator = useUiStore((s) => s.openSessionInIncubator);
  const setActiveSessionId = useUiStore((s) => s.setActiveSessionId);
  const openDrawerTab = useUiStore((s) => s.openDrawerTab);
  const navigateTask = useUiStore((s) => s.navigateTask);

  const [q, setQ] = useState('');
  const [binding, setBinding] = useState<'all' | 'with_task' | 'temp_only' | 'with_parse'>('all');
  const [channel, setChannel] = useState<'all' | 'fast_lane' | 'deep_worker'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { data: sessions = [], isLoading } = useQuery({
    queryKey: ['session-history', q, binding, channel],
    queryFn: () =>
      api.listSessionHistory({
        q: q.trim() || undefined,
        binding,
        channel,
        limit: 80,
      }),
    refetchInterval: 8000,
  });

  useEffect(() => {
    if (sessions.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !sessions.some((s) => s.id === selectedId)) {
      setSelectedId(sessions[0].id);
    }
  }, [sessions, selectedId]);

  const { data: detail, isLoading: detailLoading } = useQuery({
    queryKey: ['session', selectedId],
    queryFn: () => api.getSessionDetail(selectedId!),
    enabled: Boolean(selectedId),
  });

  const selectedSummary = sessions.find((s) => s.id === selectedId) || null;
  const messages = detail?.messages || [];
  const parseJobs = detail?.parseJobs || [];

  return (
    <>
      <div className="wp-page-header">
        <div>
          <h1 className="wp-page-title">
            <History size={20} style={{ marginRight: 8, verticalAlign: -3 }} />
            历史会话查询中心
          </h1>
          <div className="wp-page-sub">
            检索全部过往灵感对话、链接/附件解析记录与关联任务，支持一键载入主画布继续讨论
          </div>
        </div>
        <button className="wp-btn wp-btn-pine" onClick={() => openSessionInIncubator('')}>
          <Sparkles size={14} /> 返回灵感启迪画布
        </button>
      </div>

      <div className="wp-card" style={{ marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: 240 }}>
            <Search
              size={14}
              style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-muted)' }}
            />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="搜索对话内容、会话 ID、Agent、链接来源或关联任务编号/标题..."
              style={{ width: '100%', paddingLeft: 32 }}
            />
          </div>

          <select value={channel} onChange={(e) => setChannel(e.target.value as any)} style={{ width: 150 }}>
            <option value="all">全部通道</option>
            <option value="deep_worker">🧠 Deep Worker</option>
            <option value="fast_lane">⚡ Fast Lane</option>
          </select>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {(
            [
              ['all', `全部会话 (${sessions.length})`],
              ['with_parse', '含解析任务 (链接/附件)'],
              ['with_task', '已生成 Idea / 任务'],
              ['temp_only', '仅临时会话'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              className={`wp-btn wp-btn-sm ${binding === k ? 'wp-btn-primary' : ''}`}
              onClick={() => setBinding(k)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="wp-grid-2" style={{ alignItems: 'start' }}>
        {/* Left: Session List */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {isLoading ? (
            <div className="wp-card">正在检索历史会话...</div>
          ) : sessions.length === 0 ? (
            <div className="wp-card" style={{ color: 'var(--ink-muted)', fontSize: 13 }}>
              没有匹配当前筛选条件的历史会话。
            </div>
          ) : (
            sessions.map((s) => {
              const active = s.id === selectedId;
              const titleText =
                s.linkedTask?.title ||
                s.firstUserMessage ||
                `会话 ${s.id.slice(-8)}`;
              return (
                <div
                  key={s.id}
                  onClick={() => setSelectedId(s.id)}
                  className="wp-card"
                  style={{
                    cursor: 'pointer',
                    padding: '12px 14px',
                    border: active ? '1.5px solid #10a368' : undefined,
                    background: active ? 'rgba(16, 163, 104, 0.06)' : undefined,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <strong
                      style={{
                        fontSize: 13.5,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {titleText}
                    </strong>
                    <span className={`wp-badge ${s.channel === 'deep_worker' ? 'wp-badge-cobalt' : 'wp-badge-muted'}`}>
                      {s.channel === 'deep_worker' ? '🧠 Deep' : '⚡ Fast'}
                    </span>
                  </div>

                  {s.lastMessagePreview ? (
                    <div
                      style={{
                        fontSize: 12,
                        color: 'var(--ink-muted)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {s.lastMessageRole === 'user' ? '你: ' : 'AI: '}
                      {s.lastMessagePreview}
                    </div>
                  ) : null}

                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', fontSize: 11 }}>
                    <span className="wp-badge wp-badge-muted">
                      <MessageSquare size={10} /> {s.messageCount} 条消息
                    </span>
                    {s.parseJobCount > 0 ? (
                      <span className="wp-badge wp-badge-ochre">
                        解析 {s.parseJobsCompleted}/{s.parseJobCount}
                      </span>
                    ) : null}
                    {s.linkedTask ? (
                      <span className="wp-badge wp-badge-pine">{s.linkedTask.displayCode}</span>
                    ) : (
                      <span className="wp-badge wp-badge-muted">临时会话</span>
                    )}
                    {s.agentProfile ? <code>{s.agentProfile}</code> : null}
                    <span style={{ marginLeft: 'auto', color: 'var(--ink-muted)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <Clock size={10} /> {s.updatedAt.slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right: Session Transcript & Actions */}
        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {!selectedId ? (
            <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>请在左侧选择一条历史会话查看详情。</div>
          ) : detailLoading || !detail ? (
            <div>正在加载会话详情...</div>
          ) : (
            <>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: 10,
                  flexWrap: 'wrap',
                  paddingBottom: 10,
                  borderBottom: '1px solid var(--border-subtle)',
                }}
              >
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>
                    {selectedSummary?.linkedTask?.title || selectedSummary?.firstUserMessage || `会话 ${detail.session.id.slice(-8)}`}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 3 }}>
                    ID: <code>{detail.session.id}</code> · 状态: <b>{detail.session.status}</b>
                    {detail.session.agentProfile ? ` · Agent: ${detail.session.agentProfile}` : ''}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    className="wp-btn wp-btn-pine wp-btn-sm"
                    onClick={() => openSessionInIncubator(detail.session.id)}
                  >
                    <ArrowUpRight size={13} /> 在主画布继续对话
                  </button>
                  <button
                    className="wp-btn wp-btn-sm"
                    onClick={() => {
                      setActiveSessionId(detail.session.id);
                      openDrawerTab('chat');
                    }}
                  >
                    <MessageSquare size={13} /> 抽屉打开
                  </button>
                  {selectedSummary?.linkedTask ? (
                    <button
                      className="wp-btn wp-btn-sm"
                      onClick={() => navigateTask(selectedSummary.linkedTask!.id)}
                    >
                      <ExternalLink size={13} /> {selectedSummary.linkedTask.displayCode}
                    </button>
                  ) : null}
                </div>
              </div>

              {parseJobs.length > 0 ? (
                <div
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: 'rgba(15, 23, 42, 0.03)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <FolderOpen size={13} /> 解析任务记录 ({parseJobs.length})
                  </div>
                  {parseJobs.map((j) => (
                    <div
                      key={j.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 12,
                      }}
                    >
                      <span>
                        <span
                          className={`wp-badge ${
                            j.status === 'completed'
                              ? 'wp-badge-pine'
                              : j.status === 'failed'
                                ? 'wp-badge-danger'
                                : 'wp-badge-cobalt'
                          }`}
                          style={{ marginRight: 6 }}
                        >
                          {j.status} {j.progress}%
                        </span>
                        {j.sourceLabel || j.jobType}
                      </span>
                      {j.resultDocumentPath ? (
                        <code style={{ fontSize: 11 }}>{j.resultDocumentPath.split('/').slice(-2).join('/')}</code>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  maxHeight: 560,
                  overflowY: 'auto',
                  paddingRight: 4,
                }}
              >
                {messages.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>该会话暂无消息记录。</div>
                ) : (
                  messages.map((m) => {
                    const isUser = m.role === 'user';
                    const isSystem = m.role === 'system';
                    const toolsUsed = Array.isArray((m.metaJson as any)?.toolsUsed)
                      ? ((m.metaJson as any).toolsUsed as string[])
                      : [];
                    return (
                      <div
                        key={m.id}
                        style={{
                          alignSelf: isUser ? 'flex-end' : 'stretch',
                          maxWidth: isUser ? '85%' : '100%',
                          padding: '10px 12px',
                          borderRadius: 12,
                          background: isUser
                            ? '#141920'
                            : isSystem
                              ? 'rgba(16, 163, 104, 0.08)'
                              : 'rgba(255, 255, 255, 0.9)',
                          color: isUser ? '#fff' : 'var(--ink)',
                          border: isUser ? 'none' : '1px solid var(--border-subtle)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, opacity: 0.72, marginBottom: 4 }}>
                          <b>{isUser ? '你' : isSystem ? '系统事件' : 'AI 参谋'}</b>
                          <span>{m.createdAt.slice(0, 19).replace('T', ' ')}</span>
                        </div>
                        {toolsUsed.length > 0 ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 6 }}>
                            {toolsUsed.map((t, i) => (
                              <span key={i} className="wp-badge wp-badge-cobalt" style={{ fontSize: 10 }}>
                                <Wrench size={9} /> {t}
                              </span>
                            ))}
                          </div>
                        ) : null}
                        {isUser ? (
                          <div style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>{m.content}</div>
                        ) : (
                          <MarkdownBlock content={m.content} compact />
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
