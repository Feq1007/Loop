import { ArrowUpRight, Bot, CalendarDays, Compass, Plug, Target } from 'lucide-react';
import type { api } from '../api/client';
import { useUiStore } from '../stores/ui-store';

type Task = Awaited<ReturnType<typeof api.listTasks>>[number];
type GoalSummary = Awaited<ReturnType<typeof api.listGoals>>[number];
type SessionSummary = Awaited<ReturnType<typeof api.listSessionHistory>>[number];
type AllocationSummary = Awaited<ReturnType<typeof api.getCalendarWindow>>[number];

export interface TaskJumpTargets {
  goalId: string | null;
  goalTitle: string | null;
  sessionId: string | null;
  scheduleDate: string | null;
  pluginId: string | null;
}

export function resolveTaskJumpTargets(
  task: Pick<Task, 'id' | 'ownerPluginId' | 'plannedStartAt' | 'sourceTaskId'>,
  goals: Array<Pick<GoalSummary, 'id' | 'title' | 'linkedTaskIds'>>,
  sessions: Array<Pick<SessionSummary, 'id' | 'taskId'>>,
  allocations: Array<Pick<AllocationSummary, 'taskId' | 'startAt'>>,
  validPluginIds: Set<string>
): TaskJumpTargets {
  const matchedGoal = goals.find((goal) => goal.linkedTaskIds.includes(task.id)) ?? null;
  const matchedSession =
    sessions.find(
      (session) =>
        session.taskId === task.id ||
        (Boolean(task.sourceTaskId) && session.taskId === task.sourceTaskId)
    ) ?? null;
  const matchedAllocations = allocations
    .filter((allocation) => allocation.taskId === task.id)
    .sort((a, b) => a.startAt.localeCompare(b.startAt));
  const scheduleDate = matchedAllocations[0]?.startAt ?? task.plannedStartAt ?? null;
  const pluginId =
    task.ownerPluginId && validPluginIds.has(task.ownerPluginId) ? task.ownerPluginId : null;

  return {
    goalId: matchedGoal?.id ?? null,
    goalTitle: matchedGoal?.title ?? null,
    sessionId: matchedSession?.id ?? null,
    scheduleDate,
    pluginId,
  };
}

interface TaskJumpCapsulesProps {
  task: Task;
  targets: TaskJumpTargets;
  compact?: boolean;
  onHandoff: (task: Task) => void;
}

export function TaskJumpCapsules({
  task,
  targets,
  compact = false,
  onHandoff,
}: TaskJumpCapsulesProps) {
  const navigateHub = useUiStore((state) => state.navigateHub);
  const navigateSpace = useUiStore((state) => state.navigateSpace);
  const setActiveGoalId = useUiStore((state) => state.setActiveGoalId);
  const setActiveSessionId = useUiStore((state) => state.setActiveSessionId);
  const setActiveScheduleDate = useUiStore((state) => state.setActiveScheduleDate);

  return (
    <div
      className={`task-jump-row ${compact ? 'is-compact' : ''}`}
      role="group"
      aria-label={`${task.title} 快捷跳转`}
    >
      {targets.goalId ? (
        <button
          type="button"
          className="task-jump-capsule"
          title={targets.goalTitle ?? '前往关联目标'}
          onClick={() => {
            setActiveGoalId(targets.goalId);
            navigateHub('goals');
          }}
        >
          <Target size={11} aria-hidden="true" />
          目标
          <ArrowUpRight size={11} aria-hidden="true" />
        </button>
      ) : null}

      {targets.sessionId ? (
        <button
          type="button"
          className="task-jump-capsule"
          onClick={() => {
            setActiveSessionId(targets.sessionId);
            navigateHub('explore');
          }}
        >
          <Compass size={11} aria-hidden="true" />
          原会话
          <ArrowUpRight size={11} aria-hidden="true" />
        </button>
      ) : null}

      {targets.scheduleDate ? (
        <button
          type="button"
          className="task-jump-capsule"
          onClick={() => {
            setActiveScheduleDate(targets.scheduleDate);
            navigateHub('schedule');
          }}
        >
          <CalendarDays size={11} aria-hidden="true" />
          日程
          <ArrowUpRight size={11} aria-hidden="true" />
        </button>
      ) : null}

      {targets.pluginId ? (
        <button
          type="button"
          className="task-jump-capsule"
          onClick={() => navigateSpace(targets.pluginId as string)}
        >
          <Plug size={11} aria-hidden="true" />
          工坊
          <ArrowUpRight size={11} aria-hidden="true" />
        </button>
      ) : null}

      <button
        type="button"
        className="task-jump-capsule is-agent"
        onClick={() => onHandoff(task)}
      >
        <Bot size={11} aria-hidden="true" />
        {compact ? '外部 Agent' : '交给外部 Agent'}
        <ArrowUpRight size={11} aria-hidden="true" />
      </button>
    </div>
  );
}
