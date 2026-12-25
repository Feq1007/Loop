export interface LoopTheme {
  scheme: 'light' | 'dark';
  bg: string;
  bg2: string;
  surface: string;
  surface2: string;
  surface3: string;
  ink: string;
  ink2: string;
  ink3: string;
  ink4: string;
  line: string;
  line2: string;
  accent: string;
  accent2: string;
  accentSoft: string;
  accentInk: string;
  ok: string;
  okSoft: string;
  warn: string;
  warnSoft: string;
  err: string;
  errSoft: string;
  // Compatibility aliases for existing screens
  surfaceWarm: string;
  border: string;
  muted: string;
  pine: string;
  ochre: string;
  cobalt: string;
  white: string;
  dangerBg: string;
  pendingBg: string;
}

export const ModuleHues = {
  explore: '#3d7bff',
  research: '#8b5cf6',
  plan: '#f5a524',
  schedule: '#12b886',
  execute: '#ff5a1f',
  review: '#e64980',
  memory: '#15aabf',
} as const;

export const LightTheme: LoopTheme = {
  scheme: 'light',
  bg: '#f3f1ec',
  bg2: '#eae7e0',
  surface: '#ffffff',
  surface2: '#f9f8f5',
  surface3: '#f1efea',
  ink: '#141418',
  ink2: '#4a4a55',
  ink3: '#5f5f6a',
  ink4: '#666670',
  line: 'rgba(20, 20, 24, 0.07)',
  line2: 'rgba(20, 20, 24, 0.13)',
  accent: '#b93b0b',
  accent2: '#ff8a5b',
  accentSoft: 'rgba(185, 59, 11, 0.1)',
  accentInk: '#ffffff',
  ok: '#0a7354',
  okSoft: 'rgba(10, 115, 84, 0.12)',
  warn: '#8f5c00',
  warnSoft: 'rgba(143, 92, 0, 0.12)',
  err: '#c22b31',
  errSoft: 'rgba(194, 43, 49, 0.1)',
  surfaceWarm: '#eae7e0',
  border: 'rgba(20, 20, 24, 0.13)',
  muted: '#5f5f6a',
  pine: '#0a7354',
  ochre: '#8f5c00',
  cobalt: '#3d7bff',
  white: '#ffffff',
  dangerBg: 'rgba(194, 43, 49, 0.1)',
  pendingBg: 'rgba(143, 92, 0, 0.12)',
};

export const DarkTheme: LoopTheme = {
  scheme: 'dark',
  bg: '#0b0b0e',
  bg2: '#111115',
  surface: '#151519',
  surface2: '#1b1b20',
  surface3: '#232329',
  ink: '#f2f1ed',
  ink2: '#b3b2ba',
  ink3: '#92919c',
  ink4: '#8a8994',
  line: 'rgba(255, 255, 255, 0.07)',
  line2: 'rgba(255, 255, 255, 0.13)',
  accent: '#ff6a33',
  accent2: '#ff9466',
  accentSoft: 'rgba(255, 106, 51, 0.14)',
  accentInk: '#141418',
  ok: '#2bd19e',
  okSoft: 'rgba(43, 209, 158, 0.14)',
  warn: '#ffb547',
  warnSoft: 'rgba(255, 181, 71, 0.14)',
  err: '#ff5c61',
  errSoft: 'rgba(255, 92, 97, 0.14)',
  surfaceWarm: '#1b1b20',
  border: 'rgba(255, 255, 255, 0.13)',
  muted: '#92919c',
  pine: '#2bd19e',
  ochre: '#ffb547',
  cobalt: '#3d7bff',
  white: '#ffffff',
  dangerBg: 'rgba(255, 92, 97, 0.14)',
  pendingBg: 'rgba(255, 181, 71, 0.14)',
};
