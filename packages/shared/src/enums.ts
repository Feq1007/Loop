/**
 * 全仓库唯一状态词表。Phase 1 开始逐步替换散落在 server/web/worker 中的字符串联合。
 * 词表选择：Task 使用 done；Run 使用 succeeded；二者不再混用 completed/succeeded。
 */
export const TASK_STATUSES = ['inbox', 'todo', 'doing', 'done', 'canceled'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const CLOSURE_STATUSES = ['pending_evidence', 'verified'] as const;
export type ClosureStatus = (typeof CLOSURE_STATUSES)[number];

export const CLOSURE_TYPES = ['check', 'file', 'link', 'note'] as const;
export type ClosureType = (typeof CLOSURE_TYPES)[number];

export const TIME_ENTRY_SOURCES = ['timer', 'manual', 'import'] as const;
export type TimeEntrySource = (typeof TIME_ENTRY_SOURCES)[number];

export function isClosureType(value: unknown): value is ClosureType {
  return typeof value === 'string' && (CLOSURE_TYPES as readonly string[]).includes(value);
}

export const RUN_STATUSES = [
  'queued',
  'preparing',
  'running',
  'waiting_for_user',
  'waiting_for_child',
  'waiting_for_approval',
  'recovering',
  'succeeded',
  'failed',
  'cancelled',
  'timed_out',
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

export const PROPOSAL_STATUSES = [
  'draft',
  'validated',
  'pending_approval',
  'approved',
  'rejected',
  'executed',
  'expired',
  'stale',
] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

export const PROPOSAL_OPERATIONS = [
  'goal.create',
  'task.create',
  'task.create_batch',
  'task.update_fields',
  'idea.crystallize',
  'task.promote',
  'memory.confirm',
  'mcp_tool_call',
  'approval.request',
] as const;
export type ProposalOperation = (typeof PROPOSAL_OPERATIONS)[number];

export const PROPOSAL_RISK_LEVELS = ['R0', 'R1', 'R2', 'R3'] as const;
export type ProposalRiskLevel = (typeof PROPOSAL_RISK_LEVELS)[number];

export const TERMINAL_TASK_STATUSES: ReadonlySet<TaskStatus> = new Set(['done', 'canceled']);
export const TERMINAL_RUN_STATUSES: ReadonlySet<RunStatus> = new Set([
  'succeeded',
  'failed',
  'cancelled',
  'timed_out',
]);

/**
 * 兼容旧数据/旧模块的别名表（Phase 1 清理完成后删除）。
 * 新代码必须使用规范值：run -> succeeded，task -> done。
 */
export const LEGACY_RUN_STATUS_ALIASES: Record<string, RunStatus> = {
  completed: 'succeeded',
  canceled: 'cancelled',
};

export function normalizeRunStatus(value: string): RunStatus | null {
  if ((RUN_STATUSES as readonly string[]).includes(value)) return value as RunStatus;
  return LEGACY_RUN_STATUS_ALIASES[value] ?? null;
}

export function isRunStatus(value: string): value is RunStatus {
  return normalizeRunStatus(value) !== null;
}
