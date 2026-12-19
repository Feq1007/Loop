import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { currentMotionTier, motionMs, prefersReducedMotion } from './motion';

interface FlipListProps {
  children: ReactNode;
  className?: string;
}

/**
 * 列表增删/重排时只做一次 FLIP 补位；元素需带 data-flip-id。
 */
export function FlipList({ children, className }: FlipListProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const previousRects = useRef<Map<string, DOMRect>>(new Map());

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const tier = currentMotionTier();
    const shouldAnimate = tier !== 'off' && !prefersReducedMotion();
    const nextRects = new Map<string, DOMRect>();
    const duration = motionMs('--d-4', tier);
    const easing = 'cubic-bezier(0.22, 1, 0.36, 1)';

    container.querySelectorAll<HTMLElement>('[data-flip-id]').forEach((element) => {
      const id = element.dataset.flipId;
      if (!id) return;
      const nextRect = element.getBoundingClientRect();
      nextRects.set(id, nextRect);
      if (!shouldAnimate) return;

      const previousRect = previousRects.current.get(id);
      if (!previousRect) {
        element.animate(
          [
            { opacity: 0, transform: 'translateY(8px)' },
            { opacity: 1, transform: 'translateY(0)' },
          ],
          { duration, easing }
        );
        return;
      }

      const dx = previousRect.left - nextRect.left;
      const dy = previousRect.top - nextRect.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      element.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
        { duration, easing }
      );
    });

    previousRects.current = nextRects;
  });

  return (
    <div ref={containerRef} className={['loop-flip-list', className].filter(Boolean).join(' ')}>
      {children}
    </div>
  );
}
