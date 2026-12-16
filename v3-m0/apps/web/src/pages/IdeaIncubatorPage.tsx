import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Send,
  Sparkles,
  BookmarkCheck,
  ArrowUpRight,
  RotateCcw,
  Calendar,
  Repeat,
  FileText,
  SlidersHorizontal,
  ShieldCheck,
  Check,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { useUiStore } from '../stores/ui-store';
import { MarkdownBlock } from '../components/MarkdownBlock';
import type { TaskItem } from '../types/api';

const CATEGORY_OPTIONS = [
  { dir: '08_财富记录', label: '08_财富记录 · 账单金库' },
  { dir: '03_视频制作', label: '03_视频制作 · 制片室' },
  { dir: '05_开发计划', label: '05_开发计划 · 沙箱研发' },
  { dir: '02_阅读计划', label: '02_阅读计划 · 藏书笔记' },
  { dir: '06_个人成长', label: '06_个人成长' },
  { dir: '07_金融学习', label: '07_金融学习' },
  { dir: '04_游戏制作', label: '04_游戏制作' },
  { dir: '09_其他', label: '09_其他' },
];

function getNextSaturdayDate(): string {
  const now = new Date();
  const diff = (6 - now.getDay() + 7) % 7 || 7;
  const target = new Date(now.getTime() + diff * 86400000);
  return target.toISOString().slice(0, 10);
}

function inferDefaultsFromText(allText: string) {
  const isWealthBill = /支付宝|微信|账单|记账|流水|开销|财富/.test(allText);
  const isVideo = /视频|B站|YouTube|分镜|拉片|剪辑|科普/.test(allText);
  const isDev = /开发|代码|插件|API|功能|重构|脚本/.test(allText);
  const isRead = /读书|书单|阅读|论文|笔记/.test(allText);
  const isRecurring = /周期|每周|每月|每天|定期|同步|习惯|复盘/.test(allText);

  const recommendedCategoryDir = isWealthBill
    ? '08_财富记录'
    : isVideo
      ? '03_视频制作'
      : isDev
        ? '05_开发计划'
        : isRead
          ? '02_阅读计划'
          : '06_个人成长';

  const recurrenceRule = isRecurring
    ? /周六/.test(allText)
      ? '每周六 21:00'
      : /周日/.test(allText)
        ? '每周日 20:00'
        : /每月/.test(allText)
          ? '每月 1 日 20:00'
          : '每周六 21:00'
    : '';

  const criteria = isWealthBill
    ? ['上传并解析支付宝账单文件', '上传并解析微信账单文件']
    : isVideo
      ? ['确认选题方向与初版分镜剧本', '完成核心素材或成片预览验收']
      : isDev
        ? ['自动化单元测试全部通过', '审查 Diff 并确认合入']
        : ['完成核心执行产出并记录复盘结论'];

  return {
    recommendedCategoryDir,
    taskType: (isRecurring ? 'recurring' : 'one_off') as 'one_off' | 'recurring',
    recurrenceRule,
    criteriaText: criteria.join('\n'),
  };
}

/**
 * 动态流体环 Logo（SVG 多层有机流动渐变环）
 * 静息时柔和呼吸旋转，AI 思考与工具检索时流体加速发光脉冲。
 */
function FluidRingLogo({ compact, thinking }: { compact: boolean; thinking: boolean }) {
  return (
    <div
      className={`wp-fluid-ring-wrap ${compact ? 'compact' : ''} ${thinking ? 'thinking' : ''}`}
      aria-label="WorkPlatform Fluid Ring Logo"
    >
      <div className="wp-fluid-ring-glow" />
      <svg className="wp-fluid-svg" viewBox="0 0 200 200" fill="none">
        <defs>
          <linearGradient id="wpFluidGrad1" x1="15%" y1="10%" x2="85%" y2="90%">
            <stop offset="0%" stopColor="#10a368" />
            <stop offset="50%" stopColor="#34d399" />
            <stop offset="100%" stopColor="#2563eb" />
          </linearGradient>
          <linearGradient id="wpFluidGrad2" x1="85%" y1="15%" x2="15%" y2="85%">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="55%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
          <linearGradient id="wpFluidGrad3" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#059669" stopOpacity="0.9" />
            <stop offset="50%" stopColor="#a7f3d0" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#60a5fa" stopOpacity="0.9" />
          </linearGradient>
        </defs>

        {/* 外层有机流体环 1 */}
        <g className="wp-fluid-orbit-1">
          <path
            d="M100 22 C146 20, 180 56, 177 102 C174 148, 138 180, 96 178 C52 176, 20 140, 23 96 C26 52, 58 24, 100 22 Z"
            stroke="url(#wpFluidGrad1)"
            strokeWidth="10"
            strokeLinecap="round"
            opacity="0.92"
          />
        </g>

        {/* 中层错位交织流体环 2 */}
        <g className="wp-fluid-orbit-2">
          <path
            d="M104 32 C142 35, 172 64, 168 104 C164 142, 134 170, 96 168 C58 166, 30 136, 33 98 C36 60, 66 29, 104 32 Z"
            stroke="url(#wpFluidGrad2)"
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeDasharray="240 60"
            opacity="0.82"
          />
        </g>

        {/* 内层高光流体丝带 3 */}
        <g className="wp-fluid-orbit-3">
          <path
            d="M100 44 C132 42, 158 70, 155 102 C152 134, 126 158, 96 156 C66 154, 42 128, 45 98 C48 68, 70 46, 100 44 Z"
            stroke="url(#wpFluidGrad3)"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray="130 95"
            opacity="0.9"
          />
        </g>

        {/* 中心极光珠点 */}
        <circle cx="100" cy="100" r="11" fill="url(#wpFluidGrad1)" opacity="0.22" />
        <circle cx="100" cy="100" r="5" fill="#10a368" />
      </svg>
    </div>
  );
}

export function IdeaIncubatorPage() {
  const queryClient = useQueryClient();
  const navigateWealthTask = useUiStore((s) => s.navigateWealthTask);
  const navigateTask = useUiStore((s) => s.navigateTask);
  const navigateRuntime = useUiStore((s) => s.navigateRuntime);
  const pushToast = useUiStore((s) => s.pushToast);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [showSaveDrawer, setShowSaveDrawer] = useState(false);

  // Idea Crystallization Form State
  const [ideaTitle, setIdeaTitle] = useState('');
  const [taskType, setTaskType] = useState<'one_off' | 'recurring'>('recurring');
  const [recurrenceRule, setRecurrenceRule] = useState('每周六 21:00');
  const [plannedStartAt, setPlannedStartAt] = useState(getNextSaturdayDate());
  const [recommendedCategoryDir, setRecommendedCategoryDir] = useState('08_财富记录');
  const [criteriaText, setCriteriaText] = useState('上传并解析支付宝账单文件\n上传并解析微信账单文件');
  const [priority, setPriority] = useState(2);
  const [estimatedMinutes, setEstimatedMinutes] = useState(30);

  const [savedResult, setSavedResult] = useState<{
    task: TaskItem;
    summaryPath: string;
    workflowRunId?: string;
  } | null>(null);

  const [pendingProposal, setPendingProposal] = useState<{
    kind: 'crystallize' | 'promote';
    proposalId: string;
    workflowRunId?: string;
    payloadHash?: string;
    summary: string;
  } | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  const { data: sessionDetail } = useQuery({
    queryKey: ['session', sessionId],
    queryFn: () => api.getSessionDetail(sessionId!),
    enabled: Boolean(sessionId),
    refetchInterval: (q) => {
      const st = q.state.data?.session?.status;
      return st === 'running' || st === 'escalating' ? 1800 : false;
    },
  });

  const { data: sessionRuns = [] } = useQuery({
    queryKey: ['runtime-runs', 'session', sessionId],
    queryFn: () => api.listAgentRuns({ sessionId: sessionId!, limit: 3 }),
    enabled: Boolean(sessionId),
    refetchInterval: 2000,
  });

  const messages = sessionDetail?.messages || [];
  const hasStarted = messages.length > 0;
  const activeRun = sessionRuns.find((r) => !r.parentRunId && (r.status === 'running' || r.status === 'queued'));
  const isThinking = Boolean(activeRun);

  useEffect(() => {
    if (hasStarted) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, isThinking, hasStarted]);

  // 根据首条用户输入与对话内容自动填充推荐保存参数
  const inferred = useMemo(() => {
    const combined = messages.map((m) => m.content).join('\n');
    return inferDefaultsFromText(combined);
  }, [messages]);

  const openSaveForm = () => {
    const firstUserMsg = messages.find((m) => m.role === 'user')?.content || '';
    if (!ideaTitle.trim()) {
      setIdeaTitle(firstUserMsg.replace(/\s+/g, ' ').slice(0, 36) || '新孵化 Idea');
    }
    setRecommendedCategoryDir(inferred.recommendedCategoryDir);
    setTaskType(inferred.taskType);
    setRecurrenceRule(inferred.recurrenceRule || (inferred.taskType === 'recurring' ? '每周六 21:00' : ''));
    setCriteriaText(inferred.criteriaText);
    setShowSaveDrawer(true);
  };

  const sendMut = useMutation({
    mutationFn: async (textOverride?: string) => {
      const text = (textOverride ?? input).trim();
      if (!text) return null;
      let sid = sessionId;
      if (!sid) {
        const created = await api.createSession({ agentProfile: 'idea_mentor_agent' });
        sid = created.id;
        setSessionId(sid);
      }
      return api.sendSessionMessage(sid, {
        content: text,
        forceDeep: true,
        agentId: 'idea_mentor_agent',
      });
    },
    onSuccess: (res) => {
      if (!res) return;
      setInput('');
      void queryClient.invalidateQueries({ queryKey: ['session', res.sessionId] });
      void queryClient.invalidateQueries({ queryKey: ['runtime-runs'] });
      void queryClient.invalidateQueries({ queryKey: ['sessions'] });
    },
    onError: (err) => pushToast({ title: '发送失败', body: (err as Error).message, tone: 'terra' }),
  });

  // 经 Agent OS v2.0 Workflow (idea-crystallize) 生成 R2 Proposal，禁止绕过防火墙直写
  const crystallizeMut = useMutation({
    mutationFn: () =>
      api.startWorkflowRun('idea-crystallize', {
        input: {
          sessionId: sessionId || undefined,
          title: ideaTitle.trim(),
          goalNote: messages.find((m) => m.role === 'user')?.content || ideaTitle.trim(),
          taskType,
          recurrenceRule: taskType === 'recurring' ? recurrenceRule.trim() : undefined,
          plannedStartAt: plannedStartAt || undefined,
          recommendedCategoryDir,
          priority,
          estimatedMinutes,
          customCriteria: criteriaText
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
        },
      }),
    onSuccess: (res) => {
      const approvalNode = res.nodeRuns.find((n) => n.nodeId === 'propose_crystallize');
      if (approvalNode?.proposalId) {
        setPendingProposal({
          kind: 'crystallize',
          proposalId: approvalNode.proposalId,
          workflowRunId: res.workflowRun.id,
          payloadHash: approvalNode.outputJson?.payloadHash,
          summary: `总结对话落盘并创建 Idea「${ideaTitle.trim()}」（${taskType === 'recurring' ? recurrenceRule || '周期任务' : '一次性任务'} → ${recommendedCategoryDir}）`,
        });
        setShowSaveDrawer(false);
        void queryClient.invalidateQueries({ queryKey: ['os-proposals'] });
        void queryClient.invalidateQueries({ queryKey: ['os-workflow-runs'] });
        pushToast({
          title: '已生成灵感结晶提案（等待防火墙审批）',
          body: `Workflow ${res.workflowRun.id.slice(-8)} 已挂起，请确认批准落盘`,
          tone: 'ochre',
        });
      }
    },
    onError: (err) => pushToast({ title: '生成提案失败', body: (err as Error).message, tone: 'terra' }),
  });

  // 转化正式任务同样走 Proposal 防火墙（带 baseVersion 乐观锁）
  const promoteSavedMut = useMutation({
    mutationFn: () =>
      api.createProposal({
        operation: 'task.promote',
        targetType: 'task',
        targetId: savedResult!.task.id,
        baseVersion: savedResult!.task.version,
        riskLevel: 'R2',
        rationale: `将 Idea ${savedResult!.task.displayCode} 转化为正式任务（归属 ${recommendedCategoryDir}）`,
        payload: {
          ideaTaskId: savedResult!.task.id,
          targetCategoryDir: recommendedCategoryDir,
          taskType,
          recurrenceRule: taskType === 'recurring' ? recurrenceRule.trim() : undefined,
          plannedStartAt: plannedStartAt || undefined,
          customCriteria: criteriaText
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
        },
      }),
    onSuccess: (res) => {
      setPendingProposal({
        kind: 'promote',
        proposalId: res.proposal.id,
        payloadHash: res.proposal.payloadHash,
        summary: `将 ${savedResult!.task.displayCode} 转为正式任务并归入 ${recommendedCategoryDir}`,
      });
      void queryClient.invalidateQueries({ queryKey: ['os-proposals'] });
      pushToast({ title: '已生成转化提案，请确认批准', tone: 'ochre' });
    },
    onError: (err) => pushToast({ title: '生成转化提案失败', body: (err as Error).message, tone: 'terra' }),
  });

  const approvePendingMut = useMutation({
    mutationFn: () =>
      api.approveProposal(pendingProposal!.proposalId, 'Approved inline in Idea Incubator'),
    onSuccess: (res) => {
      const kind = pendingProposal?.kind;
      const wfId = pendingProposal?.workflowRunId;
      setPendingProposal(null);
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['os-proposals'] });
      void queryClient.invalidateQueries({ queryKey: ['os-workflow-runs'] });
      void queryClient.invalidateQueries({ queryKey: ['os-memories'] });

      if (kind === 'crystallize' && res.result?.task) {
        setSavedResult({
          task: res.result.task as TaskItem,
          summaryPath: String(res.result.summaryPath || ''),
          workflowRunId: wfId,
        });
        pushToast({
          title: `防火墙已放行并创建 Idea：${res.result.displayCode}`,
          body: '总结文件已落盘，并已自动提炼 1 条候选记忆（待确认）',
          tone: 'pine',
        });
      } else if (kind === 'promote' && res.result?.promotedTask) {
        const promoted = res.result.promotedTask as TaskItem;
        pushToast({
          title: `已转为正式任务 ${promoted.displayCode}`,
          body:
            recommendedCategoryDir === '08_财富记录'
              ? '已跳转至财富记录模块，可直接上传支付宝/微信账单闭环'
              : `已进入 ${recommendedCategoryDir}`,
          tone: 'pine',
        });
        if (recommendedCategoryDir === '08_财富记录') {
          navigateWealthTask(promoted.id);
        } else {
          navigateTask(promoted.id);
        }
      }
    },
    onError: (err) => pushToast({ title: '防火墙审批拦截', body: (err as Error).message, tone: 'terra' }),
  });

  const rejectPendingMut = useMutation({
    mutationFn: () =>
      api.rejectProposal(pendingProposal!.proposalId, 'Rejected inline in Idea Incubator'),
    onSuccess: () => {
      setPendingProposal(null);
      void queryClient.invalidateQueries({ queryKey: ['os-proposals'] });
      void queryClient.invalidateQueries({ queryKey: ['os-workflow-runs'] });
      pushToast({ title: '已驳回本次写入提案', tone: 'ochre' });
    },
  });

  const resetCanvas = () => {
    setSessionId(null);
    setInput('');
    setShowSaveDrawer(false);
    setSavedResult(null);
    setIdeaTitle('');
  };

  return (
    <div className={`wp-incubator-stage ${hasStarted ? 'active-chat' : ''}`}>
      {/* Hero Fluid Ring Logo */}
      <div
        style={{
          display: 'flex',
          flexDirection: hasStarted ? 'row' : 'column',
          alignItems: 'center',
          justifyContent: hasStarted ? 'space-between' : 'center',
          width: '100%',
          maxWidth: 760,
          gap: hasStarted ? 12 : 14,
          marginBottom: hasStarted ? 14 : 26,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: hasStarted ? 12 : 0, flexDirection: hasStarted ? 'row' : 'column' }}>
          <FluidRingLogo compact={hasStarted} thinking={isThinking || sendMut.isPending} />
          {hasStarted ? (
            <div>
              <div style={{ fontWeight: 800, fontSize: 16 }}>灵感启迪 · Idea Mentor</div>
              <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                已挂载 Skill：<code>idea-discovery-mentor</code>
                {isThinking ? ' · 正在多维挖掘与检索参考...' : ' · 可随时收敛保存为 Idea'}
              </div>
            </div>
          ) : null}
        </div>

        {hasStarted ? (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button className="wp-btn wp-btn-sm" onClick={navigateRuntime} title="前往 AI 运行时中心优化 Skill 提示词">
              <SlidersHorizontal size={12} /> 优化 Skill
            </button>
            <button className="wp-btn wp-btn-pine wp-btn-sm" onClick={openSaveForm}>
              <BookmarkCheck size={13} /> 总结并保存为 Idea
            </button>
            <button className="wp-btn wp-btn-sm" onClick={resetCanvas} title="开启新的灵感对话">
              <RotateCcw size={12} /> 新灵感
            </button>
          </div>
        ) : null}
      </div>

      {/* Active Conversation Feed */}
      {hasStarted ? (
        <div
          style={{
            width: '100%',
            maxWidth: 760,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            marginBottom: 18,
          }}
        >
          {messages.map((m) => {
            const isUser = m.role === 'user';
            if (m.role === 'system') return null;
            return (
              <div
                key={m.id}
                style={{
                  alignSelf: isUser ? 'flex-end' : 'stretch',
                  maxWidth: isUser ? '82%' : '100%',
                  background: isUser ? '#141920' : 'rgba(255, 255, 255, 0.94)',
                  color: isUser ? '#ffffff' : 'var(--ink)',
                  border: isUser ? 'none' : '1px solid #ffffff',
                  borderRadius: isUser ? '20px 20px 6px 20px' : '20px',
                  padding: isUser ? '11px 16px' : '16px 20px',
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                {isUser ? (
                  <div style={{ fontSize: 13.5, whiteSpace: 'pre-wrap' }}>{m.content}</div>
                ) : (
                  <MarkdownBlock content={m.content} />
                )}
              </div>
            );
          })}

          {isThinking ? (
            <div
              className="wp-card"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                fontSize: 13,
                color: '#0d7a4f',
                background: 'linear-gradient(135deg, #eef6ff 0%, #e6f7f0 100%)',
              }}
            >
              <Sparkles size={15} />
              <span>
                灵感启迪参谋正在结合 <code>idea-discovery-mentor</code> Skill 深挖你的真实需求、对比同类产品并分析潜在问题……
              </span>
            </div>
          ) : null}

          {/* Crystallize & Save Form */}
          {showSaveDrawer ? (
            <div
              className="wp-card"
              style={{
                border: '1.5px solid rgba(16, 163, 104, 0.45)',
                background: 'rgba(255, 255, 255, 0.97)',
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15, color: '#0d7a4f' }}>
                  <BookmarkCheck size={16} /> 确认 Idea 属性、预计开始时间并总结保存
                </strong>
                <button className="wp-btn wp-btn-sm" onClick={() => setShowSaveDrawer(false)}>
                  收起
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 4 }}>Idea 标题</div>
                  <input
                    style={{ width: '100%' }}
                    value={ideaTitle}
                    onChange={(e) => setIdeaTitle(e.target.value)}
                    placeholder="例如：每周六晚上同步支付宝和微信账单"
                  />
                </div>
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 4 }}>
                    <Calendar size={11} style={{ marginRight: 4, verticalAlign: -1 }} />
                    预计目标开始处理时间
                  </div>
                  <input
                    type="date"
                    style={{ width: '100%' }}
                    value={plannedStartAt}
                    onChange={(e) => setPlannedStartAt(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.3fr', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 4 }}>任务类型</div>
                  <select
                    style={{ width: '100%' }}
                    value={taskType}
                    onChange={(e) => setTaskType(e.target.value as 'one_off' | 'recurring')}
                  >
                    <option value="recurring">🔁 周期性任务 (Recurring)</option>
                    <option value="one_off">🎯 一次性任务 (One-off)</option>
                  </select>
                </div>
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 4 }}>
                    <Repeat size={11} style={{ marginRight: 4, verticalAlign: -1 }} />
                    执行周期规则
                  </div>
                  <input
                    style={{ width: '100%' }}
                    disabled={taskType !== 'recurring'}
                    value={recurrenceRule}
                    onChange={(e) => setRecurrenceRule(e.target.value)}
                    placeholder="如：每周六 21:00"
                  />
                </div>
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 4 }}>建议归属模块</div>
                  <select
                    style={{ width: '100%' }}
                    value={recommendedCategoryDir}
                    onChange={(e) => setRecommendedCategoryDir(e.target.value)}
                  >
                    {CATEGORY_OPTIONS.map((c) => (
                      <option key={c.dir} value={c.dir}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 4 }}>优先级 (P1最高 ~ P4)</div>
                  <select style={{ width: '100%' }} value={priority} onChange={(e) => setPriority(Number(e.target.value))}>
                    <option value={1}>P1 · 高优</option>
                    <option value={2}>P2 · 常规重点</option>
                    <option value={3}>P3 · 弹性安排</option>
                  </select>
                </div>
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 4 }}>单次预计耗时（分钟）</div>
                  <input
                    type="number"
                    style={{ width: '100%' }}
                    value={estimatedMinutes}
                    onChange={(e) => setEstimatedMinutes(Number(e.target.value || 30))}
                  />
                </div>
              </div>

              <div>
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 4 }}>
                  强闭环验收条件（每行一条，转为正式任务时自动继承）
                </div>
                <textarea
                  rows={2}
                  style={{ width: '100%' }}
                  value={criteriaText}
                  onChange={(e) => setCriteriaText(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  className="wp-btn wp-btn-pine"
                  disabled={!ideaTitle.trim() || crystallizeMut.isPending}
                  onClick={() => crystallizeMut.mutate()}
                >
                  <ShieldCheck size={14} /> 提交结晶提案（经 Workflow + 防火墙审批）
                </button>
              </div>
            </div>
          ) : null}

          {/* Inline Proposal Firewall Approval Card */}
          {pendingProposal ? (
            <div
              className="wp-card"
              style={{
                border: '1.5px solid rgba(217, 119, 6, 0.5)',
                background: 'linear-gradient(135deg, rgba(255, 251, 235, 0.96) 0%, rgba(255, 255, 255, 0.98) 100%)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#b45309', fontSize: 14 }}>
                  <ShieldCheck size={16} /> Proposal 写入防火墙待确认（R2）
                </strong>
                <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                  <code>{pendingProposal.proposalId.slice(-8)}</code>
                  {pendingProposal.payloadHash ? ` · hash:${pendingProposal.payloadHash.slice(0, 8)}` : ''}
                </span>
              </div>
              <div style={{ fontSize: 13 }}>{pendingProposal.summary}</div>
              <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                AI 与工作流不直接改写正式业务表；批准后将由 Domain Command Gateway 校验哈希与版本后安全落盘，并自动提炼候选记忆。
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
                <button
                  className="wp-btn wp-btn-pine"
                  disabled={approvePendingMut.isPending}
                  onClick={() => approvePendingMut.mutate()}
                >
                  <Check size={14} /> 批准并安全落盘
                </button>
                <button
                  className="wp-btn"
                  disabled={rejectPendingMut.isPending}
                  onClick={() => rejectPendingMut.mutate()}
                >
                  <X size={14} /> 驳回提案
                </button>
              </div>
            </div>
          ) : null}

          {/* Saved Idea Success + One-Click Promote Card */}
          {savedResult ? (
            <div className="wp-aurora-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 12, opacity: 0.9 }}>
                    ✨ 对话已总结沉淀至 <code>{savedResult.summaryPath}</code>
                  </div>
                  <h3 style={{ margin: '4px 0 0', fontSize: 18 }}>
                    {savedResult.task.displayCode} · {savedResult.task.title}
                  </h3>
                </div>
                <span
                  className="wp-badge"
                  style={{ background: 'rgba(255,255,255,0.22)', color: '#fff', borderColor: 'rgba(255,255,255,0.35)' }}
                >
                  {savedResult.task.taskType === 'recurring'
                    ? `🔁 ${savedResult.task.recurrenceRule || '周期任务'}`
                    : '🎯 一次性任务'}
                </span>
              </div>
              <div style={{ fontSize: 12.5, opacity: 0.92 }}>
                预计开始处理时间：{savedResult.task.plannedStartAt || '待定'} · 推荐模块：
                <code>{recommendedCategoryDir}</code>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                <button
                  className="wp-btn"
                  style={{ background: '#ffffff', color: '#0d7a4f', borderColor: '#ffffff' }}
                  disabled={promoteSavedMut.isPending}
                  onClick={() => promoteSavedMut.mutate()}
                >
                  <ArrowUpRight size={14} /> 转为正式任务（跳转 {recommendedCategoryDir}）
                </button>
                <button
                  className="wp-btn"
                  style={{ background: 'rgba(255,255,255,0.18)', color: '#ffffff', borderColor: 'rgba(255,255,255,0.35)' }}
                  onClick={() => navigateTask(savedResult.task.id)}
                >
                  查看 Idea 详情与总结文件
                </button>
              </div>
            </div>
          ) : null}

          <div ref={bottomRef} />
        </div>
      ) : null}

      {/* Centered Minimal Input Pill */}
      <div className="wp-incubator-pill">
        <textarea
          rows={hasStarted ? 2 : 2}
          placeholder={
            hasStarted
              ? '继续补充你的想法、追问细节，或告诉我预计何时开始处理...'
              : '输入你的一个 Idea，例如：我想做一个每周六晚上定期导入支付宝和微信账单的计划...'
          }
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && input.trim()) {
              e.preventDefault();
              sendMut.mutate(undefined);
            }
          }}
        />
        <button
          className="wp-btn wp-btn-pine"
          style={{ width: 42, height: 42, padding: 0, borderRadius: '50%', flexShrink: 0 }}
          disabled={!input.trim() || sendMut.isPending}
          onClick={() => sendMut.mutate(undefined)}
          title="发送（Enter）"
        >
          <Send size={16} />
        </button>
      </div>
    </div>
  );
}
