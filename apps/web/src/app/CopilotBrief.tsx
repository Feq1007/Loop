import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, CircleDot } from 'lucide-react';
import { api } from '../api/client';
import { formatDateTime } from '../lib/format';
import { useUiStore } from '../stores/ui-store';

export function CopilotBrief() {
  const navigateHub = useUiStore((state) => state.navigateHub);
  const { data: proposals = [] } = useQuery({
    queryKey: ['proposals', 'pending'],
    queryFn: () => api.listPendingProposals(10),
    refetchInterval: 30_000,
  });
  const { data: tasks = [] } = useQuery({
    queryKey: ['tasks'],
    queryFn: api.listTasks,
  });
  const openTasks = tasks.filter((task) => !['done', 'canceled'].includes(task.status));
  const doing = openTasks.filter((task) => task.status === 'doing');

  return (
    <div className="loop-copilot-brief">
      <p>
        当前展示本地事实摘要。真实 AI 对话与提案执行将在 Phase 3.4 接入统一 Runtime，
        这里不会生成假建议。
      </p>
      <div className="loop-copilot-brief__stats">
        <div>
          <small>待决策提案</small>
          <b>{proposals.length}</b>
        </div>
        <div>
          <small>正在进行</small>
          <b>{doing.length}</b>
        </div>
        <div>
          <small>未完成待办</small>
          <b>{openTasks.length}</b>
        </div>
      </div>

      <div className="loop-copilot-brief__section">
        <strong>待决策</strong>
        {proposals.length === 0 ? (
          <p className="loop-copilot-brief__empty">当前没有待决策提案。</p>
        ) : (
          <ul>
            {proposals.slice(0, 4).map((proposal) => (
              <li key={proposal.id}>
                <span>
                  <CircleDot size={13} aria-hidden="true" />
                  {proposal.operation}
                </span>
                <small>
                  {proposal.riskLevel} · {formatDateTime(proposal.createdAt)}
                </small>
              </li>
            ))}
          </ul>
        )}
      </div>

      <button type="button" className="loop-btn loop-btn--ghost loop-btn--sm" onClick={() => navigateHub('system')}>
        查看系统状态
        <ArrowUpRight size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
