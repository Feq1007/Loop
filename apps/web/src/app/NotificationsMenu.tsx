import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bell, RefreshCw, ShieldAlert } from 'lucide-react';
import { api } from '../api/client';
import { DropdownMenu, type DropdownItem } from '../design-system';
import { errorMessage, formatDateTime } from '../lib/format';
import { useUiStore } from '../stores/ui-store';
import { ProposalPreviewDialog } from './ProposalPreviewDialog';

type Proposal = Awaited<ReturnType<typeof api.listPendingProposals>>[number];

export function NotificationsMenu() {
  const navigateHub = useUiStore((state) => state.navigateHub);
  const [selectedProposal, setSelectedProposal] = useState<Proposal | null>(null);
  const {
    data: proposals = [],
    isPending,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['proposals', 'pending'],
    queryFn: () => api.listPendingProposals(20),
    refetchInterval: 30_000,
  });

  const items: DropdownItem[] = [{ kind: 'label', label: '待决策提案' }];
  if (isPending) {
    items.push({ kind: 'label', label: '正在读取…' });
  } else if (isError) {
    items.push({ kind: 'label', label: `读取失败：${errorMessage(error)}` });
    items.push({
      kind: 'item',
      id: 'proposals-retry',
      label: '重试',
      icon: <RefreshCw size={14} aria-hidden="true" />,
      onSelect: () => void refetch(),
    });
  } else if (proposals.length === 0) {
    items.push({ kind: 'label', label: '暂无待决策提案' });
  } else {
    for (const proposal of proposals.slice(0, 5)) {
      items.push({
        kind: 'item',
        id: proposal.id,
        label: proposal.operation,
        description: `${proposal.riskLevel} · ${formatDateTime(proposal.createdAt)} · ${proposal.rationale}`,
        icon: <ShieldAlert size={14} aria-hidden="true" />,
        onSelect: () => setSelectedProposal(proposal),
      });
    }
    if (proposals.length > 5) {
      items.push({ kind: 'label', label: `另有 ${proposals.length - 5} 条待决策` });
    }
    if (proposals.length > 0) {
      items.push({ kind: 'separator' });
      items.push({
        kind: 'item',
        id: 'proposals-open-overview',
        label: '在今日查看全部',
        onSelect: () => navigateHub('today'),
      });
    }
  }

  return (
    <>
      <DropdownMenu
        label="通知中心"
        triggerLabel="通知中心"
        align="end"
        triggerClassName="loop-icon-btn loop-bell"
        trigger={
          <>
            <span className="loop-bell__icon">
              <Bell size={16} aria-hidden="true" />
            </span>
            {!isPending && proposals.length > 0 ? (
              <span className="loop-bell__count" aria-label={`${proposals.length} 条待决策`}>
                {proposals.length > 9 ? '9+' : proposals.length}
              </span>
            ) : null}
          </>
        }
        items={items}
      />
      <ProposalPreviewDialog
        proposal={selectedProposal}
        onClose={() => setSelectedProposal(null)}
      />
    </>
  );
}
