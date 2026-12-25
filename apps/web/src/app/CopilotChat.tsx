import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, ShieldAlert, X } from 'lucide-react';
import { api } from '../api/client';
import { SegmentedControl } from '../design-system';
import { HarnessConsolePanel } from '../components/HarnessConsolePanel';
import { errorMessage } from '../lib/format';
import { useUiStore } from '../stores/ui-store';

type Proposal = Awaited<ReturnType<typeof api.listPendingProposals>>[number];

const OPERATION_LABELS: Record<string, string> = {
  'approval.request': '权限 / 排期审批',
  'goal.create': '创建目标',
  'task.create': '创建任务',
  'task.create_batch': '批量创建任务',
  'task.update_fields': '更新任务',
  'idea.crystallize': '保存 Idea',
  'task.promote': '推进任务',
  'memory.confirm': '确认记忆',
  mcp_tool_call: '外部工具调用',
};

function proposalLabel(proposal: Proposal): string {
  const payload = proposal.payloadJson as Record<string, unknown> | null;
  if (payload && typeof payload.title === 'string' && payload.title.trim()) {
    return payload.title.trim();
  }
  return OPERATION_LABELS[proposal.operation] ?? proposal.operation;
}

export function CopilotChat() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const [drawerTab, setDrawerTab] = useState<'approvals' | 'runs'>('approvals');
  const [busyProposalId, setBusyProposalId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const proposalsQuery = useQuery({
    queryKey: ['proposals', 'pending'],
    queryFn: () => api.listPendingProposals(20),
    refetchInterval: 30_000,
  });
  const briefQuery = useQuery({
    queryKey: ['user-live-brief'],
    queryFn: api.getUserLiveBrief,
    refetchInterval: 60_000,
  });

  const proposals = proposalsQuery.data ?? [];
  const alerts = briefQuery.data?.activeAlerts ?? [];

  const decide = async (proposal: Proposal, action: 'approve' | 'reject') => {
    if (busyProposalId) return;
    setBusyProposalId(proposal.id);
    setActionError(null);
    const label = proposalLabel(proposal);
    try {
      if (action === 'approve') {
        await api.approveProposal(proposal.id);
        pushToast({
          title: '提案已批准并执行',
          body: `${label} 已写入执行记录。`,
          tone: 'ok',
        });
      } else {
        await api.rejectProposal(proposal.id);
        pushToast({ title: '提案已拒绝', body: label, tone: 'warn' });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['proposals'] }),
        queryClient.invalidateQueries({ queryKey: ['tasks'] }),
        queryClient.invalidateQueries({ queryKey: ['goals'] }),
        queryClient.invalidateQueries({ queryKey: ['calendar'] }),
        queryClient.invalidateQueries({ queryKey: ['plans'] }),
        queryClient.invalidateQueries({ queryKey: ['review-metrics'] }),
        queryClient.invalidateQueries({ queryKey: ['memories'] }),
        queryClient.invalidateQueries({ queryKey: ['user-live-brief'] }),
        queryClient.invalidateQueries({ queryKey: ['global-search'] }),
      ]);
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setBusyProposalId(null);
    }
  };

  return (
    <div className="copilot-chat">
      <div style={{ padding: '8px 12px 0' }}>
        <SegmentedControl
          ariaLabel="工作台抽屉视图"
          value={drawerTab}
          onChange={setDrawerTab}
          options={[
            ['approvals', `待审批提案${proposals.length > 0 ? ` (${proposals.length})` : ''}`],
            ['runs', '外部连接与运行'],
          ]}
        />
      </div>

      {drawerTab === 'runs' ? (
        <div className="copilot-chat__scroll">
          <HarnessConsolePanel compact />
        </div>
      ) : (
        <div className="copilot-chat__scroll">
          <p className="copilot-chat__hint">
            网页不再内置 AI 对话；探索与执行请一键拉起本机 AI Coding APP（Antigravity / Codex / VS Code）。此处集中处理待审批提案与主动预警。
          </p>

          {actionError ? (
            <p className="loop-field__error" role="alert">
              {actionError}
            </p>
          ) : null}

          {proposals.length > 0 ? (
            <div className="copilot-chat__proposals">
              <div className="copilot-chat__section-title">
                <ShieldAlert size={13} aria-hidden="true" />
                <span>待决策提案 {proposals.length}</span>
              </div>
              {proposals.map((proposal) => (
                <article key={proposal.id} className="copilot-chat__proposal">
                  <div className="copilot-chat__proposal-head">
                    <b>{proposalLabel(proposal)}</b>
                    <span className="pill warn">{proposal.riskLevel}</span>
                  </div>
                  <p>{proposal.rationale}</p>
                  <div className="copilot-chat__proposal-actions">
                    <button
                      type="button"
                      className="loop-btn loop-btn--ghost loop-btn--sm"
                      disabled={busyProposalId === proposal.id}
                      onClick={() => void decide(proposal, 'reject')}
                    >
                      <X size={13} aria-hidden="true" />
                      拒绝
                    </button>
                    <button
                      type="button"
                      className="loop-btn loop-btn--primary loop-btn--sm"
                      disabled={busyProposalId === proposal.id}
                      onClick={() => void decide(proposal, 'approve')}
                    >
                      <Check size={13} aria-hidden="true" />
                      {busyProposalId === proposal.id ? '执行中…' : '批准执行'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="copilot-chat__empty">当前没有待审批提案。</p>
          )}

          {alerts.length > 0 ? (
            <div className="copilot-chat__proposals">
              <div className="copilot-chat__section-title">
                <AlertTriangle size={13} aria-hidden="true" />
                <span>主动预警 {alerts.length}</span>
              </div>
              {alerts.slice(0, 6).map((alert) => (
                <article key={alert.id} className="copilot-chat__proposal">
                  <div className="copilot-chat__proposal-head">
                    <b>{alert.title}</b>
                    <span className={`pill ${alert.severity === 'critical' ? 'err' : 'warn'}`}>
                      {alert.rule}
                    </span>
                  </div>
                  <p>{alert.summary}</p>
                  <p className="copilot-chat__hint" style={{ margin: 0 }}>
                    建议：{alert.suggestedAction}
                  </p>
                </article>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
