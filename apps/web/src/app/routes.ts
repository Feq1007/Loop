export const HUB_ROUTES = [
  'today',
  'explore',
  'goals',
  'schedule',
  'execute',
  'review',
  'memory',
  'resources',
  'system',
  'motion',
] as const;

export const HUB_LOOP_ROUTES = [
  'explore',
  'goals',
  'schedule',
  'execute',
  'review',
  'memory',
] as const;

export type HubRoute = (typeof HUB_ROUTES)[number];
export type HubLoopRoute = (typeof HUB_LOOP_ROUTES)[number];

export type AppLocation =
  | { kind: 'hub'; spaceId: 'hub'; route: HubRoute }
  | { kind: 'spoke'; spaceId: string; route: 'overview' };

export interface HubRouteMeta {
  index: string | null;
  label: string;
  pageTitle: string;
  description: string;
  hue: string;
}

export const HUB_ROUTE_META: Record<HubRoute, HubRouteMeta> = {
  today: {
    index: null,
    label: '今日',
    pageTitle: '今日',
    description: '当下最值得处理的事情与系统状态。',
    hue: 'var(--accent)',
  },
  explore: {
    index: '01',
    label: '探索启动台',
    pageTitle: '闪念与探索启动台',
    description: '闪念收集、临时探索目录与一键拉起 AI Coding APP。',
    hue: 'var(--c-explore)',
  },
  goals: {
    index: '02',
    label: '目标规划',
    pageTitle: '目标规划',
    description: '把方向拆成阶段、里程碑与可执行任务。',
    hue: 'var(--c-plan)',
  },
  schedule: {
    index: '03',
    label: '时间安排',
    pageTitle: '时间安排',
    description: '读取日历与既有任务，提出无冲突排期。',
    hue: 'var(--c-schedule)',
  },
  execute: {
    index: '04',
    label: '执行跟踪',
    pageTitle: '执行跟踪',
    description: '专注计时、进度与可验证的闭环证据。',
    hue: 'var(--c-execute)',
  },
  review: {
    index: '05',
    label: '复盘评估',
    pageTitle: '复盘评估',
    description: '用时间与闭环事实回看真实偏差。',
    hue: 'var(--c-review)',
  },
  memory: {
    index: '06',
    label: '记忆沉淀',
    pageTitle: '记忆沉淀',
    description: '确认值得留下的经验，并让它在需要时被检索。',
    hue: 'var(--c-memory)',
  },
  resources: {
    index: null,
    label: '资源中心',
    pageTitle: '资源复用中心',
    description: '统一管理与预览素材中心（11）、工具中心（10）与技能中心（12），支持任务产出归档复用。',
    hue: 'var(--c-plan)',
  },
  system: {
    index: null,
    label: '系统状态',
    pageTitle: '系统状态',
    description: '本地 Core、AI Worker、插件与实时的真实状态。',
    hue: 'var(--ink-3)',
  },
  motion: {
    index: null,
    label: '动效图谱',
    pageTitle: '动效图谱',
    description: '33 种动效 · 每一种都在产品里有真实落点。',
    hue: 'var(--ink)',
  },
};

export const DEFAULT_LOCATION: AppLocation = { kind: 'hub', spaceId: 'hub', route: 'today' };

export function isHubRoute(value: string): value is HubRoute {
  return (HUB_ROUTES as readonly string[]).includes(value);
}

export function parseHash(hash: string): AppLocation {
  const path = hash.replace(/^#\/?/, '').split('?')[0];
  const parts = path.split('/').filter(Boolean).map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part;
    }
  });

  if (parts[0] === 'hub' && parts[1] && isHubRoute(parts[1])) {
    return { kind: 'hub', spaceId: 'hub', route: parts[1] };
  }
  if (parts[0] === 'spaces' && parts[1]) {
    return { kind: 'spoke', spaceId: parts[1], route: 'overview' };
  }
  return DEFAULT_LOCATION;
}

export function locationToHash(location: AppLocation): string {
  if (location.kind === 'hub') return `#/hub/${location.route}`;
  return `#/spaces/${encodeURIComponent(location.spaceId)}`;
}

export function routeMeta(route: HubRoute): HubRouteMeta {
  return HUB_ROUTE_META[route];
}
