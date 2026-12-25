import { create } from 'zustand';
import {
  applyAppearance,
  initialMotion,
  initialTheme,
  persistMotion,
  persistTheme,
  type MotionTier,
  type Theme,
} from '../design-system/motion';
import type { ToastNotice } from '../design-system/ToastRegion';
import {
  DEFAULT_LOCATION,
  locationToHash,
  parseHash,
  type AppLocation,
  type HubRoute,
} from '../app/routes';

const AUTH_TOKEN_STORAGE = 'loop.authToken';
const MOTION_SETTINGS_STORAGE = 'loop.motionSettings';
const SIDEBAR_COLLAPSED_STORAGE = 'loop.sidebarCollapsed';

function loadSidebarCollapsed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE) === 'true';
  } catch {
    return false;
  }
}

function persistSidebarCollapsed(collapsed: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE, collapsed ? 'true' : 'false');
  } catch {
    // 忽略隐私模式写入异常
  }
}

export interface MotionEffects {
  cursor: boolean;
  pointerBackground: boolean;
  trail: boolean;
  danmaku: boolean;
}

export const DEFAULT_MOTION_EFFECTS: MotionEffects = {
  cursor: false,
  pointerBackground: true,
  trail: false,
  danmaku: false,
};

export function parseMotionEffects(raw: string | null): MotionEffects {
  if (!raw) return DEFAULT_MOTION_EFFECTS;
  try {
    const parsed = JSON.parse(raw) as Partial<MotionEffects>;
    return {
      cursor: typeof parsed.cursor === 'boolean' ? parsed.cursor : DEFAULT_MOTION_EFFECTS.cursor,
      pointerBackground:
        typeof parsed.pointerBackground === 'boolean'
          ? parsed.pointerBackground
          : DEFAULT_MOTION_EFFECTS.pointerBackground,
      trail: typeof parsed.trail === 'boolean' ? parsed.trail : DEFAULT_MOTION_EFFECTS.trail,
      danmaku: typeof parsed.danmaku === 'boolean' ? parsed.danmaku : DEFAULT_MOTION_EFFECTS.danmaku,
    };
  } catch {
    return DEFAULT_MOTION_EFFECTS;
  }
}

function loadMotionEffects(): MotionEffects {
  if (typeof window === 'undefined') return DEFAULT_MOTION_EFFECTS;
  try {
    return parseMotionEffects(window.localStorage.getItem(MOTION_SETTINGS_STORAGE));
  } catch {
    return DEFAULT_MOTION_EFFECTS;
  }
}

function persistMotionEffects(effects: MotionEffects): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MOTION_SETTINGS_STORAGE, JSON.stringify(effects));
  } catch {
    // 隐私模式下，外观仍保留在当前会话。
  }
}

function loadToken(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(AUTH_TOKEN_STORAGE) ?? '';
  } catch {
    return '';
  }
}

function persistToken(token: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) window.localStorage.setItem(AUTH_TOKEN_STORAGE, token);
    else window.localStorage.removeItem(AUTH_TOKEN_STORAGE);
  } catch {
    // 存储不可用时，令牌仍保留在当前会话内存中。
  }
}

function initialLocation(): AppLocation {
  if (typeof window === 'undefined') return DEFAULT_LOCATION;
  return parseHash(window.location.hash);
}

export interface UiState {
  theme: Theme;
  motion: MotionTier;
  motionEffects: MotionEffects;
  authToken: string;
  sseConnected: boolean;
  location: AppLocation;
  /** 快收集/搜索跳转到「探索与设计」时要选中的会话/课题 */
  activeSessionId: string | null;
  /** 从任务胶囊跳转到「目标规划」时要选中的目标 */
  activeGoalId: string | null;
  /** 从任务胶囊跳转到「时间安排」时要定位到的日期（ISO 字符串） */
  activeScheduleDate: string | null;
  paletteOpen: boolean;
  authDialogOpen: boolean;
  quickCaptureOpen: boolean;
  flashPoolOpen: boolean;
  timeRecordsOpen: boolean;
  copilotOpen: boolean;
  sidebarCollapsed: boolean;
  pendingExploreDraft: string | null;
  liveSessionDeltas: Record<string, { runId: string; text: string }>;
  toasts: ToastNotice[];

  setTheme: (theme: Theme) => void;
  cycleTheme: () => void;
  setMotion: (motion: MotionTier) => void;
  setMotionEffect: (key: keyof MotionEffects, enabled: boolean) => void;
  setAuthToken: (token: string) => void;
  setSseConnected: (connected: boolean) => void;
  navigateHub: (route: HubRoute) => void;
  navigateSpace: (spaceId: string) => void;
  setActiveSessionId: (sessionId: string | null) => void;
  setActiveGoalId: (goalId: string | null) => void;
  setActiveScheduleDate: (isoDate: string | null) => void;
  syncLocation: () => void;
  setPaletteOpen: (open: boolean) => void;
  togglePalette: () => void;
  setAuthDialogOpen: (open: boolean) => void;
  setQuickCaptureOpen: (open: boolean) => void;
  setFlashPoolOpen: (open: boolean) => void;
  setTimeRecordsOpen: (open: boolean) => void;
  setCopilotOpen: (open: boolean) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebarCollapsed: () => void;
  setPendingExploreDraft: (draft: string | null) => void;
  appendLiveSessionDelta: (sessionId: string, runId: string, text: string) => void;
  resetLiveSessionDelta: (sessionId: string, runId?: string) => void;
  clearLiveSessionDelta: (sessionId: string, runId?: string) => void;
  pushToast: (toast: Omit<ToastNotice, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const initialThemeValue = initialTheme();
const initialMotionValue = initialMotion();
const initialMotionEffectsValue = loadMotionEffects();

export const useUiStore = create<UiState>((set, get) => ({
  theme: initialThemeValue,
  motion: initialMotionValue,
  motionEffects: initialMotionEffectsValue,
  authToken: loadToken(),
  sseConnected: false,
  location: initialLocation(),
  activeSessionId: null,
  activeGoalId: null,
  activeScheduleDate: null,
  paletteOpen: false,
  authDialogOpen: false,
  quickCaptureOpen: false,
  flashPoolOpen: false,
  timeRecordsOpen: false,
  copilotOpen: false,
  sidebarCollapsed: loadSidebarCollapsed(),
  pendingExploreDraft: null,
  liveSessionDeltas: {},
  toasts: [],

  setTheme: (theme) => {
    persistTheme(theme);
    applyAppearance(theme, get().motion);
    set({ theme });
  },

  cycleTheme: () => {
    const next: Theme = get().theme === 'light' ? 'dark' : 'light';
    get().setTheme(next);
  },

  setMotion: (motion) => {
    persistMotion(motion);
    applyAppearance(get().theme, motion);
    set({ motion });
  },

  setMotionEffect: (key, enabled) => {
    const next = { ...get().motionEffects, [key]: enabled };
    persistMotionEffects(next);
    set({ motionEffects: next });
  },

  setAuthToken: (token) => {
    const next = token.trim();
    persistToken(next);
    set({ authToken: next });
  },

  setSseConnected: (connected) => set({ sseConnected: connected }),

  navigateHub: (route) => {
    const next: AppLocation = { kind: 'hub', spaceId: 'hub', route };
    const hash = locationToHash(next);
    if (typeof window !== 'undefined' && window.location.hash !== hash) {
      window.location.hash = hash;
    }
    set({ location: next, paletteOpen: false });
  },

  navigateSpace: (spaceId) => {
    const next: AppLocation = { kind: 'spoke', spaceId, route: 'overview' };
    const hash = locationToHash(next);
    if (typeof window !== 'undefined' && window.location.hash !== hash) {
      window.location.hash = hash;
    }
    set({ location: next, paletteOpen: false });
  },

  setActiveSessionId: (sessionId) => set({ activeSessionId: sessionId }),
  setActiveGoalId: (goalId) => set({ activeGoalId: goalId }),
  setActiveScheduleDate: (isoDate) => set({ activeScheduleDate: isoDate }),

  syncLocation: () => {
    if (typeof window === 'undefined') return;
    set({ location: parseHash(window.location.hash) });
  },

  setPaletteOpen: (open) => set({ paletteOpen: open }),
  togglePalette: () => set((state) => ({ paletteOpen: !state.paletteOpen })),
  setAuthDialogOpen: (open) => set({ authDialogOpen: open }),
  setQuickCaptureOpen: (open) => set({ quickCaptureOpen: open }),
  setFlashPoolOpen: (open) => set({ flashPoolOpen: open }),
  setTimeRecordsOpen: (open) => set({ timeRecordsOpen: open }),
  setCopilotOpen: (open) => set({ copilotOpen: open }),
  setSidebarCollapsed: (collapsed) => {
    persistSidebarCollapsed(collapsed);
    set({ sidebarCollapsed: collapsed });
  },
  toggleSidebarCollapsed: () => {
    const next = !get().sidebarCollapsed;
    persistSidebarCollapsed(next);
    set({ sidebarCollapsed: next });
  },
  setPendingExploreDraft: (draft) => set({ pendingExploreDraft: draft }),
  appendLiveSessionDelta: (sessionId, runId, text) => {
    if (!sessionId || !text) return;
    set((state) => {
      const prev = state.liveSessionDeltas[sessionId];
      const nextText = prev && prev.runId === runId ? prev.text + text : text;
      return {
        liveSessionDeltas: {
          ...state.liveSessionDeltas,
          [sessionId]: { runId, text: nextText },
        },
      };
    });
  },
  resetLiveSessionDelta: (sessionId, runId) => {
    if (!sessionId) return;
    set((state) => {
      const prev = state.liveSessionDeltas[sessionId];
      if (!prev) return state;
      if (runId && prev.runId !== runId) return state;
      return {
        liveSessionDeltas: {
          ...state.liveSessionDeltas,
          [sessionId]: { runId: prev.runId, text: '' },
        },
      };
    });
  },
  clearLiveSessionDelta: (sessionId, runId) => {
    if (!sessionId) return;
    set((state) => {
      const prev = state.liveSessionDeltas[sessionId];
      if (!prev) return state;
      if (runId && prev.runId !== runId) return state;
      const next = { ...state.liveSessionDeltas };
      delete next[sessionId];
      return { liveSessionDeltas: next };
    });
  },

  pushToast: (toast) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { ...toast, id }],
    }));
  },

  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((toast) => toast.id !== id),
    })),
}));
