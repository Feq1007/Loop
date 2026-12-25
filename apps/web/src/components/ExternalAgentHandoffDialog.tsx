import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, FolderOpen, Play, RefreshCw } from 'lucide-react';
import type { TaskHandoff } from '@workplatform/shared';
import { api } from '../api/client';
import { Dialog, SelectMenu } from '../design-system';
import { errorMessage, formatClock } from '../lib/format';
import { useUiStore } from '../stores/ui-store';

export interface ExternalAgentHandoffTask {
  id: string;
  displayCode: string;
  title: string;
}

interface ExternalAgentHandoffDialogProps {
  task: ExternalAgentHandoffTask | null;
  onClose: () => void;
}

type ExecutorOption = Awaited<ReturnType<typeof api.listExecutors>>[number];

export async function copyTextWithFallback(text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fall through to execCommand fallback for non-secure or restricted contexts.
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(textarea);
  if (!ok) {
    throw new Error('CLIPBOARD_COPY_FAILED');
  }
}

export function ExternalAgentHandoffDialog({ task, onClose }: ExternalAgentHandoffDialogProps) {
  const pushToast = useUiStore((state) => state.pushToast);
  const [handoff, setHandoff] = useState<TaskHandoff | null>(null);
  const [executors, setExecutors] = useState<ExecutorOption[]>([]);
  const [selectedExecutorId, setSelectedExecutorId] = useState<string>('agy-cli-harness');
  const [loading, setLoading] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [openingDir, setOpeningDir] = useState(false);
  const [dispatchedRunId, setDispatchedRunId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const taskId = task?.id ?? null;

  const projectHandoff = useCallback(async (targetTaskId: string) => {
    setLoading(true);
    setError(null);
    setCopied(false);
    setDispatchedRunId(null);
    try {
      const [result, execList, prefs] = await Promise.all([
        api.prepareTaskHandoff(targetTaskId),
        api.listExecutors().catch(() => [] as ExecutorOption[]),
        api.getHarnessPrefs().catch(() => null),
      ]);
      setHandoff(result);
      setExecutors(execList);
      if (prefs?.defaultExternalExecutorId) {
        setSelectedExecutorId(prefs.defaultExternalExecutorId);
      } else {
        const firstHealthy = execList.find((e) => e.healthy && e.kind === 'external');
        if (firstHealthy) setSelectedExecutorId(firstHealthy.id);
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!taskId) {
      setHandoff(null);
      setError(null);
      setCopied(false);
      setDispatchedRunId(null);
      return;
    }
    void projectHandoff(taskId);
  }, [projectHandoff, taskId]);

  const handleCopy = async () => {
    if (!handoff) return;
    try {
      await copyTextWithFallback(handoff.handoffPrompt);
      setCopied(true);
      pushToast({
        title: '已复制 MCP 交接指令',
        body: `${handoff.displayCode} · ${handoff.title}`,
        tone: 'ok',
      });
    } catch (cause) {
      pushToast({
        title: '复制失败',
        body: `请手动选中下方指令复制（${errorMessage(cause)}）`,
        tone: 'err',
      });
    }
  };

  const handleOpenInApp = async () => {
    if (!task || openingDir) return;
    setOpeningDir(true);
    setError(null);
    try {
      const res = await api.launchWorkspace({
        targetType: 'task',
        targetId: task.id,
        newSession: true,
      });
      pushToast({
        title: `已打开 ${res.launcher}`,
        body: `已聚焦当前任务 · 目录：${res.relativePath}`,
        tone: 'ok',
        durationMs: 6000,
      });
    } catch (cause) {
      setError(`打开目录失败：${errorMessage(cause)}`);
    } finally {
      setOpeningDir(false);
    }
  };

  const handleDispatch = async () => {
    if (!task || !handoff || dispatching) return;
    setDispatching(true);
    setError(null);
    try {
      const res = await api.startOrchestratedRun({
        taskId: task.id,
        preferredExecutorId: selectedExecutorId,
        prompt: handoff.handoffPrompt,
        heavyTask: true,
      });
      setDispatchedRunId(res.run.id);
      pushToast({
        title: '已派发本机 CLI 执行',
        body: `${selectedExecutorId} · ${res.run.id}`,
        tone: 'ok',
      });
    } catch (cause) {
      setError(`派发失败：${errorMessage(cause)}`);
    } finally {
      setDispatching(false);
    }
  };

  const selectOptions = executors.map((exec) => ({
    value: exec.id,
    label: `${exec.name}${exec.healthy ? '' : '（未就绪）'}`,
    description: exec.detail || exec.binaryPath || exec.id,
    disabled: !exec.healthy,
  }));

  return (
    <Dialog
      open={Boolean(task)}
      onClose={onClose}
      size="lg"
      title={task ? `交给本机 CLI / 外部 Agent · ${task.displayCode}` : '交给外部 Agent'}
      description="支持直接派发本机已安装的 agy / codex CLI 执行，或复制标准 MCP 交接指令。全程使用短期 CapabilityToken，不含主密钥。"
    >
      <div className="handoff-dialog">
        {loading && !handoff ? (
          <p className="hub-inline-note">正在投影 CONTEXT.md 并检测本机 CLI 执行器…</p>
        ) : null}

        {error ? (
          <p className="hub-error-line" role="alert">
            {error}
          </p>
        ) : null}

        {dispatchedRunId ? (
          <p className="hub-inline-note" role="status">
            已启动运行 <code>{dispatchedRunId}</code>（可在「个人中心与系统设置」或副驾驶监控中查看日志、纠偏或中止）。
          </p>
        ) : null}

        {handoff ? (
          <>
            <div className="handoff-dispatch-row">
              <button
                type="button"
                className="btn btn-primary sm"
                disabled={openingDir || loading}
                onClick={() => void handleOpenInApp()}
              >
                <FolderOpen size={13} aria-hidden="true" />
                {openingDir ? '打开中…' : '在 AI Coding App 中打开目录（含当前任务焦点）'}
              </button>
            </div>

            <div className="handoff-dispatch-row">
              <SelectMenu
                ariaLabel="选择执行器 CLI"
                variant="field"
                value={selectedExecutorId}
                onChange={setSelectedExecutorId}
                options={
                  selectOptions.length > 0
                    ? selectOptions
                    : [
                        { value: 'agy-cli-harness', label: 'Antigravity CLI (agy)' },
                        { value: 'codex-cli-harness', label: 'OpenAI Codex CLI (codex)' },
                        { value: 'builtin-python-langgraph', label: 'Built-in Python Runtime' },
                      ]
                }
              />
              <button
                type="button"
                className="btn btn-primary sm"
                disabled={dispatching || loading}
                onClick={() => void handleDispatch()}
              >
                <Play size={13} aria-hidden="true" />
                {dispatching ? '派发中…' : '直接派发 CLI 执行'}
              </button>
            </div>

            <dl className="handoff-meta">
              <div>
                <dt>CONTEXT.md 路径</dt>
                <dd>{handoff.contextPath}</dd>
              </div>
              <div>
                <dt>MCP Endpoint</dt>
                <dd>{handoff.mcpEndpoint}</dd>
              </div>
              <div>
                <dt>最近投影时间</dt>
                <dd>{formatClock(handoff.projectedAt)}</dd>
              </div>
            </dl>

            <label className="handoff-prompt-label" htmlFor="handoff-prompt-text">
              标准 MCP 交接指令（也可手动复制）
            </label>
            <textarea
              id="handoff-prompt-text"
              className="loop-textarea handoff-prompt"
              readOnly
              rows={9}
              value={handoff.handoffPrompt}
              onFocus={(event) => event.currentTarget.select()}
            />

            <div className="handoff-actions">
              <button
                type="button"
                className="btn btn-ghost sm"
                disabled={loading || !taskId}
                onClick={() => taskId && void projectHandoff(taskId)}
              >
                <RefreshCw size={13} aria-hidden="true" />
                {loading ? '投影中…' : '重新投影 CONTEXT.md'}
              </button>
              <button
                type="button"
                className="btn btn-ghost sm"
                disabled={loading}
                onClick={() => void handleCopy()}
              >
                {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                {copied ? '已复制交接指令' : '复制 MCP 交接指令'}
              </button>
            </div>
          </>
        ) : null}
      </div>
    </Dialog>
  );
}
