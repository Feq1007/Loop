import { useEffect, useState } from 'react';
import { Check, ExternalLink, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { Dialog } from '../design-system';
import { errorMessage, formatDateTime } from '../lib/format';
import { useUiStore } from '../stores/ui-store';

type Proposal = Awaited<ReturnType<typeof api.listPendingProposals>>[number];

interface ProposalPreviewDialogProps {
  proposal: Proposal | null;
  onClose: () => void;
}

export function ProposalPreviewDialog({ proposal, onClose }: ProposalPreviewDialogProps) {
  const navigateHub = useUiStore((state) => state.navigateHub);
  const pushToast = useUiStore((state) => state.pushToast);
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setBusy(null);
    setError(null);
  }, [proposal?.id]);

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['proposals'] }),
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
      queryClient.invalidateQueries({ queryKey: ['goals'] }),
      queryClient.invalidateQueries({ queryKey: ['calendar'] }),
      queryClient.invalidateQueries({ queryKey: ['plans'] }),
      queryClient.invalidateQueries({ queryKey: ['review-metrics'] }),
      queryClient.invalidateQueries({ queryKey: ['memories'] }),
      queryClient.invalidateQueries({ queryKey: ['global-search'] }),
    ]);
  };

  const decide = async (action: 'approve' | 'reject') => {
    if (!proposal || busy) return;
    setBusy(action);
    setError(null);
    try {
      if (action === 'approve') {
        await api.approveProposal(proposal.id);
        pushToast({
          title: '提案已批准并执行',
          body: `${proposal.operation} 已写入执行记录。`,
          tone: 'ok',
        });
      } else {
        await api.rejectProposal(proposal.id);
        pushToast({ title: '提案已拒绝', body: proposal.operation, tone: 'warn' });
      }
      await invalidate();
      onClose();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog
      open={Boolean(proposal)}
      onClose={onClose}
      title="待决策提案"
      description="批准会原子执行并写入执行记录；拒绝会保留提案记录。"
      size="md"
      dismissible={!busy}
    >
      {proposal ? (
        <>
          <dl className="loop-detail-grid">
            <div>
              <dt>操作</dt>
              <dd>{proposal.operation}</dd>
            </div>
            <div>
              <dt>目标</dt>
              <dd>
                {proposal.targetType}
                {proposal.targetId ? ` · ${proposal.targetId}` : ''}
              </dd>
            </div>
            <div>
              <dt>风险等级</dt>
              <dd>{proposal.riskLevel}</dd>
            </div>
            <div>
              <dt>创建时间</dt>
              <dd>{formatDateTime(proposal.createdAt)}</dd>
            </div>
          </dl>

          <div>
            <span className="loop-eyebrow">Rationale</span>
            <p>{proposal.rationale}</p>
          </div>

          <div>
            <span className="loop-eyebrow">Payload</span>
            <pre className="loop-json-preview">{JSON.stringify(proposal.payloadJson, null, 2)}</pre>
          </div>

          {error ? (
            <p className="loop-field__error" role="alert">
              {error}
            </p>
          ) : null}

          <div className="loop-actions">
            <button
              type="button"
              className="loop-btn loop-btn--ghost"
              onClick={onClose}
              disabled={Boolean(busy)}
            >
              关闭
            </button>
            <button
              type="button"
              className="loop-btn loop-btn--ghost"
              onClick={() => {
                navigateHub('today');
                onClose();
              }}
              disabled={Boolean(busy)}
            >
              <ExternalLink size={15} aria-hidden="true" />
              在今日查看
            </button>
            <button
              type="button"
              className="loop-btn loop-btn--ghost"
              onClick={() => void decide('reject')}
              disabled={Boolean(busy)}
            >
              <X size={15} aria-hidden="true" />
              {busy === 'reject' ? '拒绝中…' : '拒绝'}
            </button>
            <button
              type="button"
              className="loop-btn loop-btn--primary"
              onClick={() => void decide('approve')}
              disabled={Boolean(busy)}
            >
              <Check size={15} aria-hidden="true" />
              {busy === 'approve' ? '执行中…' : '批准执行'}
            </button>
          </div>
        </>
      ) : null}
    </Dialog>
  );
}
