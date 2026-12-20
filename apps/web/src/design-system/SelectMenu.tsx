import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Portal } from './Portal';

export interface SelectMenuOption {
  value: string;
  label: string;
  description?: string;
  icon?: ReactNode;
  disabled?: boolean;
}

interface SelectMenuProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectMenuOption[];
  placeholder?: string;
  ariaLabel: string;
  variant?: 'pill' | 'field';
  disabled?: boolean;
  align?: 'start' | 'end';
  className?: string;
  menuClassName?: string;
}

interface MenuCoords {
  left: number;
  top: number;
  minWidth: number;
  flipUp: boolean;
}

const GAP = 6;
const VIEWPORT_PAD = 8;

export function SelectMenu({
  value,
  onChange,
  options,
  placeholder = '请选择…',
  ariaLabel,
  variant = 'pill',
  disabled = false,
  align = 'start',
  className = '',
  menuClassName = '',
}: SelectMenuProps) {
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [visible, setVisible] = useState(false);
  const [coords, setCoords] = useState<MenuCoords | null>(null);

  const selected = options.find((opt) => opt.value === value) ?? null;

  const reposition = useCallback(() => {
    const trigger = triggerRef.current;
    const menu = menuRef.current;
    if (!trigger || !menu) return;
    const rect = trigger.getBoundingClientRect();
    const minWidth = Math.max(rect.width, variant === 'field' ? rect.width : 176);
    const menuWidth = Math.max(menu.offsetWidth || minWidth, minWidth);
    const menuHeight = Math.min(menu.scrollHeight || 220, 320);

    let left = align === 'end' ? rect.right - menuWidth : rect.left;
    left = Math.min(
      Math.max(left, VIEWPORT_PAD),
      Math.max(VIEWPORT_PAD, window.innerWidth - menuWidth - VIEWPORT_PAD)
    );

    const spaceBelow = window.innerHeight - rect.bottom - VIEWPORT_PAD;
    const spaceAbove = rect.top - VIEWPORT_PAD;
    const flipUp = spaceBelow < menuHeight + GAP && spaceAbove > spaceBelow;
    const top = flipUp
      ? Math.max(VIEWPORT_PAD, rect.top - menuHeight - GAP)
      : Math.min(window.innerHeight - VIEWPORT_PAD - 44, rect.bottom + GAP);

    setCoords({ left, top, minWidth, flipUp });
  }, [align, variant]);

  useLayoutEffect(() => {
    if (!open) return;
    reposition();
  }, [open, reposition, options.length]);

  useEffect(() => {
    if (!open) {
      setVisible(false);
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      reposition();
      setVisible(true);
      const activeItem =
        menuRef.current?.querySelector<HTMLButtonElement>('[role="option"][aria-selected="true"]') ??
        menuRef.current?.querySelector<HTMLButtonElement>('[role="option"]:not(:disabled)');
      activeItem?.focus();
    });

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onScroll = (event: Event) => {
      const target = event.target as Node | null;
      if (menuRef.current?.contains(target)) return;
      reposition();
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', onScroll, true);

    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open, reposition]);

  const moveFocus = (delta: 1 | -1) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]:not(:disabled)') ?? []
    );
    if (items.length === 0) return;
    const idx = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = idx === -1 ? 0 : (idx + delta + items.length) % items.length;
    items[next]?.focus();
  };

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveFocus(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveFocus(-1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      menuRef.current?.querySelector<HTMLButtonElement>('[role="option"]:not(:disabled)')?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      const items = menuRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="option"]:not(:disabled)'
      );
      items?.[items.length - 1]?.focus();
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        className={[
          'loop-select-trigger',
          variant === 'field' ? 'loop-select-trigger--field' : '',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={ariaLabel}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span className="loop-select-trigger__val">{selected ? selected.label : placeholder}</span>
        <span className="loop-select-trigger__caret" aria-hidden="true">
          <ChevronDown size={13} className="ic" />
        </span>
      </button>

      {open ? (
        <Portal>
          <div
            ref={menuRef}
            id={menuId}
            role="listbox"
            aria-label={ariaLabel}
            className={[
              'dd-menu is-portaled',
              align === 'end' ? 'dd-right' : '',
              coords?.flipUp ? 'is-flip-up' : '',
              visible ? 'is-open' : '',
              menuClassName,
            ]
              .filter(Boolean)
              .join(' ')}
            style={{
              left: coords?.left ?? -9999,
              top: coords?.top ?? -9999,
              minWidth: coords?.minWidth ?? 176,
              maxWidth: 'min(360px, calc(100vw - 16px))',
              maxHeight: 'min(320px, calc(100vh - 24px))',
            }}
            onKeyDown={handleMenuKeyDown}
          >
            {options.length === 0 ? (
              <div className="dd-note">暂无可选项</div>
            ) : (
              options.map((option, index) => {
                const isSelected = option.value === value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={option.disabled}
                    className={`dd-item ${isSelected ? 'is-active' : ''}`}
                    style={{ '--di': index } as CSSProperties}
                    onClick={() => {
                      onChange(option.value);
                      setOpen(false);
                      triggerRef.current?.focus();
                    }}
                  >
                    {option.icon}
                    <span className="loop-select-item__text">
                      <span>{option.label}</span>
                      {option.description ? <small>{option.description}</small> : null}
                    </span>
                    <Check size={14} aria-hidden="true" className="dd-check" />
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
