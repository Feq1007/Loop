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
  authToken: string;
  sseConnected: boolean;
  location: AppLocation;
  paletteOpen: boolean;
  authDialogOpen: boolean;
  toasts: ToastNotice[];

  setTheme: (theme: Theme) => void;
  cycleTheme: () => void;
  setMotion: (motion: MotionTier) => void;
  setAuthToken: (token: string) => void;
  setSseConnected: (connected: boolean) => void;
  navigateHub: (route: HubRoute) => void;
  navigateSpace: (spaceId: string) => void;
  syncLocation: () => void;
  setPaletteOpen: (open: boolean) => void;
  togglePalette: () => void;
  setAuthDialogOpen: (open: boolean) => void;
  pushToast: (toast: Omit<ToastNotice, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const initialThemeValue = initialTheme();
const initialMotionValue = initialMotion();

export const useUiStore = create<UiState>((set, get) => ({
  theme: initialThemeValue,
  motion: initialMotionValue,
  authToken: loadToken(),
  sseConnected: false,
  location: initialLocation(),
  paletteOpen: false,
  authDialogOpen: false,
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

  syncLocation: () => {
    if (typeof window === 'undefined') return;
    set({ location: parseHash(window.location.hash) });
  },

  setPaletteOpen: (open) => set({ paletteOpen: open }),
  togglePalette: () => set((state) => ({ paletteOpen: !state.paletteOpen })),
  setAuthDialogOpen: (open) => set({ authDialogOpen: open }),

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
