export interface CategoryMeta {
  prefix: string;
  label: string;
  defaultClosure: string[];
}

export interface HealthResponse {
  ok: boolean;
  service: string;
  version: string;
  webUiMode?: 'react-spa' | 'legacy-console';
  authRequired: boolean;
  vaultRoot: string;
  vaultProjectionMode: 'v3_only' | 'all' | 'disabled';
  dbPath: string;
  workerOnline: boolean;
  categories: Record<string, CategoryMeta>;
  pluginsCount: number;
}

export interface TaskTodo {
  id: string;
  text: string;
  done: boolean;
}

export interface TaskReference {
  title?: string;
  url: string;
  note?: string;
}

export interface TaskItem {
  id: string;
  displayCode: string;
  categoryDir: string;
  parentDir?: string | null;
  vaultPath: string;
  title: string;
  goalNote?: string | null;
  progress?: string | null;
  tagsJson: string[];
  todosJson: TaskTodo[];
  conclusionsJson: string[];
  referencesJson: TaskReference[];
  taskType: 'one_off' | 'recurring' | string;
  recurrenceRule?: string | null;
  plannedStartAt?: string | null;
  recommendedCategoryDir?: string | null;
  status: 'inbox' | 'todo' | 'doing' | 'done' | 'canceled' | string;
  closureStatus: string;
  closureSummary?: string | null;
  priority: number;
  energyCost: number;
  sourceTaskId?: string | null;
  promotedToTaskId?: string | null;
  estimatedMinutes?: number | null;
  actualMinutes?: number | null;
  dueAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  rescheduleCount: number;
  version: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AcceptanceEvidenceItem {
  id: string;
  criteriaId: string;
  evidenceType: string;
  evidenceRef?: string | null;
  summary?: string | null;
  source: string;
  verificationStatus: string;
  createdAt: string;
}

export interface AcceptanceCriteriaItem {
  id: string;
  taskId: string;
  criteriaVersion: number;
  kind: string;
  title: string;
  required: boolean;
  evidence: AcceptanceEvidenceItem[];
}

export interface ArtifactItem {
  id: string;
  taskId: string;
  artifactType: string;
  title: string;
  vaultPath: string;
  mimeType?: string | null;
  metaJson?: Record<string, unknown> | null;
  archivedAssetId?: string | null;
  createdBy: string;
  createdAt: string;
}

export interface JobItem {
  id: string;
  taskId?: string | null;
  sessionId?: string | null;
  jobType: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'canceled';
  progress: number;
  paramsJson?: Record<string, unknown>;
  resultJson?: Record<string, unknown> | null;
  errorMessage?: string | null;
  onCompleteEvent?: string | null;
  onFailedEvent?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ParseJobSummary {
  id: string;
  status: string;
  progress: number;
  jobType: string;
  sessionId?: string | null;
  taskId?: string | null;
  sourceType?: string | null;
  sourceLabel?: string | null;
  workspaceKind?: string | null;
  workspacePath?: string | null;
  resultDocumentPath?: string | null;
  errorMessage?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface TaskDetailPayload {
  task: TaskItem;
  criteria: AcceptanceCriteriaItem[];
  artifacts: ArtifactItem[];
  studioState?: Record<string, any> | null;
  devSandboxState?: Record<string, any> | null;
  jobs: JobItem[];
}

export interface ApprovalOption {
  id: string;
  title: string;
  desc?: string;
}

export interface ApprovalItem {
  id: string;
  sessionId?: string | null;
  workerThreadId?: string | null;
  capability: string;
  riskLevel: 'R0' | 'R1' | 'R2' | 'R3';
  targetType: string;
  targetId: string;
  expectedVersion?: number | null;
  title: string;
  cardSchemaJson: {
    summary?: string;
    options?: ApprovalOption[];
    diffStat?: string;
    branchName?: string;
    baseBranch?: string;
    [key: string]: unknown;
  };
  paramsSnapshotJson: Record<string, unknown>;
  userDecisionJson?: Record<string, unknown> | null;
  status: 'pending' | 'approved' | 'rejected' | 'executed' | 'failed';
  createdAt: string;
  decidedAt?: string | null;
}

export interface MemoryItem {
  id: string;
  scope: string;
  type: 'episodic' | 'semantic' | 'procedural' | string;
  content: string;
  sourceType: string;
  sourceId?: string | null;
  confidence: number;
  confirmationStatus: 'inferred' | 'user_confirmed' | 'rejected';
  supersedesMemoryId?: string | null;
  validUntil?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SentinelAlert {
  id: string;
  rule: 'DEADLINE_AT_RISK' | 'CHRONIC_RESCHEDULE' | 'DEPENDENCY_BLOCKED' | 'APPROVAL_STALE';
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

export interface PluginManifestV3 {
  id: string;
  name: string;
  version: string;
  apiVersion: string;
  categoryDir?: string;
  description?: string;
  permissions: string[];
  ui?: {
    web?: {
      hub?: string | null;
      taskWorkspace?: string | null;
      personalTab?: string | null;
    };
    mobile?: {
      schemaVersion: string;
      hubCardEndpoint?: string;
    };
  };
  ai?: {
    agents?: string[];
    skills?: string[];
  };
}

export interface SduiBlock {
  type:
    | 'MetricRow'
    | 'TaskList'
    | 'RecordList'
    | 'SourceList'
    | 'Checklist'
    | 'Timeline'
    | 'AudioPlayer'
    | 'QuickActionForm'
    | 'ApprovalCard'
    | 'MarkdownView';
  title?: string;
  content?: string;
  url?: string;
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

export interface GoalItem {
  id: string;
  title: string;
  description?: string | null;
  status: string;
  priority: number;
  startDate?: string | null;
  targetDate?: string | null;
  linkedTaskCount: number;
  progressPct: number;
  updatedAt: string;
}

export interface GoalDetailPayload {
  goal: GoalItem;
  stages: Array<{
    id: string;
    title: string;
    outcome: string;
    sortOrder: number;
    targetDate?: string | null;
    milestones: Array<{
      id: string;
      title: string;
      status: string;
      targetDate?: string | null;
    }>;
  }>;
  tasks: Array<TaskItem & { weight: number; stageId?: string | null }>;
}

export interface TaskDependencyItem {
  id: string;
  taskId: string;
  dependsOnTaskId: string;
  depType: string;
  createdAt: string;
}

export interface ProposedSlot {
  taskId: string;
  displayCode: string;
  title: string;
  categoryDir: string;
  startAt: string;
  endAt: string;
  durationMinutes: number;
  energyCost: number;
  reasonCodes: string[];
}

export interface ScheduleProposalResult {
  planId: string;
  planVersionId: string;
  versionNo: number;
  windowStart: string;
  windowEnd: string;
  dailyEnergyBudget: number;
  dailyFocusMinutes: number;
  allocations: ProposedSlot[];
  conflicts: Array<{ taskId: string; displayCode: string; code: string; message: string }>;
  unscheduledTasks: Array<{ taskId: string; displayCode: string; title: string; reason: string }>;
}

export interface CalendarAllocationItem {
  id: string;
  planVersionId?: string | null;
  taskId: string;
  startAt: string;
  endAt: string;
  energyCost: number;
  locked: boolean;
  reasonCodesJson?: string[] | null;
}

export interface PlanVersionItem {
  id: string;
  planId: string;
  versionNo: number;
  status: string;
  proposalJson: Record<string, any>;
  confirmedAt?: string | null;
  createdBy: string;
  createdAt: string;
}

export interface ActionReviewMetrics {
  window: { startDate: string; endDate: string };
  generatedAt: string;
  summary: {
    totalTasks: number;
    completedCount: number;
    doingCount: number;
    todoCount: number;
    inboxCount: number;
    completionRatePct: number;
    verifiedEvidenceCount: number;
    knowledgeSourcesIndexed: number;
    confirmedMemoriesCount: number;
    inferredMemoriesCount: number;
  };
  timeVariance: {
    tasksWithEstimateCount: number;
    totalEstimatedMinutes: number;
    totalActualMinutes: number;
    varianceMinutes: number;
  };
  byCategory: Array<{
    categoryDir: string;
    label: string;
    total: number;
    completed: number;
    doing: number;
    completionRatePct: number;
  }>;
  rescheduleHotspots: Array<{
    id: string;
    displayCode: string;
    title: string;
    categoryDir: string;
    rescheduleCount: number;
    status: string;
  }>;
  recentClosureHighlights: Array<{
    id: string;
    displayCode: string;
    title: string;
    categoryDir: string;
    closureSummary: string;
    completedAt: string | null;
  }>;
  goalProgress: Array<{
    id: string;
    title: string;
    status: string;
    progressPct: number;
    linkedTaskCount: number;
  }>;
}

export interface AiSessionItem {
  id: string;
  taskId?: string | null;
  channel: string;
  agentProfile?: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface SessionHistoryItem extends AiSessionItem {
  messageCount: number;
  firstUserMessage?: string | null;
  lastMessagePreview?: string | null;
  lastMessageRole?: string | null;
  linkedTask?: {
    id: string;
    displayCode: string;
    title: string;
    categoryDir: string;
    status: string;
  } | null;
  parseJobCount: number;
  parseJobsCompleted: number;
  parseJobsRunning: number;
  parseJobsFailed: number;
}

export interface AiMessageItem {
  id: string;
  sessionId: string;
  role: 'user' | 'assistant' | 'tool' | 'system';
  content: string;
  metaJson?: Record<string, unknown>;
  createdAt: string;
}

export interface AssetItem {
  id: string;
  assetCategory: string;
  title: string;
  vaultPath: string;
  thumbPath?: string | null;
  mimeType?: string | null;
  tagsJson: string[];
  sourceTaskId?: string | null;
  metaJson?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeOverview {
  totalSources: number;
  totalChunks: number;
  recentSources: Array<{
    id: string;
    sourceType: string;
    title: string;
    author?: string | null;
    url?: string | null;
    vaultPath?: string | null;
    createdAt: string;
  }>;
}

export interface KnowledgeSearchHit {
  chunkId: string;
  sourceId: string;
  sourceTitle: string;
  sourceType: string;
  author?: string | null;
  locator?: string | null;
  snippet: string;
}

export interface PluginRecordItem {
  id: string;
  pluginId: string;
  taskId?: string | null;
  recordType: string;
  dataJson: Record<string, any>;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface FastLaneClassifyResult {
  suggestedTitle: string;
  categoryDir: string;
  priority: number;
  estimatedMinutes: number;
  energyCost: number;
  tags: string[];
  dueHint: string | null;
  shouldEscalateDeep: boolean;
  rationale: string;
}

export interface FastLaneBillTagResult {
  category: string;
  direction: 'expense' | 'income';
  amount: number | null;
  merchant: string | null;
  confidence: number;
  note: string;
}

// ==========================================
// Unified AI Runtime Infrastructure Types
// ==========================================

export interface RuntimeSkillDef {
  id: string;
  name: string;
  description: string;
  tags: string[];
  requiredTools: string[];
  content: string;
  source: 'runtime' | 'plugin';
  pluginId?: string;
  filePath: string;
  editable: boolean;
}

export interface RuntimeAgentDef {
  id: string;
  name: string;
  description: string;
  modelSlot: string;
  systemPrompt: string;
  skills: string[];
  tools: string[];
  memoryScopes: string[];
  canDelegateTo: string[];
  interruptBefore: string[];
  budget: {
    maxSteps: number;
    maxRuntimeSeconds: number;
    maxToolCalls: number;
  };
  source: 'runtime' | 'plugin';
  pluginId?: string;
  filePath: string;
  editable: boolean;
}

export interface RuntimeTeamMember {
  agentId: string;
  role: string;
  handoffRule: string;
}

export interface RuntimeTeamDef {
  id: string;
  name: string;
  description: string;
  mode: 'supervisor' | 'parallel_fanout' | 'pipeline';
  leadAgent: string;
  sharedMemoryScope: string;
  members: RuntimeTeamMember[];
  budget: {
    maxSteps: number;
    maxRuntimeSeconds: number;
  };
  filePath: string;
  editable: boolean;
}

export interface RuntimeToolDescriptor {
  id: string;
  name: string;
  description: string;
  source: 'mcp' | 'builtin_worker' | 'custom';
  toolType: string;
  riskLevel: 'R0' | 'R1' | 'R2' | 'R3';
  enabled: boolean;
  schema: Record<string, unknown>;
  config?: Record<string, unknown>;
  editable: boolean;
}

export interface AgentRunItem {
  id: string;
  threadId: string;
  parentRunId?: string | null;
  sessionId?: string | null;
  taskId?: string | null;
  agentId: string;
  teamId?: string | null;
  mode: string;
  prompt: string;
  status: 'queued' | 'running' | 'waiting_approval' | 'paused' | 'completed' | 'failed' | 'canceled' | string;
  controlSignal: 'none' | 'pause' | 'cancel' | 'steer' | string;
  steeringNote?: string | null;
  stepCount: number;
  maxSteps: number;
  summary?: string | null;
  errorMessage?: string | null;
  metaJson?: Record<string, unknown> | null;
  startedAt: string;
  finishedAt?: string | null;
  updatedAt: string;
}

export interface AgentRunStepItem {
  id: string;
  runId: string;
  stepNo: number;
  stepType: 'thought' | 'tool_call' | 'tool_result' | 'interrupt' | 'resume' | 'subagent' | 'final' | 'error' | string;
  toolName?: string | null;
  summary: string;
  inputJson?: Record<string, unknown> | null;
  outputJson?: Record<string, unknown> | null;
  durationMs?: number | null;
  createdAt: string;
}

export interface AgentRunDetailPayload {
  run: AgentRunItem;
  steps: AgentRunStepItem[];
  childRuns: AgentRunItem[];
}

export interface RuntimeOverviewPayload {
  skills: RuntimeSkillDef[];
  agents: RuntimeAgentDef[];
  teams: RuntimeTeamDef[];
  tools: RuntimeToolDescriptor[];
  recentRuns: AgentRunItem[];
}
