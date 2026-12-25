import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowUpRight,
  Bot,
  CalendarPlus,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FilePlus2,
  FileText,
  FolderOpen,
  Plus,
  Sparkles,
  Target,
  Terminal,
} from 'lucide-react';
import type {
  ClosureType,
  PluginExternalEntry,
  PluginPipelineStage,
  SpokeTaskItem,
} from '@workplatform/shared';
import { api } from '../api/client';
import {
  ExternalAgentHandoffDialog,
  copyTextWithFallback,
  type ExternalAgentHandoffTask,
} from '../components/ExternalAgentHandoffDialog';
import { QueryError } from '../components/QueryError';
import {
  resolveExternalEntryAction,
  resolvePluginHue,
  resolvePluginIcon,
} from '../components/spoke-meta';
import {
  ClosureProofDialog,
  Dialog,
  SegmentedControl,
  SelectMenu,
  SkeletonGroup,
  TimeField,
  type ClosureProofDraft,
} from '../design-system';
import { toLocalDateKey } from '../design-system/TimeField';
import { errorMessage, formatDateTime } from '../lib/format';
import { useUiStore } from '../stores/ui-store';
import { resolveSpokeSlot } from './spoke/SpokeSlotRegistry';
import './spoke-workspace.css';

type FilterMode = 'all' | 'active' | 'done';
type ScheduleMode = 'auto' | 'manual';
type ArtifactMode = 'markdown' | 'vault_path';

const CLOSURE_LABEL: Record<ClosureType, string> = {
  check: '勾选确认',
  file: '文件产物',
  link: '链接证据',
  note: '文字说明',
};

const STATUS_LABEL: Record<string, string> = {
  inbox: '收集箱',
  todo: '待开始',
  doing: '进行中',
  done: '已完成',
  canceled: '已取消',
};

function EntryIcon({ kind }: { kind: PluginExternalEntry['kind'] }) {
  if (kind === 'url' || kind === 'vscode') return <ExternalLink size={13} aria-hidden="true" />;
  if (kind === 'vault_dir') return <FolderOpen size={13} aria-hidden="true" />;
  if (kind === 'command_template') return <Terminal size={13} aria-hidden="true" />;
  return <Bot size={13} aria-hidden="true" />;
}

export function SpokeWorkspacePage({ pluginId }: { pluginId: string }) {
  const queryClient = useQueryClient();
  const navigateHub = useUiStore((state) => state.navigateHub);
  const setActiveGoalId = useUiStore((state) => state.setActiveGoalId);
  const setActiveSessionId = useUiStore((state) => state.setActiveSessionId);
  const setActiveScheduleDate = useUiStore((state) => state.setActiveScheduleDate);
  const pushToast = useUiStore((state) => state.pushToast);

  const [filter, setFilter] = useState<FilterMode>('all');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [handoffTask, setHandoffTask] = useState<ExternalAgentHandoffTask | null>(null);
  const [stageProofTarget, setStageProofTarget] = useState<{
    taskId: string;
    stage: PluginPipelineStage;
    recordVersion: number;
  } | null>(null);
  const [taskClosureTarget, setTaskClosureTarget] = useState<SpokeTaskItem | null>(null);
  const [scheduleTarget, setScheduleTarget] = useState<{
    item: SpokeTaskItem;
    stage?: PluginPipelineStage;
  } | null>(null);
  const [artifactTarget, setArtifactTarget] = useState<{
    item: SpokeTaskItem;
    stageId?: string;
  } | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [newGoalNote, setNewGoalNote] = useState('');
  const [newEstimatedMinutes, setNewEstimatedMinutes] = useState(60);
  const [newPriority, setNewPriority] = useState('2');
  const [newGoalId, setNewGoalId] = useState('');

  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>('auto');
  const [schedDate, setSchedDate] = useState(() => toLocalDateKey(new Date()));
  const [schedTime, setSchedTime] = useState('14:00');
  const [schedDuration, setSchedDuration] = useState(60);

  const [artifactMode, setArtifactMode] = useState<ArtifactMode>('markdown');
  const [artTitle, setArtTitle] = useState('');
  const [artType, setArtType] = useState('');
  const [artFileName, setArtFileName] = useState('');
  const [artContent, setArtContent] = useState('');
  const [artVaultPath, setArtVaultPath] = useState('');
  const [artStageId, setArtStageId] = useState('');

  const workspaceQuery = useQuery({
    queryKey: ['spoke-workspace', pluginId],
    queryFn: () => api.getSpokeWorkspace(pluginId),
    staleTime: 10_000,
  });

  const goalsQuery = useQuery({
    queryKey: ['goals'],
    queryFn: api.listGoals,
    staleTime: 30_000,
  });

  const invalidateAll = () => {
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: ['spoke-workspace', pluginId] }),
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
      queryClient.invalidateQueries({ queryKey: ['calendar'] }),
      queryClient.invalidateQueries({ queryKey: ['goals'] }),
      queryClient.invalidateQueries({ queryKey: ['review-metrics'] }),
    ]);
  };

  const workspace = workspaceQuery.data ?? null;
  const plugin = workspace?.plugin ?? null;
  const allItems = workspace?.tasks ?? [];
  const filteredItems = useMemo(() => {
    if (filter === 'active') return allItems.filter((item) => !['done', 'canceled'].includes(item.task.status));
    if (filter === 'done') return allItems.filter((item) => item.task.status === 'done');
    return allItems;
  }, [allItems, filter]);

  useEffect(() => {
    if (filteredItems.length === 0) {
      setSelectedTaskId(null);
      return;
    }
    if (!selectedTaskId || !filteredItems.some((item) => item.task.id === selectedTaskId)) {
      setSelectedTaskId(filteredItems[0].task.id);
    }
  }, [filteredItems, selectedTaskId]);

  const selectedItem =
    filteredItems.find((item) => item.task.id === selectedTaskId) ?? filteredItems[0] ?? null;
  const stageDefs = plugin?.pipeline?.stages ?? [];
  const Icon = resolvePluginIcon(plugin?.icon);
  const hue = resolvePluginHue(plugin);
  const CustomSlot = resolveSpokeSlot(plugin?.ui?.web?.slotId);

  const createTaskMutation = useMutation({
    mutationFn: () =>
      api.createSpokeTask(pluginId, {
        title: newTitle.trim(),
        goalNote: newGoalNote.trim() || undefined,
        estimatedMinutes: newEstimatedMinutes,
        priority: Number(newPriority),
        goalId: newGoalId || undefined,
      }),
    onSuccess: (created) => {
      invalidateAll();
      setSelectedTaskId(created.task.id);
      setCreateOpen(false);
      setNewTitle('');
      setNewGoalNote('');
      setNewEstimatedMinutes(60);
      setNewPriority('2');
      setNewGoalId('');
      pushToast({
        title: '已创建工坊项目',
        body: `${created.task.displayCode} · ${created.task.title}`,
        tone: 'ok',
      });
    },
    onError: (err) => {
      pushToast({ title: '创建失败', body: errorMessage(err), tone: 'err' });
    },
  });

  const updateStageMutation = useMutation({
    mutationFn: (payload: {
      taskId: string;
      stageId: string;
      done: boolean;
      closureType?: ClosureType;
      summary?: string;
      evidenceRef?: string;
      expectedVersion?: number;
    }) =>
      api.updateSpokeStage(pluginId, payload.taskId, payload.stageId, {
        done: payload.done,
        closureType: payload.closureType,
        summary: payload.summary,
        evidenceRef: payload.evidenceRef,
        expectedVersion: payload.expectedVersion,
      }),
    onSuccess: () => {
      invalidateAll();
      pushToast({ title: '阶段状态已同步主控台', tone: 'ok' });
    },
    onError: (err) => {
      pushToast({ title: '更新阶段失败', body: errorMessage(err), tone: 'err' });
    },
  });

  const pushScheduleMutation = useMutation({
    mutationFn: () => {
      if (!scheduleTarget) throw new Error('NO_TARGET');
      let startAt: string | undefined;
      if (scheduleMode === 'manual') {
        const [hour, minute] = schedTime.split(':').map(Number);
        const [year, month, day] = schedDate.split('-').map(Number);
        startAt = new Date(year, month - 1, day, hour || 0, minute || 0, 0).toISOString();
      }
      return api.pushSpokeTaskSchedule(pluginId, scheduleTarget.item.task.id, {
        stageId: scheduleTarget.stage?.stageId,
        startAt,
        durationMinutes: schedDuration,
      });
    },
    onSuccess: (res) => {
      invalidateAll();
      setScheduleTarget(null);
      const conflictCount = res.conflicts.length;
      pushToast({
        title: '已推入唯一日历',
        body: `${formatDateTime(res.allocation.startAt)}${conflictCount > 0 ? `（提示：存在 ${conflictCount} 处重叠）` : ''}`,
        tone: conflictCount > 0 ? 'warn' : 'ok',
        actionLabel: '看日历',
        onAction: () => {
          setActiveScheduleDate(res.allocation.startAt);
          navigateHub('schedule');
        },
      });
    },
    onError: (err) => {
      pushToast({ title: '推入日历失败', body: errorMessage(err), tone: 'err' });
    },
  });

  const registerArtifactMutation = useMutation({
    mutationFn: () => {
      if (!artifactTarget) throw new Error('NO_TARGET');
      return api.registerSpokeArtifact(pluginId, artifactTarget.item.task.id, {
        title: artTitle.trim(),
        artifactType: artType.trim() || undefined,
        stageId: artStageId || undefined,
        fileName: artifactMode === 'markdown' ? artFileName.trim() : undefined,
        content: artifactMode === 'markdown' ? artContent : undefined,
        vaultPath: artifactMode === 'vault_path' ? artVaultPath.trim() : undefined,
      });
    },
    onSuccess: (res) => {
      invalidateAll();
      setArtifactTarget(null);
      setArtTitle('');
      setArtType('');
      setArtFileName('');
      setArtContent('');
      setArtVaultPath('');
      setArtStageId('');
      pushToast({ title: '已登记产出物', body: res.artifact.title, tone: 'ok' });
    },
    onError: (err) => {
      pushToast({ title: '登记失败', body: errorMessage(err), tone: 'err' });
    },
  });

  const aiPrepMutation = useMutation({
    mutationFn: (payload: { taskId: string; stageId: string }) =>
      api.triggerSpokeStageAi(pluginId, payload.taskId, {
        stageId: payload.stageId,
        runTurn: true,
      }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['session-history'] });
      pushToast({
        title: res.workerDispatched ? 'AI 筹备已启动' : '已创建筹备会话（Worker 未就绪）',
        body: res.workerDispatched
          ? `Agent ${res.agentId} 正在基于 CONTEXT.md 协助当前阶段`
          : res.workerError ?? '可前往 01 探索与设计手动重试',
        tone: res.workerDispatched ? 'ok' : 'warn',
        actionLabel: '打开会话',
        onAction: () => {
          setActiveSessionId(res.sessionId);
          navigateHub('explore');
        },
      });
    },
    onError: (err) => {
      pushToast({ title: 'AI 筹备失败', body: errorMessage(err), tone: 'err' });
    },
  });

  const handleExternalEntry = async (
    entry: PluginExternalEntry,
    item: SpokeTaskItem | null
  ) => {
    const action = resolveExternalEntryAction(entry, {
      vaultPath: item?.task.vaultPath,
      taskCode: item?.task.displayCode,
    });
    if (action.mode === 'handoff') {
      if (!item) {
        pushToast({ title: '请先选择一个项目', tone: 'warn' });
        return;
      }
      setHandoffTask({
        id: item.task.id,
        displayCode: item.task.displayCode,
        title: item.task.title,
      });
      return;
    }
    if (action.mode === 'blocked') {
      pushToast({ title: '入口不可用', body: action.reason, tone: 'warn' });
      return;
    }
    if (action.mode === 'copy') {
      try {
        await copyTextWithFallback(action.text);
        pushToast({ title: `已复制：${entry.label}`, body: action.text, tone: 'ok' });
      } catch (err) {
        pushToast({ title: '复制失败', body: errorMessage(err), tone: 'err' });
      }
      return;
    }
    if (action.mode === 'open_link') {
      window.open(action.href, '_blank', 'noopener,noreferrer');
      return;
    }
    window.location.href = action.href;
  };

  const openScheduleModal = (item: SpokeTaskItem, stage?: PluginPipelineStage) => {
    setScheduleMode('auto');
    setSchedDate(toLocalDateKey(new Date()));
    setSchedTime('14:00');
    setSchedDuration(stage?.estimatedMinutes ?? item.task.estimatedMinutes ?? 60);
    setScheduleTarget({ item, stage });
  };

  const openArtifactModal = (item: SpokeTaskItem, stageId?: string) => {
    setArtifactMode('markdown');
    setArtTitle('');
    setArtType('');
    setArtFileName('');
    setArtContent('');
    setArtVaultPath('');
    setArtStageId(stageId ?? '');
    setArtifactTarget({ item, stageId });
  };

  const handleCreateSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!newTitle.trim()) {
      pushToast({ title: '请填写项目标题', tone: 'warn' });
      return;
    }
    createTaskMutation.mutate();
  };

  const handleStageToggle = (item: SpokeTaskItem, stage: PluginPipelineStage, done: boolean) => {
    if (done) {
      updateStageMutation.mutate({
        taskId: item.task.id,
        stageId: stage.stageId,
        done: false,
        expectedVersion: item.recordVersion,
      });
      return;
    }
    if (stage.defaultClosureType === 'check') {
      updateStageMutation.mutate({
        taskId: item.task.id,
        stageId: stage.stageId,
        done: true,
        closureType: 'check',
        expectedVersion: item.recordVersion,
      });
      return;
    }
    setStageProofTarget({
      taskId: item.task.id,
      stage,
      recordVersion: item.recordVersion,
    });
  };

  const handleStageProofSubmit = async (draft: ClosureProofDraft) => {
    if (!stageProofTarget) return;
    await updateStageMutation.mutateAsync({
      taskId: stageProofTarget.taskId,
      stageId: stageProofTarget.stage.stageId,
      done: true,
      closureType: draft.closureType,
      summary: draft.summary,
      evidenceRef: draft.evidenceRef,
      expectedVersion: stageProofTarget.recordVersion,
    });
  };

  const handleTaskClosureSubmit = async (draft: ClosureProofDraft) => {
    if (!taskClosureTarget) return;
    await api.submitClosureProof(taskClosureTarget.task.id, {
      closureType: draft.closureType,
      proofValue: draft.evidenceRef ?? draft.summary,
      note: draft.summary,
    });
    invalidateAll();
    pushToast({
      title: '任务已提交闭环',
      body: `${taskClosureTarget.task.displayCode} · ${taskClosureTarget.task.title}`,
      tone: 'ok',
    });
  };

  if (workspaceQuery.isError) {
    return (
      <div className="spoke-ws">
        <QueryError
          message={`工坊加载失败：${errorMessage(workspaceQuery.error)}`}
          onRetry={() => void workspaceQuery.refetch()}
        />
      </div>
    );
  }

  if (workspaceQuery.isPending || !workspace || !plugin) {
    return (
      <div className="spoke-ws">
        <article className="spoke-ws__panel">
          <SkeletonGroup rows={5} />
        </article>
      </div>
    );
  }

  const pluginEntries = plugin.pipeline?.externalEntries ?? [];
  const goals = goalsQuery.data ?? [];

  return (
    <div className="spoke-ws" style={{ '--hue': hue } as CSSProperties}>
      <header className="spoke-ws__hero">
        <div className="spoke-ws__hero-main">
          <span className="spoke-ws__icon">
            <Icon size={22} aria-hidden="true" />
          </span>
          <div>
            <span className="loop-eyebrow">Spoke · {plugin.id}</span>
            <div className="spoke-ws__title-row">
              <h1>{plugin.name}</h1>
              <span className="loop-pill loop-pill--info">v{plugin.version}</span>
              {plugin.categoryDir ? (
                <span className="loop-tag">{plugin.categoryDir}</span>
              ) : null}
            </div>
            <p className="spoke-ws__desc">
              {plugin.description ?? '由 manifest.json 声明驱动的通用流程工坊。'}
            </p>
            {pluginEntries.length > 0 ? (
              <div className="spoke-ws__entry-row">
                {pluginEntries.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    className="loop-btn loop-btn--ghost sm"
                    onClick={() => void handleExternalEntry(entry, selectedItem)}
                  >
                    <EntryIcon kind={entry.kind} />
                    {entry.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
        <div className="spoke-ws__hero-actions">
          <button
            type="button"
            className="loop-btn loop-btn--ghost"
            onClick={() => navigateHub('today')}
          >
            <ArrowLeft size={15} aria-hidden="true" />
            返回主控台
          </button>
          <button
            type="button"
            className="loop-btn loop-btn--primary"
            onClick={() => setCreateOpen(true)}
          >
            <Plus size={15} aria-hidden="true" />
            新建工坊项目
          </button>
        </div>
      </header>

      <section className="loop-metric-grid" aria-label="工坊实时指标">
        <article className="loop-metric">
          <div className="loop-metric__top">
            <span className="loop-metric__label">进行中项目</span>
          </div>
          <strong className="loop-metric__value">{workspace.metrics.activeTasks}</strong>
          <span className="loop-metric__detail">共 {workspace.metrics.totalTasks} 个关联任务</span>
        </article>
        <article className="loop-metric">
          <div className="loop-metric__top">
            <span className="loop-metric__label">已闭环项目</span>
          </div>
          <strong className="loop-metric__value is-ok">{workspace.metrics.doneTasks}</strong>
          <span className="loop-metric__detail">与主控台任务状态实时同步</span>
        </article>
        <article className="loop-metric">
          <div className="loop-metric__top">
            <span className="loop-metric__label">已排入日历</span>
          </div>
          <strong className="loop-metric__value">{workspace.metrics.scheduledTasks}</strong>
          <span className="loop-metric__detail">统一写入 03 唯一时间安排</span>
        </article>
        <article className="loop-metric">
          <div className="loop-metric__top">
            <span className="loop-metric__label">累计产出物</span>
          </div>
          <strong className="loop-metric__value">{workspace.metrics.totalArtifacts}</strong>
          <span className="loop-metric__detail">
            Agent {workspace.runtimeAgents.length} · Skill {workspace.runtimeSkills.length}
          </span>
        </article>
      </section>

      {CustomSlot ? (
        <section className="spoke-ws__slot-card" aria-label="工坊专属视图">
          <CustomSlot
            plugin={plugin}
            workspace={workspace}
            selectedItem={selectedItem}
            onRefresh={() => void workspaceQuery.refetch()}
          />
        </section>
      ) : null}

      <div className="spoke-ws__grid">
        <section className="spoke-ws__panel" aria-label="工坊项目列表">
          <header className="spoke-ws__panel-head">
            <h2>工坊项目</h2>
            <SegmentedControl<FilterMode>
              ariaLabel="筛选项目状态"
              value={filter}
              onChange={setFilter}
              options={[
                ['all', '全部'],
                ['active', '进行中'],
                ['done', '已闭环'],
              ]}
            />
          </header>

          {filteredItems.length === 0 ? (
            <div className="loop-empty">
              暂无符合条件的工坊项目。点击右上角「新建工坊项目」开始第一条流水线。
            </div>
          ) : (
            <div className="spoke-ws__task-list">
              {filteredItems.map((item) => {
                const isSelected = selectedItem?.task.id === item.task.id;
                return (
                  <button
                    key={item.task.id}
                    type="button"
                    className={`spoke-ws__task-card ${isSelected ? 'is-active' : ''}`}
                    onClick={() => setSelectedTaskId(item.task.id)}
                  >
                    <div className="spoke-ws__task-top">
                      <span className="spoke-ws__task-code">{item.task.displayCode}</span>
                      <span className={`loop-pill ${item.task.status === 'done' ? 'loop-pill--ok' : 'loop-pill--info'}`}>
                        {STATUS_LABEL[item.task.status] ?? item.task.status}
                      </span>
                    </div>
                    <strong>{item.task.title}</strong>
                    <div className="spoke-ws__progress-row">
                      <span className="spoke-ws__progress-bar" aria-hidden="true">
                        <i style={{ width: `${item.progressPct}%` }} />
                      </span>
                      <span>
                        {item.completedStages}/{item.totalStages}
                      </span>
                    </div>
                    <div className="spoke-ws__task-meta">
                      <span>产出物 {item.artifacts.length}</span>
                      {item.nextAllocation ? (
                        <span>排期 {formatDateTime(item.nextAllocation.startAt)}</span>
                      ) : (
                        <span>未排期</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="spoke-ws__panel" aria-label="流水线工作台">
          {!selectedItem ? (
            <div className="loop-empty">请选择或新建一个项目，以推进阶段流水线与登记产出物。</div>
          ) : (
            <>
              <header className="spoke-ws__detail-head">
                <div className="spoke-ws__task-top">
                  <span className="spoke-ws__task-code">
                    {selectedItem.task.displayCode} · {selectedItem.task.vaultPath}
                  </span>
                  <span className="loop-tag">
                    进度 {selectedItem.progressPct}%
                  </span>
                </div>
                <h2>{selectedItem.task.title}</h2>
                {selectedItem.task.goalNote ? <p>{selectedItem.task.goalNote}</p> : null}

                <div className="spoke-ws__action-bar">
                  <button
                    type="button"
                    className="loop-btn loop-btn--primary sm"
                    onClick={() => openScheduleModal(selectedItem)}
                  >
                    <CalendarPlus size={14} aria-hidden="true" />
                    推入唯一日历
                  </button>
                  <button
                    type="button"
                    className="loop-btn loop-btn--ghost sm"
                    onClick={() =>
                      setHandoffTask({
                        id: selectedItem.task.id,
                        displayCode: selectedItem.task.displayCode,
                        title: selectedItem.task.title,
                      })
                    }
                  >
                    <Bot size={14} aria-hidden="true" />
                    交给外部 Agent
                  </button>
                  {selectedItem.task.status !== 'done' ? (
                    <button
                      type="button"
                      className="loop-btn loop-btn--ghost sm"
                      onClick={() => setTaskClosureTarget(selectedItem)}
                    >
                      <CheckCircle2 size={14} aria-hidden="true" />
                      提交整单闭环
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="loop-btn loop-btn--ghost sm"
                    onClick={() => {
                      void copyTextWithFallback(selectedItem.task.vaultPath)
                        .then(() => pushToast({ title: '已复制 Vault 路径', body: selectedItem.task.vaultPath, tone: 'ok' }))
                        .catch((err) => pushToast({ title: '复制失败', body: errorMessage(err), tone: 'err' }));
                    }}
                  >
                    <Copy size={14} aria-hidden="true" />
                    复制路径
                  </button>
                </div>

                <div className="spoke-ws__jump-row">
                  {selectedItem.linkedGoalIds[0] ? (
                    <button
                      type="button"
                      className="task-jump-capsule"
                      onClick={() => {
                        setActiveGoalId(selectedItem.linkedGoalIds[0]);
                        navigateHub('goals');
                      }}
                    >
                      <Target size={11} aria-hidden="true" />
                      关联目标
                      <ArrowUpRight size={11} aria-hidden="true" />
                    </button>
                  ) : null}
                  {selectedItem.nextAllocation ? (
                    <button
                      type="button"
                      className="task-jump-capsule"
                      onClick={() => {
                        setActiveScheduleDate(selectedItem.nextAllocation!.startAt);
                        navigateHub('schedule');
                      }}
                    >
                      <CalendarPlus size={11} aria-hidden="true" />
                      查看日程 {formatDateTime(selectedItem.nextAllocation.startAt)}
                      <ArrowUpRight size={11} aria-hidden="true" />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="task-jump-capsule"
                    onClick={() => navigateHub('execute')}
                  >
                    <FileText size={11} aria-hidden="true" />
                    前往 04 执行跟踪
                    <ArrowUpRight size={11} aria-hidden="true" />
                  </button>
                </div>
              </header>

              <div className="spoke-ws__stage-list" aria-label="流水线阶段">
                {stageDefs.length === 0 ? (
                  <div className="loop-empty">当前插件未声明 pipeline.stages。</div>
                ) : (
                  stageDefs.map((stage, index) => {
                    const state = selectedItem.stages.find((s) => s.stageId === stage.stageId);
                    const done = Boolean(state?.done);
                    const isCurrent = selectedItem.currentStageId === stage.stageId;
                    return (
                      <article
                        key={stage.stageId}
                        className={`spoke-ws__stage ${done ? 'is-done' : isCurrent ? 'is-current' : ''}`}
                      >
                        <button
                          type="button"
                          className={`spoke-ws__stage-toggle ${done ? 'is-done' : ''}`}
                          aria-label={done ? `取消完成 ${stage.name}` : `完成阶段 ${stage.name}`}
                          disabled={updateStageMutation.isPending}
                          onClick={() => handleStageToggle(selectedItem, stage, done)}
                        >
                          {done ? <Check size={14} aria-hidden="true" /> : index + 1}
                        </button>
                        <div className="spoke-ws__stage-body">
                          <div className="spoke-ws__stage-title">
                            <strong>{stage.name}</strong>
                            <span className="loop-tag">
                              {CLOSURE_LABEL[stage.defaultClosureType]}
                            </span>
                            <span className="spoke-ws__task-code">
                              {stage.estimatedMinutes} 分钟
                            </span>
                          </div>
                          {stage.description ? <p>{stage.description}</p> : null}
                          {state?.summary || state?.evidenceRef ? (
                            <div className="spoke-ws__stage-evidence">
                              {state.summary ? <div>{state.summary}</div> : null}
                              {state.evidenceRef ? <div>证据：{state.evidenceRef}</div> : null}
                            </div>
                          ) : null}
                        </div>
                        <div className="spoke-ws__stage-actions">
                          <button
                            type="button"
                            className="loop-btn loop-btn--ghost sm"
                            disabled={aiPrepMutation.isPending}
                            onClick={() =>
                              aiPrepMutation.mutate({
                                taskId: selectedItem.task.id,
                                stageId: stage.stageId,
                              })
                            }
                          >
                            <Sparkles size={13} aria-hidden="true" />
                            AI 筹备
                          </button>
                          <button
                            type="button"
                            className="loop-btn loop-btn--ghost sm"
                            onClick={() => openScheduleModal(selectedItem, stage)}
                          >
                            <CalendarPlus size={13} aria-hidden="true" />
                            排期
                          </button>
                          {(stage.externalEntries ?? []).map((entry) => (
                            <button
                              key={entry.id}
                              type="button"
                              className="loop-btn loop-btn--ghost sm"
                              onClick={() => void handleExternalEntry(entry, selectedItem)}
                            >
                              <EntryIcon kind={entry.kind} />
                              {entry.label}
                            </button>
                          ))}
                        </div>
                      </article>
                    );
                  })
                )}
              </div>

              <section className="spoke-ws__section" aria-label="产出物清单">
                <header className="spoke-ws__panel-head">
                  <h2>产出物 ({selectedItem.artifacts.length})</h2>
                  <button
                    type="button"
                    className="loop-btn loop-btn--ghost sm"
                    onClick={() => openArtifactModal(selectedItem, selectedItem.currentStageId ?? undefined)}
                  >
                    <FilePlus2 size={14} aria-hidden="true" />
                    登记产出物
                  </button>
                </header>
                {selectedItem.artifacts.length === 0 ? (
                  <div className="loop-empty">尚未登记产出物。可通过上方按钮新建 Markdown 或绑定已有 Vault 文件。</div>
                ) : (
                  <div className="spoke-ws__artifact-list">
                    {selectedItem.artifacts.map((art) => (
                      <div key={art.id} className="spoke-ws__artifact-row">
                        <div>
                          <strong>{art.title}</strong>
                          <small>{art.vaultPath}</small>
                        </div>
                        <span className="loop-tag">{art.artifactType}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <div className="spoke-ws__meta-bar">
                <span>注册 Agent：{workspace.runtimeAgents.join('、') || '通用执行器'}</span>
                <span>·</span>
                <span>技能：{workspace.runtimeSkills.join('、') || '无专属技能'}</span>
              </div>
            </>
          )}
        </section>
      </div>

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={`新建「${plugin.name}」项目`}
        description="创建后自动绑定工坊归属并投影 CONTEXT.md，可在 Hub 与工坊间实时双向同步。"
        size="md"
        dismissible={!createTaskMutation.isPending}
      >
        <form className="loop-form-grid" onSubmit={handleCreateSubmit}>
          <label className="loop-field">
            <span className="loop-field__label">项目标题</span>
            <input
              className="loop-input"
              value={newTitle}
              onChange={(event) => setNewTitle(event.target.value)}
              placeholder="例如：剪辑 12 月复盘短片 / 重构插件宿主"
              data-autofocus
            />
          </label>
          <label className="loop-field">
            <span className="loop-field__label">目标说明（可选）</span>
            <textarea
              className="loop-textarea"
              rows={3}
              value={newGoalNote}
              onChange={(event) => setNewGoalNote(event.target.value)}
              placeholder="补充预期产出、约束或验收重点"
            />
          </label>
          <div className="spoke-ws__time-grid">
            <TimeField
              variant="duration"
              label="预计时长"
              value={newEstimatedMinutes}
              onChange={setNewEstimatedMinutes}
              presets={[30, 45, 60, 90, 120]}
            />
            <div className="loop-field">
              <span className="loop-field__label">优先级</span>
              <SelectMenu
                ariaLabel="项目优先级"
                value={newPriority}
                onChange={setNewPriority}
                options={[
                  { value: '1', label: 'P1 · 低' },
                  { value: '2', label: 'P2 · 中' },
                  { value: '3', label: 'P3 · 高' },
                  { value: '4', label: 'P4 · 加急' },
                ]}
              />
            </div>
            <div className="loop-field">
              <span className="loop-field__label">挂载目标（可选）</span>
              <SelectMenu
                ariaLabel="挂载目标"
                value={newGoalId}
                onChange={setNewGoalId}
                options={[
                  { value: '', label: '不挂载目标' },
                  ...goals.map((goal) => ({ value: goal.id, label: goal.title })),
                ]}
              />
            </div>
          </div>
          <div className="loop-actions">
            <button
              type="button"
              className="loop-btn loop-btn--ghost"
              onClick={() => setCreateOpen(false)}
              disabled={createTaskMutation.isPending}
            >
              取消
            </button>
            <button
              type="submit"
              className="loop-btn loop-btn--primary"
              disabled={createTaskMutation.isPending}
            >
              {createTaskMutation.isPending ? '创建中…' : '创建项目'}
            </button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(scheduleTarget)}
        onClose={() => setScheduleTarget(null)}
        title="推入唯一日历"
        description={
          scheduleTarget?.stage
            ? `${scheduleTarget.item.task.title} · 阶段「${scheduleTarget.stage.name}」`
            : scheduleTarget?.item.task.title
        }
        size="md"
        dismissible={!pushScheduleMutation.isPending}
      >
        <div className="loop-form-grid">
          <SegmentedControl<ScheduleMode>
            ariaLabel="排期方式"
            value={scheduleMode}
            onChange={setScheduleMode}
            options={[
              ['auto', '自动找无冲突空档'],
              ['manual', '手动指定时段'],
            ]}
          />
          {scheduleMode === 'manual' ? (
            <div className="spoke-ws__time-grid">
              <TimeField
                variant="date"
                label="日期"
                value={schedDate}
                onChange={setSchedDate}
                allowClear={false}
              />
              <TimeField
                variant="time"
                label="开始时间"
                value={schedTime}
                onChange={setSchedTime}
                allowNone={false}
              />
              <TimeField
                variant="duration"
                label="时长"
                value={schedDuration}
                onChange={setSchedDuration}
                presets={[30, 45, 60, 90, 120]}
              />
            </div>
          ) : (
            <TimeField
              variant="duration"
              label="所需时长"
              value={schedDuration}
              onChange={setSchedDuration}
              presets={[30, 45, 60, 90, 120]}
            />
          )}
          <div className="loop-actions">
            <button
              type="button"
              className="loop-btn loop-btn--ghost"
              onClick={() => setScheduleTarget(null)}
              disabled={pushScheduleMutation.isPending}
            >
              取消
            </button>
            <button
              type="button"
              className="loop-btn loop-btn--primary"
              disabled={pushScheduleMutation.isPending}
              onClick={() => pushScheduleMutation.mutate()}
            >
              {pushScheduleMutation.isPending ? '排期中…' : '确认推入日历'}
            </button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(artifactTarget)}
        onClose={() => setArtifactTarget(null)}
        title="登记产出物"
        description="新建 Markdown 文档写入任务 Vault 目录，或绑定已有 Vault 相对路径。"
        size="md"
        dismissible={!registerArtifactMutation.isPending}
      >
        <form
          className="loop-form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            if (!artTitle.trim()) {
              pushToast({ title: '请填写产出物标题', tone: 'warn' });
              return;
            }
            registerArtifactMutation.mutate();
          }}
        >
          <SegmentedControl<ArtifactMode>
            ariaLabel="产出物来源"
            value={artifactMode}
            onChange={setArtifactMode}
            options={[
              ['markdown', '新建 Markdown 文档'],
              ['vault_path', '绑定已有 Vault 路径'],
            ]}
          />
          <label className="loop-field">
            <span className="loop-field__label">标题</span>
            <input
              className="loop-input"
              value={artTitle}
              onChange={(event) => setArtTitle(event.target.value)}
              placeholder="例如：第 1 版口播脚本"
              data-autofocus
            />
          </label>
          <div className="spoke-ws__time-grid">
            <label className="loop-field">
              <span className="loop-field__label">类型（可选）</span>
              <input
                className="loop-input"
                value={artType}
                onChange={(event) => setArtType(event.target.value)}
                placeholder="script_markdown"
              />
            </label>
            <div className="loop-field">
              <span className="loop-field__label">关联阶段（可选）</span>
              <SelectMenu
                ariaLabel="关联阶段"
                value={artStageId}
                onChange={setArtStageId}
                options={[
                  { value: '', label: '不关联特定阶段' },
                  ...stageDefs.map((stage) => ({ value: stage.stageId, label: stage.name })),
                ]}
              />
            </div>
          </div>
          {artifactMode === 'markdown' ? (
            <>
              <label className="loop-field">
                <span className="loop-field__label">文件名</span>
                <input
                  className="loop-input"
                  value={artFileName}
                  onChange={(event) => setArtFileName(event.target.value)}
                  placeholder="script_v1.md"
                />
              </label>
              <label className="loop-field">
                <span className="loop-field__label">文档内容</span>
                <textarea
                  className="loop-textarea"
                  rows={5}
                  value={artContent}
                  onChange={(event) => setArtContent(event.target.value)}
                  placeholder="# 大纲\n..."
                />
              </label>
            </>
          ) : (
            <label className="loop-field">
              <span className="loop-field__label">Vault 相对路径</span>
              <input
                className="loop-input"
                value={artVaultPath}
                onChange={(event) => setArtVaultPath(event.target.value)}
                placeholder={artifactTarget ? `${artifactTarget.item.task.vaultPath}/output.md` : '03_视频制作/...'}
              />
            </label>
          )}
          <div className="loop-actions">
            <button
              type="button"
              className="loop-btn loop-btn--ghost"
              onClick={() => setArtifactTarget(null)}
              disabled={registerArtifactMutation.isPending}
            >
              取消
            </button>
            <button
              type="submit"
              className="loop-btn loop-btn--primary"
              disabled={registerArtifactMutation.isPending}
            >
              {registerArtifactMutation.isPending ? '保存中…' : '保存并登记'}
            </button>
          </div>
        </form>
      </Dialog>

      <ClosureProofDialog
        open={Boolean(stageProofTarget)}
        onClose={() => setStageProofTarget(null)}
        defaultType={stageProofTarget?.stage.defaultClosureType ?? 'note'}
        onSubmit={handleStageProofSubmit}
      />

      <ClosureProofDialog
        open={Boolean(taskClosureTarget)}
        onClose={() => setTaskClosureTarget(null)}
        defaultType={taskClosureTarget?.task.closureType ?? 'check'}
        onSubmit={handleTaskClosureSubmit}
      />

      <ExternalAgentHandoffDialog
        task={handoffTask}
        onClose={() => setHandoffTask(null)}
      />
    </div>
  );
}
