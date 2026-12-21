import { Check } from 'lucide-react';
import type { ReviewSuggestionItem } from '@workplatform/shared';

export function ReviewSuggestions({ items, busy, onAction }: {
  items: ReviewSuggestionItem[];
  busy: boolean;
  onAction: (item: ReviewSuggestionItem) => void;
}) {
  return (
    <div className="suggests">
      {items.map((item, index) => {
        const confirmed = item.memoryStatus === 'user_confirmed';
        const rejected = item.memoryStatus === 'rejected';
        const label = confirmed ? '记忆已确认' : rejected ? '已忽略' :
          item.memoryStatus === 'inferred' ? '待确认 · 查看记忆' :
          item.actionType === 'propose_memory' ? '提交候选记忆' : '前往处理';
        return (
          <div key={item.id} className={`sug ${confirmed ? 'is-adopted' : ''}`}>
            <span className="sug-idx">
              {confirmed ? <Check size={14} aria-hidden="true" /> : String(index + 1).padStart(2, '0')}
            </span>
            <div><b>{item.title}</b><small>{item.scope}</small></div>
            <button type="button" className={`btn ${item.memoryStatus ? 'btn-ghost' : 'btn-primary'} sm`}
              disabled={busy || confirmed || rejected} onClick={() => onAction(item)}>
              {label}
            </button>
          </div>
        );
      })}
    </div>
  );
}
