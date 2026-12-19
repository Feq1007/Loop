import { ExternalLink } from 'lucide-react';
import type { api } from '../api/client';
import { Dialog } from '../design-system';
import { formatDateTime } from '../lib/format';
import { useUiStore } from '../stores/ui-store';

type Proposal = Awaited<ReturnType<typeof api.listPendingProposals>>[number];

interface ProposalPreviewDialogProps {
  proposal: Proposal | null;
  onClose: () => void;
}

export function ProposalPreviewDialog({ proposal, onClose }: ProposalPreviewDialogProps) {
  const navigateHub = useUiStore((state) => state.navigateHub);

  return (
    <Dialog
      open={Boolean(proposal)}
      onClose={onClose}
      title="待决策提案"
      description="只读预览；批准与拒绝将在 Phase 3 接入 Proposal 审批流。"
      size="md"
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

          <div className="loop-actions">
            <button type="button" className="loop-btn loop-btn--ghost" onClick={onClose}>
              关闭
            </button>
            <button
              type="button"
              className="loop-btn loop-btn--primary"
              onClick={() => {
                navigateHub('today');
                onClose();
              }}
            >
              <ExternalLink size={15} aria-hidden="true" />
              在今日查看
            </button>
          </div>
        </>
      ) : null}
    </Dialog>
  );
}
