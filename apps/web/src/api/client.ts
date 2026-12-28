import {
  AddTaskDependencyInputSchema,
  AdoptExploreOptionInputSchema,
  AdoptExploreOptionResponseSchema,
  ArchiveFileToHubAssetsInputSchema,
  ArchiveFileToHubAssetsResponseSchema,
  CalendarWindowResponseSchema,
  CommitScheduleInputSchema,
  CompleteTaskClosureInputSchema,
  ConfirmIdeaInputSchema,
  ConfirmIdeaResponseSchema,
  ConfirmMemoryInputSchema,
  CoreHealthSchema,
  CorrectMemoryInputSchema,
  CreateGoalInputSchema,
  CreateHubToolInputSchema,
  CreateWorkspaceByRuleInputSchema,
  CreateWorkspaceByRuleResponseSchema,
  CrystallizeGoalFromExploreInputSchema,
  CrystallizeGoalResponseSchema,
  DetectedLauncherListResponseSchema,
  ExploreWorkspaceListResponseSchema,
  HubAssetBrowseResponseSchema,
  HubAssetItemResponseSchema,
  HubAssetTextPreviewResponseSchema,
  HubSkillsListResponseSchema,
  HubToolItemResponseSchema,
  HubToolsListResponseSchema,
  LaunchWorkspaceInputSchema,
  LaunchWorkspaceResponseSchema,
  MarkdownContentResponseSchema,
  OpenPathResponseSchema,
  PrepareExploreWorkspaceInputSchema,
  UpdateHubAssetMetaInputSchema,
  UpdateWorkspaceLauncherPrefsInputSchema,
  WorkspaceCategoryRuleListResponseSchema,
  WorkspaceLauncherPrefsResponseSchema,
  CreateIdeaTaskInputSchema,
  CreateManualMemoryInputSchema,
  CreateParseJobInputSchema,
  CreateScheduleAllocationInputSchema,
  CreateScheduleAllocationResponseSchema,
  CreateScheduleProposalInputSchema,
  CreateSessionInputSchema,
  CreateSpokeTaskInputSchema,
  CreateSpokeTaskResponseSchema,
  CreateTaskInputSchema,
  CreateTimeEntryInputSchema,
  CreateWealthLedgerRecordInputSchema,
  DailyPlanResponseSchema,
  DeleteMemoryResponseSchema,
  DeleteParseJobResponseSchema,
  DeleteScheduleAllocationResponseSchema,
  DeleteSessionResponseSchema,
  DevMergeInputSchema,
  DevMergeResponseSchema,
  DevPrepareInputSchema,
  DevPrepareResponseSchema,
  DevTestResponseSchema,
  ExecutorListResponseSchema,
  ExploreStateResponseSchema,
  GenerateDailyPlanInputSchema,
  GoalDetailResponseSchema,
  GoalListResponseSchema,
  HarnessPrefsResponseSchema,
  ImportWealthBillsInputSchema,
  ImportWealthBillsResponseSchema,
  IndexKnowledgeSourceInputSchema,
  KnowledgeOverviewResponseSchema,
  KnowledgeSearchResponseSchema,
  KnowledgeSourceResponseSchema,
  LinkTaskToGoalInputSchema,
  LinkTaskToGoalResponseSchema,
  MemoryListResponseSchema,
  MemoryResponseSchema,
  ParseJobCreateResponseSchema,
  ParseJobDetailResponseSchema,
  ParseJobListResponseSchema,
  PatchExploreStateInputSchema,
  PersonalSchedulePrefsResponseSchema,
  PersonalSchedulePrefsSchema,
  PlanVersionListResponseSchema,
  PluginListResponseSchema,
  PluginRecordListResponseSchema,
  PluginRecordResponseSchema,
  ProposalApproveResponseSchema,
  ProposalDecisionInputSchema,
  ProposalDetailResponseSchema,
  ProposalListResponseSchema,
  ProposalRejectResponseSchema,
  ProposeCandidateMemoryInputSchema,
  PushSpokeTaskScheduleInputSchema,
  PushSpokeTaskScheduleResponseSchema,
  RegisterSpokeArtifactInputSchema,
  RegisterSpokeArtifactResponseSchema,
  RetryParseJobInputSchema,
  ReverseWealthLedgerRecordInputSchema,
  ReverseWealthLedgerRecordResponseSchema,
  ProposeCandidateMemoryResponseSchema,
  PromoteSessionInputSchema,
  type ReviewWindowInput,
  ReviewGenerateInputSchema,
  ReviewGenerateResponseSchema,
  ReviewMetricsResponseSchema,
  ScheduleCommitResponseSchema,
  ScheduleProposalResponseSchema,
  SendMessageInputSchema,
  SentinelSweepInputSchema,
  SentinelSweepResponseSchema,
  SessionAttachmentResponseSchema,
  SessionChatResponseSchema,
  SessionDetailResponseSchema,
  SessionExportResponseSchema,
  SessionHistoryListResponseSchema,
  SessionListResponseSchema,
  SessionPromoteResponseSchema,
  SessionResponseSchema,
  SessionSpaceResponseSchema,
  SpokeWorkspaceResponseSchema,
  StartOrchestratedRunInputSchema,
  CancelRunResponseSchema,
  OrchestratorEventsResponseSchema,
  OrchestratorRunTreeResponseSchema,
  OrchestratorStartResponseSchema,
  SteerRunResponseSchema,
  SynthesizeExploreInputSchema,
  TaskDetailResponseSchema,
  TaskDependencyListResponseSchema,
  TaskHandoffResponseSchema,
  TaskListResponseSchema,
  TaskResponseSchema,
  TimeEntryListResponseSchema,
  TimeEntryResponseSchema,
  TriggerSpokeStageAiInputSchema,
  TriggerSpokeStageAiResponseSchema,
  TypedTaskClosureInputSchema,
  TypedTaskClosureResponseSchema,
  UnifiedRunListResponseSchema,
  UnifiedRunTimelineResponseSchema,
  UpdateGoalInputSchema,
  UpdateHarnessPrefsInputSchema,
  UpdateScheduleAllocationInputSchema,
  UpdateScheduleAllocationResponseSchema,
  UpdateSessionInputSchema,
  UpdateSpokeStageInputSchema,
  UpdateSpokeStageResponseSchema,
  UpdateTaskInputSchema,
  UploadSessionAttachmentInputSchema,
  UserLiveBriefResponseSchema,
} from '@workplatform/shared';
import type {
  AddTaskDependencyInput,
  AdoptExploreOptionInput,
  ArchiveFileToHubAssetsInput,
  CommitScheduleInput,
  CompleteTaskClosureInput,
  CreateHubToolInput,
  CreateWorkspaceByRuleInput,
  UpdateHubAssetMetaInput,
  ConfirmIdeaInput,
  ConfirmMemoryInput,
  CorrectMemoryInput,
  CreateGoalInput,
  CreateIdeaTaskInput,
  CreateManualMemoryInput,
  CrystallizeGoalFromExploreInput,
  LaunchWorkspaceInput,
  PrepareExploreWorkspaceInput,
  UpdateWorkspaceLauncherPrefsInput,
  CreateParseJobInput,
  CreateScheduleAllocationInput,
  CreateScheduleProposalInput,
  CreateSessionInput,
  CreateSpokeTaskInput,
  CreateTaskInput,
  CreateTimeEntryInput,
  CreateWealthLedgerRecordInput,
  ImportWealthBillsInput,
  IndexKnowledgeSourceInput,
  LinkTaskToGoalInput,
  PatchExploreStateInput,
  PersonalSchedulePrefs,
  PromoteSessionInput,
  ProposalDecisionInput,
  ProposeCandidateMemoryInput,
  PushSpokeTaskScheduleInput,
  RegisterSpokeArtifactInput,
  RetryParseJobInput,
  SendMessageInput,
  SynthesizeExploreInput,
  TriggerSpokeStageAiInput,
  TypedTaskClosureInput,
  UpdateGoalInput,
  UpdateHarnessPrefsInput,
  UpdateScheduleAllocationInput,
  UpdateSessionInput,
  UpdateSpokeStageInput,
  UpdateTaskInput,
  UploadSessionAttachmentInput,
} from '@workplatform/shared';
import { useUiStore } from '../stores/ui-store';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface RequestOptions {
  method?: Method;
  body?: unknown;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export function createIdempotencyKey(prefix = 'web'): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${random}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(message: string, status: number, code: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request<T>(
  path: string,
  options: RequestOptions & { parse?: (raw: unknown) => T } = {}
): Promise<T> {
  const method = options.method ?? 'GET';
  const token = useUiStore.getState().authToken;
  const headers: Record<string, string> = { Accept: 'application/json' };

  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  if (method !== 'GET') {
    headers['Idempotency-Key'] = options.idempotencyKey ?? createIdempotencyKey();
  }

  const response = await fetch(path, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      throw new ApiClientError(
        `HTTP ${response.status}: ${text.slice(0, 180)}`,
        response.status,
        'INVALID_JSON'
      );
    }
  }

  if (!response.ok) {
    const code = isRecord(payload) && typeof payload.error === 'string' ? payload.error : 'HTTP_ERROR';
    const details = isRecord(payload) ? payload.details : undefined;
    throw new ApiClientError(code, response.status, code, details);
  }

  return options.parse ? options.parse(payload) : (payload as T);
}

async function requestData<T>(
  path: string,
  parser: (raw: unknown) => { data: T },
  options: RequestOptions = {}
): Promise<T> {
  const envelope = await request<{ data: T }>(path, {
    ...options,
    parse: (raw) => parser(raw),
  });
  return envelope.data;
}

export const api = {
  getHealth: () =>
    request('/api/v1/health', {
      parse: (raw) => CoreHealthSchema.parse(raw),
    }),

  listExecutors: (refresh = false) =>
    requestData(`/api/v1/orchestrator/executors${refresh ? '?refresh=true' : ''}`, (raw) =>
      ExecutorListResponseSchema.parse(raw)
    ),

  getHarnessPrefs: () =>
    requestData('/api/v1/orchestrator/harness-prefs', (raw) =>
      HarnessPrefsResponseSchema.parse(raw)
    ),

  updateHarnessPrefs: (input: UpdateHarnessPrefsInput) =>
    requestData(
      '/api/v1/orchestrator/harness-prefs',
      (raw) => HarnessPrefsResponseSchema.parse(raw),
      { method: 'PUT', body: UpdateHarnessPrefsInputSchema.parse(input) }
    ),

  startOrchestratedRun: (input: Record<string, unknown>) =>
    requestData(
      '/api/v1/orchestrator/runs',
      (raw) => OrchestratorStartResponseSchema.parse(raw),
      { method: 'POST', body: StartOrchestratedRunInputSchema.parse(input) }
    ),

  getOrchestratedRun: (runId: string) =>
    requestData(`/api/v1/orchestrator/runs/${encodeURIComponent(runId)}`, (raw) =>
      OrchestratorRunTreeResponseSchema.parse(raw)
    ),

  listOrchestratedRunEvents: (runId: string, cursor = 0) =>
    request(`/api/v1/orchestrator/runs/${encodeURIComponent(runId)}/events?cursor=${cursor}`, {
      parse: (raw) => OrchestratorEventsResponseSchema.parse(raw),
    }),

  listUnifiedRuns: (options: { limit?: number; status?: string; taskId?: string; executorId?: string } = {}) => {
    const params = new URLSearchParams();
    if (options.limit) params.set('limit', String(options.limit));
    if (options.status) params.set('status', options.status);
    if (options.taskId) params.set('taskId', options.taskId);
    if (options.executorId) params.set('executorId', options.executorId);
    const suffix = params.size > 0 ? `?${params.toString()}` : '';
    return requestData(`/api/v1/orchestrator/runs${suffix}`, (raw) =>
      UnifiedRunListResponseSchema.parse(raw)
    );
  },

  getUnifiedRunTimeline: (runId: string) =>
    requestData(`/api/v1/orchestrator/runs/${encodeURIComponent(runId)}/timeline`, (raw) =>
      UnifiedRunTimelineResponseSchema.parse(raw)
    ),

  cancelOrchestratedRun: (runId: string, reason?: string) =>
    requestData(
      `/api/v1/orchestrator/runs/${encodeURIComponent(runId)}/cancel`,
      (raw) => CancelRunResponseSchema.parse(raw),
      { method: 'POST', body: { reason } }
    ),

  steerOrchestratedRun: (runId: string, message: string) =>
    requestData(
      `/api/v1/orchestrator/runs/${encodeURIComponent(runId)}/steer`,
      (raw) => SteerRunResponseSchema.parse(raw),
      { method: 'POST', body: { message } }
    ),

  listPlugins: () =>
    requestData('/api/v1/plugins', (raw) => PluginListResponseSchema.parse(raw)),

  getSpokeWorkspace: (pluginId: string) =>
    requestData(`/api/v1/plugins/${encodeURIComponent(pluginId)}/workspace`, (raw) =>
      SpokeWorkspaceResponseSchema.parse(raw)
    ),

  createSpokeTask: (pluginId: string, input: CreateSpokeTaskInput) =>
    requestData(
      `/api/v1/plugins/${encodeURIComponent(pluginId)}/tasks`,
      (raw) => CreateSpokeTaskResponseSchema.parse(raw),
      { method: 'POST', body: CreateSpokeTaskInputSchema.parse(input) }
    ),

  updateSpokeStage: (
    pluginId: string,
    taskId: string,
    stageId: string,
    input: UpdateSpokeStageInput
  ) =>
    requestData(
      `/api/v1/plugins/${encodeURIComponent(pluginId)}/tasks/${encodeURIComponent(taskId)}/stages/${encodeURIComponent(stageId)}`,
      (raw) => UpdateSpokeStageResponseSchema.parse(raw),
      { method: 'PATCH', body: UpdateSpokeStageInputSchema.parse(input) }
    ),

  pushSpokeTaskSchedule: (
    pluginId: string,
    taskId: string,
    input: PushSpokeTaskScheduleInput
  ) =>
    requestData(
      `/api/v1/plugins/${encodeURIComponent(pluginId)}/tasks/${encodeURIComponent(taskId)}/push-schedule`,
      (raw) => PushSpokeTaskScheduleResponseSchema.parse(raw),
      { method: 'POST', body: PushSpokeTaskScheduleInputSchema.parse(input) }
    ),

  registerSpokeArtifact: (
    pluginId: string,
    taskId: string,
    input: RegisterSpokeArtifactInput
  ) =>
    requestData(
      `/api/v1/plugins/${encodeURIComponent(pluginId)}/tasks/${encodeURIComponent(taskId)}/artifacts`,
      (raw) => RegisterSpokeArtifactResponseSchema.parse(raw),
      { method: 'POST', body: RegisterSpokeArtifactInputSchema.parse(input) }
    ),

  triggerSpokeStageAi: (
    pluginId: string,
    taskId: string,
    input: TriggerSpokeStageAiInput
  ) =>
    requestData(
      `/api/v1/plugins/${encodeURIComponent(pluginId)}/tasks/${encodeURIComponent(taskId)}/ai-prep`,
      (raw) => TriggerSpokeStageAiResponseSchema.parse(raw),
      { method: 'POST', body: TriggerSpokeStageAiInputSchema.parse(input) }
    ),

  listPluginRecords: (pluginId: string, recordType?: string, limit = 100) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (recordType) params.set('recordType', recordType);
    return requestData(
      `/api/v1/plugins/${encodeURIComponent(pluginId)}/records?${params.toString()}`,
      (raw) => PluginRecordListResponseSchema.parse(raw)
    );
  },

  prepareDevSandbox: (taskId: string, baseBranch?: string) =>
    requestData(
      `/api/v1/dev-sandbox/${encodeURIComponent(taskId)}/prepare`,
      (raw) => DevPrepareResponseSchema.parse(raw),
      { method: 'POST', body: DevPrepareInputSchema.parse({ baseBranch }) }
    ),

  runDevSandboxTests: (taskId: string) =>
    requestData(
      `/api/v1/dev-sandbox/${encodeURIComponent(taskId)}/run-tests`,
      (raw) => DevTestResponseSchema.parse(raw),
      { method: 'POST' }
    ),

  executeDevSandboxMerge: (approvalId: string) =>
    requestData(
      '/api/v1/dev-sandbox/merge',
      (raw) => DevMergeResponseSchema.parse(raw),
      { method: 'POST', body: DevMergeInputSchema.parse({ approvalId }) }
    ),

  createParseJob: (input: CreateParseJobInput) =>
    requestData('/api/v1/parse-jobs', (raw) => ParseJobCreateResponseSchema.parse(raw), {
      method: 'POST',
      body: CreateParseJobInputSchema.parse(input),
    }),

  listPendingProposals: (limit = 20) => {
    const query = new URLSearchParams({ status: 'pending_approval', limit: String(limit) });
    return requestData(`/api/v1/proposals?${query.toString()}`, (raw) =>
      ProposalListResponseSchema.parse(raw)
    );
  },

  getProposal: (id: string) =>
    requestData(`/api/v1/proposals/${encodeURIComponent(id)}`, (raw) =>
      ProposalDetailResponseSchema.parse(raw)
    ),

  approveProposal: (id: string, input: ProposalDecisionInput = {}) =>
    requestData(
      `/api/v1/proposals/${encodeURIComponent(id)}/approve`,
      (raw) => ProposalApproveResponseSchema.parse(raw),
      { method: 'POST', body: ProposalDecisionInputSchema.parse(input) }
    ),

  rejectProposal: (id: string, input: ProposalDecisionInput = {}) =>
    requestData(
      `/api/v1/proposals/${encodeURIComponent(id)}/reject`,
      (raw) => ProposalRejectResponseSchema.parse(raw),
      { method: 'POST', body: ProposalDecisionInputSchema.parse(input) }
    ),

  listTasks: () =>
    requestData('/api/v1/tasks', (raw) => TaskListResponseSchema.parse(raw)),

  getTask: (id: string) =>
    requestData(`/api/v1/tasks/${encodeURIComponent(id)}`, (raw) =>
      TaskDetailResponseSchema.parse(raw)
    ),

  createTask: (input: CreateTaskInput) =>
    requestData('/api/v1/tasks', (raw) => TaskResponseSchema.parse(raw), {
      method: 'POST',
      body: CreateTaskInputSchema.parse(input),
    }),

  updateTask: (id: string, input: UpdateTaskInput) =>
    requestData(`/api/v1/tasks/${encodeURIComponent(id)}`, (raw) => TaskResponseSchema.parse(raw), {
      method: 'PATCH',
      body: UpdateTaskInputSchema.parse(input),
    }),

  submitClosureProof: (id: string, input: TypedTaskClosureInput) =>
    requestData(
      `/api/v1/tasks/${encodeURIComponent(id)}/closure-proof`,
      (raw) => TypedTaskClosureResponseSchema.parse(raw),
      { method: 'POST', body: TypedTaskClosureInputSchema.parse(input) }
    ),

  completeTaskClosure: (id: string, input: CompleteTaskClosureInput) =>
    requestData(
      `/api/v1/tasks/${encodeURIComponent(id)}/closure`,
      (raw) => TaskResponseSchema.parse(raw),
      { method: 'POST', body: CompleteTaskClosureInputSchema.parse(input) }
    ),

  prepareTaskHandoff: (id: string) =>
    requestData(
      `/api/v1/tasks/${encodeURIComponent(id)}/handoff`,
      (raw) => TaskHandoffResponseSchema.parse(raw),
      { method: 'POST' }
    ),

  listDependencies: () =>
    requestData('/api/v1/dependencies', (raw) => TaskDependencyListResponseSchema.parse(raw)),

  addTaskDependency: (id: string, input: AddTaskDependencyInput) =>
    requestData(
      `/api/v1/tasks/${encodeURIComponent(id)}/dependencies`,
      (raw) => TaskDependencyListResponseSchema.parse(raw),
      { method: 'POST', body: AddTaskDependencyInputSchema.parse(input) }
    ),

  listGoals: () =>
    requestData('/api/v1/goals', (raw) => GoalListResponseSchema.parse(raw)),

  getGoal: (id: string) =>
    requestData(`/api/v1/goals/${encodeURIComponent(id)}`, (raw) =>
      GoalDetailResponseSchema.parse(raw)
    ),

  createGoal: (input: CreateGoalInput) =>
    requestData('/api/v1/goals', (raw) => GoalDetailResponseSchema.parse(raw), {
      method: 'POST',
      body: CreateGoalInputSchema.parse(input),
    }),

  updateGoal: (id: string, input: UpdateGoalInput) =>
    requestData(`/api/v1/goals/${encodeURIComponent(id)}`, (raw) => GoalDetailResponseSchema.parse(raw), {
      method: 'PATCH',
      body: UpdateGoalInputSchema.parse(input),
    }),

  linkTaskToGoal: (goalId: string, input: LinkTaskToGoalInput) =>
    requestData(
      `/api/v1/goals/${encodeURIComponent(goalId)}/tasks`,
      (raw) => LinkTaskToGoalResponseSchema.parse(raw),
      { method: 'POST', body: LinkTaskToGoalInputSchema.parse(input) }
    ),

  proposeSchedule: (input: CreateScheduleProposalInput = {}) =>
    requestData('/api/v1/schedule/propose', (raw) => ScheduleProposalResponseSchema.parse(raw), {
      method: 'POST',
      body: CreateScheduleProposalInputSchema.parse(input),
    }),

  commitSchedule: (input: CommitScheduleInput) =>
    requestData('/api/v1/schedule/commit', (raw) => ScheduleCommitResponseSchema.parse(raw), {
      method: 'POST',
      body: CommitScheduleInputSchema.parse(input),
    }),

  listPlanVersions: () =>
    requestData('/api/v1/plans/versions', (raw) => PlanVersionListResponseSchema.parse(raw)),

  getSchedulePrefs: () =>
    requestData('/api/v1/preferences/schedule', (raw) =>
      PersonalSchedulePrefsResponseSchema.parse(raw)
    ),

  updateSchedulePrefs: (input: PersonalSchedulePrefs) =>
    requestData(
      '/api/v1/preferences/schedule',
      (raw) => PersonalSchedulePrefsResponseSchema.parse(raw),
      { method: 'PUT', body: PersonalSchedulePrefsSchema.parse(input) }
    ),

  listMemories: (
    query: string,
    options: { scope?: string; confirmedOnly?: boolean; includeSuperseded?: boolean } = {}
  ) => {
    const params = new URLSearchParams({ query });
    if (options.scope) params.set('scope', options.scope);
    if (options.confirmedOnly) params.set('confirmedOnly', 'true');
    if (options.includeSuperseded) params.set('includeSuperseded', 'true');
    return requestData(`/api/v1/memories?${params.toString()}`, (raw) =>
      MemoryListResponseSchema.parse(raw)
    );
  },

  createMemory: (input: CreateManualMemoryInput) =>
    requestData('/api/v1/memories', (raw) => MemoryResponseSchema.parse(raw), {
      method: 'POST',
      body: CreateManualMemoryInputSchema.parse(input),
    }),

  proposeMemoryCandidate: (input: ProposeCandidateMemoryInput) =>
    requestData('/api/v1/memories/candidates', (raw) => ProposeCandidateMemoryResponseSchema.parse(raw), {
      method: 'POST',
      body: ProposeCandidateMemoryInputSchema.parse(input),
    }),

  confirmMemory: (id: string, input: ConfirmMemoryInput) =>
    requestData(
      `/api/v1/memories/${encodeURIComponent(id)}/confirm`,
      (raw) => MemoryResponseSchema.parse(raw),
      { method: 'POST', body: ConfirmMemoryInputSchema.parse(input) }
    ),

  correctMemory: (id: string, input: CorrectMemoryInput) =>
    requestData(
      `/api/v1/memories/${encodeURIComponent(id)}/correct`,
      (raw) => MemoryResponseSchema.parse(raw),
      { method: 'POST', body: CorrectMemoryInputSchema.parse(input) }
    ),

  deleteMemory: (id: string) =>
    requestData(`/api/v1/memories/${encodeURIComponent(id)}`, (raw) =>
      DeleteMemoryResponseSchema.parse(raw),
      { method: 'DELETE' }
    ),

  searchSessions: (query: string, limit = 10) => {
    const params = new URLSearchParams({ q: query, limit: String(limit) });
    return requestData(`/api/v1/sessions/history?${params.toString()}`, (raw) =>
      SessionHistoryListResponseSchema.parse(raw)
    );
  },

  listSessions: () =>
    requestData('/api/v1/sessions', (raw) => SessionListResponseSchema.parse(raw)),

  listSessionHistory: (limit = 50) => {
    const params = new URLSearchParams({ limit: String(limit) });
    return requestData(`/api/v1/sessions/history?${params.toString()}`, (raw) =>
      SessionHistoryListResponseSchema.parse(raw)
    );
  },

  createSession: (input: CreateSessionInput = {}) =>
    requestData('/api/v1/sessions', (raw) => SessionResponseSchema.parse(raw), {
      method: 'POST',
      body: CreateSessionInputSchema.parse(input),
    }),

  updateSession: (id: string, input: UpdateSessionInput) =>
    requestData(
      `/api/v1/sessions/${encodeURIComponent(id)}`,
      (raw) => SessionResponseSchema.parse(raw),
      { method: 'PATCH', body: UpdateSessionInputSchema.parse(input) }
    ),

  exportSession: (id: string) =>
    requestData(
      `/api/v1/sessions/${encodeURIComponent(id)}/export`,
      (raw) => SessionExportResponseSchema.parse(raw)
    ),

  deleteSession: (id: string) =>
    requestData(
      `/api/v1/sessions/${encodeURIComponent(id)}`,
      (raw) => DeleteSessionResponseSchema.parse(raw),
      { method: 'DELETE' }
    ),

  getSession: (id: string) =>
    requestData(`/api/v1/sessions/${encodeURIComponent(id)}`, (raw) =>
      SessionDetailResponseSchema.parse(raw)
    ),

  sendMessage: (id: string, input: SendMessageInput) =>
    requestData(
      `/api/v1/sessions/${encodeURIComponent(id)}/messages`,
      (raw) => SessionChatResponseSchema.parse(raw),
      { method: 'POST', body: SendMessageInputSchema.parse(input) }
    ),

  uploadSessionAttachment: (id: string, input: UploadSessionAttachmentInput) =>
    requestData(
      `/api/v1/sessions/${encodeURIComponent(id)}/attachments`,
      (raw) => SessionAttachmentResponseSchema.parse(raw),
      { method: 'POST', body: UploadSessionAttachmentInputSchema.parse(input) }
    ),

  getSessionSpace: (id: string) =>
    requestData(`/api/v1/sessions/${encodeURIComponent(id)}/space`, (raw) =>
      SessionSpaceResponseSchema.parse(raw)
    ),

  getSessionSpaceTextFile: async (
    id: string,
    relPath: string
  ): Promise<{ path: string; mimeType: string; content: string; truncated: boolean }> => {
    const token = useUiStore.getState().authToken;
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(
      `/api/v1/sessions/${encodeURIComponent(id)}/space/file?path=${encodeURIComponent(relPath)}`,
      { headers }
    );
    if (!response.ok) {
      throw new ApiClientError(`文件读取失败（HTTP ${response.status}）`, response.status, 'FILE_READ_FAILED');
    }
    const json = (await response.json()) as {
      data: { path: string; mimeType: string; content: string; truncated: boolean };
    };
    return json.data;
  },

  patchExploreState: (id: string, input: PatchExploreStateInput) =>
    requestData(
      `/api/v1/sessions/${encodeURIComponent(id)}/explore-state`,
      (raw) => ExploreStateResponseSchema.parse(raw),
      { method: 'PATCH', body: PatchExploreStateInputSchema.parse(input) }
    ),

  synthesizeExplore: (id: string, input: SynthesizeExploreInput) =>
    requestData(
      `/api/v1/sessions/${encodeURIComponent(id)}/explore/synthesize`,
      (raw) => ExploreStateResponseSchema.parse(raw),
      { method: 'POST', body: SynthesizeExploreInputSchema.parse(input) }
    ),

  adoptExploreOption: (id: string, input: AdoptExploreOptionInput) =>
    requestData(
      `/api/v1/sessions/${encodeURIComponent(id)}/explore/adopt`,
      (raw) => AdoptExploreOptionResponseSchema.parse(raw),
      { method: 'POST', body: AdoptExploreOptionInputSchema.parse(input) }
    ),

  confirmSessionIdea: (id: string, input: ConfirmIdeaInput = {}) =>
    requestData(
      `/api/v1/sessions/${encodeURIComponent(id)}/confirm-idea`,
      (raw) => ConfirmIdeaResponseSchema.parse(raw),
      { method: 'POST', body: ConfirmIdeaInputSchema.parse(input) }
    ),

  promoteSession: (id: string, input: PromoteSessionInput) =>
    requestData(
      `/api/v1/sessions/${encodeURIComponent(id)}/promote`,
      (raw) => SessionPromoteResponseSchema.parse(raw),
      { method: 'POST', body: PromoteSessionInputSchema.parse(input) }
    ),

  listParseJobs: (options: { sessionId?: string; taskId?: string; status?: string; limit?: number } = {}) => {
    const params = new URLSearchParams();
    if (options.sessionId) params.set('sessionId', options.sessionId);
    if (options.taskId) params.set('taskId', options.taskId);
    if (options.status) params.set('status', options.status);
    if (options.limit) params.set('limit', String(options.limit));
    const suffix = params.size > 0 ? `?${params.toString()}` : '';
    return requestData(`/api/v1/parse-jobs${suffix}`, (raw) => ParseJobListResponseSchema.parse(raw));
  },

  getParseJob: (id: string) =>
    requestData(`/api/v1/parse-jobs/${encodeURIComponent(id)}`, (raw) =>
      ParseJobDetailResponseSchema.parse(raw)
    ),

  retryParseJob: (id: string, input?: RetryParseJobInput) =>
    requestData(
      `/api/v1/parse-jobs/${encodeURIComponent(id)}/retry`,
      (raw) => ParseJobCreateResponseSchema.parse(raw),
      input
        ? { method: 'POST', body: RetryParseJobInputSchema.parse(input) }
        : { method: 'POST' }
    ),

  deleteParseJob: (id: string) =>
    requestData(
      `/api/v1/parse-jobs/${encodeURIComponent(id)}`,
      (raw) => DeleteParseJobResponseSchema.parse(raw),
      { method: 'DELETE' }
    ),

  createWealthLedgerRecord: (input: CreateWealthLedgerRecordInput) =>
    requestData(
      '/api/v1/plugins/wealth-ledger/records',
      (raw) => PluginRecordResponseSchema.parse(raw),
      { method: 'POST', body: CreateWealthLedgerRecordInputSchema.parse(input) }
    ),

  reverseWealthLedgerRecord: (recordId: string, reason?: string) =>
    requestData(
      `/api/v1/plugins/wealth-ledger/records/${encodeURIComponent(recordId)}/reverse`,
      (raw) => ReverseWealthLedgerRecordResponseSchema.parse(raw),
      { method: 'POST', body: ReverseWealthLedgerRecordInputSchema.parse({ reason }) }
    ),

  importWealthBills: (input: ImportWealthBillsInput) =>
    requestData(
      '/api/v1/plugins/wealth-ledger/import-bills',
      (raw) => ImportWealthBillsResponseSchema.parse(raw),
      { method: 'POST', body: ImportWealthBillsInputSchema.parse(input) }
    ),

  getKnowledgeOverview: () =>
    requestData('/api/v1/knowledge/overview', (raw) =>
      KnowledgeOverviewResponseSchema.parse(raw)
    ),

  indexKnowledgeSource: (input: IndexKnowledgeSourceInput) =>
    requestData(
      '/api/v1/knowledge/sources',
      (raw) => KnowledgeSourceResponseSchema.parse(raw),
      { method: 'POST', body: IndexKnowledgeSourceInputSchema.parse(input) }
    ),

  searchKnowledge: (query: string, sourceType?: string) => {
    const params = new URLSearchParams({ q: query });
    if (sourceType && sourceType !== 'all') params.set('sourceType', sourceType);
    return requestData(`/api/v1/knowledge/search?${params.toString()}`, (raw) =>
      KnowledgeSearchResponseSchema.parse(raw)
    );
  },

  listTimeEntries: (limit = 500) => {
    const params = new URLSearchParams({ limit: String(limit) });
    return requestData(`/api/v1/time-entries?${params.toString()}`, (raw) =>
      TimeEntryListResponseSchema.parse(raw)
    );
  },

  createTimeEntry: (input: CreateTimeEntryInput) =>
    requestData('/api/v1/time-entries', (raw) => TimeEntryResponseSchema.parse(raw), {
      method: 'POST',
      body: CreateTimeEntryInputSchema.parse(input),
    }),

  getCalendarWindow: (start?: string, end?: string) => {
    const params = new URLSearchParams();
    if (start) params.set('start', start);
    if (end) params.set('end', end);
    const suffix = params.size > 0 ? `?${params.toString()}` : '';
    return requestData(`/api/v1/calendar/window${suffix}`, (raw) =>
      CalendarWindowResponseSchema.parse(raw)
    );
  },

  createScheduleAllocation: (input: CreateScheduleAllocationInput) =>
    requestData(
      '/api/v1/schedule/allocations',
      (raw) => CreateScheduleAllocationResponseSchema.parse(raw),
      { method: 'POST', body: CreateScheduleAllocationInputSchema.parse(input) }
    ),

  updateScheduleAllocation: (id: string, input: UpdateScheduleAllocationInput) =>
    requestData(
      `/api/v1/schedule/allocations/${encodeURIComponent(id)}`,
      (raw) => UpdateScheduleAllocationResponseSchema.parse(raw),
      { method: 'PATCH', body: UpdateScheduleAllocationInputSchema.parse(input) }
    ),

  deleteScheduleAllocation: (id: string) =>
    requestData(
      `/api/v1/schedule/allocations/${encodeURIComponent(id)}`,
      (raw) => DeleteScheduleAllocationResponseSchema.parse(raw),
      { method: 'DELETE' }
    ),

  getReviewMetrics: (window: ReviewWindowInput = {}) => {
    const params = new URLSearchParams();
    if (window.timeZone) params.set('timeZone', window.timeZone);
    if (window.startDate) params.set('startDate', window.startDate);
    if (window.endDate) params.set('endDate', window.endDate);
    const suffix = params.size > 0 ? `?${params.toString()}` : '';
    return requestData(`/api/v1/review/metrics${suffix}`, (raw) =>
      ReviewMetricsResponseSchema.parse(raw)
    );
  },

  generateReview: (window: ReviewWindowInput = {}) =>
    requestData('/api/v1/review/generate', (raw) => ReviewGenerateResponseSchema.parse(raw), {
      method: 'POST',
      body: ReviewGenerateInputSchema.parse(window),
    }),

  createIdeaTask: (input: CreateIdeaTaskInput) => {
    const body = CreateIdeaTaskInputSchema.parse(input);
    return requestData('/api/v1/tasks/idea', (raw) => TaskResponseSchema.parse(raw), {
      method: 'POST',
      body,
    });
  },

  getUserLiveBrief: () =>
    requestData('/api/v1/profile/live-brief', (raw) => UserLiveBriefResponseSchema.parse(raw)),

  generateDailyPlan: (input: { autoProposeSchedule?: boolean; pinTopTasks?: boolean } = {}) =>
    requestData('/api/v1/profile/daily-plan', (raw) => DailyPlanResponseSchema.parse(raw), {
      method: 'POST',
      body: GenerateDailyPlanInputSchema.parse(input),
    }),

  runSentinelSweep: (
    input: { notifyMobile?: boolean; force?: boolean; generateProposals?: boolean } = {}
  ) =>
    requestData('/api/v1/sentinel/sweep', (raw) => SentinelSweepResponseSchema.parse(raw), {
      method: 'POST',
      body: SentinelSweepInputSchema.parse(input),
    }),

  getLauncherPrefs: () =>
    requestData('/api/v1/launcher/prefs', (raw) => WorkspaceLauncherPrefsResponseSchema.parse(raw)),

  updateLauncherPrefs: (input: UpdateWorkspaceLauncherPrefsInput) =>
    requestData('/api/v1/launcher/prefs', (raw) => WorkspaceLauncherPrefsResponseSchema.parse(raw), {
      method: 'PUT',
      body: UpdateWorkspaceLauncherPrefsInputSchema.parse(input),
    }),

  listLauncherApps: () =>
    requestData('/api/v1/launcher/apps', (raw) => DetectedLauncherListResponseSchema.parse(raw)),

  listExploreWorkspaces: () =>
    requestData('/api/v1/explore/workspaces', (raw) =>
      ExploreWorkspaceListResponseSchema.parse(raw)
    ),

  prepareExploreWorkspace: (input: PrepareExploreWorkspaceInput) =>
    requestData('/api/v1/explore/prepare', (raw) => LaunchWorkspaceResponseSchema.parse(raw), {
      method: 'POST',
      body: PrepareExploreWorkspaceInputSchema.parse(input),
    }),

  crystallizeGoalFromExplore: (input: CrystallizeGoalFromExploreInput) =>
    requestData('/api/v1/goals/crystallize', (raw) => CrystallizeGoalResponseSchema.parse(raw), {
      method: 'POST',
      body: CrystallizeGoalFromExploreInputSchema.parse(input),
    }),

  launchWorkspace: (input: LaunchWorkspaceInput) =>
    requestData('/api/v1/launcher/open', (raw) => LaunchWorkspaceResponseSchema.parse(raw), {
      method: 'POST',
      body: LaunchWorkspaceInputSchema.parse(input),
    }),

  listWorkspaceCategoryRules: () =>
    requestData('/api/v1/workspaces/rules', (raw) =>
      WorkspaceCategoryRuleListResponseSchema.parse(raw)
    ),

  createWorkspaceByRule: (input: CreateWorkspaceByRuleInput) =>
    requestData('/api/v1/workspaces/create-by-rule', (raw) =>
      CreateWorkspaceByRuleResponseSchema.parse(raw),
      {
        method: 'POST',
        body: CreateWorkspaceByRuleInputSchema.parse(input),
      }
    ),

  listHubTools: () =>
    requestData('/api/v1/resources/tools', (raw) => HubToolsListResponseSchema.parse(raw)),

  createHubTool: (input: CreateHubToolInput) =>
    requestData('/api/v1/resources/tools', (raw) => HubToolItemResponseSchema.parse(raw), {
      method: 'POST',
      body: CreateHubToolInputSchema.parse(input),
    }),

  getHubToolReadme: (id: string) =>
    requestData(`/api/v1/resources/tools/${encodeURIComponent(id)}/readme`, (raw) =>
      MarkdownContentResponseSchema.parse(raw)
    ),

  openHubToolDir: (id?: string) =>
    requestData(
      id ? `/api/v1/resources/tools/${encodeURIComponent(id)}/open` : '/api/v1/resources/tools/open',
      (raw) => OpenPathResponseSchema.parse(raw),
      { method: 'POST', body: {} }
    ),

  browseHubAssets: (params: {
    path?: string;
    mode?: 'tree' | 'flat';
    type?: string;
    q?: string;
    favoriteOnly?: boolean;
    limit?: number;
  } = {}) => {
    const qs = new URLSearchParams();
    if (params.path) qs.set('path', params.path);
    if (params.mode) qs.set('mode', params.mode);
    if (params.type && params.type !== 'all') qs.set('type', params.type);
    if (params.q) qs.set('q', params.q);
    if (params.favoriteOnly) qs.set('favoriteOnly', '1');
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.size > 0 ? `?${qs.toString()}` : '';
    return requestData(`/api/v1/resources/assets/browse${suffix}`, (raw) =>
      HubAssetBrowseResponseSchema.parse(raw)
    );
  },

  getHubAssetTextPreview: (relPath: string) =>
    requestData(
      `/api/v1/resources/assets/text-preview?relPath=${encodeURIComponent(relPath)}`,
      (raw) => HubAssetTextPreviewResponseSchema.parse(raw)
    ),

  buildHubAssetStreamUrl: (relPath: string) =>
    `/api/v1/resources/assets/stream?relPath=${encodeURIComponent(relPath)}`,

  updateHubAssetMeta: (input: UpdateHubAssetMetaInput) =>
    requestData('/api/v1/resources/assets/meta', (raw) => HubAssetItemResponseSchema.parse(raw), {
      method: 'PATCH',
      body: UpdateHubAssetMetaInputSchema.parse(input),
    }),

  archiveFileToHubAssets: (input: ArchiveFileToHubAssetsInput) =>
    requestData(
      '/api/v1/resources/assets/archive-file',
      (raw) => ArchiveFileToHubAssetsResponseSchema.parse(raw),
      {
        method: 'POST',
        body: ArchiveFileToHubAssetsInputSchema.parse(input),
      }
    ),

  openHubAssetDir: (relPath?: string) =>
    requestData('/api/v1/resources/assets/open', (raw) => OpenPathResponseSchema.parse(raw), {
      method: 'POST',
      body: relPath ? { relPath } : {},
    }),

  listHubSkills: () =>
    requestData('/api/v1/resources/skills', (raw) => HubSkillsListResponseSchema.parse(raw)),

  getHubSkillReadme: (name: string) =>
    requestData(`/api/v1/resources/skills/${encodeURIComponent(name)}/readme`, (raw) =>
      MarkdownContentResponseSchema.parse(raw)
    ),

  openHubSkillDir: (name?: string) =>
    requestData(
      name
        ? `/api/v1/resources/skills/${encodeURIComponent(name)}/open`
        : '/api/v1/resources/skills/open',
      (raw) => OpenPathResponseSchema.parse(raw),
      { method: 'POST', body: {} }
    ),
};
