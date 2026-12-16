import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Cpu,
  Bot,
  Users,
  BookMarked,
  Wrench,
  Play,
  Pause,
  Square,
  Compass,
  Plus,
  Trash2,
  Save,
  Server,
  GitBranch,
  ShieldCheck,
  TrendingUp,
  Brain,
} from 'lucide-react';
import { api } from '../api/client';
import { useUiStore } from '../stores/ui-store';
import { MarkdownBlock } from '../components/MarkdownBlock';
import {
  AgentOsExecutorsTab,
  AgentOsGrowthTab,
  AgentOsMemoryTab,
  AgentOsProposalsTab,
  AgentOsWorkflowsTab,
} from '../components/AgentOsControlTabs';

type RuntimeTab = 'runs' | 'executors' | 'workflows' | 'proposals' | 'memories' | 'growth' | 'agents' | 'teams' | 'skills' | 'tools';

function runBadge(st: string) {
  if (st === 'completed') return 'wp-badge-pine';
  if (st === 'running' || st === 'queued') return 'wp-badge-cobalt';
  if (st === 'paused' || st === 'waiting_approval') return 'wp-badge-ochre';
  if (st === 'failed' || st === 'canceled') return 'wp-badge-danger';
  return 'wp-badge-muted';
}

export function AiRuntimePage() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);

  const [tab, setTab] = useState<RuntimeTab>('runs');

  const { data: overview, isLoading } = useQuery({
    queryKey: ['runtime-overview'],
    queryFn: api.getRuntimeOverview,
    refetchInterval: tab === 'runs' ? 4000 : false,
  });

  // --- Runs State ---
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [quickTarget, setQuickTarget] = useState('agent:general_executor_agent');
  const [quickPrompt, setQuickPrompt] = useState('');
  const [steerText, setSteerText] = useState('');

  useEffect(() => {
    if (!selectedRunId && (overview?.recentRuns || []).length > 0) {
      setSelectedRunId(overview!.recentRuns[0].id);
    }
  }, [selectedRunId, overview]);

  const { data: runDetail } = useQuery({
    queryKey: ['runtime-run', selectedRunId],
    queryFn: () => api.getAgentRunDetail(selectedRunId!),
    enabled: Boolean(selectedRunId),
    refetchInterval: (q) => {
      const st = q.state.data?.run?.status;
      return st === 'running' || st === 'queued' ? 2000 : false;
    },
  });

  // --- Agent Editor State ---
  const [agentId, setAgentId] = useState('');
  const [agentName, setAgentName] = useState('');
  const [agentDesc, setAgentDesc] = useState('');
  const [agentPrompt, setAgentPrompt] = useState('');
  const [agentSkills, setAgentSkills] = useState('url-ingest-and-download');
  const [agentTools, setAgentTools] = useState('net.fetch_url, net.download_url, vault.write_file, workbench.artifacts.register');
  const [agentScopes, setAgentScopes] = useState('global');
  const [agentInterruptBefore, setAgentInterruptBefore] = useState('');
  const [agentMaxSteps, setAgentMaxSteps] = useState(10);

  // --- Team Editor State ---
  const [teamId, setTeamId] = useState('');
  const [teamName, setTeamName] = useState('');
  const [teamDesc, setTeamDesc] = useState('');
  const [teamMode, setTeamMode] = useState<'supervisor' | 'parallel_fanout' | 'pipeline'>('supervisor');
  const [teamLead, setTeamLead] = useState('general_executor_agent');
  const [teamMembersText, setTeamMembersText] = useState(
    'research_subagent|资料调研|抓取网页并检索本地知识库\nmedia_downloader_agent|链接下载|下载参考链接并登记产物'
  );

  // --- Skill Editor State ---
  const [skillId, setSkillId] = useState('');
  const [skillName, setSkillName] = useState('');
  const [skillDesc, setSkillDesc] = useState('');
  const [skillTags, setSkillTags] = useState('custom');
  const [skillTools, setSkillTools] = useState('net.fetch_url, vault.write_file');
  const [skillContent, setSkillContent] = useState('# 技能执行步骤\n\n1. 先读取当前任务上下文...\n2. 调用对应工具完成交付...');

  // --- Custom Tool Editor State ---
  const [toolName, setToolName] = useState('');
  const [toolDesc, setToolDesc] = useState('');
  const [toolType, setToolType] = useState<'http_webhook' | 'shell_template'>('http_webhook');
  const [toolRisk, setToolRisk] = useState<'R0' | 'R1' | 'R2' | 'R3'>('R1');
  const [toolConfigJson, setToolConfigJson] = useState(
    '{\n  "url": "https://httpbin.org/post",\n  "method": "POST"\n}'
  );
  const [toolSchemaJson, setToolSchemaJson] = useState(
    '{\n  "type": "object",\n  "properties": {\n    "query": { "type": "string", "description": "入参内容" }\n  },\n  "required": ["query"]\n}'
  );

  // --- Mutations ---
  const startRunMut = useMutation({
    mutationFn: () => {
      const isTeam = quickTarget.startsWith('team:');
      return api.startAgentRun({
        agentId: isTeam ? undefined : quickTarget.replace(/^agent:/, ''),
        teamId: isTeam ? quickTarget.replace(/^team:/, '') : undefined,
        prompt: quickPrompt.trim(),
      });
    },
    onSuccess: (r) => {
      setQuickPrompt('');
      setSelectedRunId(r.id);
      void queryClient.invalidateQueries({ queryKey: ['runtime-overview'] });
      pushToast({ title: `已派发运行 ${r.id.slice(-8)}`, tone: 'pine' });
    },
    onError: (e) => pushToast({ title: '派发失败', body: (e as Error).message, tone: 'terra' }),
  });

  const interruptMut = useMutation({
    mutationFn: (v: { runId: string; signal: 'pause' | 'cancel' | 'steer'; steeringNote?: string }) =>
      api.interruptAgentRun(v.runId, { signal: v.signal, steeringNote: v.steeringNote }),
    onSuccess: (_, v) => {
      if (v.signal === 'steer') setSteerText('');
      void queryClient.invalidateQueries({ queryKey: ['runtime-run', v.runId] });
      void queryClient.invalidateQueries({ queryKey: ['runtime-overview'] });
      pushToast({ title: `已发送 ${v.signal} 中断信号`, tone: 'ochre' });
    },
    onError: (e) => pushToast({ title: '控制失败', body: (e as Error).message, tone: 'terra' }),
  });

  const resumeMut = useMutation({
    mutationFn: (v: { runId: string; steeringNote?: string }) =>
      api.resumeAgentRun(v.runId, { steeringNote: v.steeringNote }),
    onSuccess: (_, v) => {
      setSteerText('');
      void queryClient.invalidateQueries({ queryKey: ['runtime-run', v.runId] });
      void queryClient.invalidateQueries({ queryKey: ['runtime-overview'] });
      pushToast({ title: '已从断点恢复执行', tone: 'pine' });
    },
    onError: (e) => pushToast({ title: '恢复失败', body: (e as Error).message, tone: 'terra' }),
  });

  const saveAgentMut = useMutation({
    mutationFn: () =>
      api.saveRuntimeAgent({
        id: agentId.trim(),
        name: agentName.trim(),
        description: agentDesc.trim(),
        systemPrompt: agentPrompt,
        skills: agentSkills.split(',').map((s) => s.trim()).filter(Boolean),
        tools: agentTools.split(',').map((s) => s.trim()).filter(Boolean),
        memoryScopes: agentScopes.split(',').map((s) => s.trim()).filter(Boolean),
        interruptBefore: agentInterruptBefore.split(',').map((s) => s.trim()).filter(Boolean),
        budget: { maxSteps: agentMaxSteps, maxRuntimeSeconds: 240, maxToolCalls: 20 },
      }),
    onSuccess: (a) => {
      void queryClient.invalidateQueries({ queryKey: ['runtime-overview'] });
      pushToast({ title: `Agent ${a.id} 已保存并热生效`, tone: 'pine' });
    },
    onError: (e) => pushToast({ title: '保存失败', body: (e as Error).message, tone: 'terra' }),
  });

  const delAgentMut = useMutation({
    mutationFn: (id: string) => api.deleteRuntimeAgent(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['runtime-overview'] });
      pushToast({ title: '自定义 Agent 已删除', tone: 'ochre' });
    },
  });

  const saveTeamMut = useMutation({
    mutationFn: () => {
      const members = teamMembersText
        .split('\n')
        .map((ln) => ln.trim())
        .filter(Boolean)
        .map((ln) => {
          const [mId, role, rule] = ln.split('|').map((p) => p.trim());
          return { agentId: mId, role: role || mId, handoffRule: rule || '' };
        });
      return api.saveRuntimeTeam({
        id: teamId.trim(),
        name: teamName.trim(),
        description: teamDesc.trim(),
        mode: teamMode,
        leadAgent: teamLead,
        members,
      });
    },
    onSuccess: (t) => {
      void queryClient.invalidateQueries({ queryKey: ['runtime-overview'] });
      pushToast({ title: `Agent Team ${t.id} 已保存并热生效`, tone: 'pine' });
    },
    onError: (e) => pushToast({ title: '保存失败', body: (e as Error).message, tone: 'terra' }),
  });

  const delTeamMut = useMutation({
    mutationFn: (id: string) => api.deleteRuntimeTeam(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['runtime-overview'] });
      pushToast({ title: '团队配置已删除', tone: 'ochre' });
    },
  });

  const saveSkillMut = useMutation({
    mutationFn: () =>
      api.saveRuntimeSkill({
        id: skillId.trim(),
        name: skillName.trim(),
        description: skillDesc.trim(),
        tags: skillTags.split(',').map((s) => s.trim()).filter(Boolean),
        requiredTools: skillTools.split(',').map((s) => s.trim()).filter(Boolean),
        content: skillContent,
      }),
    onSuccess: (sk) => {
      void queryClient.invalidateQueries({ queryKey: ['runtime-overview'] });
      pushToast({ title: `Skill ${sk.id} 已写入 Markdown 并热生效`, tone: 'pine' });
    },
    onError: (e) => pushToast({ title: '保存失败', body: (e as Error).message, tone: 'terra' }),
  });

  const delSkillMut = useMutation({
    mutationFn: (id: string) => api.deleteRuntimeSkill(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['runtime-overview'] });
      pushToast({ title: '自定义 Skill 已删除', tone: 'ochre' });
    },
  });

  const saveToolMut = useMutation({
    mutationFn: () =>
      api.saveCustomTool({
        name: toolName.trim(),
        description: toolDesc.trim(),
        toolType,
        riskLevel: toolRisk,
        configJson: JSON.parse(toolConfigJson),
        schemaJson: JSON.parse(toolSchemaJson),
      }),
    onSuccess: () => {
      setToolName('');
      setToolDesc('');
      void queryClient.invalidateQueries({ queryKey: ['runtime-overview'] });
      pushToast({ title: '自定义工具已注册并挂载至工具池', tone: 'pine' });
    },
    onError: (e) => pushToast({ title: '注册失败', body: (e as Error).message, tone: 'terra' }),
  });

  const delToolMut = useMutation({
    mutationFn: (id: string) => api.deleteCustomTool(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['runtime-overview'] });
      pushToast({ title: '自定义工具已删除', tone: 'ochre' });
    },
  });

  if (isLoading || !overview) {
    return <div className="wp-card">正在加载 AI 运行时基础设施...</div>;
  }

  const activeRun = runDetail?.run;

  return (
    <>
      <div className="wp-page-header">
        <div>
          <h1 className="wp-page-title">AI 操作系统中心（Agent OS v2.0）</h1>
          <div className="wp-page-sub">
            Hybrid 执行器路由 · 显式工作流 · Proposal 防火墙 · 技能 ({overview.skills.length}) · 工具 ({overview.tools.length}) · Agent ({overview.agents.length}) · Team ({overview.teams.length})
          </div>
        </div>
        <div className="wp-tabs">
          <button className={`wp-tab ${tab === 'runs' ? 'active' : ''}`} onClick={() => setTab('runs')}>
            <Cpu size={13} style={{ marginRight: 4, verticalAlign: -2 }} />
            运行 & 中断
          </button>
          <button className={`wp-tab ${tab === 'executors' ? 'active' : ''}`} onClick={() => setTab('executors')}>
            <Server size={13} style={{ marginRight: 4, verticalAlign: -2 }} />
            执行器
          </button>
          <button className={`wp-tab ${tab === 'workflows' ? 'active' : ''}`} onClick={() => setTab('workflows')}>
            <GitBranch size={13} style={{ marginRight: 4, verticalAlign: -2 }} />
            工作流
          </button>
          <button className={`wp-tab ${tab === 'proposals' ? 'active' : ''}`} onClick={() => setTab('proposals')}>
            <ShieldCheck size={13} style={{ marginRight: 4, verticalAlign: -2 }} />
            提案防火墙
          </button>
          <button className={`wp-tab ${tab === 'memories' ? 'active' : ''}`} onClick={() => setTab('memories')}>
            <Brain size={13} style={{ marginRight: 4, verticalAlign: -2 }} />
            记忆治理
          </button>
          <button className={`wp-tab ${tab === 'growth' ? 'active' : ''}`} onClick={() => setTab('growth')}>
            <TrendingUp size={13} style={{ marginRight: 4, verticalAlign: -2 }} />
            成长评估
          </button>
          <button className={`wp-tab ${tab === 'agents' ? 'active' : ''}`} onClick={() => setTab('agents')}>
            <Bot size={13} style={{ marginRight: 4, verticalAlign: -2 }} />
            Agents
          </button>
          <button className={`wp-tab ${tab === 'teams' ? 'active' : ''}`} onClick={() => setTab('teams')}>
            <Users size={13} style={{ marginRight: 4, verticalAlign: -2 }} />
            Agent Teams
          </button>
          <button className={`wp-tab ${tab === 'skills' ? 'active' : ''}`} onClick={() => setTab('skills')}>
            <BookMarked size={13} style={{ marginRight: 4, verticalAlign: -2 }} />
            技能库
          </button>
          <button className={`wp-tab ${tab === 'tools' ? 'active' : ''}`} onClick={() => setTab('tools')}>
            <Wrench size={13} style={{ marginRight: 4, verticalAlign: -2 }} />
            工具池
          </button>
        </div>
      </div>

      {/* TAB 1: Runs & Session Interrupt / Recovery */}
      {tab === 'runs' ? (
        <div className="wp-grid-2">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <strong style={{ fontSize: 14.5 }}>快速派发测试 / 全局任务执行</strong>
              <select value={quickTarget} onChange={(e) => setQuickTarget(e.target.value)}>
                <optgroup label="单 Agent">
                  {overview.agents.map((a) => (
                    <option key={a.id} value={`agent:${a.id}`}>
                      🤖 {a.name} ({a.id})
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Agent Team">
                  {overview.teams.map((t) => (
                    <option key={t.id} value={`team:${t.id}`}>
                      👥 {t.name} ({t.mode})
                    </option>
                  ))}
                </optgroup>
              </select>
              <textarea
                rows={3}
                placeholder="例如：帮我下载 https://example.com 并整理核心摘要保存为文档..."
                value={quickPrompt}
                onChange={(e) => setQuickPrompt(e.target.value)}
              />
              <button
                className="wp-btn wp-btn-primary"
                disabled={!quickPrompt.trim() || startRunMut.isPending}
                onClick={() => startRunMut.mutate()}
              >
                <Play size={14} /> 立即派发执行
              </button>
            </div>

            <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <strong style={{ fontSize: 14.5 }}>最近运行实例 ({overview.recentRuns.length})</strong>
              {overview.recentRuns.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>暂无运行记录</div>
              ) : (
                overview.recentRuns.map((r) => (
                  <div
                    key={r.id}
                    className="wp-row"
                    style={{
                      cursor: 'pointer',
                      borderColor: selectedRunId === r.id ? 'var(--terra)' : 'var(--border)',
                    }}
                    onClick={() => setSelectedRunId(r.id)}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span className={`wp-badge ${runBadge(r.status)}`}>{r.status}</span>
                        <strong style={{ fontSize: 12.5 }}>
                          {r.teamId ? `Team:${r.teamId}` : r.agentId}
                        </strong>
                        {r.parentRunId ? <span className="wp-badge wp-badge-muted">子Agent</span> : null}
                        <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                          {r.stepCount}/{r.maxSteps}步
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--ink-2)', marginTop: 2 }}>
                        {r.prompt.slice(0, 72)}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <strong style={{ fontSize: 15 }}>运行详情、轨迹与断点中断控制</strong>
            {!activeRun ? (
              <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>选择左侧运行实例查看完整轨迹。</div>
            ) : (
              <>
                <div className="wp-card-warm" style={{ fontSize: 12.5 }}>
                  <div>
                    <strong>Run ID:</strong> <code>{activeRun.id}</code> · <strong>Thread:</strong>{' '}
                    <code>{activeRun.threadId}</code>
                  </div>
                  <div style={{ marginTop: 4 }}>
                    <strong>状态:</strong> <span className={`wp-badge ${runBadge(activeRun.status)}`}>{activeRun.status}</span>{' '}
                    · <strong>模式:</strong> {activeRun.mode} · <strong>控制信号:</strong> {activeRun.controlSignal}
                  </div>
                </div>

                {(activeRun.status === 'running' ||
                  activeRun.status === 'queued' ||
                  activeRun.status === 'paused' ||
                  activeRun.status === 'waiting_approval') ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {activeRun.status === 'running' || activeRun.status === 'queued' ? (
                        <button
                          className="wp-btn wp-btn-sm"
                          onClick={() => interruptMut.mutate({ runId: activeRun.id, signal: 'pause' })}
                        >
                          <Pause size={13} /> 暂停并保存断点
                        </button>
                      ) : null}
                      {activeRun.status === 'paused' ? (
                        <button
                          className="wp-btn wp-btn-pine wp-btn-sm"
                          onClick={() =>
                            resumeMut.mutate({ runId: activeRun.id, steeringNote: steerText.trim() || undefined })
                          }
                        >
                          <Play size={13} /> 断点恢复
                        </button>
                      ) : null}
                      <button
                        className="wp-btn wp-btn-sm"
                        style={{ color: 'var(--danger)' }}
                        onClick={() => interruptMut.mutate({ runId: activeRun.id, signal: 'cancel' })}
                      >
                        <Square size={12} /> 终止运行
                      </button>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        style={{ flex: 1, fontSize: 12 }}
                        placeholder="输入实时纠偏（Steer）或恢复附加指令..."
                        value={steerText}
                        onChange={(e) => setSteerText(e.target.value)}
                      />
                      {activeRun.status === 'running' || activeRun.status === 'queued' ? (
                        <button
                          className="wp-btn wp-btn-cobalt wp-btn-sm"
                          disabled={!steerText.trim()}
                          onClick={() =>
                            interruptMut.mutate({
                              runId: activeRun.id,
                              signal: 'steer',
                              steeringNote: steerText.trim(),
                            })
                          }
                        >
                          <Compass size={13} /> 实时纠偏
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 420, overflowY: 'auto' }}>
                  {(runDetail?.steps || []).map((s) => (
                    <div key={s.id} className="wp-card-warm" style={{ fontSize: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                        <span>
                          #{s.stepNo} [{s.stepType}] {s.toolName || ''}
                        </span>
                        {s.durationMs != null ? <span>{s.durationMs}ms</span> : null}
                      </div>
                      <div style={{ marginTop: 3 }}>{s.summary}</div>
                      {s.outputJson ? (
                        <pre className="wp-code" style={{ fontSize: 11, marginTop: 4, maxHeight: 120 }}>
                          {JSON.stringify(s.outputJson, null, 2)}
                        </pre>
                      ) : null}
                    </div>
                  ))}
                </div>

                {activeRun.summary ? (
                  <div className="wp-card-warm">
                    <MarkdownBlock content={activeRun.summary} compact />
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>
      ) : null}

      {/* TAB 2: Agents CRUD */}
      {tab === 'agents' ? (
        <div className="wp-grid-2">
          <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <strong style={{ fontSize: 15 }}>已注册 Agents ({overview.agents.length})</strong>
            {overview.agents.map((a) => (
              <div key={a.id} className="wp-card-warm" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <strong>{a.name}</strong> <code style={{ fontSize: 11 }}>{a.id}</code>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <span className={`wp-badge ${a.source === 'runtime' ? 'wp-badge-cobalt' : 'wp-badge-terra'}`}>
                      {a.source}
                    </span>
                    {a.editable ? (
                      <>
                        <button
                          className="wp-btn wp-btn-sm"
                          onClick={() => {
                            setAgentId(a.id);
                            setAgentName(a.name);
                            setAgentDesc(a.description);
                            setAgentPrompt(a.systemPrompt);
                            setAgentSkills(a.skills.join(', '));
                            setAgentTools(a.tools.join(', '));
                            setAgentScopes(a.memoryScopes.join(', '));
                            setAgentInterruptBefore(a.interruptBefore.join(', '));
                            setAgentMaxSteps(a.budget.maxSteps);
                          }}
                        >
                          编辑
                        </button>
                        <button
                          className="wp-btn wp-btn-sm"
                          onClick={() => delAgentMut.mutate(a.id)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-2)' }}>{a.description}</div>
                <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                  Skills: {a.skills.join(', ') || '无'} · Tools: {a.tools.length} 个 · 步数上限: {a.budget.maxSteps}
                </div>
              </div>
            ))}
          </div>

          <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <strong style={{ fontSize: 15 }}>
              <Plus size={15} style={{ verticalAlign: -2 }} /> 创建 / 编辑自定义 Agent (YAML 热加载)
            </strong>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input placeholder="Agent ID（如 research_writer）" value={agentId} onChange={(e) => setAgentId(e.target.value)} />
              <input placeholder="展示名称" value={agentName} onChange={(e) => setAgentName(e.target.value)} />
            </div>
            <input placeholder="一句话职责描述" value={agentDesc} onChange={(e) => setAgentDesc(e.target.value)} />
            <textarea rows={4} placeholder="System Prompt..." value={agentPrompt} onChange={(e) => setAgentPrompt(e.target.value)} />
            <input placeholder="挂载 Skills（逗号分隔）" value={agentSkills} onChange={(e) => setAgentSkills(e.target.value)} />
            <input placeholder="允许 Tools（逗号分隔，填 * 挂载全部）" value={agentTools} onChange={(e) => setAgentTools(e.target.value)} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 100px', gap: 8 }}>
              <input placeholder="记忆作用域（如 global）" value={agentScopes} onChange={(e) => setAgentScopes(e.target.value)} />
              <input placeholder="interrupt_before 工具" value={agentInterruptBefore} onChange={(e) => setAgentInterruptBefore(e.target.value)} />
              <input type="number" value={agentMaxSteps} onChange={(e) => setAgentMaxSteps(Number(e.target.value || 10))} title="最大步数" />
            </div>
            <button
              className="wp-btn wp-btn-primary"
              disabled={!agentId.trim() || !agentName.trim() || saveAgentMut.isPending}
              onClick={() => saveAgentMut.mutate()}
            >
              <Save size={14} /> 保存 Agent Profile 到 runtime/agents/
            </button>
          </div>
        </div>
      ) : null}

      {/* TAB 3: Agent Teams CRUD */}
      {tab === 'teams' ? (
        <div className="wp-grid-2">
          <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <strong style={{ fontSize: 15 }}>已配置 Agent Teams ({overview.teams.length})</strong>
            {overview.teams.map((t) => (
              <div key={t.id} className="wp-card-warm" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <strong>{t.name}</strong> <code style={{ fontSize: 11 }}>{t.id}</code>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <span className="wp-badge wp-badge-pine">{t.mode}</span>
                    <button
                      className="wp-btn wp-btn-sm"
                      onClick={() => {
                        setTeamId(t.id);
                        setTeamName(t.name);
                        setTeamDesc(t.description);
                        setTeamMode(t.mode);
                        setTeamLead(t.leadAgent);
                        setTeamMembersText(
                          t.members.map((m) => `${m.agentId}|${m.role}|${m.handoffRule}`).join('\n')
                        );
                      }}
                    >
                      编辑
                    </button>
                    <button className="wp-btn wp-btn-sm" onClick={() => delTeamMut.mutate(t.id)}>
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-2)' }}>{t.description}</div>
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                  Lead: <code>{t.leadAgent}</code> · 成员:{' '}
                  {t.members.map((m) => `${m.agentId}(${m.role})`).join(' / ')}
                </div>
              </div>
            ))}
          </div>

          <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <strong style={{ fontSize: 15 }}>创建 / 编辑 Agent Team</strong>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input placeholder="Team ID（如 content_squad）" value={teamId} onChange={(e) => setTeamId(e.target.value)} />
              <input placeholder="团队名称" value={teamName} onChange={(e) => setTeamName(e.target.value)} />
            </div>
            <input placeholder="团队定位说明" value={teamDesc} onChange={(e) => setTeamDesc(e.target.value)} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <select value={teamMode} onChange={(e) => setTeamMode(e.target.value as any)}>
                <option value="supervisor">supervisor（主控动态委派）</option>
                <option value="parallel_fanout">parallel_fanout（全员并行汇总）</option>
                <option value="pipeline">pipeline（分阶段流水线）</option>
              </select>
              <select value={teamLead} onChange={(e) => setTeamLead(e.target.value)}>
                {overview.agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    Lead: {a.name} ({a.id})
                  </option>
                ))}
              </select>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
              成员清单（每行一条：<code>agentId|角色|分工交接规则</code>）：
            </div>
            <textarea rows={4} value={teamMembersText} onChange={(e) => setTeamMembersText(e.target.value)} />
            <button
              className="wp-btn wp-btn-primary"
              disabled={!teamId.trim() || !teamName.trim() || saveTeamMut.isPending}
              onClick={() => saveTeamMut.mutate()}
            >
              <Save size={14} /> 保存 Team 配置到 runtime/teams/
            </button>
          </div>
        </div>
      ) : null}

      {/* TAB 4: Skills Markdown Library */}
      {tab === 'skills' ? (
        <div className="wp-grid-2">
          <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <strong style={{ fontSize: 15 }}>技能 SOP 库 ({overview.skills.length})</strong>
            {overview.skills.map((s) => (
              <div key={s.id} className="wp-card-warm" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <strong>{s.name}</strong> <code style={{ fontSize: 11 }}>{s.id}</code>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <span className={`wp-badge ${s.source === 'runtime' ? 'wp-badge-cobalt' : 'wp-badge-terra'}`}>
                      {s.source}
                    </span>
                    {s.editable ? (
                      <>
                        <button
                          className="wp-btn wp-btn-sm"
                          onClick={() => {
                            setSkillId(s.id);
                            setSkillName(s.name);
                            setSkillDesc(s.description);
                            setSkillTags(s.tags.join(', '));
                            setSkillTools(s.requiredTools.join(', '));
                            setSkillContent(s.content);
                          }}
                        >
                          编辑
                        </button>
                        <button className="wp-btn wp-btn-sm" onClick={() => delSkillMut.mutate(s.id)}>
                          <Trash2 size={12} />
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-2)' }}>{s.description}</div>
                <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                  文件：<code>{s.filePath}</code>
                </div>
              </div>
            ))}
          </div>

          <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <strong style={{ fontSize: 15 }}>创建 / 编辑 Markdown Skill SOP</strong>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input placeholder="Skill ID（如 paper-digest）" value={skillId} onChange={(e) => setSkillId(e.target.value)} />
              <input placeholder="技能名称" value={skillName} onChange={(e) => setSkillName(e.target.value)} />
            </div>
            <input placeholder="一句话触发与功能描述" value={skillDesc} onChange={(e) => setSkillDesc(e.target.value)} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input placeholder="标签（逗号分隔）" value={skillTags} onChange={(e) => setSkillTags(e.target.value)} />
              <input placeholder="依赖工具（逗号分隔）" value={skillTools} onChange={(e) => setSkillTools(e.target.value)} />
            </div>
            <textarea rows={9} value={skillContent} onChange={(e) => setSkillContent(e.target.value)} />
            <button
              className="wp-btn wp-btn-primary"
              disabled={!skillId.trim() || !skillName.trim() || saveSkillMut.isPending}
              onClick={() => saveSkillMut.mutate()}
            >
              <Save size={14} /> 保存 Skill 到 runtime/skills/
            </button>
          </div>
        </div>
      ) : null}

      {/* TAB 5: Unified Tool Pool + Custom Tools CRUD */}
      {tab === 'tools' ? (
        <div className="wp-grid-2">
          <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 680, overflowY: 'auto' }}>
            <strong style={{ fontSize: 15 }}>统一工具池 ({overview.tools.length})</strong>
            {overview.tools.map((t) => (
              <div key={t.id} className="wp-card-warm" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <code style={{ fontWeight: 700, fontSize: 12 }}>{t.name}</code>
                  <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                    <span className="wp-badge wp-badge-cobalt">{t.source}</span>
                    <span className={`wp-badge ${t.riskLevel === 'R0' ? 'wp-badge-pine' : t.riskLevel === 'R1' ? 'wp-badge-ochre' : 'wp-badge-terra'}`}>
                      {t.riskLevel}
                    </span>
                    {t.editable ? (
                      <button className="wp-btn wp-btn-sm" onClick={() => delToolMut.mutate(t.id)}>
                        <Trash2 size={11} />
                      </button>
                    ) : null}
                  </div>
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-2)' }}>{t.description}</div>
              </div>
            ))}
          </div>

          <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <strong style={{ fontSize: 15 }}>注册自定义工具（Webhook / 受控 Shell 模板）</strong>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px 90px', gap: 8 }}>
              <input placeholder="工具名（如 custom.fetch_rss）" value={toolName} onChange={(e) => setToolName(e.target.value)} />
              <select value={toolType} onChange={(e) => setToolType(e.target.value as any)}>
                <option value="http_webhook">http_webhook</option>
                <option value="shell_template">shell_template</option>
              </select>
              <select value={toolRisk} onChange={(e) => setToolRisk(e.target.value as any)}>
                <option value="R0">R0</option>
                <option value="R1">R1</option>
                <option value="R2">R2 审批</option>
                <option value="R3">R3 高危</option>
              </select>
            </div>
            <input placeholder="工具用途说明（供模型推理选择）" value={toolDesc} onChange={(e) => setToolDesc(e.target.value)} />
            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
              执行配置 JSON（<code>http_webhook</code> 填 url/method/headers；<code>shell_template</code> 填 <code>argvTemplate</code> 数组，支持 <code>{'{{param}}'}</code> 占位符）：
            </div>
            <textarea rows={4} value={toolConfigJson} onChange={(e) => setToolConfigJson(e.target.value)} />
            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>JSON Schema 参数定义：</div>
            <textarea rows={5} value={toolSchemaJson} onChange={(e) => setToolSchemaJson(e.target.value)} />
            <button
              className="wp-btn wp-btn-primary"
              disabled={!toolName.trim() || !toolDesc.trim() || saveToolMut.isPending}
              onClick={() => saveToolMut.mutate()}
            >
              <Save size={14} /> 注册自定义工具并立即生效
            </button>
          </div>
        </div>
      ) : null}

      {tab === 'executors' ? <AgentOsExecutorsTab /> : null}
      {tab === 'workflows' ? <AgentOsWorkflowsTab /> : null}
      {tab === 'proposals' ? <AgentOsProposalsTab /> : null}
      {tab === 'memories' ? <AgentOsMemoryTab /> : null}
      {tab === 'growth' ? <AgentOsGrowthTab /> : null}
    </>
  );
}
