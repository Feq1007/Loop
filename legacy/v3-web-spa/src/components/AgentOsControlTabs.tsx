import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  X,
  Play,
  RefreshCw,
  ShieldCheck,
  GitBranch,
  Server,
  TrendingUp,
  Brain,
  Trash2,
  Edit3,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../api/client';
import { useUiStore } from '../stores/ui-store';

export function AgentOsExecutorsTab() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);
  const [testPrompt, setTestPrompt] = useState('在沙箱中验证外部 Harness 隔离执行与报告产物');
  const [targetExecutorId, setTargetExecutorId] = useState('local-process-harness');

  const { data: executors = [], isLoading } = useQuery({
    queryKey: ['os-executors'],
    queryFn: () => api.listExecutors(true),
    refetchInterval: 8000,
  });

  const testRunMut = useMutation({
    mutationFn: () =>
      api.startOrchestratedRun({
        prompt: testPrompt.trim(),
        agentId: 'general_executor_agent',
        preferredExecutor: targetExecutorId === 'builtin-python-langgraph' ? 'builtin' : 'external',
        preferredExecutorId: targetExecutorId || undefined,
      }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['os-executors'] });
      void queryClient.invalidateQueries({ queryKey: ['runtime-overview'] });
      pushToast({
        title: `已由 ${res.run.executorId} 接管执行`,
        body: `Run ${res.run.id.slice(-8)} · Snapshot ${res.snapshot.promptHash.slice(0, 10)}`,
        tone: 'pine',
      });
    },
    onError: (e) => pushToast({ title: '调度失败', body: (e as Error).message, tone: 'terra' }),
  });

  const sweepMut = useMutation({
    mutationFn: () => api.runReconcileSweep(),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['os-executors'] });
      void queryClient.invalidateQueries({ queryKey: ['os-proposals'] });
      pushToast({
        title: '对账巡检完成',
        body: `核验超时句柄 ${res.checkedStaleHandles} 个，清理过期提案 ${res.expiredProposalsCount} 条`,
        tone: 'pine',
      });
    },
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="wp-card" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <Server size={16} />
        <strong style={{ fontSize: 14 }}>Hybrid 执行器调度试跑</strong>
        <select
          value={targetExecutorId}
          onChange={(e) => setTargetExecutorId(e.target.value)}
          style={{ width: 240 }}
        >
          {executors.map((ex) => (
            <option key={ex.id} value={ex.id}>
              {ex.name} ({ex.kind})
            </option>
          ))}
        </select>
        <input
          value={testPrompt}
          onChange={(e) => setTestPrompt(e.target.value)}
          style={{ flex: 1, minWidth: 220 }}
          placeholder="输入交由 Orchestrator 混合路由执行的指令..."
        />
        <button
          className="wp-btn wp-btn-primary"
          disabled={!testPrompt.trim() || testRunMut.isPending}
          onClick={() => testRunMut.mutate()}
        >
          <Play size={13} /> 混合路由执行
        </button>
        <button
          className="wp-btn"
          disabled={sweepMut.isPending}
          onClick={() => sweepMut.mutate()}
        >
          <RefreshCw size={13} /> 立即对账巡检
        </button>
      </div>

      {isLoading ? (
        <div className="wp-card">正在探测执行器能力声明...</div>
      ) : (
        <div className="wp-grid-3">
          {executors.map((ex) => (
            <div key={ex.id} className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 14 }}>{ex.name}</strong>
                <span className={`wp-badge ${ex.healthy ? 'wp-badge-pine' : 'wp-badge-danger'}`}>
                  {ex.healthy ? 'Healthy' : 'Unhealthy'}
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                ID: <code>{ex.id}</code> · 类型: <b>{ex.kind}</b> · 隔离级: <b>{ex.capabilities.isolation}</b>
              </div>
              <div style={{ display: 'flex', gap: 10, fontSize: 12 }}>
                <span>并发槽: {ex.activeRuns}/{ex.capabilities.maxConcurrency}</span>
                <span>可靠性: {Math.round(ex.reliabilityScore * 100)}%</span>
                <span>延迟: {ex.latencyMs}ms</span>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                {ex.capabilities.streaming ? <span className="wp-badge wp-badge-cobalt">Streaming</span> : null}
                {ex.capabilities.resumable ? <span className="wp-badge wp-badge-pine">Resumable</span> : null}
                {ex.capabilities.steerable ? <span className="wp-badge wp-badge-pine">Steerable</span> : null}
                {ex.capabilities.supportsCancel ? <span className="wp-badge wp-badge-muted">Cancel</span> : null}
                {ex.capabilities.supportsArtifacts ? <span className="wp-badge wp-badge-ochre">Artifacts</span> : null}
                {ex.capabilities.supportsMcp ? <span className="wp-badge wp-badge-cobalt">MCP</span> : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AgentOsWorkflowsTab() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);
  const [ideaInput, setIdeaInput] = useState('三个月内系统提升架构设计与公开演讲能力');
  const [confirmTitle, setConfirmTitle] = useState('Q2 技术表达与架构布道跃升目标');

  const { data: workflows = [] } = useQuery({
    queryKey: ['os-workflows'],
    queryFn: api.listWorkflows,
  });

  const { data: wfRuns = [] } = useQuery({
    queryKey: ['os-workflow-runs'],
    queryFn: () => api.listWorkflowRuns(20),
    refetchInterval: 4000,
  });

  const startWfMut = useMutation({
    mutationFn: (workflowId: string) =>
      api.startWorkflowRun(workflowId, {
        input: {
          idea: ideaInput,
          goalTitle: confirmTitle,
          preferredExecutor: 'external',
        },
      }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['os-workflow-runs'] });
      void queryClient.invalidateQueries({ queryKey: ['os-proposals'] });
      pushToast({
        title: `工作流已启动 (${res.workflowRun.workflowId})`,
        body: `当前状态: ${res.workflowRun.status}`,
        tone: 'pine',
      });
    },
    onError: (e) => pushToast({ title: '启动失败', body: (e as Error).message, tone: 'terra' }),
  });

  const resumeWfMut = useMutation({
    mutationFn: (wfRunId: string) =>
      api.resumeWorkflowRun(wfRunId, {
        title: confirmTitle,
        description: `基于想法「${ideaInput}」确认立项`,
        priority: 1,
      }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['os-workflow-runs'] });
      void queryClient.invalidateQueries({ queryKey: ['os-proposals'] });
      pushToast({
        title: '已提交用户确认并推进工作流',
        body: `当前状态: ${res.workflowRun.status}`,
        tone: 'pine',
      });
    },
  });

  return (
    <div className="wp-grid-2">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <strong style={{ fontSize: 14 }}>
            <GitBranch size={14} style={{ marginRight: 6, verticalAlign: -2 }} />
            声明式核心工作流（Code-Controlled State Graph）
          </strong>
          <input
            value={ideaInput}
            onChange={(e) => setIdeaInput(e.target.value)}
            placeholder="输入测试想法 / 目标上下文..."
          />
          {workflows.map((wf) => (
            <div
              key={wf.id}
              style={{
                padding: 12,
                borderRadius: 12,
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>{wf.name}</strong>
                <button
                  className="wp-btn wp-btn-primary"
                  disabled={startWfMut.isPending}
                  onClick={() => startWfMut.mutate(wf.id)}
                >
                  <Play size={12} /> 启动实例
                </button>
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{wf.description}</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {(wf.nodesJson || []).map((n: any, i: number) => (
                  <span key={n.id} className="wp-badge wp-badge-muted">
                    {i + 1}. {n.id} ({n.type})
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <strong style={{ fontSize: 14 }}>工作流运行实例（{wfRuns.length}）</strong>
        {wfRuns.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>暂无工作流实例，可在左侧启动。</div>
        ) : (
          wfRuns.map((r) => (
            <div
              key={r.id}
              style={{
                padding: 10,
                borderRadius: 10,
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <b>{r.workflowId}</b>{' '}
                  <code style={{ fontSize: 11 }}>{r.id.slice(-8)}</code>
                </div>
                <span
                  className={`wp-badge ${
                    r.status === 'succeeded'
                      ? 'wp-badge-pine'
                      : r.status === 'waiting_for_user' || r.status === 'waiting_for_approval'
                        ? 'wp-badge-ochre'
                        : 'wp-badge-cobalt'
                  }`}
                >
                  {r.status}
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                当前节点: <code>{r.currentNodeId || '已完成'}</code> · 启动于 {r.startedAt.slice(0, 19).replace('T', ' ')}
              </div>
              {r.status === 'waiting_for_user' ? (
                <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                  <input
                    value={confirmTitle}
                    onChange={(e) => setConfirmTitle(e.target.value)}
                    placeholder="确认后的目标标题"
                    style={{ flex: 1 }}
                  />
                  <button
                    className="wp-btn wp-btn-primary"
                    disabled={resumeWfMut.isPending}
                    onClick={() => resumeWfMut.mutate(r.id)}
                  >
                    确认并推进
                  </button>
                </div>
              ) : null}
              {r.status === 'waiting_for_approval' ? (
                <div style={{ fontSize: 12, color: 'var(--ochre-700, #b45309)' }}>
                  ⏳ 已生成正式写入提案，请切至「提案防火墙」标签页审批落库。
                </div>
              ) : null}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function AgentOsProposalsTab() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);

  const { data: proposals = [], isLoading } = useQuery({
    queryKey: ['os-proposals'],
    queryFn: () => api.listProposals({ limit: 40 }),
    refetchInterval: 4000,
  });

  const approveMut = useMutation({
    mutationFn: (id: string) => api.approveProposal(id, 'Approved via Agent OS Console'),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['os-proposals'] });
      void queryClient.invalidateQueries({ queryKey: ['os-workflow-runs'] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['goals'] });
      pushToast({
        title: `提案已审批并落库 (${res.proposal.operation})`,
        tone: 'pine',
      });
    },
    onError: (e) => pushToast({ title: '审批执行被拦截', body: (e as Error).message, tone: 'terra' }),
  });

  const rejectMut = useMutation({
    mutationFn: (id: string) => api.rejectProposal(id, 'Rejected via Agent OS Console'),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['os-proposals'] });
      void queryClient.invalidateQueries({ queryKey: ['os-workflow-runs'] });
      pushToast({ title: '提案已驳回', tone: 'ochre' });
    },
  });

  return (
    <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong style={{ fontSize: 14.5 }}>
          <ShieldCheck size={15} style={{ marginRight: 6, verticalAlign: -2 }} />
          Proposal → Approval → Domain Command 写入防火墙
        </strong>
        <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
          所有模型/外部 Harness 写入必须校验 payloadHash + baseVersion 经审批后由领域服务落库
        </span>
      </div>

      {isLoading ? (
        <div>正在加载提案队列...</div>
      ) : proposals.length === 0 ? (
        <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>暂无业务变更提案。</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {proposals.map((p) => (
            <div
              key={p.id}
              style={{
                padding: 12,
                borderRadius: 12,
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="wp-badge wp-badge-cobalt">{p.riskLevel}</span>
                  <strong>{p.operation}</strong>
                  <code style={{ fontSize: 11 }}>{p.id.slice(-8)}</code>
                  <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                    hash: <code>{p.payloadHash.slice(0, 10)}</code>
                  </span>
                </div>
                <span
                  className={`wp-badge ${
                    p.status === 'executed'
                      ? 'wp-badge-pine'
                      : p.status === 'pending_approval'
                        ? 'wp-badge-ochre'
                        : 'wp-badge-danger'
                  }`}
                >
                  {p.status}
                </span>
              </div>
              <div style={{ fontSize: 12.5 }}>{p.rationale}</div>
              <pre
                style={{
                  margin: 0,
                  padding: 8,
                  borderRadius: 8,
                  background: 'rgba(15, 23, 42, 0.04)',
                  fontSize: 11.5,
                  overflowX: 'auto',
                }}
              >
                {JSON.stringify(p.payloadJson, null, 2)}
              </pre>
              {p.status === 'pending_approval' ? (
                <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                  <button
                    className="wp-btn wp-btn-primary"
                    disabled={approveMut.isPending}
                    onClick={() => approveMut.mutate(p.id)}
                  >
                    <Check size={13} /> 批准并落库
                  </button>
                  <button
                    className="wp-btn"
                    disabled={rejectMut.isPending}
                    onClick={() => rejectMut.mutate(p.id)}
                  >
                    <X size={13} /> 驳回
                  </button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AgentOsGrowthTab() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);
  const [evSummary, setEvSummary] = useState('');
  const [evValue, setEvValue] = useState(1);

  const { data: dims = [], isLoading } = useQuery({
    queryKey: ['os-growth-dimensions'],
    queryFn: api.listGrowthDimensions,
  });

  const addEvidenceMut = useMutation({
    mutationFn: (v: { dimensionId: string; indicatorId: string }) =>
      api.recordGrowthEvidence({
        dimensionId: v.dimensionId,
        indicatorId: v.indicatorId,
        value: evValue,
        summary: evSummary.trim() || '手动补充实践证据',
      }),
    onSuccess: () => {
      setEvSummary('');
      void queryClient.invalidateQueries({ queryKey: ['os-growth-dimensions'] });
      pushToast({ title: '已登记可追溯成长证据', tone: 'pine' });
    },
  });

  const evalMut = useMutation({
    mutationFn: (v: { dimensionId: string; propose: boolean }) =>
      api.evaluateGrowthDimension(v.dimensionId, {
        windowDays: 30,
        generateAdjustmentProposal: v.propose,
      }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['os-growth-dimensions'] });
      void queryClient.invalidateQueries({ queryKey: ['os-proposals'] });
      pushToast({
        title:
          res.assessment.score === null
            ? '证据不足（不伪造评分）'
            : `评估完成：${res.assessment.score} 分（置信度 ${Math.round(res.assessment.confidence * 100)}%）`,
        body: res.assessment.suggestedProposalId
          ? `已生成计划调整提案 ${res.assessment.suggestedProposalId.slice(-8)}，请前往提案防火墙审批`
          : res.assessment.narrative,
        tone: res.assessment.score === null ? 'ochre' : 'pine',
      });
    },
  });

  if (isLoading) return <div className="wp-card">正在加载个人成长评估模型...</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="wp-card" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <TrendingUp size={16} />
        <strong style={{ fontSize: 14 }}>Dimension → Indicator → Evidence → Assessment → Trend</strong>
        <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
          确定性公式算分 · 零证据绝不伪造分数 · 低分自动生成待审批调整提案
        </span>
      </div>

      <div className="wp-grid-3">
        {dims.map((d) => {
          const assess = d.latestAssessment;
          return (
            <div key={d.id} className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 14.5 }}>{d.name}</strong>
                <span className={`wp-badge ${d.sensitivity === 'sensitive' ? 'wp-badge-ochre' : 'wp-badge-cobalt'}`}>
                  {d.sensitivity === 'sensitive' ? '敏感隐私域' : '常规维度'}
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{d.description}</div>

              <div
                style={{
                  padding: 10,
                  borderRadius: 10,
                  background: 'rgba(16, 185, 129, 0.06)',
                  border: '1px solid rgba(16, 185, 129, 0.16)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <span style={{ fontSize: 22, fontWeight: 700 }}>
                    {assess ? (assess.score === null ? '暂无证据' : `${assess.score} 分`) : '未评估'}
                  </span>
                  <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                    证据 {d.recentEvidenceCount} 条
                    {assess ? ` · 置信 ${Math.round(assess.confidence * 100)}% (${assess.dataCompleteness})` : ''}
                  </span>
                </div>
                {assess ? (
                  <div style={{ fontSize: 11.5, marginTop: 4, color: 'var(--ink-secondary)' }}>
                    {assess.narrative}
                  </div>
                ) : null}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {d.indicators.map((ind) => (
                  <div
                    key={ind.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: 12,
                      padding: '6px 8px',
                      borderRadius: 8,
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div>
                      <b>{ind.name}</b> (目标 {ind.targetValue} {ind.unit} · 权重 {Math.round(ind.weight * 100)}%)
                    </div>
                    <button
                      className="wp-btn"
                      style={{ padding: '2px 8px', fontSize: 11 }}
                      disabled={addEvidenceMut.isPending}
                      onClick={() => addEvidenceMut.mutate({ dimensionId: d.id, indicatorId: ind.id })}
                    >
                      +1 证据
                    </button>
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  value={evSummary}
                  onChange={(e) => setEvSummary(e.target.value)}
                  placeholder="证据摘要（可选）"
                  style={{ flex: 1, fontSize: 12 }}
                />
                <input
                  type="number"
                  min={1}
                  value={evValue}
                  onChange={(e) => setEvValue(Number(e.target.value) || 1)}
                  style={{ width: 58, fontSize: 12 }}
                />
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  className="wp-btn wp-btn-primary"
                  style={{ flex: 1 }}
                  disabled={evalMut.isPending}
                  onClick={() => evalMut.mutate({ dimensionId: d.id, propose: false })}
                >
                  证据重算
                </button>
                <button
                  className="wp-btn"
                  style={{ flex: 1 }}
                  disabled={evalMut.isPending}
                  onClick={() => evalMut.mutate({ dimensionId: d.id, propose: true })}
                >
                  重算 + 调整提案
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function AgentOsMemoryTab() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);

  const [filterStatus, setFilterStatus] = useState<'all' | 'inferred' | 'user_confirmed' | 'rejected'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newScope, setNewScope] = useState('global');
  const [newType, setNewType] = useState<'semantic' | 'episodic' | 'procedural' | 'working'>('semantic');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');

  const { data: memories = [], isLoading } = useQuery({
    queryKey: ['os-memories', searchQuery],
    queryFn: () =>
      api.listMemories({
        query: searchQuery.trim() || undefined,
        confirmedOnly: false,
      }),
  });

  const filtered = memories.filter((m) =>
    filterStatus === 'all' ? true : m.confirmationStatus === filterStatus
  );

  const proposeMut = useMutation({
    mutationFn: () =>
      api.proposeMemoryCandidate({
        scope: newScope.trim() || 'global',
        type: newType,
        content: newContent.trim(),
      }),
    onSuccess: (res) => {
      setNewContent('');
      void queryClient.invalidateQueries({ queryKey: ['os-memories'] });
      pushToast({
        title: res.deduplicated ? '已存在相同记忆（自动去重）' : '已提交候选记忆（待确认）',
        body: res.conflictWithId ? `检测到与 ${res.conflictWithId.slice(-8)} 同域冲突，已隔离未覆盖` : undefined,
        tone: res.conflictWithId ? 'ochre' : 'pine',
      });
    },
    onError: (e) => pushToast({ title: '提交失败', body: (e as Error).message, tone: 'terra' }),
  });

  const confirmMut = useMutation({
    mutationFn: (v: { id: string; action: 'confirm' | 'reject' }) =>
      api.confirmMemory(v.id, { action: v.action }),
    onSuccess: (_, v) => {
      void queryClient.invalidateQueries({ queryKey: ['os-memories'] });
      void queryClient.invalidateQueries({ queryKey: ['memories'] });
      pushToast({ title: v.action === 'confirm' ? '已确认为长期记忆' : '已驳回候选记忆', tone: 'pine' });
    },
  });

  const correctMut = useMutation({
    mutationFn: (v: { id: string; content: string }) => api.correctMemory(v.id, v.content),
    onSuccess: () => {
      setEditingId(null);
      setEditText('');
      void queryClient.invalidateQueries({ queryKey: ['os-memories'] });
      void queryClient.invalidateQueries({ queryKey: ['memories'] });
      pushToast({ title: '已纠错并生成 supersedes 历史链', tone: 'pine' });
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => api.deleteMemory(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['os-memories'] });
      void queryClient.invalidateQueries({ queryKey: ['memories'] });
      pushToast({ title: '已彻底删除记忆并同步清理 FTS5 索引', tone: 'ochre' });
    },
  });

  const candidateCount = memories.filter((m) => m.confirmationStatus === 'inferred').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <strong style={{ fontSize: 14.5 }}>
            <Brain size={15} style={{ marginRight: 6, verticalAlign: -2 }} />
            个人记忆治理中心（Candidate → Conflict Check → Confirm / Correct / Delete）
          </strong>
          <span className="wp-badge wp-badge-ochre">待确认候选: {candidateCount}</span>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select value={newType} onChange={(e) => setNewType(e.target.value as any)} style={{ width: 140 }}>
            <option value="semantic">semantic (事实/偏好)</option>
            <option value="episodic">episodic (事件/决策)</option>
            <option value="procedural">procedural (有效方法)</option>
            <option value="working">working (工作记忆)</option>
          </select>
          <input
            value={newScope}
            onChange={(e) => setNewScope(e.target.value)}
            style={{ width: 120 }}
            placeholder="scope"
          />
          <input
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            style={{ flex: 1, minWidth: 220 }}
            placeholder="手动提交一条候选记忆（先进入 Candidate 隔离态，不直接污染事实库）..."
          />
          <button
            className="wp-btn wp-btn-primary"
            disabled={!newContent.trim() || proposeMut.isPending}
            onClick={() => proposeMut.mutate()}
          >
            提交候选
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 6 }}>
            {(
              [
                ['all', `全部 (${memories.length})`],
                ['inferred', `待确认候选 (${candidateCount})`],
                ['user_confirmed', '已确认事实'],
                ['rejected', '已驳回'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                className={`wp-btn wp-btn-sm ${filterStatus === k ? 'wp-btn-primary' : ''}`}
                onClick={() => setFilterStatus(k)}
              >
                {label}
              </button>
            ))}
          </div>
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="FTS5 全文检索记忆..."
            style={{ width: 220 }}
          />
        </div>
      </div>

      {isLoading ? (
        <div className="wp-card">正在加载记忆库...</div>
      ) : filtered.length === 0 ? (
        <div className="wp-card" style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
          当前筛选下暂无记忆条目。
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filtered.map((m) => (
            <div key={m.id} className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span className="wp-badge wp-badge-cobalt">{m.type}</span>
                  <span className="wp-badge wp-badge-muted">scope:{m.scope}</span>
                  <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                    来源: <code>{m.sourceType}</code> · 置信度: {Math.round((m.confidence || 0) * 100)}%
                  </span>
                </div>
                <span
                  className={`wp-badge ${
                    m.confirmationStatus === 'user_confirmed'
                      ? 'wp-badge-pine'
                      : m.confirmationStatus === 'inferred'
                        ? 'wp-badge-ochre'
                        : 'wp-badge-danger'
                  }`}
                >
                  {m.confirmationStatus === 'inferred'
                    ? 'Candidate 待确认'
                    : m.confirmationStatus === 'user_confirmed'
                      ? '已确认事实'
                      : '已驳回'}
                </span>
              </div>

              {(m as any).supersedesMemoryId && m.confirmationStatus === 'inferred' ? (
                <div style={{ fontSize: 11.5, color: '#b45309', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <AlertTriangle size={13} />
                  同域冲突提示：与已有确认记忆 <code>{String((m as any).supersedesMemoryId).slice(-8)}</code> 冲突，确认后将取代旧记录并保留历史。
                </div>
              ) : null}

              {editingId === m.id ? (
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    style={{ flex: 1 }}
                  />
                  <button
                    className="wp-btn wp-btn-primary wp-btn-sm"
                    disabled={!editText.trim() || correctMut.isPending}
                    onClick={() => correctMut.mutate({ id: m.id, content: editText })}
                  >
                    保存纠错
                  </button>
                  <button className="wp-btn wp-btn-sm" onClick={() => setEditingId(null)}>
                    取消
                  </button>
                </div>
              ) : (
                <div style={{ fontSize: 13.5, lineHeight: 1.55 }}>{m.content}</div>
              )}

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {m.confirmationStatus === 'inferred' ? (
                  <>
                    <button
                      className="wp-btn wp-btn-pine wp-btn-sm"
                      disabled={confirmMut.isPending}
                      onClick={() => confirmMut.mutate({ id: m.id, action: 'confirm' })}
                    >
                      <Check size={12} /> 确认为长期记忆
                    </button>
                    <button
                      className="wp-btn wp-btn-sm"
                      disabled={confirmMut.isPending}
                      onClick={() => confirmMut.mutate({ id: m.id, action: 'reject' })}
                    >
                      <X size={12} /> 驳回
                    </button>
                  </>
                ) : null}
                <button
                  className="wp-btn wp-btn-sm"
                  onClick={() => {
                    setEditingId(m.id);
                    setEditText(m.content);
                  }}
                >
                  <Edit3 size={12} /> 纠错
                </button>
                <button
                  className="wp-btn wp-btn-sm"
                  disabled={deleteMut.isPending}
                  onClick={() => deleteMut.mutate(m.id)}
                >
                  <Trash2 size={12} /> 彻底删除
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
