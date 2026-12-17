import { create } from 'zustand';
import type { SentinelAlert } from '../types/api';

export type MainView =
  | 'incubator'
  | 'sessions'
  | 'today'
  | 'category'
  | 'task'
  | 'goals'
  | 'review'
  | 'assets'
  | 'runtime';
export type DrawerTab = 'approvals' | 'chat';

export interface ToastNotice {
  id: string;
  title: string;
  body?: string;
  tone?: 'terra' | 'pine' | 'ochre';
}

export interface ActiveJobBanner {
  jobId: string;
  jobType: string;
  progress: number;
  status: string;
  message?: string;
}

interface UiState {
  activeView: MainView;
  activeCategoryDir: string;
  selectedTaskId: string | null;
  focusedWealthTaskId: string | null;
  drawerOpen: boolean;
  drawerTab: DrawerTab;
  activeSessionId: string | null;
  authToken: string;
  sseConnected: boolean;
  activeJobBanner: ActiveJobBanner | null;
  liveAlerts: SentinelAlert[];
  toasts: ToastNotice[];

  navigateIncubator: () => void;
  navigateSessions: () => void;
  openSessionInIncubator: (sessionId: string) => void;
  navigateToday: () => void;
  navigateCategory: (categoryDir: string) => void;
  navigateWealthTask: (taskId: string) => void;
  navigateTask: (taskId: string) => void;
  navigateGoals: () => void;
  navigateReview: () => void;
  navigateAssets: () => void;
  navigateRuntime: () => void;
  setDrawerOpen: (open: boolean) => void;
  openDrawerTab: (tab: DrawerTab) => void;
  setActiveSessionId: (id: string | null) => void;
  setAuthToken: (token: string) => void;
  setSseConnected: (ok: boolean) => void;
  setActiveJobBanner: (banner: ActiveJobBanner | null) => void;
  pushLiveAlert: (alert: SentinelAlert) => void;
  pushToast: (toast: Omit<ToastNotice, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const TOKEN_STORAGE_KEY = 'wp_v3_auth_token';

function loadInitialToken(): string {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export const useUiStore = create<UiState>((set) => ({
  activeView: 'incubator',
  activeCategoryDir: '01_idea记录',
  selectedTaskId: null,
  focusedWealthTaskId: null,
  drawerOpen: false,
  drawerTab: 'approvals',
  activeSessionId: null,
  authToken: loadInitialToken(),
  sseConnected: false,
  activeJobBanner: null,
  liveAlerts: [],
  toasts: [],

  navigateIncubator: () => set({ activeView: 'incubator' }),
  navigateSessions: () => set({ activeView: 'sessions' }),
  openSessionInIncubator: (sessionId) =>
    set({ activeView: 'incubator', activeSessionId: sessionId || null }),
  navigateToday: () => set({ activeView: 'today' }),
  navigateCategory: (categoryDir) =>
    set({ activeView: 'category', activeCategoryDir: categoryDir }),
  navigateWealthTask: (taskId) =>
    set({ activeView: 'category', activeCategoryDir: '08_财富记录', focusedWealthTaskId: taskId }),
  navigateTask: (taskId) => set({ activeView: 'task', selectedTaskId: taskId }),
  navigateGoals: () => set({ activeView: 'goals' }),
  navigateReview: () => set({ activeView: 'review' }),
  navigateAssets: () => set({ activeView: 'assets' }),
  navigateRuntime: () => set({ activeView: 'runtime' }),

  setDrawerOpen: (open) => set({ drawerOpen: open }),
  openDrawerTab: (tab) => set({ drawerOpen: true, drawerTab: tab }),
  setActiveSessionId: (id) => set({ activeSessionId: id }),

  setAuthToken: (token) => {
    try {
      if (token.trim()) localStorage.setItem(TOKEN_STORAGE_KEY, token.trim());
      else localStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    set({ authToken: token.trim() });
  },

  setSseConnected: (ok) => set({ sseConnected: ok }),
  setActiveJobBanner: (banner) => set({ activeJobBanner: banner }),

  pushLiveAlert: (alert) =>
    set((state) => {
      const exists = state.liveAlerts.some((a) => a.dedupeKey === alert.dedupeKey);
      if (exists) return state;
      return { liveAlerts: [alert, ...state.liveAlerts].slice(0, 12) };
    }),

  pushToast: (toast) =>
    set((state) => {
      const id = `tst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setTimeout(() => {
        useUiStore.getState().dismissToast(id);
      }, 4500);
      return { toasts: [...state.toasts.slice(-3), { ...toast, id }] };
    }),

  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),
}));
