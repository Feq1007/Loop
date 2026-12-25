import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import type { TaskHandoff } from '@workplatform/shared';
import { api } from '../api/client';
import { Dialog } from '../design-system';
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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const taskId = task?.id ?? null;

  const projectHandoff = useCallback(async (targetTaskId: string) => {
    setLoading(true);
    setError(null);
    setCopied(false);
    try {
      const result = await api.prepareTaskHandoff(targetTaskId);
      setHandoff(result);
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

  return (
    <Dialog
      open={Boolean(task)}
      onClose={onClose}
      size="lg"
      title={task ? `交给外部 Agent · ${task.displayCode}` : '交给外部 Agent'}
      description="打开时已尝试刷新磁盘上的 README.md 与 CONTEXT.md，指令仅含交接路径与 MCP 端点，不含任何密钥。"
    >
      <div className="handoff-dialog">
        {loading && !handoff ? (
          <p className="hub-inline-note">正在投影 CONTEXT.md 并生成 MCP 交接指令…</p>
        ) : null}

        {error ? (
          <p className="hub-error-line" role="alert">
            生成交接包失败：{error}
          </p>
        ) : null}

        {handoff ? (
          <>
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
              标准 MCP 交接指令
            </label>
            <textarea
              id="handoff-prompt-text"
              className="loop-textarea handoff-prompt"
              readOnly
              rows={10}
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
                className="btn btn-primary sm"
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
