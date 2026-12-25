import { useEffect, useId, useRef, type ReactNode } from 'react';
import { PanelRightClose, Sparkles } from 'lucide-react';
import { Portal } from './Portal';

interface CopilotPanelProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * 右侧非阻断副驾驶：不创建遮罩、不锁滚动、不抢焦点陷阱。
 */
export function CopilotPanel({
  open,
  onClose,
  title = '审批与工具监控',
  children,
  footer,
}: CopilotPanelProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    panelRef.current?.focus();
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  if (!open) return null;

  return (
    <Portal>
      <aside
        ref={panelRef}
        className="loop-copilot"
        role="complementary"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <header className="loop-copilot__head">
          <div>
            <span className="loop-eyebrow">
              <Sparkles size={13} aria-hidden="true" />
              Workbench
            </span>
            <h2 id={titleId} className="loop-dialog__title">
              {title}
            </h2>
          </div>
          <button
            type="button"
            className="loop-icon-btn"
            aria-label="关闭副驾驶"
            onClick={() => onCloseRef.current()}
          >
            <PanelRightClose size={16} aria-hidden="true" />
          </button>
        </header>
        <div className="loop-copilot__body">{children}</div>
        {footer ? <footer className="loop-copilot__foot">{footer}</footer> : null}
      </aside>
    </Portal>
  );
}
