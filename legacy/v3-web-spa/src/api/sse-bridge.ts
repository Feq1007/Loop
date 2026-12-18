import type { QueryClient } from '@tanstack/react-query';
import { useUiStore } from '../stores/ui-store';

/**
 * 全局唯一 SSE 桥接器 (Zero-Flicker Invalidation)
 * 严格按事件类型对 TanStack Query 执行最小粒度缓存失效，不触发整页重绘。
 */
export function startSseBridge(queryClient: QueryClient): () => void {
  let es: EventSource | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;

  const parsePayload = (raw: string): Record<string, any> => {
    try {
      const parsed = JSON.parse(raw);
      return parsed?.data ?? parsed ?? {};
    } catch {
      return {};
    }
  };

  const connect = () => {
    if (stopped) return;
    const token = useUiStore.getState().authToken;
    const url = token
      ? `/api/v1/events/stream?token=${encodeURIComponent(token)}`
      : '/api/v1/events/stream';

    es = new EventSource(url);

    es.addEventListener('connected', () => {
      useUiStore.getState().setSseConnected(true);
    });

    es.onerror = () => {
      useUiStore.getState().setSseConnected(false);
      es?.close();
      es = null;
      if (!stopped) {
        retryTimer = setTimeout(connect, 3000);
      }
    };

    const invalidateTaskKeys = (taskId?: string) => {
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['mobile-home'] });
      void queryClient.invalidateQueries({ queryKey: ['review-metrics'] });
      if (taskId) {
        void queryClient.invalidateQueries({ queryKey: ['task', taskId] });
      }
    };

    es.addEventListener('task.created', (e) => {
      const data = parsePayload((e as MessageEvent).data);
      invalidateTaskKeys(data.task?.id || data.taskId);
    });

    es.addEventListener('task.updated', (e) => {
      const data = parsePayload((e as MessageEvent).data);
      invalidateTaskKeys(data.task?.id || data.taskId);
    });

    es.addEventListener('task.promoted', (e) => {
      const data = parsePayload((e as MessageEvent).data);
      invalidateTaskKeys(data.promotedTask?.id || data.ideaTaskId);
      if (data.promotedTask?.displayCode) {
        useUiStore.getState().pushToast({
          title: `灵感已孵化为 ${data.promotedTask.displayCode}`,
          body: `已归类至 ${data.promotedTask.categoryDir}，领域 Agent 已就绪`,
          tone: 'pine',
        });
      }
    });

    es.addEventListener('task.completed', (e) => {
      const data = parsePayload((e as MessageEvent).data);
      invalidateTaskKeys(data.task?.id || data.taskId);
      void queryClient.invalidateQueries({ queryKey: ['goals'] });
      useUiStore.getState().pushToast({
        title: `闭环达成 · ${data.task?.displayCode || '任务已完成'}`,
        body: 'Vault 投影与经验提炼已自动触发',
        tone: 'pine',
      });
    });

    es.addEventListener('artifact.registered', (e) => {
      const data = parsePayload((e as MessageEvent).data);
      invalidateTaskKeys(data.artifact?.taskId);
    });

    es.addEventListener('evidence.added', (e) => {
      const data = parsePayload((e as MessageEvent).data);
      invalidateTaskKeys(data.taskId);
    });

    es.addEventListener('job.updated', (e) => {
      const data = parsePayload((e as MessageEvent).data);
      const job = data.job;
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      if (job?.taskId) {
        void queryClient.invalidateQueries({ queryKey: ['task', job.taskId] });
      }
      if (job?.sessionId) {
        void queryClient.invalidateQueries({ queryKey: ['sessions'] });
        void queryClient.invalidateQueries({ queryKey: ['session', job.sessionId] });
      }
      if (job) {
        if (job.status === 'running' || job.status === 'queued') {
          useUiStore.getState().setActiveJobBanner({
            jobId: job.id,
            jobType: job.jobType,
            progress: Number(job.progress || 0),
            status: job.status,
            message: data.message,
          });
        } else {
          useUiStore.getState().setActiveJobBanner(null);
          if (job.status === 'completed') {
            useUiStore.getState().pushToast({
              title: `后台算力任务完成 (${job.jobType})`,
              body: data.message || '产物与结构化结果已回写工作台',
              tone: 'pine',
            });
          }
        }
      }
    });

    const invalidateParseSession = (sessionId?: string) => {
      if (sessionId) {
        void queryClient.invalidateQueries({ queryKey: ['sessions'] });
        void queryClient.invalidateQueries({ queryKey: ['session', sessionId] });
      }
    };

    es.addEventListener('parse_job.updated', (e) => {
      const data = parsePayload((e as MessageEvent).data);
      invalidateParseSession(data.job?.sessionId || data.sessionId);
      const status = data.job?.status;
      if (data.job?.sessionId && (data.reason === 'created' || status === 'failed' || status === 'canceled')) {
        useUiStore.getState().pushToast({
          title: data.reason === 'created' ? '已创建解析任务' : '解析任务失败',
          body:
            data.reason === 'created'
              ? '内容暂存在会话临时空间，可在会话中继续追问'
              : data.message || `错误码 ${data.job?.resultJson?.errorCode || 'PARSE_FAILED'}`,
          tone: status === 'failed' || status === 'canceled' ? 'terra' : 'ochre',
        });
      }
    });

    es.addEventListener('content.parse_ready', (e) => {
      const data = parsePayload((e as MessageEvent).data);
      invalidateParseSession(data.sessionId);
      useUiStore.getState().pushToast({
        title: '内容解析完成',
        body: '结果已写入工作空间，正在生成初步分析并补充到当前会话',
        tone: 'pine',
      });
    });

    es.addEventListener('content.parse_failed', (e) => {
      const data = parsePayload((e as MessageEvent).data);
      invalidateParseSession(data.sessionId);
      useUiStore.getState().pushToast({
        title: '内容解析失败',
        body: data.errorMessage || data.errorCode || '请在会话中查看失败原因',
        tone: 'terra',
      });
    });

    es.addEventListener('approval.created', (e) => {
      const data = parsePayload((e as MessageEvent).data);
      const apr = data.approval;
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
      if (apr?.targetId) {
        void queryClient.invalidateQueries({ queryKey: ['task', apr.targetId] });
      }
      useUiStore.getState().pushToast({
        title: `新待审批决策 (${apr?.riskLevel || 'R2'})`,
        body: apr?.title || '请打开右侧审批抽屉确认恢复执行',
        tone: 'terra',
      });
    });

    const onApprovalDecided = (e: Event) => {
      const data = parsePayload((e as MessageEvent).data);
      const apr = data.approval;
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
      if (apr?.targetId) {
        void queryClient.invalidateQueries({ queryKey: ['task', apr.targetId] });
      }
    };
    es.addEventListener('approval.approved', onApprovalDecided);
    es.addEventListener('approval.rejected', onApprovalDecided);

    es.addEventListener('sentinel.alert', (e) => {
      const data = parsePayload((e as MessageEvent).data);
      void queryClient.invalidateQueries({ queryKey: ['sentinel-alerts'] });
      if (data.alert) {
        useUiStore.getState().pushLiveAlert(data.alert);
      }
    });

    es.addEventListener('memory.proposed', (e) => {
      const data = parsePayload((e as MessageEvent).data);
      void queryClient.invalidateQueries({ queryKey: ['memories'] });
      useUiStore.getState().pushToast({
        title: 'AI 提炼了 1 条新经验记忆',
        body: data.memory?.content?.slice(0, 64) || '前往今日总控台或记忆库点击确认入库',
        tone: 'ochre',
      });
    });

    es.addEventListener('memory.updated', () => {
      void queryClient.invalidateQueries({ queryKey: ['memories'] });
    });

    es.addEventListener('dev.sandbox_ready', (e) => {
      const data = parsePayload((e as MessageEvent).data);
      if (data.taskId) void queryClient.invalidateQueries({ queryKey: ['task', data.taskId] });
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
    });

    es.addEventListener('dev.merged', (e) => {
      const data = parsePayload((e as MessageEvent).data);
      if (data.taskId) void queryClient.invalidateQueries({ queryKey: ['task', data.taskId] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
      useUiStore.getState().pushToast({
        title: `开发沙箱已安全合入 ${data.baseBranch || 'main'}`,
        body: data.mergeCommit ? `Commit ${data.mergeCommit} 已闭环归档` : undefined,
        tone: 'pine',
      });
    });

    es.addEventListener('session.message', (e) => {
      const data = parsePayload((e as MessageEvent).data);
      void queryClient.invalidateQueries({ queryKey: ['sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['session-history'] });
      if (data.sessionId) {
        void queryClient.invalidateQueries({ queryKey: ['session', data.sessionId] });
      }
    });

    es.addEventListener('session.escalated', (e) => {
      const data = parsePayload((e as MessageEvent).data);
      if (data.sessionId) {
        void queryClient.invalidateQueries({ queryKey: ['session', data.sessionId] });
      }
      useUiStore.getState().pushToast({
        title: '已升维至 Python Deep Worker',
        body: data.message || '正在执行深度调研与多步推理...',
        tone: 'ochre',
      });
    });

    es.addEventListener('plan.committed', () => {
      void queryClient.invalidateQueries({ queryKey: ['calendar'] });
      void queryClient.invalidateQueries({ queryKey: ['plan-versions'] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    });

    es.addEventListener('goal.created', () => {
      void queryClient.invalidateQueries({ queryKey: ['goals'] });
    });

    es.addEventListener('plugin.record_created', (e) => {
      const data = parsePayload((e as MessageEvent).data);
      void queryClient.invalidateQueries({ queryKey: ['plugin-records', data.pluginId] });
      void queryClient.invalidateQueries({ queryKey: ['plugins'] });
    });

    es.addEventListener('asset.archived', () => {
      void queryClient.invalidateQueries({ queryKey: ['assets'] });
    });

    es.addEventListener('plugins.refreshed', () => {
      void queryClient.invalidateQueries({ queryKey: ['plugins'] });
    });

    es.addEventListener('runtime.registry_updated', () => {
      void queryClient.invalidateQueries({ queryKey: ['runtime-overview'] });
    });

    const onRunChange = (e: Event) => {
      const data = parsePayload((e as MessageEvent).data);
      const run = data.run;
      const runId = data.runId || run?.id;
      void queryClient.invalidateQueries({ queryKey: ['runtime-runs'] });
      void queryClient.invalidateQueries({ queryKey: ['runtime-overview'] });
      if (runId) {
        void queryClient.invalidateQueries({ queryKey: ['runtime-run', runId] });
      }
      if (data.taskId || run?.taskId) {
        void queryClient.invalidateQueries({ queryKey: ['task', data.taskId || run?.taskId] });
      }
      if (data.sessionId || run?.sessionId) {
        void queryClient.invalidateQueries({ queryKey: ['session', data.sessionId || run?.sessionId] });
        void queryClient.invalidateQueries({ queryKey: ['sessions'] });
      }
    };
    es.addEventListener('run.started', onRunChange);
    es.addEventListener('run.step', onRunChange);
    es.addEventListener('run.updated', onRunChange);
    es.addEventListener('run.interrupt_requested', onRunChange);
    es.addEventListener('run.resuming', onRunChange);

    const onOsEvent = () => {
      void queryClient.invalidateQueries({ queryKey: ['os-proposals'] });
      void queryClient.invalidateQueries({ queryKey: ['os-workflow-runs'] });
      void queryClient.invalidateQueries({ queryKey: ['os-executors'] });
      void queryClient.invalidateQueries({ queryKey: ['runtime-overview'] });
    };
    es.addEventListener('orchestrator.run_event', onOsEvent);
    es.addEventListener('proposal.created', onOsEvent);
    es.addEventListener('proposal.executed', onOsEvent);
    es.addEventListener('proposal.rejected', onOsEvent);
    es.addEventListener('workflow.waiting_for_user', onOsEvent);
    es.addEventListener('workflow.waiting_for_approval', onOsEvent);
    es.addEventListener('workflow.completed', onOsEvent);

    const onMemoryEvent = () => {
      void queryClient.invalidateQueries({ queryKey: ['memories'] });
      void queryClient.invalidateQueries({ queryKey: ['os-memories'] });
    };
    es.addEventListener('memory.proposed', onMemoryEvent);
    es.addEventListener('memory.updated', onMemoryEvent);
    es.addEventListener('memory.corrected', onMemoryEvent);
    es.addEventListener('memory.deleted', onMemoryEvent);
  };

  connect();

  return () => {
    stopped = true;
    if (retryTimer) clearTimeout(retryTimer);
    es?.close();
    useUiStore.getState().setSseConnected(false);
  };
}
