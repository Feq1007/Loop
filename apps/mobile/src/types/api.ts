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
  todayFocus: TaskItem[];
  inboxIdeas: TaskItem[];
  runningJobs: JobItem[];
  pendingMemories: MemoryItem[];
  pluginCards: SduiHubCard[];
}
