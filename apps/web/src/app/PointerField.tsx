import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../design-system/motion';
import { useUiStore } from '../stores/ui-store';

interface Pointer {
  x: number;
  y: number;
}

const GRID_SPACING = 28;
const INFLUENCE_RADIUS = 165;

/**
 * 点阵背景：只在挂载/尺寸/主题/指针变化时绘制单帧，静止时不保留 rAF 循环。
 */
export function PointerField() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<number | null>(null);
  const pointerRef = useRef<Pointer | null>(null);
  const theme = useUiStore((state) => state.theme);
  const motion = useUiStore((state) => state.motion);
  const [systemReduced, setSystemReduced] = useState(() => prefersReducedMotion());

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setSystemReduced(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dotTokens = '';

    const readTokens = () => {
      dotTokens = getComputedStyle(document.documentElement)
        .getPropertyValue('--dot')
        .trim();
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(pointerRef.current);
    };

    const draw = (pointer: Pointer | null) => {
      context.clearRect(0, 0, width, height);
      if (!dotTokens || motion === 'off' || systemReduced) return;
      context.fillStyle = `rgb(${dotTokens})`;
      const allowPointer = motion === 'full';
      const pointerX = pointer?.x ?? -1;
      const pointerY = pointer?.y ?? -1;

      for (let y = GRID_SPACING / 2; y < height; y += GRID_SPACING) {
        for (let x = GRID_SPACING / 2; x < width; x += GRID_SPACING) {
          let alpha = 0.06;
          let radius = 0.8;
          if (allowPointer && pointer) {
            const distance = Math.hypot(x - pointerX, y - pointerY);
            if (distance < INFLUENCE_RADIUS) {
              const proximity = 1 - distance / INFLUENCE_RADIUS;
              alpha = 0.06 + 0.2 * proximity;
              radius = 0.8 + 0.55 * proximity;
            }
          }
          context.globalAlpha = alpha;
          context.beginPath();
          context.arc(x, y, radius, 0, Math.PI * 2);
          context.fill();
        }
      }
      context.globalAlpha = 1;
    };

    const schedule = () => {
      if (frameRef.current !== null) return;
      frameRef.current = window.requestAnimationFrame(() => {
        frameRef.current = null;
        draw(pointerRef.current);
      });
    };

    const onPointerMove = (event: PointerEvent) => {
      pointerRef.current = { x: event.clientX, y: event.clientY };
      if (motion === 'full') schedule();
    };
    const onPointerLeave = () => {
      pointerRef.current = null;
      schedule();
    };
    const onResize = () => {
      resize();
    };

    readTokens();
    resize();

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('blur', onPointerLeave);
    window.addEventListener('resize', onResize);
    document.documentElement.addEventListener('pointerleave', onPointerLeave);

    return () => {
      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('blur', onPointerLeave);
      window.removeEventListener('resize', onResize);
      document.documentElement.removeEventListener('pointerleave', onPointerLeave);
      context.clearRect(0, 0, width, height);
    };
  }, [theme, motion, systemReduced]);

  return <canvas ref={canvasRef} className="loop-pointer-field" aria-hidden="true" />;
}
