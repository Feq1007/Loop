import { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../design-system/motion';
import { useUiStore } from '../stores/ui-store';

interface TrailPoint {
  x: number;
  y: number;
  time: number;
}

const MAX_AGE_FULL = 260;
const MAX_AGE_REDUCED = 160;

function accentChannels(): [number, number, number] {
  const value = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
  const hex = value.match(/^#([0-9a-f]{3,8})$/i);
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
  return [185, 59, 11];
}

/**
 * 指针拖尾：仅在指针移动时申请 rAF；粒子自然衰减后立即停帧。
 */
export function PointerTrail() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointsRef = useRef<TrailPoint[]>([]);
  const frameRef = useRef<number | null>(null);
  const theme = useUiStore((state) => state.theme);
  const motion = useUiStore((state) => state.motion);
  const trailEnabled = useUiStore((state) => state.motionEffects.trail);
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
    let accent = accentChannels();
    const finePointer = window.matchMedia('(pointer: fine)').matches;
    const enabled = finePointer && trailEnabled && motion !== 'off' && !systemReduced;
    const maxAge = motion === 'reduced' ? MAX_AGE_REDUCED : MAX_AGE_FULL;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      // P0：canvas 的 CSS 尺寸必须随视口同步更新。只在挂载时写一次 inline width/height 的话，
      // 窗口 resize 后 canvas 位图变大、显示盒却仍是旧尺寸，拖尾坐标会被整体压缩偏移。
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = (now: number) => {
      context.clearRect(0, 0, width, height);
      const points = pointsRef.current.filter((point) => now - point.time <= maxAge);
      pointsRef.current = points;
      if (!enabled || points.length < 2) return;

      const [red, green, blue] = accent;
      context.lineCap = 'round';
      context.lineJoin = 'round';

      for (let index = 1; index < points.length; index += 1) {
        const previous = points[index - 1];
        const current = points[index];
        const life = 1 - (now - current.time) / maxAge;
        if (life <= 0) continue;
        const speed = Math.min(Math.hypot(current.x - previous.x, current.y - previous.y), 42);
        const widthScale = (1.2 + speed * 0.14) * life * (motion === 'reduced' ? 0.65 : 1);
        const alpha = life * life * (motion === 'reduced' ? 0.25 : 0.42);
        context.strokeStyle = `rgba(${red}, ${green}, ${blue}, ${alpha.toFixed(3)})`;
        context.lineWidth = Math.max(0.8, widthScale);
        context.beginPath();
        context.moveTo(previous.x, previous.y);
        context.lineTo(current.x, current.y);
        context.stroke();
      }
    };

    const tick = (now: number) => {
      frameRef.current = null;
      draw(now);
      if (pointsRef.current.length > 0) {
        frameRef.current = window.requestAnimationFrame(tick);
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!enabled) return;
      const now = performance.now();
      pointsRef.current.push({ x: event.clientX, y: event.clientY, time: now });
      if (pointsRef.current.length > 64) pointsRef.current.shift();
      if (frameRef.current === null) {
        frameRef.current = window.requestAnimationFrame(tick);
      }
    };

    accent = accentChannels();
    resize();
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    pointsRef.current = [];

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('resize', resize);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', resize);
      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      pointsRef.current = [];
      context.clearRect(0, 0, width, height);
    };
  }, [motion, theme, trailEnabled, systemReduced]);

  if (!trailEnabled || motion === 'off' || systemReduced) {
    return null;
  }

  return <canvas ref={canvasRef} className="loop-pointer-trail" aria-hidden="true" />;
}
