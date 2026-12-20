import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { Portal } from './Portal';

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  dismissible?: boolean;
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  size = 'md',
  dismissible = true,
}: DialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    lastFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const body = document.body;
    const previousOverflow = body.style.overflow;
    const previousLock = body.dataset.scrollLocked;
    body.style.overflow = 'hidden';
    body.dataset.scrollLocked = 'true';

    const panel = panelRef.current;
    const preferred = panel?.querySelector<HTMLElement>('[data-autofocus]');
    const firstFocusable = preferred ?? panel?.querySelector<HTMLElement>(FOCUSABLE);
    (firstFocusable ?? panel)?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && dismissible) {
        if (
          document.querySelector('.tfp-layer.is-open, .dd-menu.is-open, .loop-menu')
        ) {
          return;
        }
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panel) return;
      if (
        document.querySelector('.tfp-layer.is-open, .dd-menu.is-open, .loop-menu')
      ) {
        return;
      }
      const focusables = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (element) => element.getClientRects().length > 0
      );
      if (focusables.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !panel.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      body.style.overflow = previousOverflow;
      if (previousLock === undefined) delete body.dataset.scrollLocked;
      else body.dataset.scrollLocked = previousLock;
      lastFocus.current?.focus();
    };
  }, [open, dismissible]);

  if (!open) return null;

  return (
    <Portal>
      <div
        className="loop-dialog-overlay"
        role="presentation"
        onPointerDown={(event) => {
          if (event.target === event.currentTarget && dismissible) onCloseRef.current();
        }}
      >
        <div
          ref={panelRef}
          className={`loop-dialog loop-dialog--${size}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={description ? descriptionId : undefined}
          tabIndex={-1}
        >
          <div className="loop-dialog__head">
            <div>
              <h2 id={titleId} className="loop-dialog__title">
                {title}
              </h2>
              {description ? (
                <p id={descriptionId} className="loop-dialog__desc">
                  {description}
                </p>
              ) : null}
            </div>
            {dismissible ? (
              <button
                type="button"
                className="loop-icon-btn loop-dialog__close"
                aria-label="关闭"
                onClick={() => onCloseRef.current()}
              >
                <X size={16} aria-hidden="true" />
              </button>
            ) : null}
          </div>
          <div className="loop-dialog__body">{children}</div>
        </div>
      </div>
    </Portal>
  );
}
