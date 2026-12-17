import { useUiStore } from '../stores/ui-store';
import type {
  ActionReviewMetrics,
  AiMessageItem,
  AiSessionItem,
  SessionHistoryItem,
  ApprovalItem,
  AssetItem,
  CalendarAllocationItem,
  FastLaneBillTagResult,
  FastLaneClassifyResult,
  GoalDetailPayload,
  GoalItem,
  HealthResponse,
  JobItem,
  ParseJobSummary,
  KnowledgeOverview,
  KnowledgeSearchHit,
  MemoryItem,
  PlanVersionItem,
  PluginManifestV3,
  PluginRecordItem,
  ScheduleProposalResult,
  SduiHubCard,
  SentinelAlert,
  TaskDependencyItem,
  TaskDetailPayload,
  TaskItem,
  RuntimeOverviewPayload,
  RuntimeSkillDef,
  RuntimeAgentDef,
  RuntimeTeamDef,
  RuntimeToolDescriptor,
  AgentRunItem,
  AgentRunDetailPayload,
} from '../types/api';

function makeIdempotencyKey(prefix = 'web'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

async function request<T>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    idempotencyKey?: string;
  }
): Promise<T> {
  const method = options?.method || 'GET';
  const token = useUiStore.getState().authToken;
  const headers: Record<string, string> = {};

  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (method !== 'GET') {
    headers['Idempotency-Key'] = options?.idempotencyKey || makeIdempotencyKey();
  }

  const res = await fetch(path, {
    method,
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`HTTP ${res.status}: ${text.slice(0, 180)}`);
  }

  if (!res.ok) {
    throw new Error(json?.error || `HTTP ${res.status}`);
  }
  return (json && 'data' in json ? json.data : json) as T;
}

export function buildVaultStreamUrl(relPath: string): string {
  const token = useUiStore.getState().authToken;
  const params = new URLSearchParams({ relPath });
  if (token) params.set('token', token);
  return `/api/v1/vault/stream?${params.toString()}`;
}

export const api = {
  // System & Health
  getHealth: () => request<HealthResponse>('/api/v1/health'),

  // Fast Lane (<2s)
  classifyFastLane: (text: string) =>
    request<FastLaneClassifyResult>('/api/v1/fast-lane/classify', {
      method: 'POST',
      body: { text },
    }),
  tagBillFastLane: (text: string) =>
    request<FastLaneBillTagResult>('/api/v1/fast-lane/bill-tag', {
      method: 'POST',
      body: { text },
    }),

  // Tasks & Closure
  listTasks: (params?: { categoryDir?: string; status?: string }) => {
    const q = new URLSearchParams();
    if (params?.categoryDir) q.set('categoryDir', params.categoryDir);
    if (params?.status) q.set('status', params.status);
    const qs = q.toString();
    return request<TaskItem[]>(`/api/v1/tasks${qs ? `?${qs}` : ''}`);
  },
  getTaskDetail: (taskId: string) => request<TaskDetailPayload>(`/api/v1/tasks/${encodeURIComponent(taskId)}`),
  createIdea: (body: { title: string; goalNote?: string; tags?: string[]; referenceUrl?: string }) =>
    request<TaskItem>('/api/v1/tasks/idea', { method: 'POST', body }),
  createTask: (body: {
    categoryDir: string;
    title: string;
    goalNote?: string;
    tags?: string[];
    taskType?: 'one_off' | 'recurring';
    recurrenceRule?: string;
    plannedStartAt?: string;
    recommendedCategoryDir?: string;
    customCriteria?: string[];
    priority?: number;
    estimatedMinutes?: number;
    energyCost?: number;
    dueAt?: string;
    referenceUrl?: string;
  }) => request<TaskItem>('/api/v1/tasks', { method: 'POST', body }),
  updateTask: (taskId: string, body: Record<string, unknown>) =>
    request<TaskItem>(`/api/v1/tasks/${encodeURIComponent(taskId)}`, { method: 'PATCH', body }),
  promoteTask: (
    taskId: string,
    body: {
      targetCategoryDir: string;
      title?: string;
      taskType?: 'one_off' | 'recurring';
      recurrenceRule?: string;
      plannedStartAt?: string;
      customCriteria?: string[];
      expectedVersion?: number;
    }
  ) =>
    request<{ idea: TaskItem; promotedTask: TaskItem; alreadyPromoted: boolean }>(
      `/api/v1/tasks/${encodeURIComponent(taskId)}/promote`,
      { method: 'POST', body }
    ),
  crystallizeIdea: (body: {
    sessionId?: string;
    title: string;
    goalNote?: string;
    taskType?: 'one_off' | 'recurring';
    recurrenceRule?: string;
    plannedStartAt?: string;
    recommendedCategoryDir?: string;
    priority?: number;
    energyCost?: number;
    estimatedMinutes?: number;
    tags?: string[];
    customCriteria?: string[];
    summaryMarkdown?: string;
  }) =>
    request<{ task: TaskItem; artifact: any; summaryPath: string }>('/api/v1/ideas/crystallize', {
      method: 'POST',
      body,
    }),
  addEvidence: (
    taskId: string,
    body: { criteriaId?: string; evidenceType?: string; evidenceRef?: string; summary: string }
  ) =>
    request(`/api/v1/tasks/${encodeURIComponent(taskId)}/evidence`, {
      method: 'POST',
      body,
    }),
  saveMarkdownArtifact: (
    taskId: string,
    body: { relFileName: string; title: string; content: string; artifactType?: string }
  ) =>
    request(`/api/v1/tasks/${encodeURIComponent(taskId)}/artifacts/markdown`, {
      method: 'POST',
      body,
    }),
  completeClosure: (
    taskId: string,
    body: { closureSummary: string; autoAcceptPendingCriteria?: boolean; expectedVersion?: number }
  ) =>
    request<TaskItem>(`/api/v1/tasks/${encodeURIComponent(taskId)}/closure`, {
      method: 'POST',
      body,
    }),
  uploadAttachment: (body: {
    fileName: string;
    mimeType?: string;
    base64Data: string;
    taskId?: string;
    createIdeaTitle?: string;
    tags?: string[];
  }) => request('/api/v1/mobile/attachments', { method: 'POST', body }),
  readVaultFile: (relPath: string) =>
    request<{ relPath: string; content: string }>(
      `/api/v1/vault/file?relPath=${encodeURIComponent(relPath)}`
    ),

  // Approvals
  listApprovals: (status?: string) =>
    request<ApprovalItem[]>(`/api/v1/approvals${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  decideApproval: (
    approvalId: string,
    body: { decision: 'approved' | 'rejected'; selectedOption?: string; comment?: string }
  ) =>
    request<ApprovalItem>(`/api/v1/approvals/${encodeURIComponent(approvalId)}/decide`, {
      method: 'POST',
      body,
    }),

  // Elastic AI Sessions
  listSessions: () => request<AiSessionItem[]>('/api/v1/sessions'),
  listSessionHistory: (params?: {
    q?: string;
    status?: string;
    channel?: string;
    binding?: string;
    limit?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.q) q.set('q', params.q);
    if (params?.status) q.set('status', params.status);
    if (params?.channel) q.set('channel', params.channel);
    if (params?.binding) q.set('binding', params.binding);
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return request<SessionHistoryItem[]>(`/api/v1/sessions/history${qs ? `?${qs}` : ''}`);
  },
  createSession: (body?: { taskId?: string; agentProfile?: string }) =>
    request<AiSessionItem>('/api/v1/sessions', { method: 'POST', body: body || {} }),
  getSessionDetail: (sessionId: string) =>
    request<{
      session: AiSessionItem;
      messages: AiMessageItem[];
      parseJobs?: ParseJobSummary[];
      sessionSpacePath?: string;
    }>(
      `/api/v1/sessions/${encodeURIComponent(sessionId)}`
    ),
  sendSessionMessage: (
    sessionId: string,
    body: {
      content: string;
      forceDeep?: boolean;
      agentId?: string;
      teamId?: string;
      attachments?: Array<{
        assetId?: string;
        vaultPath?: string;
        fileName?: string;
        mimeType?: string;
        sizeBytes?: number;
      }>;
    }
  ) =>
    request<{
      mode: 'fast_lane' | 'deep_worker' | 'parse_task' | 'parse_task_status';
      runId?: string;
      steeredRunId?: string;
      sessionId: string;
      taskId: string | null;
      sessionSpacePath?: string | null;
      createdIdea?: TaskItem | null;
      parseJobs?: ParseJobSummary[];
      userMessage: AiMessageItem;
      assistantMessage: AiMessageItem | null;
    }>(`/api/v1/sessions/${encodeURIComponent(sessionId)}/messages`, { method: 'POST', body }),
  uploadSessionAttachment: (
    sessionId: string,
    body: { fileName: string; mimeType?: string; base64Data: string }
  ) =>
    request<{
      relPath: string;
      vaultPath: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
    }>(`/api/v1/sessions/${encodeURIComponent(sessionId)}/attachments`, { method: 'POST', body }),
  confirmSessionIdea: (
    sessionId: string,
    body?: { title?: string; goalNote?: string; categoryDir?: string }
  ) =>
    request<{
      task: TaskItem;
      parseJobs: ParseJobSummary[];
      movedFiles: string[];
      alreadyMaterialized: boolean;
      warnings: string[];
    }>(`/api/v1/sessions/${encodeURIComponent(sessionId)}/confirm-idea`, {
      method: 'POST',
      body: body || {},
    }),
  promoteSession: (sessionId: string, body: { targetCategoryDir: string; title?: string }) =>
    request<{ idea: TaskItem; promotedTask: TaskItem }>(
      `/api/v1/sessions/${encodeURIComponent(sessionId)}/promote`,
      { method: 'POST', body }
    ),

  // Jobs
  listJobs: (taskId?: string) =>
    request<JobItem[]>(`/api/v1/jobs${taskId ? `?taskId=${encodeURIComponent(taskId)}` : ''}`),

  // Goals, Dependencies, Deterministic Schedule
  listGoals: () => request<GoalItem[]>('/api/v1/goals'),
  getGoalDetail: (goalId: string) => request<GoalDetailPayload>(`/api/v1/goals/${encodeURIComponent(goalId)}`),
  createGoal: (body: {
    title: string;
    description?: string;
    priority?: number;
    targetDate?: string;
    stages?: Array<{ title: string; outcome: string; milestones?: Array<{ title: string }> }>;
  }) => request<GoalDetailPayload>('/api/v1/goals', { method: 'POST', body }),
  linkTaskToGoal: (goalId: string, body: { taskId: string; stageId?: string; weight?: number }) =>
    request(`/api/v1/goals/${encodeURIComponent(goalId)}/tasks`, { method: 'POST', body }),
  listDependencies: () => request<TaskDependencyItem[]>('/api/v1/dependencies'),
  addDependency: (taskId: string, body: { dependsOnTaskId: string; depType?: string }) =>
    request<TaskDependencyItem[]>(`/api/v1/tasks/${encodeURIComponent(taskId)}/dependencies`, {
      method: 'POST',
      body,
    }),
  proposeSchedule: (body: {
    goalId?: string;
    planTitle?: string;
    taskIds?: string[];
    dailyEnergyBudget?: number;
    dailyFocusMinutes?: number;
  }) => request<ScheduleProposalResult>('/api/v1/schedule/propose', { method: 'POST', body }),
  commitSchedule: (body: { planVersionId: string; lockAllocations?: boolean }) =>
    request('/api/v1/schedule/commit', { method: 'POST', body }),
  getCalendarWindow: (start?: string, end?: string) => {
    const q = new URLSearchParams();
    if (start) q.set('start', start);
    if (end) q.set('end', end);
    const qs = q.toString();
    return request<CalendarAllocationItem[]>(`/api/v1/calendar/window${qs ? `?${qs}` : ''}`);
  },
  listPlanVersions: () => request<PlanVersionItem[]>('/api/v1/plans/versions'),

  // Sentinel & Action Review & Memories
  listSentinelAlerts: () => request<SentinelAlert[]>('/api/v1/sentinel/alerts'),
  runSentinelSweep: (body?: { notifyMobile?: boolean; force?: boolean }) =>
    request<{ scannedAt: string; totalActiveAlerts: number; newlyDispatchedCount: number; alerts: SentinelAlert[] }>(
      '/api/v1/sentinel/sweep',
      { method: 'POST', body: body || { notifyMobile: false, force: true } }
    ),
  getReviewMetrics: (params?: { startDate?: string; endDate?: string }) => {
    const q = new URLSearchParams();
    if (params?.startDate) q.set('startDate', params.startDate);
    if (params?.endDate) q.set('endDate', params.endDate);
    const qs = q.toString();
    return request<ActionReviewMetrics>(`/api/v1/review/metrics${qs ? `?${qs}` : ''}`);
  },
  generateAiReview: (body?: { startDate?: string; endDate?: string }) =>
    request<{ ok: boolean; metrics: ActionReviewMetrics; narrative: string; proposedMemory: MemoryItem }>(
      '/api/v1/review/generate',
      { method: 'POST', body: body || {} }
    ),
  listMemories: (params?: { query?: string; scope?: string; confirmedOnly?: boolean }) => {
    const q = new URLSearchParams();
    if (params?.query) q.set('query', params.query);
    if (params?.scope) q.set('scope', params.scope);
    if (params?.confirmedOnly !== undefined) q.set('confirmedOnly', String(params.confirmedOnly));
    const qs = q.toString();
    return request<MemoryItem[]>(`/api/v1/memories${qs ? `?${qs}` : ''}`);
  },
  proposeMemoryCandidate: (body: {
    scope: string;
    type: 'working' | 'episodic' | 'semantic' | 'procedural';
    content: string;
    sourceType?: string;
    confidence?: number;
  }) =>
    request<{ memory: MemoryItem; deduplicated: boolean; conflictWithId: string | null }>(
      '/api/v1/memories/candidates',
      { method: 'POST', body: { sourceType: 'user_explicit', ...body } }
    ),
  correctMemory: (memoryId: string, newContent: string) =>
    request<MemoryItem>(`/api/v1/memories/${encodeURIComponent(memoryId)}/correct`, {
      method: 'POST',
      body: { newContent },
    }),
  deleteMemory: (memoryId: string) =>
    request<{ deleted: boolean; memoryId: string }>(`/api/v1/memories/${encodeURIComponent(memoryId)}`, {
      method: 'DELETE',
    }),
  confirmMemory: (memoryId: string, body: { action: 'confirm' | 'reject'; editedContent?: string }) =>
    request<MemoryItem>(`/api/v1/memories/${encodeURIComponent(memoryId)}/confirm`, {
      method: 'POST',
      body,
    }),

  // Plugins, Knowledge, Assets, Dev Sandbox, Video Studio
  listPlugins: () => request<PluginManifestV3[]>('/api/v1/plugins'),
  refreshPlugins: () => request<PluginManifestV3[]>('/api/v1/plugins/refresh', { method: 'POST', body: {} }),
  getPluginHubCard: (pluginId: string) =>
    request<SduiHubCard>(`/api/v1/plugins/${encodeURIComponent(pluginId)}/mobile/hub-card`),
  listPluginRecords: (pluginId: string, recordType?: string) =>
    request<PluginRecordItem[]>(
      `/api/v1/plugins/${encodeURIComponent(pluginId)}/records${recordType ? `?recordType=${encodeURIComponent(recordType)}` : ''}`
    ),
  addWealthRecord: (body: {
    date?: string;
    direction?: 'expense' | 'income';
    category?: string;
    amount?: number;
    merchant?: string;
    note?: string;
    rawText?: string;
  }) => request<PluginRecordItem>('/api/v1/plugins/wealth-ledger/records', { method: 'POST', body }),
  reverseWealthRecord: (recordId: string, reason?: string) =>
    request(`/api/v1/plugins/wealth-ledger/records/${encodeURIComponent(recordId)}/reverse`, {
      method: 'POST',
      body: { reason },
    }),
  importWealthBillFile: (body: {
    provider: 'alipay' | 'wechat';
    fileName: string;
    base64Data?: string;
    rawText?: string;
    taskId?: string;
  }) =>
    request<{
      batchId: string;
      provider: 'alipay' | 'wechat';
      providerLabel: string;
      fileName: string;
      vaultPath: string;
      parsedCount: number;
      totalExpense: number;
      totalIncome: number;
      artifact: any;
      evidence: any;
    }>('/api/v1/plugins/wealth-ledger/import-bills', {
      method: 'POST',
      body,
    }),

  getKnowledgeOverview: () => request<KnowledgeOverview>('/api/v1/knowledge/overview'),
  searchKnowledge: (q: string, sourceType?: string) => {
    const params = new URLSearchParams({ q });
    if (sourceType) params.set('sourceType', sourceType);
    return request<KnowledgeSearchHit[]>(`/api/v1/knowledge/search?${params.toString()}`);
  },
  indexKnowledgeSource: (body: {
    sourceType?: string;
    title: string;
    author?: string;
    url?: string;
    chunks: Array<{ locator?: string; content: string }>;
  }) => request('/api/v1/knowledge/sources', { method: 'POST', body }),

  listAssets: (params?: { category?: string; query?: string }) => {
    const q = new URLSearchParams();
    if (params?.category) q.set('category', params.category);
    if (params?.query) q.set('query', params.query);
    const qs = q.toString();
    return request<AssetItem[]>(`/api/v1/assets${qs ? `?${qs}` : ''}`);
  },
  archiveArtifactToAssets: (body: {
    artifactId: string;
    assetCategory: string;
    title?: string;
    tags?: string[];
  }) => request<AssetItem>('/api/v1/assets/archive', { method: 'POST', body }),

  triggerVideoBreakdown: (taskId: string, referenceUrl?: string) =>
    request<JobItem>(`/api/v1/video-studio/${encodeURIComponent(taskId)}/breakdown`, {
      method: 'POST',
      body: { referenceUrl },
    }),

  prepareDevSandbox: (taskId: string, baseBranch?: string) =>
    request(`/api/v1/dev-sandbox/${encodeURIComponent(taskId)}/prepare`, {
      method: 'POST',
      body: { baseBranch },
    }),
  runDevSandboxTests: (taskId: string) =>
    request(`/api/v1/dev-sandbox/${encodeURIComponent(taskId)}/run-tests`, {
      method: 'POST',
      body: {},
    }),
  triggerDevAgent: (taskId: string) =>
    request(`/api/v1/dev-sandbox/${encodeURIComponent(taskId)}/trigger-agent`, {
      method: 'POST',
      body: {},
    }),
  runLegacyMigrationScan: (body?: { vaultRoot?: string; dryRun?: boolean; only?: string }) =>
    request<Record<string, any>>('/api/v1/migration/scan', {
      method: 'POST',
      body: body || { dryRun: true },
    }),

  // Unified AI Runtime Infrastructure
  getRuntimeOverview: () => request<RuntimeOverviewPayload>('/api/v1/runtime/overview'),
  listRuntimeSkills: () => request<RuntimeSkillDef[]>('/api/v1/runtime/skills'),
  saveRuntimeSkill: (body: {
    id: string;
    name: string;
    description?: string;
    tags?: string[];
    requiredTools?: string[];
    content: string;
  }) => request<RuntimeSkillDef>('/api/v1/runtime/skills', { method: 'POST', body }),
  deleteRuntimeSkill: (id: string) =>
    request(`/api/v1/runtime/skills/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listRuntimeTools: () => request<RuntimeToolDescriptor[]>('/api/v1/runtime/tools'),
  saveCustomTool: (body: {
    name: string;
    description: string;
    toolType: 'http_webhook' | 'shell_template';
    riskLevel?: 'R0' | 'R1' | 'R2' | 'R3';
    schemaJson?: Record<string, unknown>;
    configJson: Record<string, unknown>;
    enabled?: boolean;
  }) => request('/api/v1/runtime/tools', { method: 'POST', body }),
  deleteCustomTool: (id: string) =>
    request(`/api/v1/runtime/tools/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listRuntimeAgents: () => request<RuntimeAgentDef[]>('/api/v1/runtime/agents'),
  saveRuntimeAgent: (body: {
    id: string;
    name: string;
    description?: string;
    modelSlot?: string;
    systemPrompt?: string;
    skills?: string[];
    tools?: string[];
    memoryScopes?: string[];
    canDelegateTo?: string[];
    interruptBefore?: string[];
    budget?: { maxSteps?: number; maxRuntimeSeconds?: number; maxToolCalls?: number };
  }) => request<RuntimeAgentDef>('/api/v1/runtime/agents', { method: 'POST', body }),
  deleteRuntimeAgent: (id: string) =>
    request(`/api/v1/runtime/agents/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listRuntimeTeams: () => request<RuntimeTeamDef[]>('/api/v1/runtime/teams'),
  saveRuntimeTeam: (body: {
    id: string;
    name: string;
    description?: string;
    mode?: 'supervisor' | 'parallel_fanout' | 'pipeline';
    leadAgent: string;
    sharedMemoryScope?: string;
    members: Array<{ agentId: string; role: string; handoffRule: string }>;
    budget?: { maxSteps?: number; maxRuntimeSeconds?: number };
  }) => request<RuntimeTeamDef>('/api/v1/runtime/teams', { method: 'POST', body }),
  deleteRuntimeTeam: (id: string) =>
    request(`/api/v1/runtime/teams/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listAgentRuns: (params?: { taskId?: string; sessionId?: string; status?: string; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.taskId) q.set('taskId', params.taskId);
    if (params?.sessionId) q.set('sessionId', params.sessionId);
    if (params?.status) q.set('status', params.status);
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return request<AgentRunItem[]>(`/api/v1/runtime/runs${qs ? `?${qs}` : ''}`);
  },
  getAgentRunDetail: (runId: string) =>
    request<AgentRunDetailPayload>(`/api/v1/runtime/runs/${encodeURIComponent(runId)}`),
  startAgentRun: (body: {
    taskId?: string;
    sessionId?: string;
    agentId?: string;
    teamId?: string;
    prompt: string;
    maxSteps?: number;
  }) => request<AgentRunItem>('/api/v1/runtime/runs', { method: 'POST', body }),
  interruptAgentRun: (
    runId: string,
    body: { signal: 'pause' | 'cancel' | 'steer'; steeringNote?: string }
  ) =>
    request<AgentRunItem>(`/api/v1/runtime/runs/${encodeURIComponent(runId)}/interrupt`, {
      method: 'POST',
      body,
    }),
  resumeAgentRun: (runId: string, body?: { steeringNote?: string }) =>
    request<AgentRunItem>(`/api/v1/runtime/runs/${encodeURIComponent(runId)}/resume`, {
      method: 'POST',
      body: body || {},
    }),

  // Agent OS v2.0 Control Plane (Executors / Workflows / Proposals)
  listExecutors: (refresh = false) =>
    request<
      Array<{
        id: string;
        name: string;
        kind: 'builtin' | 'external';
        healthy: boolean;
        latencyMs: number;
        activeRuns: number;
        reliabilityScore: number;
        capabilities: {
          streaming: boolean;
          resumable: boolean;
          steerable: boolean;
          supportsSubagents: boolean;
          supportsMcp: boolean;
          supportsArtifacts: boolean;
          supportsHumanApprovalPause: boolean;
          supportsCancel: boolean;
          isolation: string;
          maxConcurrency: number;
        };
      }>
    >(`/api/v1/orchestrator/executors${refresh ? '?refresh=true' : ''}`),
  startOrchestratedRun: (body: {
    prompt: string;
    agentId?: string;
    preferredExecutor?: 'builtin' | 'external' | 'auto';
    preferredExecutorId?: string;
  }) =>
    request<{
      run: { id: string; executorId: string; status: string };
      snapshot: { snapshotId: string; promptHash: string };
    }>('/api/v1/orchestrator/runs', { method: 'POST', body }),
  runReconcileSweep: () =>
    request<{
      sweptAt: string;
      checkedStaleHandles: number;
      expiredProposalsCount: number;
      orphansCleaned: number;
    }>('/api/v1/orchestrator/reconcile/sweep', { method: 'POST', body: {} }),

  listWorkflows: () =>
    request<
      Array<{
        id: string;
        name: string;
        version: string;
        description: string;
        nodesJson: Array<{ id: string; type: string; title: string }>;
      }>
    >('/api/v1/workflows'),
  listWorkflowRuns: (limit = 20) =>
    request<
      Array<{
        id: string;
        workflowId: string;
        status: string;
        currentNodeId: string | null;
        startedAt: string;
      }>
    >(`/api/v1/workflow-runs?limit=${limit}`),
  startWorkflowRun: (workflowId: string, body: { input?: Record<string, unknown> }) =>
    request<{
      workflowRun: { id: string; workflowId: string; status: string };
      nodeRuns: Array<{ id: string; nodeId: string; status: string; proposalId?: string | null; outputJson?: Record<string, any> | null }>;
    }>(
      `/api/v1/workflows/${encodeURIComponent(workflowId)}/runs`,
      { method: 'POST', body }
    ),
  resumeWorkflowRun: (workflowRunId: string, input: Record<string, unknown>) =>
    request<{ workflowRun: { id: string; status: string } }>(
      `/api/v1/workflow-runs/${encodeURIComponent(workflowRunId)}/resume`,
      { method: 'POST', body: { input } }
    ),

  listProposals: (params?: { status?: string; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return request<
      Array<{
        id: string;
        operation: string;
        targetType: string;
        riskLevel: string;
        status: string;
        rationale: string;
        payloadHash: string;
        payloadJson: Record<string, unknown>;
        createdAt: string;
      }>
    >(`/api/v1/proposals${qs ? `?${qs}` : ''}`);
  },
  createProposal: (body: {
    operation: string;
    targetType: string;
    targetId?: string;
    baseVersion?: number;
    riskLevel?: 'R1' | 'R2' | 'R3';
    rationale: string;
    payload: Record<string, unknown>;
  }) =>
    request<{
      proposal: {
        id: string;
        operation: string;
        status: string;
        payloadHash: string;
        riskLevel: string;
      };
    }>('/api/v1/proposals', { method: 'POST', body }),
  approveProposal: (id: string, decisionNote = 'Approved') =>
    request<{
      proposal: { id: string; operation: string; status: string };
      result: Record<string, any>;
    }>(
      `/api/v1/proposals/${encodeURIComponent(id)}/approve`,
      { method: 'POST', body: { decisionNote } }
    ),
  rejectProposal: (id: string, decisionNote = 'Rejected') =>
    request<{ proposal: { id: string; status: string } }>(
      `/api/v1/proposals/${encodeURIComponent(id)}/reject`,
      { method: 'POST', body: { decisionNote } }
    ),

  // Agent OS v2.0 Phase 3: Personal Growth Evidence Assessment
  listGrowthDimensions: () =>
    request<
      Array<{
        id: string;
        name: string;
        description: string;
        sensitivity: string;
        recentEvidenceCount: number;
        indicators: Array<{
          id: string;
          name: string;
          unit: string;
          targetValue: number;
          weight: number;
        }>;
        latestAssessment: {
          id: string;
          score: number | null;
          confidence: number;
          dataCompleteness: string;
          narrative: string;
          suggestedProposalId: string | null;
          createdAt: string;
        } | null;
      }>
    >('/api/v1/growth/dimensions'),
  recordGrowthEvidence: (body: {
    dimensionId: string;
    indicatorId: string;
    value?: number;
    summary: string;
    sourceType?: string;
  }) => request('/api/v1/growth/evidence', { method: 'POST', body }),
  evaluateGrowthDimension: (
    dimensionId: string,
    body?: { windowDays?: number; generateAdjustmentProposal?: boolean }
  ) =>
    request<{
      assessment: {
        id: string;
        score: number | null;
        confidence: number;
        dataCompleteness: string;
        narrative: string;
        suggestedProposalId: string | null;
      };
    }>(`/api/v1/growth/dimensions/${encodeURIComponent(dimensionId)}/evaluate`, {
      method: 'POST',
      body: body || {},
    }),
};
