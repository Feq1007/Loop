import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send, Sparkles, Plus, ArrowUpRight, Pause, Play, Square, Wrench } from 'lucide-react';
import { api } from '../api/client';
import { useUiStore } from '../stores/ui-store';
import { MarkdownBlock } from './MarkdownBlock';

const PROMOTE_TARGETS = [
  { dir: '03_视频制作', label: '03_视频制作' },
  { dir: '05_开发计划', label: '05_开发计划' },
  { dir: '02_阅读计划', label: '02_阅读计划' },
  { dir: '08_财富记录', label: '08_财富记录' },
  { dir: '06_个人成长', label: '06_个人成长' },
  { dir: '09_其他', label: '09_其他' },
];

export function AiChatDrawer() {
  const queryClient = useQueryClient();
  const activeSessionId = useUiStore((s) => s.activeSessionId);
  const setActiveSessionId = useUiStore((s) => s.setActiveSessionId);
  const navigateTask = useUiStore((s) => s.navigateTask);
  const pushToast = useUiStore((s) => s.pushToast);

  const [input, setInput] = useState('');
  const [forceDeep, setForceDeep] = useState(false);
  const [targetSelector, setTargetSelector] = useState('auto'); // auto | agent:<id> | team:<id>
  const [promoteDir, setPromoteDir] = useState('03_视频制作');

  const { data: runtimeOverview } = useQuery({
    queryKey: ['runtime-overview'],
    queryFn: api.getRuntimeOverview,
  });

  const { data: sessionRuns = [] } = useQuery({
    queryKey: ['runtime-runs', 'session', activeSessionId],
    queryFn: () => api.listAgentRuns({ sessionId: activeSessionId!, limit: 5 }),
    enabled: Boolean(activeSessionId),
    refetchInterval: 3000,
  });

  const latestSessionRun = sessionRuns.find((r) => !r.parentRunId) || null;

  const { data: sessions = [] } = useQuery({
    queryKey: ['sessions'],
    queryFn: api.listSessions,
  });

  useEffect(() => {
    if (!activeSessionId && sessions.length > 0) {
      setActiveSessionId(sessions[0].id);
    }
  }, [activeSessionId, sessions, setActiveSessionId]);

  const { data: detail } = useQuery({
    queryKey: ['session', activeSessionId],
    queryFn: () => api.getSessionDetail(activeSessionId!),
    enabled: Boolean(activeSessionId),
  });

  const createSessionMut = useMutation({
    mutationFn: () => api.createSession({}),
    onSuccess: (ses) => {
      setActiveSessionId(ses.id);
      void queryClient.invalidateQueries({ queryKey: ['sessions'] });
    },
  });

  const sendMut = useMutation({
    mutationFn: async () => {
      let sid = activeSessionId;
      if (!sid) {
        const created = await api.createSession({});
        sid = created.id;
        setActiveSessionId(sid);
      }
      const agentId = targetSelector.startsWith('agent:') ? targetSelector.slice(6) : undefined;
      const teamId = targetSelector.startsWith('team:') ? targetSelector.slice(5) : undefined;
      return api.sendSessionMessage(sid, { content: input.trim(), forceDeep, agentId, teamId });
    },
    onSuccess: (out) => {
      setInput('');
      void queryClient.invalidateQueries({ queryKey: ['sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['session', out.sessionId] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['runtime-runs'] });
    },
    onError: (err) => {
      pushToast({ title: '发送失败', body: (err as Error).message, tone: 'terra' });
    },
  });

  const promoteMut = useMutation({
    mutationFn: () =>
      api.promoteSession(activeSessionId!, {
        targetCategoryDir: promoteDir,
      }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['session', activeSessionId] });
      pushToast({
        title: `已转为正式任务 ${res.promotedTask.displayCode}`,
        body: `归类至 ${promoteDir}`,
        tone: 'pine',
      });
      navigateTask(res.promotedTask.id);
    },
    onError: (err) => {
      pushToast({ title: '转化失败', body: (err as Error).message, tone: 'terra' });
    },
  });

  const confirmIdeaMut = useMutation({
    mutationFn: () => api.confirmSessionIdea(activeSessionId!, {}),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['session', activeSessionId] });
      pushToast({
        title: `已生成 Idea ${res.task.displayCode}`,
        body: res.alreadyMaterialized
          ? '会话已绑定该 Idea，无需重复迁移'
          : `临时会话内容已迁入任务空间${res.warnings?.length ? '（有 ' + res.warnings.length + ' 条警告）' : ''}`,
        tone: 'pine',
      });
      navigateTask(res.task.id);
    },
    onError: (err) => {
      pushToast({ title: '生成 Idea 失败', body: (err as Error).message, tone: 'terra' });
    },
  });

  const runInterruptMut = useMutation({
    mutationFn: (vars: { runId: string; signal: 'pause' | 'cancel' }) =>
      api.interruptAgentRun(vars.runId, { signal: vars.signal }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['runtime-runs'] }),
  });

  const runResumeMut = useMutation({
    mutationFn: (runId: string) => api.resumeAgentRun(runId, {}),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['runtime-runs'] }),
  });

  const messages = detail?.messages || [];
  const parseJobsRunning = (detail?.parseJobs || []).some(
    (j) => j.status === 'queued' || j.status === 'running'
  );
  const sessionRunActive =
    latestSessionRun &&
    (latestSessionRun.status === 'running' ||
      latestSessionRun.status === 'queued' ||
      latestSessionRun.status === 'paused' ||
      latestSessionRun.status === 'waiting_approval');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <div
        style={{
          padding: '10px 12px',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          gap: 6,
          alignItems: 'center',
        }}
      >
        <select
          value={activeSessionId || ''}
          onChange={(e) => setActiveSessionId(e.target.value || null)}
          style={{ flex: 1, fontSize: 12, padding: '5px 8px' }}
        >
          {sessions.length === 0 ? <option value="">新对话会话</option> : null}
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.channel === 'deep_worker' ? '🧠 ' : '⚡ '}
              {s.id.slice(-8)} ({s.status})
            </option>
          ))}
        </select>
        <button
          className="wp-btn wp-btn-sm"
          title="新建弹性会话"
          onClick={() => createSessionMut.mutate()}
        >
          <Plus size={14} />
        </button>
        {detail && !detail.session.taskId && (detail.parseJobs?.length || 0) > 0 ? (
          <button
            className="wp-btn wp-btn-primary wp-btn-sm"
            title={
              parseJobsRunning || sessionRunActive
                ? '解析或分析仍在进行，完成后才能生成 Idea'
                : '确认生成 Idea 并迁移临时会话内容'
            }
            disabled={confirmIdeaMut.isPending || parseJobsRunning || Boolean(sessionRunActive)}
            onClick={() => confirmIdeaMut.mutate()}
          >
            <ArrowUpRight size={13} /> 生成 Idea
          </button>
        ) : null}
      </div>

      {detail?.session.taskId ? (
        <div
          style={{
            padding: '8px 12px',
            background: 'var(--bg)',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            gap: 6,
            alignItems: 'center',
          }}
        >
          <select
            value={promoteDir}
            onChange={(e) => setPromoteDir(e.target.value)}
            style={{ flex: 1, fontSize: 11.5, padding: '4px 6px' }}
          >
            {PROMOTE_TARGETS.map((c) => (
              <option key={c.dir} value={c.dir}>
                {c.label}
              </option>
            ))}
          </select>
          <button
            className="wp-btn wp-btn-primary wp-btn-sm"
            disabled={promoteMut.isPending}
            onClick={() => promoteMut.mutate()}
          >
            <ArrowUpRight size={13} /> 转任务
          </button>
        </div>
      ) : null}

      {latestSessionRun &&
      (latestSessionRun.status === 'running' ||
        latestSessionRun.status === 'queued' ||
        latestSessionRun.status === 'paused' ||
        latestSessionRun.status === 'waiting_approval') ? (
        <div
          style={{
            padding: '7px 12px',
            background: '#FFFBEB',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 6,
            fontSize: 11.5,
          }}
        >
          <span>
            <strong>{latestSessionRun.teamId || latestSessionRun.agentId}</strong> · {latestSessionRun.status} (
            {latestSessionRun.stepCount}/{latestSessionRun.maxSteps})
          </span>
          <div style={{ display: 'flex', gap: 4 }}>
            {latestSessionRun.status === 'running' || latestSessionRun.status === 'queued' ? (
              <button
                className="wp-btn wp-btn-sm"
                title="暂停并存断点"
                onClick={() => runInterruptMut.mutate({ runId: latestSessionRun.id, signal: 'pause' })}
              >
                <Pause size={11} />
              </button>
            ) : null}
            {latestSessionRun.status === 'paused' ? (
              <button
                className="wp-btn wp-btn-pine wp-btn-sm"
                title="从断点恢复"
                onClick={() => runResumeMut.mutate(latestSessionRun.id)}
              >
                <Play size={11} />
              </button>
            ) : null}
            <button
              className="wp-btn wp-btn-sm"
              title="终止运行"
              onClick={() => runInterruptMut.mutate({ runId: latestSessionRun.id, signal: 'cancel' })}
            >
              <Square size={11} />
            </button>
          </div>
        </div>
      ) : null}

      <div style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {messages.length === 0 ? (
          <div className="wp-card-warm" style={{ fontSize: 12.5, color: 'var(--ink-2)' }}>
            <div style={{ fontWeight: 700, color: 'var(--ink)', marginBottom: 4 }}>
              与移动端共享同一条弹性对话流
            </div>
            输入灵感默认走 Fast Lane (&lt;2s) 秒记建卡；提及“调研 / 切入点 / 拆解”或勾选 Deep 模式，将自动唤醒 Python Worker 执行多步调研。
          </div>
        ) : (
          messages.map((m) => {
            const isUser = m.role === 'user';
            const isSystem = m.role === 'system';
            return (
              <div
                key={m.id}
                style={{
                  alignSelf: isUser ? 'flex-end' : 'stretch',
                  maxWidth: isUser ? '88%' : '100%',
                  background: isUser
                    ? 'var(--terra)'
                    : isSystem
                      ? 'var(--pine-soft)'
                      : 'var(--bg)',
                  color: isUser ? '#fff' : 'var(--ink)',
                  border: isUser ? 'none' : '1px solid var(--border)',
                  borderRadius: 10,
                  padding: '8px 10px',
                }}
              >
                <div style={{ fontSize: 10.5, opacity: 0.75, marginBottom: 3, fontWeight: 700 }}>
                  {isUser ? '你' : isSystem ? '系统事件' : 'AI 参谋'}
                </div>
                {isUser ? (
                  <div style={{ fontSize: 12.5, whiteSpace: 'pre-wrap' }}>{m.content}</div>
                ) : (
                  <>
                    {Array.isArray((m.metaJson as any)?.toolsUsed) &&
                    ((m.metaJson as any).toolsUsed as string[]).length > 0 ? (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 6 }}>
                        {((m.metaJson as any).toolsUsed as string[]).map((t, idx) => (
                          <span key={idx} className="wp-badge wp-badge-cobalt" style={{ fontSize: 10 }}>
                            <Wrench size={9} /> {t}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    <MarkdownBlock content={m.content} compact />
                  </>
                )}
              </div>
            );
          })
        )}
      </div>

      <div style={{ padding: 10, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 7 }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <select
            value={targetSelector}
            onChange={(e) => setTargetSelector(e.target.value)}
            style={{ flex: 1, fontSize: 11.5, padding: '4px 6px' }}
          >
            <option value="auto">智能路由（自动快/慢通道）</option>
            <optgroup label="单 Agent">
              {(runtimeOverview?.agents || []).map((a) => (
                <option key={a.id} value={`agent:${a.id}`}>
                  🤖 {a.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Agent Team">
              {(runtimeOverview?.teams || []).map((t) => (
                <option key={t.id} value={`team:${t.id}`}>
                  👥 {t.name} ({t.mode})
                </option>
              ))}
            </optgroup>
          </select>
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: 'var(--ink-2)', whiteSpace: 'nowrap' }}>
            <input
              type="checkbox"
              checked={forceDeep}
              onChange={(e) => setForceDeep(e.target.checked)}
            />
            <Sparkles size={12} color="var(--ochre)" />
            Deep
          </label>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <textarea
            rows={2}
            placeholder={
              latestSessionRun && latestSessionRun.status === 'running'
                ? 'Agent 运行中：直接发送消息可实时纠偏（Steer）...'
                : '发链接让 AI 下载总结，或直接安排任务...'
            }
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && input.trim()) {
                e.preventDefault();
                sendMut.mutate();
              }
            }}
            style={{ flex: 1, resize: 'none', fontSize: 12.5 }}
          />
          <button
            className="wp-btn wp-btn-primary"
            disabled={!input.trim() || sendMut.isPending}
            onClick={() => sendMut.mutate()}
          >
            <Send size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
