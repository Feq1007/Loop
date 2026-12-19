import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';

export interface SegmentedControlProps<T extends string> {
  options: ReadonlyArray<readonly [T, ReactNode]>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
  style?: CSSProperties;
}

/**
 * Loop 分段控件（动效图谱 #33「分段切换」）：
 * 胶囊形的 .seg-ink 指示块以 --d-4 缓动滑动到当前按钮（宽度 + translateX），
 * 与 demo 的 syncSeg 行为一致。所有 .seg 都使用此组件，避免各页面写静态激活背景。
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
  style,
}: SegmentedControlProps<T>) {
  const hostRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const sync = () => {
      const ink = host.querySelector<HTMLElement>('.seg-ink');
      const active = host.querySelector<HTMLElement>('.seg button.is-active');
      if (!ink || !active || active.offsetWidth === 0) return;
      ink.style.width = `${active.offsetWidth}px`;
      ink.style.transform = `translateX(${active.offsetLeft}px)`;
    };
    sync();
    window.addEventListener('resize', sync);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(sync);
      observer.observe(host);
    }
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(sync);
    }
    return () => {
      window.removeEventListener('resize', sync);
      observer?.disconnect();
    };
  }, [options, value]);

  return (
    <div
      ref={hostRef}
      className={['seg', className].filter(Boolean).join(' ')}
      role="group"
      aria-label={ariaLabel}
      style={style}
    >
      <span className="seg-ink" aria-hidden="true" />
      {options.map(([optionValue, label]) => (
        <button
          key={optionValue}
          type="button"
          className={value === optionValue ? 'is-active' : ''}
          aria-pressed={value === optionValue}
          onClick={() => onChange(optionValue)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
