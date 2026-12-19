import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

/**
 * Loop 全局提示气泡（与 demo 的 motion.js 实现一致）：
 * - 首次悬停延迟 400ms 才出现；关闭后 650ms 内再次悬停「热态」立即切换；
 * - 靠近视口自动上下翻转（.is-below）并左右夹取；
 * - 只处理带 [data-tip] 的元素，不抢 pointer 事件。
 */
export function TooltipLayer() {
  const tipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const tip = tipRef.current;
    if (!tip) return;

    let target: HTMLElement | null = null;
    let timer = 0;
    let warmUntil = 0;

    const position = (el: HTMLElement) => {
      const text = el.dataset.tip ?? '';
      tip.textContent = text;
      const rect = el.getBoundingClientRect();
      const width = tip.offsetWidth || 80;
      const height = tip.offsetHeight || 26;
      let x = rect.left + rect.width / 2 - width / 2;
      x = Math.max(10, Math.min(window.innerWidth - width - 10, x));
      let y = rect.top - height - 10;
      let below = false;
      if (y < 10) {
        y = rect.bottom + 10;
        below = true;
      }
      tip.classList.toggle('is-below', below);
      tip.style.setProperty('--tx', `${Math.round(x)}px`);
      tip.style.setProperty('--ty', `${Math.round(y)}px`);
    };

    const show = (el: HTMLElement) => {
      if (!el.dataset.tip) return;
      const warm = performance.now() < warmUntil;
      tip.classList.toggle('is-warm', warm);
      window.clearTimeout(timer);
      timer = window.setTimeout(
        () => {
          if (target !== el) return;
          position(el);
          tip.classList.add('is-on');
          warmUntil = performance.now() + 650;
        },
        warm ? 0 : 400
      );
    };

    const hide = () => {
      window.clearTimeout(timer);
      if (tip.classList.contains('is-on')) warmUntil = performance.now() + 650;
      tip.classList.remove('is-on');
      target = null;
    };

    const onOver = (event: Event) => {
      const node = event.target instanceof Element ? event.target : null;
      const next = node?.closest<HTMLElement>('[data-tip]') ?? null;
      if (next === target) return;
      if (next) {
        target = next;
        show(next);
      } else {
        hide();
      }
    };

    const onOut = (event: Event) => {
      const node = event.target instanceof Element ? event.target : null;
      const from = node?.closest<HTMLElement>('[data-tip]') ?? null;
      if (!from || from !== target) return;
      const related = (event as PointerEvent).relatedTarget;
      if (related instanceof Node && from.contains(related)) return;
      hide();
    };

    const onScroll = () => hide();

    document.addEventListener('pointerover', onOver, true);
    document.addEventListener('pointerout', onOut, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerover', onOver, true);
      document.removeEventListener('pointerout', onOut, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  if (typeof document === 'undefined') return null;
  return createPortal(<div ref={tipRef} className="tooltip" role="tooltip" aria-hidden="true" />, document.body);
}
