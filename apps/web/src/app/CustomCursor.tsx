import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useUiStore } from '../stores/ui-store';

const INTERACTIVE_SELECTOR = [
  'a',
  'button',
  '[role="button"]',
  '[data-cursor="link"]',
  '.option',
  '.share-thumb',
  '.dd-item',
  '.task-card',
  '.cal-event',
  '.topic-item',
  '.goal-tab',
  '.mem-card',
  '.icon-cell',
  '.lab-tile',
  '.zone',
].join(', ');

/**
 * Loop 自定义光标（与最新 demo 的 motion.js 行为一致）：
 * - 点 + 环两层，点立即跟手，环以 0.18 的缓动滞后跟随；
 * - 悬停链接/按钮时放大为光圈（is-link），悬停输入/文本域变成光标条（is-text），
 *   带 [data-cursor-label] 的目标显示动作标签（is-label）；
 * - 只在「精细指针 + 非动效关闭档 + 外观菜单开启」时启用，并给 <html> 加 .has-cursor
 *   按 demo 的 CSS 隐藏系统光标；触屏、动效关闭档恢复系统光标；
 * - 事件驱动 rAF：环追平后立即停帧，静止时不占用 rAF。
 */
export function CustomCursor() {
  const cursorRef = useRef<HTMLDivElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  const ringRef = useRef<HTMLSpanElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const motion = useUiStore((state) => state.motion);
  const cursorEnabled = useUiStore((state) => state.motionEffects.cursor);

  useEffect(() => {
    const root = document.documentElement;
    const cursor = cursorRef.current;
    const dot = dotRef.current;
    const ring = ringRef.current;
    const label = labelRef.current;
    if (!cursor || !dot || !ring) return;

    const finePointer = window.matchMedia('(pointer: fine)');
    let active = false;
    let running = false;
    let raf = 0;
    let hasPosition = false;
    let x = -100;
    let y = -100;
    let rx = -100;
    let ry = -100;

    const syncActive = () => {
      active = finePointer.matches && cursorEnabled && motion !== 'off';
      root.classList.toggle('has-cursor', active);
      if (!active) {
        cursor.classList.add('is-hidden');
        cursor.classList.remove('is-link', 'is-text', 'is-label');
      } else if (hasPosition) {
        cursor.classList.remove('is-hidden');
      }
    };

    const setTargetClass = (target: EventTarget | null) => {
      const node = target instanceof Element ? target : null;
      cursor.classList.remove('is-label', 'is-text', 'is-link');
      if (!node) return;
      const labelHost = node.closest<HTMLElement>('[data-cursor-label]');
      const textHost = node.closest(
        'input:not([type="checkbox"]):not([type="radio"]), textarea, [contenteditable="true"]'
      );
      const linkHost = node.closest(INTERACTIVE_SELECTOR);
      if (labelHost) {
        cursor.classList.add('is-label');
        if (label) label.textContent = labelHost.dataset.cursorLabel ?? '';
      } else if (textHost) {
        cursor.classList.add('is-text');
      } else if (linkHost) {
        cursor.classList.add('is-link');
      }
    };

    const tick = () => {
      raf = 0;
      rx += (x - rx) * 0.18;
      ry += (y - ry) * 0.18;
      ring.style.transform = `translate3d(${rx.toFixed(2)}px, ${ry.toFixed(2)}px, 0)`;
      if (Math.abs(x - rx) + Math.abs(y - ry) > 0.15) {
        raf = window.requestAnimationFrame(tick);
      } else {
        rx = x;
        ry = y;
        ring.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        running = false;
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!active || event.pointerType === 'touch') return;
      x = event.clientX;
      y = event.clientY;
      if (!hasPosition) {
        hasPosition = true;
        rx = x;
        ry = y;
        ring.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      }
      dot.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      cursor.classList.remove('is-hidden');
      setTargetClass(event.target);
      if (!running) {
        running = true;
        raf = window.requestAnimationFrame(tick);
      }
    };

    const onPointerDown = () => {
      if (active) cursor.classList.add('is-down');
    };
    const onPointerUp = () => cursor.classList.remove('is-down');
    const onPointerOut = (event: PointerEvent) => {
      if (event.relatedTarget === null) cursor.classList.add('is-hidden');
    };
    const onPointerOver = () => {
      if (active && hasPosition) cursor.classList.remove('is-hidden');
    };

    syncActive();

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });
    window.addEventListener('pointerout', onPointerOut, { passive: true });
    window.addEventListener('pointerover', onPointerOver, { passive: true });
    finePointer.addEventListener('change', syncActive);

    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('pointerout', onPointerOut);
      window.removeEventListener('pointerover', onPointerOver);
      finePointer.removeEventListener('change', syncActive);
      root.classList.remove('has-cursor');
    };
  }, [cursorEnabled, motion]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div ref={cursorRef} className="cursor is-hidden" aria-hidden="true">
      <span ref={dotRef} className="cursor-dot" />
      <span ref={ringRef} className="cursor-ring">
        <span ref={labelRef} className="cursor-label" />
      </span>
    </div>,
    document.body
  );
}
