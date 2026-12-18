import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Sparkles,
  RefreshCw,
  Plus,
  X,
  ArrowRight,
  Zap,
} from 'lucide-react';
import { api } from '../api/client';
import { useUiStore } from '../stores/ui-store';
import type { FastLaneClassifyResult } from '../types/api';

export function TodayDashboard() {
  const queryClient = useQueryClient();
  const navigateTask = useUiStore((s) => s.navigateTask);
  const navigateWealthTask = useUiStore((s) => s.navigateWealthTask);
  const navigateIncubator = useUiStore((s) => s.navigateIncubator);
  const navigateGoals = useUiStore((s) => s.navigateGoals);
  const openDrawerTab = useUiStore((s) => s.openDrawerTab);
  const pushToast = useUiStore((s) => s.pushToast);
  const liveAlerts = useUiStore((s) => s.liveAlerts);

  const [quickText, setQuickText] = useState('');
  const [classifyPreview, setClassifyPreview] = useState<FastLaneClassifyResult | null>(null);
  const [taskFilter, setTaskFilter] = useState<'all' | 'recurring'>('all');

  const { data: tasks = [] } = useQuery({
    queryKey: ['tasks'],
    queryFn: () => api.listTasks(),
  });

  const { data: alerts = [] } = useQuery({
    queryKey: ['sentinel-alerts'],
    queryFn: api.listSentinelAlerts,
  });

  const { data: calendar = [] } = useQuery({
    queryKey: ['calendar'],
    queryFn: () => api.getCalendarWindow(),
  });

  const { data: approvals = [] } = useQuery({
    queryKey: ['approvals', 'pending'],
    queryFn: () => api.listApprovals('pending'),
  });

  const { data: memories = [] } = useQuery({
    queryKey: ['memories', 'inferred'],
    queryFn: () => api.listMemories({ confirmedOnly: false }),
  });

  const sweepMut = useMutation({
    mutationFn: () => api.runSentinelSweep({ notifyMobile: false, force: true }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['sentinel-alerts'] });
      pushToast({
        title: `哨兵扫描完成：命中 ${res.totalActiveAlerts} 条风险`,
        tone: res.totalActiveAlerts > 0 ? 'ochre' : 'pine',
      });
    },
  });

  const classifyMut = useMutation({
    mutationFn: (text: string) => api.classifyFastLane(text),
    onSuccess: (res) => setClassifyPreview(res),
  });

  const captureMut = useMutation({
    mutationFn: async () => {
      const text = quickText.trim();
      if (classifyPreview && classifyPreview.categoryDir !== '01_idea记录') {
        return api.createTask({
          categoryDir: classifyPreview.categoryDir,
          title: classifyPreview.suggestedTitle,
          goalNote: text,
          tags: classifyPreview.tags,
          priority: classifyPreview.priority,
          estimatedMinutes: classifyPreview.estimatedMinutes,
          energyCost: classifyPreview.energyCost,
          dueAt: classifyPreview.dueHint ? `${classifyPreview.dueHint}T23:59:00.000Z` : undefined,
        });
      }
      return api.createIdea({
        title: classifyPreview?.suggestedTitle || text.slice(0, 48),
        goalNote: text,
        tags: classifyPreview?.tags || ['快速捕获'],
      });
    },
    onSuccess: (created) => {
      setQuickText('');
      setClassifyPreview(null);
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      pushToast({
        title: `已入库 ${created.displayCode}`,
        body: created.title,
        tone: 'pine',
      });
    },
    onError: (err) => {
      pushToast({ title: '创建失败', body: (err as Error).message, tone: 'terra' });
    },
  });

  const confirmMemMut = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'confirm' | 'reject' }) =>
      api.confirmMemory(id, { action }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['memories'] });
      pushToast({ title: '记忆状态已更新', tone: 'pine' });
    },
  });

  // Merge live SSE alerts & polled alerts without duplication
  const mergedAlerts = [...liveAlerts, ...alerts].filter(
    (a, idx, arr) => arr.findIndex((x) => x.dedupeKey === a.dedupeKey) === idx
  );

  const focusTasks = tasks.filter(
    (t) => (t.status === 'doing' || t.status === 'todo') && t.categoryDir !== '01_idea记录'
  );
  const recurringTasks = focusTasks.filter((t) => t.taskType === 'recurring');
  const visibleFocusTasks = taskFilter === 'recurring' ? recurringTasks : focusTasks;
  const inboxIdeas = tasks.filter(
    (t) => t.categoryDir === '01_idea记录' && !t.promotedToTaskId && t.status !== 'done'
  );
  const pendingMemories = memories.filter((m) => m.confirmationStatus === 'inferred');
  const taskMap = new Map(tasks.map((t) => [t.id, t]));

  return (
    <>
      <div className="wp-page-header">
        <div>
          <h1 className="wp-page-title">今日总控台 & 主动哨兵</h1>
          <div className="wp-page-sub">
            场景 1 & 场景 5 · 快通道秒级捕获、确定性时间块、阻塞哨兵预警与候选记忆确认
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="wp-btn wp-btn-pine" onClick={navigateIncubator}>
            <Sparkles size={14} /> 灵感启迪
          </button>
          <button
            className="wp-btn"
            disabled={sweepMut.isPending}
            onClick={() => sweepMut.mutate()}
          >
            <RefreshCw size={14} /> 立即运行哨兵扫描
          </button>
          <button className="wp-btn wp-btn-primary" onClick={navigateGoals}>
            <CalendarClock size={14} /> 排期重算
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="wp-grid-4">
        <div className="wp-kpi">
          <div className="wp-kpi-label">进行中焦点任务</div>
          <div className="wp-kpi-val">{focusTasks.length}</div>
        </div>
        <div className="wp-kpi">
          <div className="wp-kpi-label">待孵化 Idea</div>
          <div className="wp-kpi-val">{inboxIdeas.length}</div>
        </div>
        <div className="wp-kpi" style={{ cursor: 'pointer' }} onClick={() => openDrawerTab('approvals')}>
          <div className="wp-kpi-label">待拍板审批 (R2/R3)</div>
          <div className="wp-kpi-val" style={{ color: approvals.length > 0 ? 'var(--terra)' : 'var(--ink)' }}>
            {approvals.length}
          </div>
        </div>
        <div className="wp-kpi">
          <div className="wp-kpi-label">待确认候选记忆</div>
          <div className="wp-kpi-val" style={{ color: pendingMemories.length > 0 ? 'var(--ochre)' : 'var(--pine)' }}>
            {pendingMemories.length}
          </div>
        </div>
      </div>

      {/* Sentinel Alert Banner */}
      {mergedAlerts.length > 0 ? (
        <div
          className="wp-card"
          style={{
            borderColor: mergedAlerts.some((a) => a.severity === 'critical')
              ? 'var(--danger-border)'
              : 'var(--ochre-border)',
            background: mergedAlerts.some((a) => a.severity === 'critical')
              ? 'var(--danger-soft)'
              : 'var(--ochre-soft)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14 }}>
              <AlertTriangle size={16} color="var(--ochre)" />
              主动风险哨兵预警（{mergedAlerts.length} 项）
            </strong>
            <span className="wp-badge wp-badge-ochre">零成本规则引擎</span>
          </div>
          {mergedAlerts.slice(0, 5).map((alt) => (
            <div
              key={alt.id}
              className="wp-row"
              style={{ background: 'var(--surface)', padding: '9px 12px' }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span
                    className={`wp-badge ${
                      alt.severity === 'critical'
                        ? 'wp-badge-danger'
                        : alt.severity === 'warning'
                          ? 'wp-badge-ochre'
                          : 'wp-badge-cobalt'
                    }`}
                  >
                    {alt.severity.toUpperCase()}
                  </span>
                  <strong style={{ fontSize: 13 }}>{alt.title}</strong>
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-2)', marginTop: 2 }}>{alt.summary}</div>
                <div style={{ fontSize: 11.5, color: 'var(--pine)', marginTop: 2 }}>
                  建议动作：{alt.suggestedAction}
                </div>
              </div>
              {alt.targetType === 'task' ? (
                <button className="wp-btn wp-btn-sm" onClick={() => navigateTask(alt.targetId)}>
                  定位 <ArrowRight size={12} />
                </button>
              ) : (
                <button className="wp-btn wp-btn-sm" onClick={() => openDrawerTab('approvals')}>
                  去审批
                </button>
              )}
            </div>
          ))}
        </div>
      ) : null}

      {/* Fast Lane Quick Capture */}
      <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14 }}>
            <Zap size={15} color="var(--terra)" />
            Fast Lane 秒级捕获（&lt;2s 结构化意图识别）
          </strong>
          <span className="wp-badge wp-badge-muted">Zod Strict Output</span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            style={{ flex: 1 }}
            placeholder="例如：明天下午花 90 分钟剪辑 CPU 流水线科普视频分镜，或输入一条灵感..."
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && quickText.trim()) {
                captureMut.mutate();
              }
            }}
          />
          <button
            className="wp-btn"
            disabled={!quickText.trim() || classifyMut.isPending}
            onClick={() => classifyMut.mutate(quickText.trim())}
          >
            <Sparkles size={14} /> 智能识别
          </button>
          <button
            className="wp-btn wp-btn-primary"
            disabled={!quickText.trim() || captureMut.isPending}
            onClick={() => captureMut.mutate()}
          >
            <Plus size={14} /> {classifyPreview ? `入库至 ${classifyPreview.categoryDir}` : '速记 Idea'}
          </button>
        </div>

        {classifyPreview ? (
          <div
            className="wp-card-warm"
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}
          >
            <div style={{ fontSize: 12.5 }}>
              <strong>识别结果：</strong>
              <span className="wp-badge wp-badge-terra" style={{ marginLeft: 6 }}>
                {classifyPreview.categoryDir}
              </span>
              <span className="wp-badge wp-badge-cobalt" style={{ marginLeft: 6 }}>
                P{classifyPreview.priority} · {classifyPreview.estimatedMinutes}m · 精力 {classifyPreview.energyCost}/5
              </span>
              {classifyPreview.dueHint ? (
                <span className="wp-badge wp-badge-ochre" style={{ marginLeft: 6 }}>
                  截止 {classifyPreview.dueHint}
                </span>
              ) : null}
              <div style={{ color: 'var(--ink-2)', marginTop: 4 }}>{classifyPreview.rationale}</div>
            </div>
            <button className="wp-btn wp-btn-sm" onClick={() => setClassifyPreview(null)}>
              清除预览
            </button>
          </div>
        ) : null}
      </div>

      {/* Main 2-column Grid: Focus Tasks + Schedule Blocks */}
      <div className="wp-grid-2">
        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <strong style={{ fontSize: 15 }}>今日焦点与周期任务栏</strong>
            <div className="wp-tabs">
              <button
                className={`wp-tab ${taskFilter === 'all' ? 'active' : ''}`}
                onClick={() => setTaskFilter('all')}
              >
                全部 ({focusTasks.length})
              </button>
              <button
                className={`wp-tab ${taskFilter === 'recurring' ? 'active' : ''}`}
                onClick={() => setTaskFilter('recurring')}
              >
                🔁 周期任务 ({recurringTasks.length})
              </button>
            </div>
          </div>
          {visibleFocusTasks.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', padding: '12px 0' }}>
              {taskFilter === 'recurring'
                ? '暂无周期性任务，可在「灵感启迪」或「08_财富记录」中创建。'
                : '暂无进行中任务，可从收集箱孵化或点击上方快速创建。'}
            </div>
          ) : (
            visibleFocusTasks.slice(0, 10).map((t) => (
              <div
                key={t.id}
                className="wp-row wp-row-clickable"
                onClick={() =>
                  t.categoryDir === '08_财富记录' && t.taskType === 'recurring'
                    ? navigateWealthTask(t.id)
                    : navigateTask(t.id)
                }
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span className="wp-badge wp-badge-muted">{t.displayCode}</span>
                    {t.taskType === 'recurring' ? (
                      <span className="wp-badge wp-badge-pine">
                        🔁 {t.recurrenceRule || '周期性'}
                      </span>
                    ) : null}
                    <strong style={{ fontSize: 13 }}>{t.title}</strong>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 3 }}>
                    {t.categoryDir} · P{t.priority} · 预估 {t.estimatedMinutes || 60}m
                    {t.plannedStartAt ? ` · 预计开始 ${t.plannedStartAt}` : ''}
                  </div>
                </div>
                <span className={`wp-badge ${t.status === 'doing' ? 'wp-badge-terra' : 'wp-badge-cobalt'}`}>
                  {t.status}
                </span>
              </div>
            ))
          )}
        </div>

        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 15 }}>已提交确定性时间块</strong>
            <span className="wp-badge wp-badge-pine">{calendar.length} 槽位</span>
          </div>
          {calendar.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', padding: '12px 0' }}>
              暂无已锁定日程块，前往「长期目标 &amp; 确定性排期」运行排期优化器并提交 PlanVersion。
            </div>
          ) : (
            calendar.slice(0, 8).map((slot) => {
              const t = taskMap.get(slot.taskId);
              return (
                <div
                  key={slot.id}
                  className="wp-row wp-row-clickable"
                  onClick={() => navigateTask(slot.taskId)}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 650, fontSize: 13 }}>
                      {t ? `${t.displayCode} · ${t.title}` : slot.taskId}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--ink-2)', marginTop: 2 }}>
                      {slot.startAt.slice(0, 16).replace('T', ' ')} → {slot.endAt.slice(11, 16)} UTC · 精力 {slot.energyCost}
                    </div>
                  </div>
                  <span className={`wp-badge ${slot.locked ? 'wp-badge-pine' : 'wp-badge-muted'}`}>
                    {slot.locked ? '已锁定' : '弹性'}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Candidate Memories Confirmation */}
      <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: 15 }}>待确认候选记忆（闭环自动沉淀）</strong>
          <span className="wp-badge wp-badge-ochre">{pendingMemories.length} 条 inferred</span>
        </div>
        {pendingMemories.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
            所有 AI 提炼的候选经验均已审阅完毕。下次任务闭环或复盘时将自动生成新提案。
          </div>
        ) : (
          pendingMemories.slice(0, 6).map((m) => (
            <div key={m.id} className="wp-row">
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', gap: 6, marginBottom: 4 }}>
                  <span className="wp-badge wp-badge-cobalt">{m.scope}</span>
                  <span className="wp-badge wp-badge-muted">{m.type}</span>
                  <span className="wp-badge wp-badge-ochre">置信度 {Math.round(m.confidence * 100)}%</span>
                </div>
                <div style={{ fontSize: 13 }}>{m.content}</div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  className="wp-btn wp-btn-pine wp-btn-sm"
                  disabled={confirmMemMut.isPending}
                  onClick={() => confirmMemMut.mutate({ id: m.id, action: 'confirm' })}
                >
                  <Check size={13} /> 记住
                </button>
                <button
                  className="wp-btn wp-btn-sm"
                  disabled={confirmMemMut.isPending}
                  onClick={() => confirmMemMut.mutate({ id: m.id, action: 'reject' })}
                >
                  <X size={13} /> 忽略
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </>
  );
}
