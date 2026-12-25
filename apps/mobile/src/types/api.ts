export interface TaskItem {
  id: string;
  displayCode: string;
  categoryDir: string;
  vaultPath: string;
  title: string;
  goalNote?: string | null;
  progress?: string | null;
  status: string;
  closureStatus: string;
  closureSummary?: string | null;
  promotedToTaskId?: string | null;
  dueAt?: string | null;
  plannedStartAt?: string | null;
  priority?: number;
  estimatedMinutes?: number | null;
  ownerPluginId?: string | null;
  version: number;
  updatedAt: string;
}

export interface ApprovalOption {
  id: string;
  title: string;
  desc: string;
}

export interface ApprovalItem {
  id: string;
  capability: string;
  riskLevel: 'R0' | 'R1' | 'R2' | 'R3';
  targetType: string;
  targetId: string;
  title: string;
  status: 'pending' | 'approved' | 'rejected' | 'executed' | 'failed';
  cardSchemaJson: {
    summary?: string;
    options?: ApprovalOption[];
  };
  userDecisionJson?: Record<string, unknown> | null;
  createdAt: string;
}

export type ProposalStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'executed'
  | 'stale'
  | 'expired';

export interface ProposalItem {
  id: string;
  ownerId: string;
  sourceRunId: string | null;
  workflowRunId: string | null;
  operation: string;
  targetType: string;
  targetId: string | null;
  payloadJson: Record<string, unknown>;
  payloadHash: string;
  baseVersion: number | null;
  rationale: string;
  evidenceRefsJson: string[];
  riskLevel: 'R0' | 'R1' | 'R2' | 'R3';
  status: ProposalStatus;
  idempotencyKey: string;
  decisionNote: string | null;
  decidedAt: string | null;
  userDecisionJson: Record<string, unknown> | null;
  executedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type SentinelAlertRule =
  | 'DEADLINE_AT_RISK'
  | 'CHRONIC_RESCHEDULE'
  | 'DEPENDENCY_BLOCKED'
  | 'APPROVAL_STALE'
  | 'SCHEDULE_CONFLICT'
  | 'DUE_SOON_UNSCHEDULED';

export interface SentinelAlertItem {
  id: string;
  rule: SentinelAlertRule;
  severity: 'info' | 'warning' | 'critical';
  targetType: 'task' | 'approval';
  targetId: string;
  displayCode?: string;
  title: string;
  summary: string;
  suggestedAction: string;
  dedupeKey: string;
  detectedAt: string;
}

export interface JobItem {
  id: string;
  taskId?: string | null;
  jobType: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'canceled';
  progress: number;
  onCompleteEvent?: string | null;
}

export interface MemoryItem {
  id: string;
  scope: string;
  type: string;
  content: string;
  confirmationStatus: 'inferred' | 'user_confirmed' | 'rejected';
  confidence: number;
}

export interface SduiBlock {
  type: 'MetricRow' | 'TaskList' | 'RecordList' | 'SourceList' | 'MarkdownView';
  title?: string;
  content?: string;
  items?: Array<Record<string, any>>;
}

export interface SduiHubCard {
  schemaVersion: string;
  pluginId: string;
  title: string;
  categoryDir?: string;
  blocks: SduiBlock[];
  quickActions?: Array<{ id: string; label: string; route: string }>;
}

export interface SpokeTaskItem {
  task: TaskItem;
  currentStageId?: string | null;
  stages?: Array<{ id: string; title: string; status: string }>;
}

export interface SpokeWorkspacePayload {
  plugin: {
    id: string;
    name: string;
    categoryDir?: string;
  };
  tasks: SpokeTaskItem[];
}

export interface KnowledgeSearchHit {
  chunkId: string;
  sourceId: string;
  sourceTitle: string;
  sourceType: string;
  snippet: string;
  score?: number;
}

export interface ChatBubble {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt?: string;
}

export interface SessionDetail {
  id: string;
  messages: ChatBubble[];
}

export interface MobileHomePayload {
  serverTime: string;
  counts: {
    pendingApprovals: number;
    todayFocus: number;
    inboxIdeas: number;
    runningJobs: number;
    pendingMemories: number;
  };
  pendingApprovals: ApprovalItem[];
  pendingProposals?: ProposalItem[];
  sentinelAlerts?: SentinelAlertItem[];
  todayFocus: TaskItem[];
  inboxIdeas: TaskItem[];
  runningJobs: JobItem[];
  pendingMemories: MemoryItem[];
  pluginCards: SduiHubCard[];
}
