export type Theme = 'light' | 'dark';
export type MotionTier = 'full' | 'reduced' | 'off';
export type MotionToken =
  | '--d-1'
  | '--d-2'
  | '--d-3'
  | '--d-4'
  | '--d-5'
  | '--d-skeleton'
  | '--stagger';

export const MOTION_TIERS: readonly MotionTier[] = ['full', 'reduced', 'off'];
export const MOTION_TIER_LABELS: Record<MotionTier, string> = {
  full: '完整',
  reduced: '克制',
  off: '关闭',
};

/**
 * 与 tokens.css 的 --d-* 基准值保持一致；tests/motion.test.ts 会检查同步关系。
 * 页面动画本身仍由 CSS 变量驱动，这里仅用于 JS 流式动画（FLIP 等）读取同一节奏。
 */
export const MOTION_BASE_MS: Record<MotionToken, number> = {
  '--d-1': 120,
  '--d-2': 200,
  '--d-3': 340,
  '--d-4': 520,
  '--d-5': 900,
  '--d-skeleton': 1400,
  '--stagger': 45,
};

const TIER_MULTIPLIER: Record<MotionTier, number> = {
  full: 1,
  reduced: 0.55,
  off: 0.001,
};

export const APPEARANCE_STORAGE = {
  theme: 'loop.theme',
  motion: 'loop.motion',
} as const;

export function motionMs(token: MotionToken, tier: MotionTier = 'full'): number {
  const value = MOTION_BASE_MS[token] * TIER_MULTIPLIER[tier];
  return Math.max(0.001, Number(value.toFixed(3)));
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function systemTheme(): Theme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readStored(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 隐私模式或存储被禁用时，外观仍在当前会话生效。
  }
}

export function readStoredTheme(): Theme | null {
  const stored = readStored(APPEARANCE_STORAGE.theme);
  return stored === 'light' || stored === 'dark' ? stored : null;
}

export function readStoredMotion(): MotionTier | null {
  const stored = readStored(APPEARANCE_STORAGE.motion);
  return stored === 'full' || stored === 'reduced' || stored === 'off' ? stored : null;
}

export function initialTheme(): Theme {
  return readStoredTheme() ?? systemTheme();
}

export function initialMotion(): MotionTier {
  return readStoredMotion() ?? (prefersReducedMotion() ? 'off' : 'full');
}

export function applyAppearance(theme: Theme, motion: MotionTier): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.motion = motion;
}

export function persistTheme(theme: Theme): void {
  writeStored(APPEARANCE_STORAGE.theme, theme);
}

export function persistMotion(motion: MotionTier): void {
  writeStored(APPEARANCE_STORAGE.motion, motion);
}

export function currentMotionTier(): MotionTier {
  if (typeof document === 'undefined') return 'full';
  const value = document.documentElement.dataset.motion;
  return value === 'full' || value === 'reduced' || value === 'off' ? value : 'full';
}

/**
 * 从点击坐标生成一次涟漪；不创建 rAF 循环，动画结束后自动移除节点。
 */
export function rippleAt(element: HTMLElement, clientX: number, clientY: number): void {
  if (prefersReducedMotion() || currentMotionTier() === 'off') return;
  const rect = element.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;
  const ripple = document.createElement('span');
  const size = Math.max(rect.width, rect.height) * 1.8;
  ripple.className = 'loop-ripple';
  ripple.style.width = `${size}px`;
  ripple.style.height = `${size}px`;
  ripple.style.left = `${clientX - rect.left}px`;
  ripple.style.top = `${clientY - rect.top}px`;
  element.appendChild(ripple);
  window.setTimeout(() => ripple.remove(), motionMs('--d-5', currentMotionTier()) + 60);
}

export interface FlipOptions {
  selector?: string;
  tier?: MotionTier;
}

/**
 * 对容器内带 data-flip-id 的子项执行一次 FLIP；不启动常驻动画。
 * 返回清理函数可取消尚未结束的 Web Animations。
 */
export function runFlip(
  container: HTMLElement,
  mutate: () => void,
  options: FlipOptions = {}
): () => void {
  const selector = options.selector ?? '[data-flip-id]';
  const tier = options.tier ?? currentMotionTier();
  const before = new Map<string, DOMRect>();
  container.querySelectorAll<HTMLElement>(selector).forEach((el) => {
    const id = el.dataset.flipId;
    if (id) before.set(id, el.getBoundingClientRect());
  });

  mutate();

  const animations: Animation[] = [];
  if (tier !== 'off' && !prefersReducedMotion()) {
    container.querySelectorAll<HTMLElement>(selector).forEach((el) => {
      const id = el.dataset.flipId;
      if (!id) return;
      const next = el.getBoundingClientRect();
      const previous = before.get(id);
      const duration = motionMs('--d-4', tier);
      const easing = 'cubic-bezier(0.22, 1, 0.36, 1)';

      if (!previous) {
        animations.push(
          el.animate(
            [
              { opacity: 0, transform: 'translateY(8px)' },
              { opacity: 1, transform: 'translateY(0)' },
            ],
            { duration, easing }
          )
        );
        return;
      }

      const dx = previous.left - next.left;
      const dy = previous.top - next.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      animations.push(
        el.animate(
          [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
          { duration, easing }
        )
      );
    });
  }

  return () => animations.forEach((animation) => animation.cancel());
}
