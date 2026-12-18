import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bot,
  Play,
  Pause,
  Square,
  Compass,
  Users,
  Wrench,
  CheckCircle2,
  AlertTriangle,
  Clock,
} from 'lucide-react';
import { api } from '../api/client';
import { useUiStore } from '../stores/ui-store';
import type { TaskDetailPayload } from '../types/api';
import { MarkdownBlock } from './MarkdownBlock';

function statusBadgeClass(st: string) {
  if (st === 'completed') return 'wp-badge-pine';
  if (st === 'running' || st === 'queued') return 'wp-badge-cobalt';
  if (st === 'paused' || st === 'waiting_approval') return 'wp-badge-ochre';
  if (st === 'failed' || st === 'canceled') return 'wp-badge-danger';
  return 'wp-badge-muted';
}

export function TaskAiRunnerPanel({ detail }: { detail: TaskDetailPayload }) {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);
  const task = detail.task;

  const [targetMode, setTargetMode] = useState<'agent' | 'team'>('agent');
  const [selectedAgentId, setSelectedAgentId] = useState('general_executor_agent');
  const [selectedTeamId, setSelectedTeamId] = useState('task_delivery_team');
  const [prompt, setPrompt] = useState('');
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [steerInput, setSteerInput] = useState('');

  const { data: overview } = useQuery({
    queryKey: ['runtime-overview'],
    queryFn: api.getRuntimeOverview,
  });

  const { data: taskRuns = [] } = useQuery({
    queryKey: ['runtime-runs', 'task', task.id],
    queryFn: () => api.listAgentRuns({ taskId: task.id, limit: 20 }),
    refetchInterval: 4000,
  });

  useEffect(() => {
    if (!selectedRunId && taskRuns.length > 0) {
      setSelectedRunId(taskRuns[0].id);
    }
  }, [selectedRunId, taskRuns]);

  const { data: runDetail } = useQuery({
    queryKey: ['runtime-run', selectedRunId],
    queryFn: () => api.getAgentRunDetail(selectedRunId!),
    enabled: Boolean(selectedRunId),
    refetchInterval: (q) => {
      const st = q.state.data?.run?.status;
      return st === 'running' || st === 'queued' ? 2000 : false;
    },
  });

  const startMut = useMutation({
    mutationFn: (customPrompt?: string) =>
      api.startAgentRun({
        taskId: task.id,
        agentId: targetMode === 'agent' ? selectedAgentId : undefined,
        teamId: targetMode === 'team' ? selectedTeamId : undefined,
        prompt: (customPrompt ?? prompt).trim(),
      }),
    onSuccess: (run) => {
      setPrompt('');
      setSelectedRunId(run.id);
      void queryClient.invalidateQueries({ queryKey: ['runtime-runs'] });
      pushToast({
        title: `已启动 ${run.teamId ? `团队 ${run.teamId}` : `Agent ${run.agentId}`}`,
        body: `Run ${run.id.slice(-8)} 正在执行工具链`,
        tone: 'pine',
      });
    },
    onError: (err) => pushToast({ title: '启动失败', body: (err as Error).message, tone: 'terra' }),
  });

  const interruptMut = useMutation({
    mutationFn: (vars: { runId: string; signal: 'pause' | 'cancel' | 'steer'; steeringNote?: string }) =>
      api.interruptAgentRun(vars.runId, { signal: vars.signal, steeringNote: vars.steeringNote }),
    onSuccess: (_, vars) => {
      if (vars.signal === 'steer') setSteerInput('');
      void queryClient.invalidateQueries({ queryKey: ['runtime-run', vars.runId] });
      void queryClient.invalidateQueries({ queryKey: ['runtime-runs'] });
      pushToast({
        title:
          vars.signal === 'pause'
            ? '已发送暂停断点信号'
            : vars.signal === 'cancel'
              ? '已终止运行'
              : '已注入实时纠偏指令',
        tone: vars.signal === 'cancel' ? 'terra' : 'ochre',
      });
    },
    onError: (err) => pushToast({ title: '控制失败', body: (err as Error).message, tone: 'terra' }),
  });

  const resumeMut = useMutation({
    mutationFn: (vars: { runId: string; steeringNote?: string }) =>
      api.resumeAgentRun(vars.runId, { steeringNote: vars.steeringNote }),
    onSuccess: (_, vars) => {
      setSteerInput('');
      void queryClient.invalidateQueries({ queryKey: ['runtime-run', vars.runId] });
      void queryClient.invalidateQueries({ queryKey: ['runtime-runs'] });
      pushToast({ title: '已从 Checkpointer 断点原地恢复', tone: 'pine' });
    },
    onError: (err) => pushToast({ title: '恢复失败', body: (err as Error).message, tone: 'terra' }),
  });

  const firstRefUrl = (task.referencesJson || [])[0]?.url;
  const activeRun = runDetail?.run;

  return (
    <div className="wp-grid-2">
      {/* Left: Dispatch + Run History */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15 }}>
              <Bot size={16} color="var(--terra)" /> 派发 Agent / Agent Team 真干活
            </strong>
            <div className="wp-tabs">
              <button
                className={`wp-tab ${targetMode === 'agent' ? 'active' : ''}`}
                onClick={() => setTargetMode('agent')}
              >
                单 Agent
              </button>
              <button
                className={`wp-tab ${targetMode === 'team' ? 'active' : ''}`}
                onClick={() => setTargetMode('team')}
              >
                <Users size={12} style={{ marginRight: 3, verticalAlign: -1 }} /> Agent Team
              </button>
            </div>
          </div>

          {targetMode === 'agent' ? (
            <select
              value={selectedAgentId}
              onChange={(e) => setSelectedAgentId(e.target.value)}
            >
              {(overview?.agents || []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.id}) · {a.tools.length} 工具
                </option>
              ))}
            </select>
          ) : (
            <select
              value={selectedTeamId}
              onChange={(e) => setSelectedTeamId(e.target.value)}
            >
              {(overview?.teams || []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.mode} · {t.members.length} 成员)
                </option>
              ))}
            </select>
          )}

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {firstRefUrl ? (
              <button
                className="wp-btn wp-btn-sm"
                onClick={() =>
                  setPrompt(`请下载并分析参考链接 ${firstRefUrl}，保存到当前任务目录、登记产物并整理关键要点写入 Markdown。`)
                }
              >
                📥 下载参考链接并整理要点
              </button>
            ) : null}
            <button
              className="wp-btn wp-btn-sm"
              onClick={() =>
                setPrompt('请结合我的已确认偏好记忆，将当前任务拆解为可执行待办清单（更新 todos）并运行确定性排期。')
              }
            >
              📋 拆解待办 & 排期
            </button>
            <button
              className="wp-btn wp-btn-sm"
              onClick={() =>
                setPrompt('请检查当前任务目录文件与历史知识库，总结当前卡点并产出下一步执行清单写入 notes/action_plan.md。')
              }
            >
              🔍 盘点目录 & 产出行动文档
            </button>
          </div>

          <textarea
            rows={3}
            placeholder="输入具体执行指令，例如：帮我下载 https://... 保存到任务目录，提取要点写成文档并更新待办..."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />

          <button
            className="wp-btn wp-btn-primary"
            disabled={!prompt.trim() || startMut.isPending}
            onClick={() => startMut.mutate(undefined)}
          >
            <Play size={14} /> 启动任务级 Agent 执行（支持工具调用与中断恢复）
          </button>
        </div>

        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <strong style={{ fontSize: 14.5 }}>本任务执行记录 ({taskRuns.length})</strong>
          {taskRuns.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
              暂无运行时记录。上方下发指令后，工具调用轨迹、子 Agent 委派与断点状态会实时呈现于此。
            </div>
          ) : (
            taskRuns.map((r) => (
              <div
                key={r.id}
                className="wp-row"
                style={{
                  cursor: 'pointer',
                  borderColor: selectedRunId === r.id ? 'var(--terra)' : 'var(--border)',
                  background: selectedRunId === r.id ? 'var(--terra-soft)' : 'var(--surface)',
                }}
                onClick={() => setSelectedRunId(r.id)}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span className={`wp-badge ${statusBadgeClass(r.status)}`}>{r.status}</span>
                    <strong style={{ fontSize: 12.5 }}>
                      {r.teamId ? `Team: ${r.teamId}` : r.agentId}
                    </strong>
                    <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                      {r.stepCount}/{r.maxSteps} 步
                    </span>
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: 'var(--ink-2)',
                      marginTop: 3,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {r.prompt}
                  </div>
                </div>
                <span style={{ fontSize: 11, color: 'var(--ink-muted)', flexShrink: 0 }}>
                  {r.startedAt.slice(11, 19)}
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Right: Live Step Trace & Interrupt Controls */}
      <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <strong style={{ fontSize: 15 }}>实时执行轨迹 & 会话中断控制</strong>
          {activeRun ? (
            <span className={`wp-badge ${statusBadgeClass(activeRun.status)}`}>
              {activeRun.status} · {activeRun.stepCount}/{activeRun.maxSteps}
            </span>
          ) : null}
        </div>

        {!activeRun ? (
          <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
            点击左侧任意一次运行记录，查看实时推理步、工具入参/出参、子 Agent 协作与断点控制。
          </div>
        ) : (
          <>
            {/* Live Interrupt / Pause / Steer / Resume / Cancel Bar */}
            {(activeRun.status === 'running' ||
              activeRun.status === 'queued' ||
              activeRun.status === 'paused' ||
              activeRun.status === 'waiting_approval') ? (
              <div className="wp-card-warm" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {activeRun.status === 'running' || activeRun.status === 'queued' ? (
                    <button
                      className="wp-btn wp-btn-sm"
                      disabled={interruptMut.isPending}
                      onClick={() => interruptMut.mutate({ runId: activeRun.id, signal: 'pause' })}
                    >
                      <Pause size={13} /> 暂停并存断点
                    </button>
                  ) : null}
                  {activeRun.status === 'paused' ? (
                    <button
                      className="wp-btn wp-btn-pine wp-btn-sm"
                      disabled={resumeMut.isPending}
                      onClick={() =>
                        resumeMut.mutate({ runId: activeRun.id, steeringNote: steerInput.trim() || undefined })
                      }
                    >
                      <Play size={13} /> 从断点继续
                    </button>
                  ) : null}
                  <button
                    className="wp-btn wp-btn-sm"
                    style={{ color: 'var(--danger)' }}
                    disabled={interruptMut.isPending}
                    onClick={() => interruptMut.mutate({ runId: activeRun.id, signal: 'cancel' })}
                  >
                    <Square size={12} /> 终止运行
                  </button>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    style={{ flex: 1, fontSize: 12 }}
                    placeholder={
                      activeRun.status === 'paused'
                        ? '恢复时附带的新纠偏指示（可选）...'
                        : '运行中实时纠偏指令（将在下一步注入推理流）...'
                    }
                    value={steerInput}
                    onChange={(e) => setSteerInput(e.target.value)}
                  />
                  {activeRun.status === 'running' || activeRun.status === 'queued' ? (
                    <button
                      className="wp-btn wp-btn-cobalt wp-btn-sm"
                      disabled={!steerInput.trim() || interruptMut.isPending}
                      onClick={() =>
                        interruptMut.mutate({
                          runId: activeRun.id,
                          signal: 'steer',
                          steeringNote: steerInput.trim(),
                        })
                      }
                    >
                      <Compass size={13} /> 实时纠偏
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Child Runs */}
            {(runDetail?.childRuns || []).length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-2)' }}>
                  委派子 Agent 运行 ({runDetail!.childRuns.length})
                </div>
                {runDetail!.childRuns.map((cr) => (
                  <div
                    key={cr.id}
                    className="wp-row"
                    style={{ padding: '6px 10px', cursor: 'pointer' }}
                    onClick={() => setSelectedRunId(cr.id)}
                  >
                    <span style={{ fontSize: 12 }}>
                      <Users size={12} style={{ marginRight: 5, verticalAlign: -1 }} />
                      <strong>{cr.agentId}</strong> · {cr.prompt.slice(0, 48)}
                    </span>
                    <span className={`wp-badge ${statusBadgeClass(cr.status)}`}>{cr.status}</span>
                  </div>
                ))}
              </div>
            ) : null}

            {/* Step Timeline */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 420, overflowY: 'auto' }}>
              {(runDetail?.steps || []).map((st) => (
                <div
                  key={st.id}
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: 9,
                    padding: '8px 10px',
                    background:
                      st.stepType === 'error'
                        ? '#FEF2F2'
                        : st.stepType === 'interrupt'
                          ? '#FFFBEB'
                          : st.stepType === 'final'
                            ? 'var(--pine-soft)'
                            : 'var(--bg)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700 }}>
                      {st.stepType === 'tool_call' || st.stepType === 'tool_result' ? (
                        <Wrench size={12} color="var(--cobalt)" />
                      ) : st.stepType === 'final' ? (
                        <CheckCircle2 size={12} color="var(--pine)" />
                      ) : st.stepType === 'error' || st.stepType === 'interrupt' ? (
                        <AlertTriangle size={12} color="var(--ochre)" />
                      ) : (
                        <Clock size={12} color="var(--ink-muted)" />
                      )}
                      <span>
                        #{st.stepNo} [{st.stepType}] {st.toolName ? `· ${st.toolName}` : ''}
                      </span>
                    </div>
                    {st.durationMs != null ? (
                      <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{st.durationMs}ms</span>
                    ) : null}
                  </div>
                  <div style={{ fontSize: 12, marginTop: 4, color: 'var(--ink)' }}>{st.summary}</div>
                  {st.inputJson ? (
                    <pre className="wp-code" style={{ fontSize: 11, marginTop: 6, maxHeight: 120 }}>
                      {JSON.stringify(st.inputJson, null, 2)}
                    </pre>
                  ) : null}
                  {st.outputJson ? (
                    <pre className="wp-code" style={{ fontSize: 11, marginTop: 6, maxHeight: 150 }}>
                      {JSON.stringify(st.outputJson, null, 2)}
                    </pre>
                  ) : null}
                </div>
              ))}
            </div>

            {activeRun.summary ? (
              <div className="wp-card-warm">
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-2)', marginBottom: 4 }}>
                  最终交付摘要
                </div>
                <MarkdownBlock content={activeRun.summary} compact />
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
