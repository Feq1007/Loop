import { isInboxFlash } from '@workplatform/shared';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Compass,
  Layers,
  Plug,
  Sparkles,
  Target,
  Video,
  Wallet,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { api } from '../api/client';
import { ProposalPreviewDialog } from '../app/ProposalPreviewDialog';
import { HUB_LOOP_ROUTES, HUB_ROUTE_META, type HubLoopRoute } from '../app/routes';
import { ExternalAgentHandoffDialog } from '../components/ExternalAgentHandoffDialog';
import { ChiefOfStaffCard } from '../components/ChiefOfStaffCard';
import { TaskJumpCapsules, resolveTaskJumpTargets } from '../components/TaskJumpCapsules';
import { ClosureProofDialog, Portal, SegmentedControl } from '../design-system';
import { prefersReducedMotion } from '../design-system/motion';
import {
  endOfLocalDay,
  errorMessage as readErrorMessage,
  formatClock,
  formatDateLabel,
  formatDateTime,
  formatDuration,
  greetingFor,
  isSameLocalDay,
  startOfLocalDay,
} from '../lib/format';
import { useUiStore } from '../stores/ui-store';
import './today.css';

type Task = Awaited<ReturnType<typeof api.listTasks>>[number];
type Proposal = Awaited<ReturnType<typeof api.listPendingProposals>>[number];

const CATEGORY_HUES: Record<string, string> = {
  '01_idea记录': 'var(--c-explore)',
  '02_阅读计划': 'var(--c-plan)',
  '03_视频制作': 'var(--c-research)',
  '04_游戏制作': 'var(--c-research)',
  '05_开发计划': 'var(--c-schedule)',
  '06_个人成长': 'var(--c-memory)',
  '07_金融学习': 'var(--c-plan)',
  '08_财富记录': 'var(--c-review)',
  '09_其他': 'var(--c-execute)',
};

const LOOP_HUES = [
  'var(--c-explore)',
  'var(--c-plan)',
  'var(--c-schedule)',
  'var(--c-execute)',
  'var(--c-review)',
  'var(--c-memory)',
];

const ORBIT_ICONS: Record<HubLoopRoute, LucideIcon> = {
  explore: Compass,
  goals: Target,
  schedule: CalendarDays,
  execute: Zap,
  review: BarChart3,
  memory: Layers,
};

const STATUS_LABELS: Record<string, string> = {
  inbox: '待处理',
  todo: '待开始',
  doing: '进行中',
  done: '已完成',
  canceled: '已取消',
};

const STATUS_TONES: Record<string, string> = {
  inbox: 'loop-pill--info',
  todo: 'loop-pill--info',
  doing: 'loop-pill--warn',
  done: 'loop-pill--ok',
  canceled: 'loop-pill--info',
};

const OPERATION_LABELS: Record<string, string> = {
  'goal.create': '目标规划',
  'task.create': '执行跟踪',
  'task.create_batch': '执行跟踪',
  'task.update_fields': '执行跟踪',
  'idea.crystallize': '探索与设计',
  'task.promote': '探索与设计',
  'memory.confirm': '记忆沉淀',
  mcp_tool_call: '外部执行',
  'approval.request': '审批',
};

const PLUGIN_ICONS: Record<string, LucideIcon> = {
  'dev-studio': Code2,
  'video-studio': Video,
  reading: BookOpen,
  'wealth-ledger': Wallet,
};

const PLUGIN_HUES: Record<string, string> = {
  'dev-studio': 'var(--c-schedule)',
  'video-studio': 'var(--c-research)',
  reading: 'var(--c-plan)',
  'wealth-ledger': 'var(--c-review)',
};

function categoryLabel(categoryDir: string): string {
  return categoryDir.replace(/^\d+_/, '') || categoryDir;
}

function taskHue(categoryDir: string): string {
  return CATEGORY_HUES[categoryDir] ?? 'var(--c-execute)';
}

function isOpenTask(task: Task): boolean {
  return !isInboxFlash(task) && task.status !== 'done' && task.status !== 'canceled';
}

function sortByPriority(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999');
  });
}

function uniqueTasks(tasks: Task[]): Task[] {
  const map = new Map<string, Task>();
  for (const task of tasks) map.set(task.id, task);
  return [...map.values()];
}

function formatTimerClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(remainder)}` : `${pad(minutes)}:${pad(remainder)}`;
}

function minutesDuration(minutes: number | null | undefined): string {
  return minutes && minutes > 0 ? formatDuration(minutes * 60) : '未估时';
}

function dueMeta(task: Task): string {
  if (task.dueAt) {
    return isSameLocalDay(task.dueAt)
      ? `截止 ${formatClock(task.dueAt)}`
      : `截止 ${formatDateLabel(task.dueAt)}`;
  }
  if (task.plannedStartAt) {
    return `计划 ${formatClock(task.plannedStartAt)}`;
  }
  if (task.status === 'doing') return '正在进行';
  return '未排期';
}

interface OrbitState {
  index: number;
  route: HubLoopRoute;
  label: string;
  detail: string;
}

function deriveOrbitState(
  tasks: Task[],
  goalCount: number,
  memories: Awaited<ReturnType<typeof api.listMemories>>
): OrbitState {
  const open = tasks.filter(isOpenTask);
  const hasIdeas = tasks.some(isInboxFlash);
  const hasUnscheduled = open.some((task) => !task.plannedStartAt && !task.dueAt);
  const hasDoing = open.some((task) => task.status === 'doing');
  const hasInferredMemory = memories.some(
    (memory) => memory.confirmationStatus === 'inferred'
  );

  if (hasIdeas) {
    return { index: 0, route: 'explore', label: '探索与设计', detail: '有闪念待澄清' };
  }
  if (open.length > 0) {
    if (goalCount === 0) {
      return { index: 1, route: 'goals', label: '目标规划', detail: '待立项与拆解' };
    }
    if (hasDoing) {
      return { index: 3, route: 'execute', label: '执行跟踪', detail: '进行中' };
    }
    if (hasUnscheduled) {
      return { index: 2, route: 'schedule', label: '时间安排', detail: '待排期' };
    }
    return { index: 3, route: 'execute', label: '执行跟踪', detail: '待开始' };
  }
  if (hasInferredMemory) {
    return { index: 5, route: 'memory', label: '记忆沉淀', detail: '待确认' };
  }
  if (tasks.length > 0) {
    return { index: 4, route: 'review', label: '复盘评估', detail: '待复盘' };
  }
  if (goalCount > 0) {
    return { index: 1, route: 'goals', label: '目标规划', detail: '待拆解行动' };
  }
  return { index: 0, route: 'explore', label: '探索与设计', detail: '从闪念开始' };
}

const DM_BATCH = 8;
const DM_DUR = 36;
const DM_SWITCH = 18;
const DM_LANES = 2;

function FlashDanmaku({
  ideas,
  onOpen,
  onDismiss,
}: {
  ideas: Task[];
  onOpen: (idea: Task) => void;
  onDismiss: (idea: Task) => void;
}) {
  const [page, setPage] = useState(0);
  const previousCount = useRef(ideas.length);
  const pageCount = Math.max(Math.ceil(ideas.length / DM_BATCH), 1);
  const safePage = Math.min(page, pageCount - 1);

  // 与 demo 的 renderDanmaku 对齐：每批 8 条、18s 轮换；新闪念到达时切到它所在的批次。
  useEffect(() => {
    if (ideas.length > previousCount.current) {
      setPage(Math.floor((ideas.length - 1) / DM_BATCH));
    } else if (ideas.length < previousCount.current) {
      setPage((current) => Math.min(current, Math.max(Math.ceil(ideas.length / DM_BATCH) - 1, 0)));
    }
    previousCount.current = ideas.length;
  }, [ideas.length]);

  useEffect(() => {
    if (pageCount <= 1) return;
    const timer = window.setTimeout(() => {
      setPage((current) => (current + 1) % pageCount);
    }, DM_SWITCH * 1000);
    return () => window.clearTimeout(timer);
  }, [pageCount, page, safePage]);

  if (ideas.length === 0) return null;

  const batch = ideas.slice(safePage * DM_BATCH, (safePage + 1) * DM_BATCH);
  const perLane = Math.max(Math.ceil(batch.length / DM_LANES), 1);

  return (
    <Portal>
      <div className="danmaku-layer" aria-label="闪念流星弹幕">
        {batch.map((idea, index) => {
          const lane = index % DM_LANES;
          const laneIndex = Math.floor(index / DM_LANES);
          const phase = (laneIndex + (lane ? 0.5 : 0)) / perLane;
          const delaySec = -(phase * DM_DUR + 0.6);
          const hue = LOOP_HUES[(safePage * DM_BATCH + index) % LOOP_HUES.length];
          const tags = idea.tagsJson.length > 0 ? idea.tagsJson : ['闪念'];
          const style = {
            '--lane-top': `${4 + lane * 34}px`,
            '--dm-dur': `${DM_DUR}s`,
            '--dm-delay': `${delaySec.toFixed(1)}s`,
            '--hue': hue,
          } as CSSProperties;
          return (
            <div
              key={idea.id}
              className="dm-comet"
              role="button"
              tabIndex={0}
              style={style}
              onClick={() => onOpen(idea)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onOpen(idea);
                }
              }}
            >
              <span className="dm-dot" aria-hidden="true" />
              <span className="dm-tags">
                {tags.map((tag, tagIndex) => (
                  <span
                    key={`${tag}-${tagIndex}`}
                    className="tag-chip dm-tag-chip"
                    style={{ '--hue': hue, '--i': tagIndex } as CSSProperties}
                  >
                    #{tag}
                  </span>
                ))}
              </span>
              <span className="dm-text">{idea.title}</span>
              <span className="dm-cta">去探索 →</span>
              <button
                type="button"
                className="dm-close"
                aria-label={`忽略此闪念：${idea.title}`}
                onClick={(event) => {
                  event.stopPropagation();
                  onDismiss(idea);
                }}
              >
                ×
              </button>
            </div>
          );
        })}
      </div>
    </Portal>
  );
}

function Orbit({
  tasks,
  goals,
  memories,
  onNavigate,
}: {
  tasks: Task[];
  goals: number;
  memories: Awaited<ReturnType<typeof api.listMemories>>;
  onNavigate: (route: HubLoopRoute) => void;
}) {
  const orbitRef = useRef<HTMLDivElement>(null);
  const motion = useUiStore((state) => state.motion);
  const [systemReduced, setSystemReduced] = useState(() => prefersReducedMotion());

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setSystemReduced(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const element = orbitRef.current;
    if (!element || systemReduced || motion === 'off') return;

    const reset = () => {
      element.style.removeProperty('--rx');
      element.style.removeProperty('--ry');
      element.style.removeProperty('--px');
      element.style.removeProperty('--py');
      element.style.removeProperty('--angle');
    };

    const onMove = (event: PointerEvent) => {
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const nx = Math.min(Math.max((event.clientX - centerX) / (rect.width / 2), -1), 1);
      const ny = Math.min(Math.max((event.clientY - centerY) / (rect.height / 2), -1), 1);
      const strength = motion === 'reduced' ? 3 : 7;
      const pupil = motion === 'reduced' ? 2 : 4;
      element.style.setProperty('--rx', `${(-ny * strength).toFixed(2)}deg`);
      element.style.setProperty('--ry', `${(nx * strength).toFixed(2)}deg`);
      element.style.setProperty('--px', `${(nx * pupil).toFixed(2)}px`);
      element.style.setProperty('--py', `${(ny * pupil).toFixed(2)}px`);
      const angle = (Math.atan2(event.clientY - centerY, event.clientX - centerX) * 180) / Math.PI;
      element.style.setProperty('--angle', `${angle.toFixed(2)}deg`);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('blur', reset);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('blur', reset);
    };
  }, [motion, systemReduced]);

  const state = deriveOrbitState(tasks, goals, memories);
  const progress = ((state.index + 1) / HUB_LOOP_ROUTES.length) * 100;

  return (
    <div className="loop-orbit-wrap">
      <div
        ref={orbitRef}
        className="loop-orbit"
        role="group"
        aria-label={`闭环当前第 ${state.index + 1} 步：${state.label}`}
      >
        <svg className="loop-orbit__svg" viewBox="0 0 400 400" aria-hidden="true">
          <circle cx="200" cy="200" r="150" className="loop-orbit__track" />
          <circle
            cx="200"
            cy="200"
            r="150"
            pathLength="100"
            className="loop-orbit__progress"
            style={{ strokeDasharray: `${progress} 100` }}
          />
          <circle cx="200" cy="200" r="104" className="loop-orbit__inner" />
          <circle cx="200" cy="200" r="190" className="loop-orbit__outer" />
        </svg>

        <div className="loop-orbit__ring">
          {HUB_LOOP_ROUTES.map((route, index) => {
            const meta = HUB_ROUTE_META[route];
            const Icon = ORBIT_ICONS[route];
            const isNow = index === state.index;
            const isDone = index < state.index;
            return (
              <button
                key={route}
                type="button"
                className={[
                  'loop-orbit__node',
                  isDone ? 'is-done' : '',
                  isNow ? 'is-now' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={
                  {
                    '--i': index,
                    '--hue': meta.hue,
                  } as CSSProperties
                }
                aria-label={`${meta.index} ${meta.label}`}
                data-tip={`${meta.index} ${meta.label}${isNow ? ` · ${state.detail}` : ''}`}
                onClick={() => onNavigate(route)}
              >
                <Icon size={20} aria-hidden="true" />
              </button>
            );
          })}
        </div>

        <div className="loop-orbit__core" aria-hidden="true">
          <span className="loop-orbit__needle" />
          <div className="loop-orbit__face">
            <span className="loop-orbit__eye">
              <i className="loop-orbit__pupil" />
            </span>
            <span className="loop-orbit__eye">
              <i className="loop-orbit__pupil" />
            </span>
          </div>
        </div>

        <div className="loop-orbit__caption">
          <b>闭环 · 第 {state.index + 1} 步</b>
          <small>
            {state.label} · {state.detail}
          </small>
        </div>
      </div>
    </div>
  );
}

function AiDeck({
  proposals,
  pending,
  onPreview,
}: {
  proposals: Proposal[];
  pending: boolean;
  onPreview: (proposal: Proposal) => void;
}) {
  const [index, setIndex] = useState(0);
  const [deferred, setDeferred] = useState<Set<string>>(() => new Set());
  const visible = useMemo(
    () => proposals.filter((proposal) => !deferred.has(proposal.id)),
    [deferred, proposals]
  );

  useEffect(() => {
    setIndex((current) => {
      if (visible.length === 0) return 0;
      return current % visible.length;
    });
  }, [visible.length]);

  const current = visible[index] ?? null;

  const move = (direction: 1 | -1) => {
    if (visible.length === 0) return;
    setIndex((current) => (current + direction + visible.length) % visible.length);
  };

  const defer = () => {
    if (!current) return;
    setDeferred((previous) => {
      const next = new Set(previous);
      next.add(current.id);
      return next;
    });
  };

  return (
    <section className="loop-ai-deck" aria-label="待决策提案" data-has-content={current ? 'true' : 'false'}>
      <div className="loop-ai-deck__top">
        <span className="loop-ai-deck__badge">
          <Sparkles size={13} aria-hidden="true" />
          待你决策
        </span>
        {current ? (
          <span className="loop-ai-deck__mod">
            <i aria-hidden="true" />
            {OPERATION_LABELS[current.operation] ?? current.operation}
          </span>
        ) : null}
        <span className="loop-ai-deck__hint">来自本地实时提案</span>
        {visible.length > 0 ? (
          <span className="loop-ai-deck__pos">
            <b>{index + 1}</b> / {visible.length}
          </span>
        ) : null}
        <div className="loop-ai-deck__nav">
          <button
            type="button"
            className="loop-ai-deck__arrow"
            aria-label="上一条提案"
            onClick={() => move(-1)}
            disabled={visible.length < 2}
          >
            <ChevronUp size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="loop-ai-deck__arrow"
            aria-label="下一条提案"
            onClick={() => move(1)}
            disabled={visible.length < 2}
          >
            <ChevronDown size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="loop-ai-deck__viewport" aria-live="polite">
        {pending ? (
          <div className="loop-ai-deck__slide">
            <p className="loop-ai-deck__text">正在读取本地待决策提案…</p>
          </div>
        ) : current ? (
          <div key={current.id} className="loop-ai-deck__slide">
            <p className="loop-ai-deck__text">
              <b>{current.operation}</b>
              <span> · {current.riskLevel}</span>
              <br />
              {current.rationale}
            </p>
            <div className="loop-ai-deck__acts">
              <button
                type="button"
                className="loop-btn loop-btn--primary loop-btn--sm"
                onClick={() => onPreview(current)}
              >
                查看提案
              </button>
              <button
                type="button"
                className="loop-btn loop-btn--ghost loop-btn--sm"
                onClick={defer}
              >
                暂缓
              </button>
              <span className="loop-ai-deck__created">{formatDateTime(current.createdAt)}</span>
            </div>
          </div>
        ) : (
          <div className="loop-ai-deck__slide">
            <p className="loop-ai-deck__text">
              {proposals.length > 0
                ? '本次会话中的待决策提案已全部暂缓，刷新页面后可再次查看。'
                : '当前没有待决策提案，所有已接入的 Agent 与哨兵都在待命。'}
            </p>
            <div className="loop-ai-deck__acts">
              <button
                type="button"
                className="loop-btn loop-btn--primary loop-btn--sm"
                onClick={() => {
                  useUiStore.getState().setCopilotOpen(true);
                }}
              >
                查看审批与状态
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

interface TimelineEvent {
  id: string;
  sortAt: number;
  time: string;
  title: string;
  meta: string;
  done: boolean;
  hue: string;
}

function Timeline({
  events,
  pending,
  failed,
  onRetry,
}: {
  events: TimelineEvent[];
  pending: boolean;
  failed: boolean;
  onRetry: () => void;
}) {
  const now = new Date();
  const nowMs = now.getTime();
  const futureIndex = events.findIndex((event) => event.sortAt > nowMs);
  const nowMarker = (
    <li key="now" className="loop-tl-now">
      <time>{formatClock(now)}</time>
      <span>现在</span>
    </li>
  );
  const list: ReactNode[] = [];
  events.forEach((event, index) => {
    if (index === (futureIndex === -1 ? events.length : futureIndex)) list.push(nowMarker);
    list.push(
      <li
        key={event.id}
        className={`loop-tl-item ${event.done ? 'is-done' : ''} ${
          !event.done && (futureIndex === -1 ? false : index === futureIndex) ? 'is-next' : ''
        }`}
        style={{ '--hue': event.hue } as CSSProperties}
      >
        <time>{event.time}</time>
        <div>
          <b>{event.title}</b>
          <small>{event.meta}</small>
        </div>
      </li>
    );
  });
  if (futureIndex === -1 || events.length === 0) list.push(nowMarker);

  return (
    <section className="loop-block loop-timeline-block" aria-labelledby="today-timeline-title">
      <header className="loop-block__head">
        <h3 id="today-timeline-title">今天的时间线</h3>
        <button
          type="button"
          className="loop-more-link"
          onClick={() => useUiStore.getState().navigateHub('schedule')}
        >
          打开日程
          <ArrowRight size={13} aria-hidden="true" />
        </button>
      </header>

      {failed ? (
        <div className="loop-today-empty">
          <p>时间线读取失败。</p>
          <button type="button" className="loop-btn loop-btn--ghost loop-btn--sm" onClick={onRetry}>
            重试
          </button>
        </div>
      ) : pending ? (
        <div className="loop-today-empty">
          <p>正在读取日程与时间记录…</p>
        </div>
      ) : events.length === 0 ? (
        <div className="loop-today-empty">
          <p>今天还没有日程或计时记录。</p>
          <small>今天的时间线只展示真实日历分配与时间事实。</small>
        </div>
      ) : null}

      <ol className="loop-timeline">
        {events.length > 0 ? list : null}
        {events.length === 0 ? nowMarker : null}
      </ol>
    </section>
  );
}

export function TodayPage() {
  const queryClient = useQueryClient();
  const navigateHub = useUiStore((state) => state.navigateHub);
  const navigateSpace = useUiStore((state) => state.navigateSpace);
  const setQuickCaptureOpen = useUiStore((state) => state.setQuickCaptureOpen);
  const setCopilotOpen = useUiStore((state) => state.setCopilotOpen);
  const pushToast = useUiStore((state) => state.pushToast);
  const motion = useUiStore((state) => state.motion);
  const motionEffects = useUiStore((state) => state.motionEffects);
  const [composer, setComposer] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [quickTaskTitle, setQuickTaskTitle] = useState('');
  const [quickTaskBusy, setQuickTaskBusy] = useState(false);
  const [proofTask, setProofTask] = useState<Task | null>(null);
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null);
  const [taskFilter, setTaskFilter] = useState<'all' | 'todo' | 'doing'>('all');
  const [previewProposal, setPreviewProposal] = useState<Proposal | null>(null);
  const [handoffTask, setHandoffTask] = useState<Task | null>(null);
  const [timerTaskId, setTimerTaskId] = useState<string | null>(null);
  const [timerStartedAt, setTimerStartedAt] = useState<number | null>(null);
  const [timerNow, setTimerNow] = useState(() => Date.now());
  const [timerBusy, setTimerBusy] = useState(false);
  const [systemReduced, setSystemReduced] = useState(() => prefersReducedMotion());
  const todayStart = useMemo(() => startOfLocalDay(), []);
  const todayEnd = useMemo(() => endOfLocalDay(), []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setSystemReduced(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const tasksQuery = useQuery({
    queryKey: ['tasks'],
    queryFn: api.listTasks,
    refetchInterval: 30_000,
  });
  const timeQuery = useQuery({
    queryKey: ['time-entries', 'today'],
    queryFn: () => api.listTimeEntries(500),
    refetchInterval: 30_000,
  });
  const calendarQuery = useQuery({
    queryKey: ['calendar', todayStart.toISOString(), todayEnd.toISOString()],
    queryFn: () =>
      api.getCalendarWindow(todayStart.toISOString(), todayEnd.toISOString()),
    refetchInterval: 30_000,
  });
  const proposalQuery = useQuery({
    queryKey: ['proposals', 'pending'],
    queryFn: () => api.listPendingProposals(20),
    refetchInterval: 30_000,
  });
  const pluginsQuery = useQuery({
    queryKey: ['plugins'],
    queryFn: api.listPlugins,
    staleTime: 30_000,
  });
  const goalsQuery = useQuery({
    queryKey: ['goals'],
    queryFn: api.listGoals,
    staleTime: 30_000,
  });
  const sessionsQuery = useQuery({
    queryKey: ['sessions', 'history', 'jump'],
    queryFn: () => api.listSessionHistory(100),
    staleTime: 30_000,
  });
  const allAllocationsQuery = useQuery({
    queryKey: ['calendar', 'all', 'jump'],
    queryFn: () => api.getCalendarWindow(),
    staleTime: 30_000,
  });
  const memoriesQuery = useQuery({
    queryKey: ['memories', ''],
    queryFn: () => api.listMemories(''),
    staleTime: 30_000,
  });

  const tasks = tasksQuery.data ?? [];
  const timeEntries = timeQuery.data ?? [];
  const allocations = calendarQuery.data ?? [];
  const proposals = proposalQuery.data ?? [];
  const plugins = pluginsQuery.data ?? [];
  const goals = goalsQuery.data ?? [];
  const sessions = sessionsQuery.data ?? [];
  const allAllocations = allAllocationsQuery.data ?? [];
  const memories = memoriesQuery.data ?? [];
  const validPluginIds = useMemo(
    () => new Set(plugins.map((plugin) => plugin.id)),
    [plugins]
  );

  const openTasks = useMemo(() => tasks.filter(isOpenTask), [tasks]);
  const openToday = useMemo(
    () =>
      openTasks.filter(
        (task) =>
          task.status === 'doing' ||
          isSameLocalDay(task.dueAt) ||
          isSameLocalDay(task.plannedStartAt) ||
          Boolean(task.dueAt && new Date(task.dueAt).getTime() < todayStart.getTime())
      ),
    [openTasks, todayStart]
  );
  const doneToday = useMemo(
    () =>
      tasks.filter(
        (task) =>
          task.status === 'done' && isSameLocalDay(task.completedAt ?? task.updatedAt)
      ),
    [tasks]
  );
  const todayTasks = useMemo(() => uniqueTasks([...openToday, ...doneToday]), [doneToday, openToday]);
  const sortedToday = useMemo(
    () =>
      sortByPriority(todayTasks).sort((a, b) => {
        if (isOpenTask(a) === isOpenTask(b)) return 0;
        return isOpenTask(a) ? -1 : 1;
      }),
    [todayTasks]
  );
  const critical = useMemo(() => sortByPriority(openToday), [openToday]);
  const nextTask = critical[0] ?? null;
  const todayEntries = useMemo(
    () => timeEntries.filter((entry) => isSameLocalDay(entry.startedAt)),
    [timeEntries]
  );
  const todaySeconds = useMemo(
    () => todayEntries.reduce((sum, entry) => sum + entry.durSecs, 0),
    [todayEntries]
  );
  const doneCount = todayTasks.filter((task) => task.status === 'done').length;
  const doingCount = todayTasks.filter((task) => task.status === 'doing').length;
  const visibleTasks = useMemo(() => {
    if (taskFilter === 'todo') return sortedToday.filter((task) => isOpenTask(task));
    if (taskFilter === 'doing') return sortedToday.filter((task) => task.status === 'doing');
    return sortedToday;
  }, [sortedToday, taskFilter]);
  const completedTasksCount = tasks.filter((task) => task.status === 'done').length;
  const failedReads = tasksQuery.isError || timeQuery.isError || calendarQuery.isError;
  const tasksError = tasksQuery.isError ? readErrorMessage(tasksQuery.error) : null;
  const ideas = useMemo(
    () => tasks.filter(isInboxFlash),
    [tasks]
  );
  const showDanmaku =
    motionEffects.danmaku &&
    motion !== 'off' &&
    !systemReduced &&
    ideas.length > 0;
  const todayTaskMap = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);

  const timelineEvents = useMemo(() => {
    const events: TimelineEvent[] = [];
    const coveredTasks = new Set<string>();

    for (const entry of todayEntries) {
      if (entry.taskId) coveredTasks.add(entry.taskId);
      events.push({
        id: `te-${entry.id}`,
        sortAt: new Date(entry.startedAt).getTime(),
        time: formatClock(entry.startedAt),
        title: entry.title,
        meta: `${formatDuration(entry.durSecs)} · ${entry.goal} · 已记录`,
        done: true,
        hue: entry.hue,
      });
    }

    const taskIdsWithAllocation = new Set<string>();
    for (const allocation of allocations) {
      taskIdsWithAllocation.add(allocation.taskId);
      const task = todayTaskMap.get(allocation.taskId);
      const startAt = new Date(allocation.startAt).getTime();
      const endAt = new Date(allocation.endAt).getTime();
      const durationSeconds = Math.max(0, Math.round((endAt - startAt) / 1000));
      const coveredByTime = coveredTasks.has(allocation.taskId);
      if (coveredByTime) continue;
      events.push({
        id: `cal-${allocation.id}`,
        sortAt: startAt,
        time: formatClock(allocation.startAt),
        title: task?.title ?? allocation.title ?? '已排期任务',
        meta: `${formatDuration(durationSeconds)} · ${
          task ? categoryLabel(task.categoryDir) : '日历分配'
        }${allocation.locked ? ' · 已锁定' : ''}`,
        done: endAt <= Date.now(),
        hue: task ? taskHue(task.categoryDir) : 'var(--c-schedule)',
      });
    }

    for (const task of openToday) {
      if (!task.plannedStartAt) continue;
      if (taskIdsWithAllocation.has(task.id) || coveredTasks.has(task.id)) continue;
      events.push({
        id: `plan-${task.id}`,
        sortAt: new Date(task.plannedStartAt).getTime(),
        time: formatClock(task.plannedStartAt),
        title: task.title,
        meta: `${minutesDuration(task.estimatedMinutes)} · 计划`,
        done: false,
        hue: taskHue(task.categoryDir),
      });
    }

    return events.sort((a, b) => a.sortAt - b.sortAt).slice(0, 8);
  }, [allocations, openToday, todayEntries, todayTaskMap]);

  const lede = tasksQuery.isPending
    ? '正在读取本地任务与日程…'
    : tasksQuery.isError
      ? `本地任务读取失败：${tasksError ?? '请检查 Core'}`
      : nextTask
        ? nextTask.status === 'doing'
          ? '正在推进「' + nextTask.title + '」。其余待办按优先级排在后面。'
          : '建议先处理「' + nextTask.title + '」。其余待办已按优先级排在后面。'
        : openTasks.length > 0
          ? `今天还没有排定事项，还有 ${openTasks.length} 件待办等待安排时间。`
          : proposals.length > 0
            ? `今天没有排定的待办，有 ${proposals.length} 条提案等待你决策。`
            : '今天还没有排定的工作。可以先记下一个闪念，或从「探索与设计」开始。';

  const timerTask = timerTaskId ? tasks.find((task) => task.id === timerTaskId) ?? null : null;
  const timerElapsedSecs = timerStartedAt ? Math.max(0, Math.floor((timerNow - timerStartedAt) / 1000)) : 0;

  useEffect(() => {
    if (!timerStartedAt) return;
    setTimerNow(Date.now());
    const interval = window.setInterval(() => setTimerNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [timerStartedAt]);

  const startTimer = async (task: Task) => {
    if (timerTaskId) return;
    setTimerTaskId(task.id);
    setTimerStartedAt(Date.now());
    setTimerNow(Date.now());
    if (task.status === 'todo' || task.status === 'inbox') {
      try {
        await api.updateTask(task.id, { status: 'doing' });
        await queryClient.invalidateQueries({ queryKey: ['tasks'] });
      } catch (error) {
        pushToast({
          title: '计时已开始，但任务状态未更新',
          body: readErrorMessage(error),
          tone: 'err',
        });
      }
    }
  };

  const stopTimer = async (save: boolean) => {
    if (!timerTaskId || !timerStartedAt || timerBusy) return;
    const endedAt = new Date();
    const durationSecs = Math.max(1, Math.round((endedAt.getTime() - timerStartedAt) / 1000));
    setTimerBusy(true);
    try {
      if (save) {
        await api.createTimeEntry({
          taskId: timerTaskId,
          title: timerTask?.title,
          source: 'timer',
          startedAt: new Date(timerStartedAt).toISOString(),
          endedAt: endedAt.toISOString(),
          durationSecs,
          note: '今日页专注计时',
        });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['time-entries'] }),
          queryClient.invalidateQueries({ queryKey: ['tasks'] }),
          queryClient.invalidateQueries({ queryKey: ['review-metrics'] }),
          queryClient.invalidateQueries({ queryKey: ['global-search'] }),
        ]);
        pushToast({
          title: '专注时长已记录',
          body: `${timerTask?.title ?? '专注任务'} · ${formatDuration(durationSecs)}`,
          tone: 'ok',
        });
      }
    } catch (error) {
      pushToast({ title: '保存专注时长失败', body: readErrorMessage(error), tone: 'err' });
      setTimerBusy(false);
      return;
    }
    setTimerBusy(false);
    setTimerTaskId(null);
    setTimerStartedAt(null);
  };

  const submitComposer = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = composer.trim();
    if (!text || submitting) return;
    setSubmitting(true);
    try {
      await api.createIdeaTask({
        title: text.length > 160 ? `${text.slice(0, 160)}…` : text,
        goalNote: text.length > 160 ? text : undefined,
      });
      setComposer('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['tasks'] }),
        queryClient.invalidateQueries({ queryKey: ['global-search'] }),
      ]);
      pushToast({
        title: '闪念已记录',
        body: '已进入「探索与设计」，稍后可以继续澄清或立项。',
        tone: 'ok',
      });
    } catch (error) {
      pushToast({
        title: '记录失败',
        body: readErrorMessage(error),
        tone: 'err',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const invalidateTaskViews = async (extraKeys: string[][] = []) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
      queryClient.invalidateQueries({ queryKey: ['user-live-brief'] }),
      queryClient.invalidateQueries({ queryKey: ['goals'] }),
      queryClient.invalidateQueries({ queryKey: ['review-metrics'] }),
      queryClient.invalidateQueries({ queryKey: ['global-search'] }),
      ...extraKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    ]);
  };

  const submitQuickTask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = quickTaskTitle.trim();
    if (!title || quickTaskBusy) return;
    setQuickTaskBusy(true);
    try {
      await api.createTask({
        categoryDir: '06_个人成长',
        title,
        priority: 2,
        closureType: 'check',
        dueAt: endOfLocalDay().toISOString(),
      });
      setQuickTaskTitle('');
      await invalidateTaskViews();
      pushToast({
        title: '今日待办已添加',
        body: title,
        tone: 'ok',
      });
    } catch (error) {
      pushToast({
        title: '添加今日待办失败',
        body: readErrorMessage(error),
        tone: 'err',
      });
    } finally {
      setQuickTaskBusy(false);
    }
  };

  const completeCheckTask = async (task: Task) => {
    if (completingTaskId) return;
    setCompletingTaskId(task.id);
    try {
      await api.submitClosureProof(task.id, {
        closureType: 'check',
        proofValue: '已完成',
        note: '今日页一键完成',
      });
      await invalidateTaskViews([['task', task.id]]);
      pushToast({
        title: '已完成',
        body: task.title,
        tone: 'ok',
      });
    } catch (error) {
      pushToast({
        title: '完成任务失败',
        body: readErrorMessage(error),
        tone: 'err',
      });
    } finally {
      setCompletingTaskId(null);
    }
  };

  const submitProof = async (draft: {
    closureType: 'check' | 'file' | 'link' | 'note';
    summary: string;
    evidenceRef?: string;
  }) => {
    if (!proofTask) return;
    const ref = draft.evidenceRef?.trim() ?? '';
    await api.submitClosureProof(proofTask.id, {
      closureType: draft.closureType,
      proofValue: ref || draft.summary,
      note: draft.summary,
    });
    await invalidateTaskViews([['task', proofTask.id]]);
    pushToast({ title: '闭环证明已提交', body: proofTask.title, tone: 'ok' });
    setProofTask(null);
  };

  const dismissIdea = async (idea: Task) => {
    try {
      await api.updateTask(idea.id, { status: 'canceled' });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['tasks'] }),
        queryClient.invalidateQueries({ queryKey: ['global-search'] }),
      ]);
      pushToast({
        title: '已收起闪念',
        body: `「${
          idea.title.length > 18 ? `${idea.title.slice(0, 18)}…` : idea.title
        }」已从弹幕收起。`,
        tone: 'info',
        actionLabel: '撤销',
        durationMs: 6500,
        onAction: () => {
          void (async () => {
            try {
              await api.updateTask(idea.id, { status: 'inbox' });
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ['tasks'] }),
                queryClient.invalidateQueries({ queryKey: ['global-search'] }),
              ]);
              pushToast({ title: '已恢复闪念', body: idea.title, tone: 'ok' });
            } catch (error) {
              pushToast({ title: '恢复闪念失败', body: readErrorMessage(error), tone: 'err' });
            }
          })();
        },
      });
    } catch (error) {
      pushToast({ title: '收起闪念失败', body: readErrorMessage(error), tone: 'err' });
    }
  };

  const studioPlugins = plugins
    .filter((plugin) => plugin.id === 'dev-studio' || plugin.id === 'video-studio')
    .slice(0, 2);

  return (
    <div className={`loop-today ${showDanmaku ? 'has-danmaku' : ''}`}>
      {showDanmaku ? (
        <FlashDanmaku
          ideas={ideas}
          onOpen={() => navigateHub('explore')}
          onDismiss={dismissIdea}
        />
      ) : null}

      {failedReads ? (
        <div className="loop-today-alert" role="status">
          <span>部分本地数据读取失败，页面已保留可用内容。</span>
          <button
            type="button"
            className="loop-btn loop-btn--quiet loop-btn--sm"
            onClick={() => {
              if (tasksQuery.isError) void tasksQuery.refetch();
              if (timeQuery.isError) void timeQuery.refetch();
              if (calendarQuery.isError) void calendarQuery.refetch();
            }}
          >
            重试
          </button>
        </div>
      ) : null}

      <section className="loop-home-hero" aria-labelledby="today-hero-title">
        <div className="loop-home-hero__left">
          <p className="loop-eyebrow loop-today-eyebrow">
            <span className="loop-pulse-dot" aria-hidden="true" />
            {tasksQuery.isPending
              ? '正在整理今天的上下文'
              : `本地上下文已就绪 · ${formatClock(new Date())}`}
          </p>
          <h1 id="today-hero-title" className="loop-display">
            {greetingFor()}。
            <br />
            今天还剩{' '}
            <em className="loop-hl">
              {tasksQuery.isPending ? '…' : tasksQuery.isError ? '—' : openToday.length}
            </em>{' '}
            件关键的事。
          </h1>
          <p className="loop-lede">{lede}</p>

          <form className="loop-composer" onSubmit={submitComposer}>
            <div className="loop-composer__box">
              <Sparkles size={22} aria-hidden="true" className="loop-composer__spark" />
              <input
                value={composer}
                onChange={(event) => setComposer(event.target.value)}
                placeholder="记下一个闪念，回车保存…"
                aria-label="记下一个闪念"
                autoComplete="off"
                maxLength={2000}
              />
              <button
                type="submit"
                className="loop-composer__send"
                aria-label="记下这个闪念"
                data-tip="记下这个闪念（会进入 01 探索与设计）"
                disabled={!composer.trim() || submitting}
              >
                <ArrowUp size={20} aria-hidden="true" />
              </button>
            </div>
          </form>

          <div className="loop-composer-chips">
            <button
              type="button"
              className="loop-chip"
              style={{ '--hue': 'var(--c-explore)' } as CSSProperties}
              onClick={() => navigateHub('explore')}
            >
              <i aria-hidden="true" />
              澄清一个想法
            </button>
            <button
              type="button"
              className="loop-chip"
              style={{ '--hue': 'var(--c-execute)' } as CSSProperties}
              onClick={() => setQuickCaptureOpen(true)}
            >
              <i aria-hidden="true" />
              记闪念 / 临时任务
            </button>
            <button
              type="button"
              className="loop-chip"
              style={{ '--hue': 'var(--c-schedule)' } as CSSProperties}
              onClick={() => navigateHub('schedule')}
            >
              <i aria-hidden="true" />
              排一下明天
            </button>
            <button
              type="button"
              className="loop-chip"
              style={{ '--hue': 'var(--c-review)' } as CSSProperties}
              onClick={() => navigateHub('review')}
            >
              <i aria-hidden="true" />
              复盘本周
            </button>
            <button
              type="button"
              className="loop-chip"
              style={{ '--hue': 'var(--c-memory)' } as CSSProperties}
              onClick={() => navigateHub('memory')}
            >
              <i aria-hidden="true" />
              你记住了我什么？
            </button>
          </div>
        </div>

        <div className="loop-home-hero__right">
          <Orbit
            tasks={tasks}
            goals={goals.length}
            memories={memories}
            onNavigate={navigateHub}
          />
        </div>
      </section>

      <ChiefOfStaffCard />

      <AiDeck
        proposals={proposals}
        pending={proposalQuery.isPending}
        onPreview={setPreviewProposal}
      />

      {timerTaskId && timerStartedAt ? (
        <div className="focus-timer-bar" role="status" aria-live="polite">
          <span className="ft-live">
            <span className="pulse-dot" aria-hidden="true" />
            正在专注计时
          </span>
          <span className="ft-title">{timerTask?.title ?? '专注任务'}</span>
          <span className="ft-clock">{formatTimerClock(timerElapsedSecs)}</span>
          <div className="ft-acts">
            <button
              type="button"
              className="btn btn-primary sm"
              disabled={timerBusy}
              onClick={() => void stopTimer(true)}
            >
              <span className="btn-label">{timerBusy ? '记录中…' : '暂停并记录时长'}</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost sm"
              disabled={timerBusy}
              onClick={() => void stopTimer(false)}
            >
              <span className="btn-label">取消计时</span>
            </button>
          </div>
        </div>
      ) : null}

      <div className="loop-home-today-grid">
        <section className="loop-block loop-today-tasks" aria-labelledby="today-tasks-title">
          <header className="loop-block__head loop-today-tasks__head">
            <div className="loop-today-tasks__title">
              <h3 id="today-tasks-title">今日全部待办</h3>
              <span className="loop-today-summary">
                共 {todayTasks.length} 项 · 已完成 {doneCount} · 已计时 {formatDuration(todaySeconds)}
              </span>
            </div>
            <div className="loop-today-tasks__actions">
              <SegmentedControl
                ariaLabel="今日待办筛选"
                value={taskFilter}
                onChange={setTaskFilter}
                options={
                  [
                    ['all', '全部今日'],
                    ['todo', '未完成'],
                    ['doing', '进行中'],
                  ] as Array<[typeof taskFilter, string]>
                }
              />
              <button
                type="button"
                className="loop-more-link"
                onClick={() => navigateHub('execute')}
              >
                完整筛选
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            </div>
          </header>

          <form className="loop-today-quickadd" onSubmit={(event) => void submitQuickTask(event)}>
            <input
              type="text"
              value={quickTaskTitle}
              onChange={(event) => setQuickTaskTitle(event.target.value)}
              placeholder="直接添加一件今日待办，回车落盘…"
              aria-label="直接添加一件今日待办"
              maxLength={160}
              disabled={quickTaskBusy}
            />
            <button
              type="submit"
              className="loop-btn loop-btn--primary loop-btn--sm"
              disabled={!quickTaskTitle.trim() || quickTaskBusy}
            >
              {quickTaskBusy ? '添加中…' : '添加'}
            </button>
          </form>

          {tasksQuery.isError ? (
            <div className="loop-today-empty">
              <p>待办读取失败：{tasksError}</p>
              <button
                type="button"
                className="loop-btn loop-btn--ghost loop-btn--sm"
                onClick={() => void tasksQuery.refetch()}
              >
                重试
              </button>
            </div>
          ) : tasksQuery.isPending ? (
            <div className="loop-today-empty">
              <p>正在读取今日待办…</p>
            </div>
          ) : visibleTasks.length === 0 ? (
            <div className="loop-today-empty">
              <p>
                {taskFilter === 'all'
                  ? '今天还没有排定或完成的待办。'
                  : taskFilter === 'todo'
                    ? '没有未完成的今日待办。'
                    : '今天没有正在进行的任务。'}
              </p>
              <small>今日待办只来自真实任务；可以在 04 执行跟踪 中查看全部。</small>
            </div>
          ) : (
            <div className="loop-today-list">
              {visibleTasks.map((task, index) => (
                <article
                  key={task.id}
                  className={`loop-today-item ${task.status === 'done' ? 'is-done' : ''}`}
                  style={{ '--hue': taskHue(task.categoryDir) } as CSSProperties}
                >
                  {isOpenTask(task) ? (
                    <button
                      type="button"
                      className={`loop-today-check is-clickable ${
                        (task.closureType ?? 'check') !== 'check' ? 'is-proof' : ''
                      }`}
                      disabled={completingTaskId === task.id}
                      aria-label={
                        (task.closureType ?? 'check') === 'check'
                          ? `一键完成：${task.title}`
                          : `提交闭环证明：${task.title}`
                      }
                      data-tip={
                        (task.closureType ?? 'check') === 'check'
                          ? '点击一键完成'
                          : '点击填写闭环证明'
                      }
                      onClick={() => {
                        if ((task.closureType ?? 'check') === 'check') {
                          void completeCheckTask(task);
                        } else {
                          setProofTask(task);
                        }
                      }}
                    >
                      {completingTaskId === task.id ? <Check size={12} /> : null}
                    </button>
                  ) : (
                    <span
                      className={`loop-today-check ${task.status === 'done' ? 'is-done' : ''}`}
                      aria-hidden="true"
                    >
                      {task.status === 'done' ? <Check size={12} /> : null}
                    </span>
                  )}
                  <div className="loop-today-main">
                    <div className="loop-today-top">
                      {isOpenTask(task) ? (
                        <span className="loop-ai-rank">建议 #{index + 1}</span>
                      ) : null}
                      <strong className="loop-today-title">{task.title}</strong>
                      {task.dueAt && new Date(task.dueAt).getTime() < Date.now() && isOpenTask(task) ? (
                        <span className="loop-pill loop-pill--err">逾期</span>
                      ) : null}
                      <span
                        className={`loop-pill ${
                          STATUS_TONES[task.status] ?? 'loop-pill--info'
                        }`}
                      >
                        {STATUS_LABELS[task.status] ?? task.status}
                      </span>
                    </div>
                    <div className="loop-today-sub">
                      <span className="loop-tag loop-tag--hue">
                        {categoryLabel(task.categoryDir)}
                      </span>
                      {task.tagsJson.slice(0, 2).map((tag) => (
                        <span key={tag} className="loop-tag">
                          {tag}
                        </span>
                      ))}
                      <span>
                        <Clock size={12} aria-hidden="true" />
                        {dueMeta(task)}
                      </span>
                      <span>
                        {minutesDuration(task.estimatedMinutes)}
                        {task.actualMinutes ? ` · 已用 ${minutesDuration(task.actualMinutes)}` : ''}
                      </span>
                      <span className="loop-today-priority">P{task.priority}</span>
                    </div>
                    <TaskJumpCapsules
                      task={task}
                      compact
                      targets={resolveTaskJumpTargets(task, goals, sessions, allAllocations, validPluginIds)}
                      onHandoff={(selected) => setHandoffTask(selected)}
                    />
                  </div>
                  {timerTaskId === task.id ? <span className="pill warn">专注中</span> : null}
                  {isOpenTask(task) ? (
                    <button
                      type="button"
                      className="timer-btn"
                      disabled={timerBusy || (Boolean(timerTaskId) && timerTaskId !== task.id)}
                      onClick={() => {
                        if (timerTaskId === task.id) void stopTimer(true);
                        else void startTimer(task);
                      }}
                      data-tip={timerTaskId ? '已有正在进行的专注计时' : '开始专注计时'}
                    >
                      {timerTaskId === task.id ? '停止并记录' : '开始专注'}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="loop-today-go"
                    onClick={() => navigateHub('execute')}
                    aria-label={`在 04 执行跟踪 中查看 ${task.title}`}
                  >
                    去执行
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>

        <div className="loop-today-side">
          <Timeline
            events={timelineEvents}
            pending={timeQuery.isPending || calendarQuery.isPending}
            failed={timeQuery.isError || calendarQuery.isError}
            onRetry={() => {
              if (timeQuery.isError) void timeQuery.refetch();
              if (calendarQuery.isError) void calendarQuery.refetch();
            }}
          />

          <section className="loop-block loop-studio-links" aria-labelledby="today-studio-title">
            <header className="loop-block__head">
              <h3 id="today-studio-title">快速进入专业工坊</h3>
            </header>
            {pluginsQuery.isError ? (
              <p className="loop-today-empty">工坊信息读取失败。</p>
            ) : studioPlugins.length === 0 ? (
              <p className="loop-today-empty">尚未发现可进入的工坊。</p>
            ) : (
              <div className="loop-studio-row">
                {studioPlugins.map((plugin) => {
                  const Icon = PLUGIN_ICONS[plugin.id] ?? Plug;
                  const related = tasks.filter((task) => task.ownerPluginId === plugin.id);
                  const done = related.filter((task) => task.status === 'done').length;
                  const percent = related.length > 0 ? Math.round((done / related.length) * 100) : null;
                  return (
                    <button
                      key={plugin.id}
                      type="button"
                      className="loop-studio-jump"
                      style={{ '--hue': PLUGIN_HUES[plugin.id] ?? 'var(--c-research)' } as CSSProperties}
                      onClick={() => navigateSpace(plugin.id)}
                    >
                      <Icon size={14} aria-hidden="true" />
                      {plugin.name}
                      {percent !== null ? <b>{percent}%</b> : null}
                      <ArrowUpRight size={13} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      <footer className="loop-today-foot">
        <span>
          本地事实：{completedTasksCount} 条已完成任务 · {doingCount} 条进行中 ·{' '}
          {proposals.length} 条待决策提案
        </span>
        <button
          type="button"
          className="loop-more-link"
          onClick={() => setCopilotOpen(true)}
        >
          打开审批与状态
          <ArrowUpRight size={13} aria-hidden="true" />
        </button>
      </footer>

      <ProposalPreviewDialog
        proposal={previewProposal}
        onClose={() => setPreviewProposal(null)}
      />

      <ExternalAgentHandoffDialog
        task={handoffTask}
        onClose={() => setHandoffTask(null)}
      />

      <ClosureProofDialog
        open={Boolean(proofTask)}
        onClose={() => setProofTask(null)}
        defaultType={proofTask?.closureType ?? 'check'}
        onSubmit={submitProof}
      />
    </div>
  );
}
