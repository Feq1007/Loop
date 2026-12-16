import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Target, GitBranch, CalendarCheck2, Plus, Lock, AlertCircle, ArrowRight } from 'lucide-react';
import { api } from '../api/client';
import { useUiStore } from '../stores/ui-store';
import type { ScheduleProposalResult } from '../types/api';

export function GoalsSchedulePage() {
  const queryClient = useQueryClient();
  const navigateTask = useUiStore((s) => s.navigateTask);
  const pushToast = useUiStore((s) => s.pushToast);

  const [goalTitle, setGoalTitle] = useState('');
  const [goalDesc, setGoalDesc] = useState('');
  const [stageTitle, setStageTitle] = useState('阶段一：核心交付');
  const [stageOutcome, setStageOutcome] = useState('完成最小可验证闭环');
  const [selectedGoalId, setSelectedGoalId] = useState('');
  const [linkTaskId, setLinkTaskId] = useState('');

  const [depDownTaskId, setDepDownTaskId] = useState('');
  const [depUpTaskId, setDepUpTaskId] = useState('');

  const [dailyEnergy, setDailyEnergy] = useState(8);
  const [dailyMinutes, setDailyMinutes] = useState(180);
  const [proposal, setProposal] = useState<ScheduleProposalResult | null>(null);
  const [lockOnCommit, setLockOnCommit] = useState(true);

  const { data: goals = [] } = useQuery({ queryKey: ['goals'], queryFn: api.listGoals });
  const { data: tasks = [] } = useQuery({ queryKey: ['tasks'], queryFn: () => api.listTasks() });
  const { data: deps = [] } = useQuery({ queryKey: ['dependencies'], queryFn: api.listDependencies });
  const { data: calendar = [] } = useQuery({ queryKey: ['calendar'], queryFn: () => api.getCalendarWindow() });
  const { data: versions = [] } = useQuery({ queryKey: ['plan-versions'], queryFn: api.listPlanVersions });

  const activeGoalId = selectedGoalId || goals[0]?.id || '';
  const { data: goalDetail } = useQuery({
    queryKey: ['goal', activeGoalId],
    queryFn: () => api.getGoalDetail(activeGoalId),
    enabled: Boolean(activeGoalId),
  });

  const taskMap = new Map(tasks.map((t) => [t.id, t]));
  const openTasks = tasks.filter((t) => t.status !== 'done' && t.status !== 'canceled');

  const createGoalMut = useMutation({
    mutationFn: () =>
      api.createGoal({
        title: goalTitle.trim(),
        description: goalDesc.trim() || undefined,
        stages: stageTitle.trim()
          ? [
              {
                title: stageTitle.trim(),
                outcome: stageOutcome.trim() || '达成阶段目标',
                milestones: [{ title: `${stageTitle.trim()} · 里程碑验收` }],
              },
            ]
          : undefined,
      }),
    onSuccess: (res) => {
      setGoalTitle('');
      setGoalDesc('');
      setSelectedGoalId(res.goal.id);
      void queryClient.invalidateQueries({ queryKey: ['goals'] });
      pushToast({ title: '长期目标已创建', body: res.goal.title, tone: 'pine' });
    },
    onError: (err) => pushToast({ title: '创建目标失败', body: (err as Error).message, tone: 'terra' }),
  });

  const linkTaskMut = useMutation({
    mutationFn: () => api.linkTaskToGoal(activeGoalId, { taskId: linkTaskId, weight: 1 }),
    onSuccess: () => {
      setLinkTaskId('');
      void queryClient.invalidateQueries({ queryKey: ['goals'] });
      void queryClient.invalidateQueries({ queryKey: ['goal', activeGoalId] });
      pushToast({ title: '已关联任务到长期目标', tone: 'pine' });
    },
    onError: (err) => pushToast({ title: '关联失败', body: (err as Error).message, tone: 'terra' }),
  });

  const addDepMut = useMutation({
    mutationFn: () =>
      api.addDependency(depDownTaskId, {
        dependsOnTaskId: depUpTaskId,
        depType: 'finish_to_start',
      }),
    onSuccess: () => {
      setDepDownTaskId('');
      setDepUpTaskId('');
      void queryClient.invalidateQueries({ queryKey: ['dependencies'] });
      pushToast({ title: '前置依赖已建立（DAG 无环校验通过）', tone: 'pine' });
    },
    onError: (err) => pushToast({ title: 'DAG 校验拦截', body: (err as Error).message, tone: 'terra' }),
  });

  const proposeMut = useMutation({
    mutationFn: () =>
      api.proposeSchedule({
        goalId: activeGoalId || undefined,
        dailyEnergyBudget: dailyEnergy,
        dailyFocusMinutes: dailyMinutes,
      }),
    onSuccess: (res) => {
      setProposal(res);
      void queryClient.invalidateQueries({ queryKey: ['plan-versions'] });
      pushToast({
        title: `排期草案已生成：${res.allocations.length} 个时间槽`,
        body: res.conflicts.length > 0 ? `发现 ${res.conflicts.length} 条约束提示` : '0 硬约束冲突',
        tone: res.conflicts.length > 0 ? 'ochre' : 'pine',
      });
    },
    onError: (err) => pushToast({ title: '排期求解失败', body: (err as Error).message, tone: 'terra' }),
  });

  const commitMut = useMutation({
    mutationFn: (planVersionId: string) =>
      api.commitSchedule({ planVersionId, lockAllocations: lockOnCommit }),
    onSuccess: () => {
      setProposal(null);
      void queryClient.invalidateQueries({ queryKey: ['calendar'] });
      void queryClient.invalidateQueries({ queryKey: ['plan-versions'] });
      pushToast({ title: 'PlanVersion 已正式确认并写入日程表', tone: 'pine' });
    },
    onError: (err) => pushToast({ title: '提交失败', body: (err as Error).message, tone: 'terra' }),
  });

  return (
    <>
      <div className="wp-page-header">
        <div>
          <h1 className="wp-page-title">长期目标、依赖 DAG 与确定性排期</h1>
          <div className="wp-page-sub">
            场景 5 · 分类 × 目标正交推进、自动防环 DAG 依赖与精力预算硬约束求解器
          </div>
        </div>
      </div>

      <div className="wp-grid-2">
        {/* Goals & Stages */}
        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15 }}>
            <Target size={16} color="var(--terra)" /> 长期目标与阶段里程碑 ({goals.length})
          </strong>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <input
              placeholder="新建长期目标标题（如：2026 Q4 开源发布与视频系列）"
              value={goalTitle}
              onChange={(e) => setGoalTitle(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                style={{ flex: 1 }}
                placeholder="首阶段标题"
                value={stageTitle}
                onChange={(e) => setStageTitle(e.target.value)}
              />
              <input
                style={{ flex: 1 }}
                placeholder="阶段产出物"
                value={stageOutcome}
                onChange={(e) => setStageOutcome(e.target.value)}
              />
              <button
                className="wp-btn wp-btn-primary"
                disabled={!goalTitle.trim() || createGoalMut.isPending}
                onClick={() => createGoalMut.mutate()}
              >
                <Plus size={14} /> 创建
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {goals.map((g) => (
              <div
                key={g.id}
                className="wp-row wp-row-clickable"
                style={{
                  borderColor: activeGoalId === g.id ? 'var(--terra)' : undefined,
                  flexDirection: 'column',
                  alignItems: 'stretch',
                  gap: 6,
                }}
                onClick={() => setSelectedGoalId(g.id)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>{g.title}</strong>
                  <span className="wp-badge wp-badge-pine">{g.progressPct}% · {g.linkedTaskCount} 任务</span>
                </div>
                <div className="wp-progress-track">
                  <div className="wp-progress-fill" style={{ width: `${g.progressPct}%` }} />
                </div>
              </div>
            ))}
          </div>

          {goalDetail ? (
            <div className="wp-card-warm" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontWeight: 700, fontSize: 13 }}>当前目标详情：{goalDetail.goal.title}</div>
              {goalDetail.stages.map((st) => (
                <div key={st.id} style={{ fontSize: 12 }}>
                  <strong>{st.title}</strong> — {st.outcome}
                  {st.milestones.map((ms) => (
                    <div key={ms.id} style={{ paddingLeft: 12, color: 'var(--ink-2)' }}>
                      ◦ 里程碑：{ms.title} ({ms.status})
                    </div>
                  ))}
                </div>
              ))}
              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                <select
                  style={{ flex: 1, fontSize: 12 }}
                  value={linkTaskId}
                  onChange={(e) => setLinkTaskId(e.target.value)}
                >
                  <option value="">选择任务关联至此目标...</option>
                  {tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      [{t.displayCode}] {t.title}
                    </option>
                  ))}
                </select>
                <button
                  className="wp-btn wp-btn-sm"
                  disabled={!linkTaskId || linkTaskMut.isPending}
                  onClick={() => linkTaskMut.mutate()}
                >
                  关联任务
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Task Dependency DAG */}
        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15 }}>
            <GitBranch size={16} color="var(--cobalt)" /> 任务前置依赖 DAG ({deps.length} 条边)
          </strong>
          <div style={{ fontSize: 12, color: 'var(--ink-2)' }}>
            下游任务必须在 <code>finish_to_start</code> 前置任务完成/排定后才能执行；环路会被后端 DFS 实时拒绝。
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <select
              style={{ flex: 1, minWidth: 140, fontSize: 12 }}
              value={depDownTaskId}
              onChange={(e) => setDepDownTaskId(e.target.value)}
            >
              <option value="">下游任务（等待方）...</option>
              {openTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  [{t.displayCode}] {t.title}
                </option>
              ))}
            </select>
            <select
              style={{ flex: 1, minWidth: 140, fontSize: 12 }}
              value={depUpTaskId}
              onChange={(e) => setDepUpTaskId(e.target.value)}
            >
              <option value="">依赖前置任务（先完成）...</option>
              {openTasks.map((t) => (
                <option key={t.id} value={t.id}>
                  [{t.displayCode}] {t.title}
                </option>
              ))}
            </select>
            <button
              className="wp-btn wp-btn-cobalt wp-btn-sm"
              disabled={!depDownTaskId || !depUpTaskId || addDepMut.isPending}
              onClick={() => addDepMut.mutate()}
            >
              添加依赖
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 280, overflowY: 'auto' }}>
            {deps.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>暂无任务依赖边</div>
            ) : (
              deps.map((d) => {
                const down = taskMap.get(d.taskId);
                const up = taskMap.get(d.dependsOnTaskId);
                return (
                  <div key={d.id} className="wp-row" style={{ padding: '7px 10px', fontSize: 12.5 }}>
                    <span>
                      <strong>{up?.displayCode || d.dependsOnTaskId}</strong>
                      <ArrowRight size={12} style={{ margin: '0 6px', verticalAlign: -1 }} />
                      <strong>{down?.displayCode || d.taskId}</strong>
                    </span>
                    <span className="wp-badge wp-badge-muted">{d.depType}</span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Deterministic Scheduler */}
      <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15 }}>
            <CalendarCheck2 size={16} color="var(--pine)" /> 确定性排期优化器 & PlanVersion 确认
          </strong>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <label style={{ fontSize: 12 }}>
              每日精力预算：
              <input
                type="number"
                min={2}
                max={20}
                value={dailyEnergy}
                onChange={(e) => setDailyEnergy(Number(e.target.value))}
                style={{ width: 64, marginLeft: 4, padding: '4px 6px' }}
              />
            </label>
            <label style={{ fontSize: 12 }}>
              每日专注(分钟)：
              <input
                type="number"
                min={30}
                max={480}
                step={30}
                value={dailyMinutes}
                onChange={(e) => setDailyMinutes(Number(e.target.value))}
                style={{ width: 76, marginLeft: 4, padding: '4px 6px' }}
              />
            </label>
            <button
              className="wp-btn wp-btn-primary"
              disabled={proposeMut.isPending}
              onClick={() => proposeMut.mutate()}
            >
              运行确定性重算
            </button>
          </div>
        </div>

        {proposal ? (
          <div className="wp-card-warm" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <strong>待确认草案 {proposal.planVersionId.slice(-8)}</strong>
                <span className="wp-badge wp-badge-cobalt" style={{ marginLeft: 8 }}>
                  {proposal.allocations.length} 个时间块
                </span>
                <span className="wp-badge wp-badge-ochre" style={{ marginLeft: 6 }}>
                  {proposal.conflicts.length} 冲突提示
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
                  <input
                    type="checkbox"
                    checked={lockOnCommit}
                    onChange={(e) => setLockOnCommit(e.target.checked)}
                  />
                  <Lock size={12} /> 确认时锁定时间块
                </label>
                <button
                  className="wp-btn wp-btn-pine"
                  disabled={commitMut.isPending}
                  onClick={() => commitMut.mutate(proposal.planVersionId)}
                >
                  确认并提交 PlanVersion
                </button>
              </div>
            </div>

            {proposal.conflicts.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {proposal.conflicts.map((c, i) => (
                  <div key={i} className="wp-badge wp-badge-ochre" style={{ alignSelf: 'flex-start' }}>
                    <AlertCircle size={12} /> [{c.displayCode}] {c.message}
                  </div>
                ))}
              </div>
            ) : null}

            <div className="wp-grid-2">
              {proposal.allocations.map((s) => (
                <div key={`${s.taskId}-${s.startAt}`} className="wp-row" style={{ background: 'var(--surface)' }}>
                  <div>
                    <strong style={{ fontSize: 12.5 }}>
                      [{s.displayCode}] {s.title}
                    </strong>
                    <div style={{ fontSize: 11.5, color: 'var(--ink-2)' }}>
                      {s.startAt.slice(0, 16).replace('T', ' ')} → {s.endAt.slice(11, 16)} ({s.durationMinutes}m · 精力 {s.energyCost})
                    </div>
                  </div>
                  <span className="wp-badge wp-badge-muted">{s.reasonCodes[0]}</span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div className="wp-grid-2">
          <div>
            <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>
              当前已落盘日程块 ({calendar.length})
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {calendar.slice(0, 8).map((c) => {
                const t = taskMap.get(c.taskId);
                return (
                  <div
                    key={c.id}
                    className="wp-row wp-row-clickable"
                    onClick={() => navigateTask(c.taskId)}
                  >
                    <div style={{ fontSize: 12.5 }}>
                      <strong>{t ? `${t.displayCode} ${t.title}` : c.taskId}</strong>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                        {c.startAt.slice(0, 16).replace('T', ' ')} → {c.endAt.slice(11, 16)}
                      </div>
                    </div>
                    <span className={`wp-badge ${c.locked ? 'wp-badge-pine' : 'wp-badge-muted'}`}>
                      {c.locked ? '锁定' : '已排'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>
              PlanVersion 版本历史 ({versions.length})
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {versions.slice(0, 8).map((v) => (
                <div key={v.id} className="wp-row" style={{ padding: '7px 10px', fontSize: 12 }}>
                  <div>
                    <code>{v.id.slice(-10)}</code> · v{v.versionNo}
                    <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                      {v.createdAt.slice(0, 16).replace('T', ' ')}
                    </div>
                  </div>
                  <span className={`wp-badge ${v.status === 'confirmed' ? 'wp-badge-pine' : 'wp-badge-muted'}`}>
                    {v.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
