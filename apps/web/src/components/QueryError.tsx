import { RefreshCw, ShieldAlert } from 'lucide-react';

export function QueryError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="loop-inline-note loop-inline-note--error" role="alert">
      <ShieldAlert size={15} aria-hidden="true" />
      <span>{message}</span>
      <button type="button" className="loop-btn loop-btn--quiet loop-btn--sm" onClick={onRetry}>
        <RefreshCw size={13} aria-hidden="true" />
        重试
      </button>
    </div>
  );
}
