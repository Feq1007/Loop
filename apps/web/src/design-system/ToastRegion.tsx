import { useEffect, useRef, useState } from 'react';
import { CircleCheck, CircleX, Info, TriangleAlert, X } from 'lucide-react';

export type ToastTone = 'ok' | 'info' | 'warn' | 'err';

export interface ToastNotice {
  id: string;
  title: string;
  body?: string;
  tone?: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

interface ToastRegionProps {
  toasts: ToastNotice[];
  onDismiss: (id: string) => void;
}

const DEFAULT_TOAST_MS = 6000;

function ToneIcon({ tone }: { tone: ToastTone }) {
  if (tone === 'ok') return <CircleCheck size={16} aria-hidden="true" />;
  if (tone === 'warn') return <TriangleAlert size={16} aria-hidden="true" />;
  if (tone === 'err') return <CircleX size={16} aria-hidden="true" />;
  return <Info size={16} aria-hidden="true" />;
}

function ToastCard({
  toast,
  onDismiss,
}: {
  toast: ToastNotice;
  onDismiss: (id: string) => void;
}) {
  const [paused, setPaused] = useState(false);
  const remaining = useRef(toast.durationMs ?? DEFAULT_TOAST_MS);
  const startedAt = useRef(0);

  useEffect(() => {
    if (paused) return;
    startedAt.current = Date.now();
    const timer = window.setTimeout(() => onDismiss(toast.id), remaining.current);
    return () => {
      window.clearTimeout(timer);
      const elapsed = Date.now() - startedAt.current;
      remaining.current = Math.max(0, remaining.current - elapsed);
    };
  }, [paused, onDismiss, toast.id]);

  const tone = toast.tone ?? 'info';

  return (
    <div
      className={`loop-toast loop-toast--${tone}`}
      role="status"
      aria-atomic="true"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        const next = event.relatedTarget as Node | null;
        if (!event.currentTarget.contains(next)) setPaused(false);
      }}
    >
      <span className="loop-toast__icon" aria-hidden="true">
        <ToneIcon tone={tone} />
      </span>
      <span className="loop-toast__copy">
        <span className="loop-toast__title">{toast.title}</span>
        {toast.body ? <span className="loop-toast__body">{toast.body}</span> : null}
      </span>
      <span className="loop-toast__actions">
        {toast.actionLabel && toast.onAction ? (
          <button
            type="button"
            className="loop-btn loop-btn--quiet loop-btn--sm"
            onClick={() => {
              toast.onAction?.();
              onDismiss(toast.id);
            }}
          >
            {toast.actionLabel}
          </button>
        ) : null}
        <button
          type="button"
          className="loop-icon-btn"
          aria-label="关闭提示"
          onClick={() => onDismiss(toast.id)}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </span>
    </div>
  );
}

export function ToastRegion({ toasts, onDismiss }: ToastRegionProps) {
  return (
    <div className="loop-toast-region" aria-live="polite" aria-relevant="additions">
      {toasts.slice(-4).map((toast) => (
        <ToastCard key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
