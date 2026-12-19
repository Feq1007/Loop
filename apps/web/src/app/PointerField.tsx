import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../design-system/motion';
import { useUiStore } from '../stores/ui-store';

interface Pointer {
  x: number;
  y: number;
}

const GRID_SPACING = 30;
const GRID_OFFSET = 14;
const INFLUENCE_RADIUS = 175;
const REDUCED_RADIUS = 120;

function parseColor(value: string): [number, number, number] {
  const trimmed = value.trim();
  const hex = trimmed.match(/^#([0-9a-f]{3,8})$/i);
  if (hex) {
    const raw =
      hex[1].length === 3
        ? hex[1]
            .split('')
            .map((char) => `${char}${char}`)
            .join('')
        : hex[1].slice(0, 6);
    const parsed = Number.parseInt(raw, 16);
    if (!Number.isNaN(parsed)) {
      return [(parsed >> 16) & 255, (parsed >> 8) & 255, parsed & 255];
    }
  }
  const rgb = trimmed.match(/rgba?\(([^)]+)\)/i);
  if (rgb) {
    const channels = rgb[1]
      .split(/[,\s/]+/)
      .filter(Boolean)
      .slice(0, 3)
      .map((channel) => Number.parseFloat(channel));
    if (channels.length === 3 && channels.every((channel) => Number.isFinite(channel))) {
      return [channels[0], channels[1], channels[2]];
    }
  }
  return [255, 90, 31];
}

/**
 * 点阵背景：只在挂载/尺寸/主题/指针变化时绘制单帧，静止时不保留 rAF 循环。
 * 参数与最新 Loop demo 对齐：30px 网格、14px 偏移、175px 指针影响半径。
 */
export function PointerField() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<number | null>(null);
  const pointerRef = useRef<Pointer | null>(null);
  const theme = useUiStore((state) => state.theme);
  const motion = useUiStore((state) => state.motion);
  const pointerBackground = useUiStore((state) => state.motionEffects.pointerBackground);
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
    let accent: [number, number, number] = [255, 90, 31];

    const readTokens = () => {
      const styles = getComputedStyle(document.documentElement);
      dotTokens = styles.getPropertyValue('--dot').trim();
      accent = parseColor(styles.getPropertyValue('--accent'));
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
      if (!dotTokens || !pointerBackground || motion === 'off' || systemReduced) return;

      const radius = motion === 'reduced' ? REDUCED_RADIUS : INFLUENCE_RADIUS;
      const baseAlpha = theme === 'dark' ? 0.075 : 0.085;
      const pointerAlpha = theme === 'dark' ? 0.42 : 0.36;
      const pointerX = pointer?.x ?? -1;
      const pointerY = pointer?.y ?? -1;
      const [accentR, accentG, accentB] = accent;

      if (pointer) {
        const gradient = context.createRadialGradient(
          pointerX,
          pointerY,
          0,
          pointerX,
          pointerY,
          radius * 1.45
        );
        gradient.addColorStop(0, `rgba(${accentR}, ${accentG}, ${accentB}, ${theme === 'dark' ? 0.085 : 0.065})`);
        gradient.addColorStop(1, `rgba(${accentR}, ${accentG}, ${accentB}, 0)`);
        context.fillStyle = gradient;
        context.fillRect(pointerX - radius * 1.5, pointerY - radius * 1.5, radius * 3, radius * 3);
      }

      const cols = Math.ceil(width / GRID_SPACING);
      const rows = Math.ceil(height / GRID_SPACING);
      context.fillStyle = `rgba(${dotTokens}, ${baseAlpha})`;

      for (let row = 0; row <= rows; row += 1) {
        const y = row * GRID_SPACING + GRID_OFFSET;
        for (let column = 0; column <= cols; column += 1) {
          const x = column * GRID_SPACING + GRID_OFFSET;
          if (pointer) {
            const distance = Math.hypot(x - pointerX, y - pointerY);
            if (distance < radius) {
              const proximity = 1 - distance / radius;
              const eased = proximity * proximity;
              context.fillStyle = `rgba(${accentR}, ${accentG}, ${accentB}, ${(baseAlpha + eased * pointerAlpha).toFixed(3)})`;
              context.beginPath();
              context.arc(x, y, 1.1 + eased * 2.1, 0, Math.PI * 2);
              context.fill();
              continue;
            }
          }
          context.fillStyle = `rgba(${dotTokens}, ${baseAlpha})`;
          context.fillRect(x - 0.85, y - 0.85, 1.7, 1.7);
        }
      }
    };

    const schedule = () => {
      if (frameRef.current !== null) return;
      frameRef.current = window.requestAnimationFrame(() => {
        frameRef.current = null;
        draw(pointerRef.current);
      });
    };

    const onPointerMove = (event: PointerEvent) => {
      if (motion === 'off') return;
      pointerRef.current = { x: event.clientX, y: event.clientY };
      schedule();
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
  }, [theme, motion, pointerBackground, systemReduced]);

  return <canvas ref={canvasRef} className="loop-pointer-field" aria-hidden="true" />;
}
