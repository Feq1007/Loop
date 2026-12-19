import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { Check } from 'lucide-react';
import { Portal } from './Portal';

export type DropdownItem =
  | { kind: 'label'; label: string }
  | { kind: 'separator' }
  | {
      kind: 'item';
      id: string;
      label: ReactNode;
      description?: ReactNode;
      icon?: ReactNode;
      active?: boolean;
      disabled?: boolean;
      tone?: 'default' | 'danger';
      onSelect: () => void;
    };

interface DropdownMenuProps {
  trigger: ReactNode;
  items?: DropdownItem[];
  content?: ReactNode;
  label: string;
  triggerLabel?: string;
  align?: 'start' | 'end';
  triggerClassName?: string;
  menuClassName?: string;
  panelRole?: 'menu' | 'dialog';
}

interface MenuPosition {
  left: number;
  top: number;
}

const VIEWPORT_GAP = 8;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

export function DropdownMenu({
  trigger,
  items,
  content,
  label,
  triggerLabel,
  align = 'start',
  triggerClassName = 'loop-btn loop-btn--ghost',
  menuClassName = '',
  panelRole,
}: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const didFocus = useRef(false);

  const reposition = useCallback(() => {
    const triggerEl = triggerRef.current;
    const menuEl = menuRef.current;
    if (!triggerEl || !menuEl) return;
    const rect = triggerEl.getBoundingClientRect();
    const width = menuEl.offsetWidth || 224;
    const height = menuEl.offsetHeight || 0;
    const maxLeft = window.innerWidth - width - VIEWPORT_GAP;

    let left = align === 'end' ? rect.right - width : rect.left;
    left = clamp(left, VIEWPORT_GAP, maxLeft);

    let top = rect.bottom + VIEWPORT_GAP;
    if (height > 0 && top + height > window.innerHeight - VIEWPORT_GAP) {
      top = Math.max(VIEWPORT_GAP, rect.top - height - VIEWPORT_GAP);
    }

    setPosition((current) => {
      if (
        current &&
        Math.abs(current.left - left) < 0.5 &&
        Math.abs(current.top - top) < 0.5
      ) {
        return current;
      }
      return { left, top };
    });
  }, [align]);

  useLayoutEffect(() => {
    if (!open) return;
    reposition();
  }, [open, reposition]);

  useEffect(() => {
    if (!open) {
      didFocus.current = false;
      return;
    }
    if (position && !didFocus.current) {
      const first = menuRef.current?.querySelector<HTMLElement>(
        content
          ? 'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled)'
          : '[role="menuitem"]:not(:disabled)'
      );
      first?.focus();
      didFocus.current = true;
    }
  }, [content, open, position]);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    };
    const onScroll = (event: Event) => {
      const target = event.target as Node | null;
      if (menuRef.current?.contains(target)) return;
      reposition();
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open, reposition]);

  const focusItem = (direction: 1 | -1) => {
    const buttons = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled)'
      ) ?? []
    );
    if (buttons.length === 0) return;
    const activeIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const nextIndex =
      activeIndex === -1 ? 0 : (activeIndex + direction + buttons.length) % buttons.length;
    buttons[nextIndex]?.focus();
  };

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (content) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusItem(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusItem(-1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      menuRef.current
        ?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')
        ?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      const buttons = menuRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled)'
      );
      buttons?.[buttons.length - 1]?.focus();
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`loop-dropdown__trigger ${triggerClassName}`}
        aria-haspopup={content ? 'dialog' : 'menu'}
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={triggerLabel ?? label}
        data-tip={triggerLabel ?? label}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        {trigger}
      </button>

      {open ? (
        <Portal>
          <div
            ref={menuRef}
            id={menuId}
            className={`loop-menu ${menuClassName}`}
            role={panelRole ?? (content ? 'dialog' : 'menu')}
            aria-label={label}
            style={{
              left: position?.left ?? -9999,
              top: position?.top ?? -9999,
              visibility: position ? 'visible' : 'hidden',
            }}
            onKeyDown={handleMenuKeyDown}
            onBlur={(event) => {
              const next = event.relatedTarget as Node | null;
              if (
                next &&
                !menuRef.current?.contains(next) &&
                !triggerRef.current?.contains(next)
              ) {
                setOpen(false);
              }
            }}
          >
            {content ? (
              content
            ) : (
              items?.map((item, index) => {
                if (item.kind === 'label') {
                return (
                  <div key={`label-${index}`} className="loop-menu__label">
                    {item.label}
                  </div>
                );
              }
              if (item.kind === 'separator') {
                return <div key={`sep-${index}`} className="loop-menu__sep" aria-hidden="true" />;
              }
              return (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  disabled={item.disabled}
                  className={[
                    'loop-menu__item',
                    item.active ? 'loop-menu__item--active' : '',
                    item.tone === 'danger' ? 'loop-menu__item--danger' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  aria-current={item.active ? 'true' : undefined}
                  onClick={() => {
                    setOpen(false);
                    triggerRef.current?.focus();
                    item.onSelect();
                  }}
                >
                  {item.icon ? <span className="loop-menu__icon">{item.icon}</span> : null}
                  <span className="loop-menu__text">
                    <span className="loop-menu__title">{item.label}</span>
                    {item.description ? (
                      <span className="loop-menu__desc">{item.description}</span>
                    ) : null}
                  </span>
                  {item.active ? (
                    <Check size={14} aria-hidden="true" className="loop-menu__check" />
                  ) : null}
                </button>
              );
              })
            )}
          </div>
        </Portal>
      ) : null}
    </>
  );
}
