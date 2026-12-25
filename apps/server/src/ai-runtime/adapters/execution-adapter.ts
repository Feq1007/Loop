export type ExecutorIsolationLevel = 'none' | 'process' | 'container' | 'remote';

export interface ExecutorCapabilities {
  streaming: boolean;
  resumable: boolean;
  steerable: boolean;
  supportsSubagents: boolean;
  supportsMcp: boolean;
  supportsArtifacts: boolean;
  supportsHumanApprovalPause: boolean;
  supportsCancel: boolean;
  supportsEventCursor: boolean;
  isolation: ExecutorIsolationLevel;
  maxConcurrency: number;
  estimatedStartupLatencyMs: number;
  unitOverheadCost: number;
  automationEligible: boolean;
}

export interface AgentRunSnapshotPayload {
  snapshotId: string;
  runId: string;
  agentId: string;
  agentVersion: string;
  promptHash: string;
  systemPrompt: string;
  skills: Array<{
    id: string;
    name: string;
    version: string;
    description: string;
  }>;
  allowedTools: string[];
  modelPolicy: Record<string, unknown>;
  executionPolicy: {
    preferredExecutor: 'builtin' | 'external' | 'auto';
    maxSteps: number;
    timeoutSeconds: number;
    maxDelegations: number;
    maxParallelChildren: number;
    tokenBudget?: number;
    costBudget?: number;
  };
  outputSchema: Record<string, unknown> | null;
  contextManifest: {
    taskId?: string | null;
    sessionId?: string | null;
    memoryScope: string[];
    artifactRefs: string[];
    reviewerIsolated?: boolean;
  };
}

export interface ExecutionInput {
  runId: string;
  threadId: string;
  rootRunId: string;
  parentRunId?: string | null;
  sessionId?: string | null;
  taskId?: string | null;
  teamId?: string | null;
  mode: string;
  prompt: string;
  maxSteps: number;
  snapshot: AgentRunSnapshotPayload;
  capabilityToken?: {
    jti: string;
    token: string;
    expiresAt: string;
    allowedTools: string[];
  };
  budget?: {
    maxTokens?: number;
    maxCost?: number;
    maxSteps?: number;
  };
  metadata?: Record<string, unknown>;
}

export interface ExecutionHandle {
  executorId: string;
  externalRefId: string;
  runId: string;
  startedAt: string;
  meta?: Record<string, unknown>;
}

export interface ExecutionStatus {
  state: 'running' | 'paused' | 'waiting_approval' | 'completed' | 'failed' | 'cancelled' | 'lost';
  summary?: string;
  error?: string;
  stepCount?: number;
  lastCursor?: string;
}

export interface ExecutionEvent {
  cursor: string;
  type: string;
  summary: string;
  payload?: Record<string, unknown>;
  timestamp: string;
}

export interface ExecutionUsage {
  promptTokens: number;
  completionTokens: number;
  estimatedCost: number;
  stepsUsed: number;
  durationMs: number;
}

export interface ExecutionResult {
  status: 'succeeded' | 'failed' | 'cancelled';
  summary: string;
  structuredOutput?: Record<string, unknown> | null;
  artifacts: Array<{ id?: string; title: string; vaultPath?: string; mimeType?: string }>;
  evidence: Array<{ type: string; ref?: string; summary: string }>;
  proposedChanges: Array<Record<string, unknown>>;
  usage: ExecutionUsage;
  error?: { code: string; message: string; retryable: boolean };
}

export interface ResumeInput {
  decision?: 'approved' | 'rejected' | 'modified';
  comment?: string;
  steeringNote?: string;
  payload?: Record<string, unknown>;
}

export interface ExecutionAdapter {
  readonly id: string;
  readonly name: string;
  readonly kind: 'builtin' | 'external';
  capabilities(): Promise<ExecutorCapabilities>;
  healthCheck(): Promise<{
    healthy: boolean;
    latencyMs: number;
    detail?: string;
    binaryPath?: string | null;
  }>;
  start(input: ExecutionInput): Promise<ExecutionHandle>;
  resume(handle: ExecutionHandle, input?: ResumeInput): Promise<void>;
  steer(handle: ExecutionHandle, message: string): Promise<void>;
  cancel(handle: ExecutionHandle): Promise<void>;
  getStatus(handle: ExecutionHandle): Promise<ExecutionStatus>;
  getEvents(handle: ExecutionHandle, cursor?: string): Promise<ExecutionEvent[]>;
  collectResult(handle: ExecutionHandle): Promise<ExecutionResult>;
}
