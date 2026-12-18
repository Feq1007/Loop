import crypto from 'node:crypto';
import { ulid } from 'ulid';
import { db } from '../../db/index.js';
import { agentRunSnapshots } from '../../db/schema.js';
import { nowIso } from '../../config.js';
import {
  getRuntimeAgent,
  listAllRuntimeTools,
  listRuntimeSkills,
} from '../../domain/runtime-registry-service.js';
import { listMcpTools } from '../../mcp/server.js';
import type { AgentRunSnapshotPayload } from '../../ai-runtime/adapters/execution-adapter.js';

export interface BuildSnapshotInput {
  runId: string;
  agentId: string;
  preferredExecutor?: 'builtin' | 'external' | 'auto';
  allowedToolsOverride?: string[];
  skillRefsOverride?: string[];
  taskId?: string | null;
  sessionId?: string | null;
  memoryScope?: string[];
  artifactRefs?: string[];
  reviewerIsolated?: boolean;
  maxSteps?: number;
  tokenBudget?: number;
  costBudget?: number;
  outputSchema?: Record<string, unknown> | null;
}

/**
 * 在 Run 创建瞬间冻结不可变的 AgentRunSnapshot，保证后续热更新不影响运行中任务且历史 100% 可复现。
 */
export function buildAndFreezeRunSnapshot(input: BuildSnapshotInput): AgentRunSnapshotPayload {
  const agent = getRuntimeAgent(input.agentId);
  const allSkills = listRuntimeSkills();
  const allTools = listAllRuntimeTools(listMcpTools()).map((t) => t.name);

  const requestedSkillIds = input.skillRefsOverride ?? agent?.skills ?? [];
  const resolvedSkills = allSkills
    .filter((s) => requestedSkillIds.includes(s.id))
    .map((s) => ({
      id: s.id,
      name: s.name,
      version: '1.0.0',
      description: s.description,
    }));

  const agentTools =
    agent?.tools && agent.tools.length > 0 && !agent.tools.includes('*')
      ? agent.tools
      : allTools;

  const allowedTools = input.allowedToolsOverride
    ? input.allowedToolsOverride.filter((t) => agentTools.includes(t) || agentTools.length === 0)
    : agentTools;

  const systemPrompt = agent?.systemPrompt || `You are ${input.agentId}, an AI Workbench agent.`;
  const promptMaterial = JSON.stringify({
    agentId: input.agentId,
    systemPrompt,
    skills: resolvedSkills.map((s) => `${s.id}@${s.version}`),
    allowedTools: [...allowedTools].sort(),
  });
  const promptHash = crypto.createHash('sha256').update(promptMaterial).digest('hex').slice(0, 24);

  const snapshotId = `snap_${ulid()}`;
  const executionPolicy = {
    preferredExecutor: input.preferredExecutor || 'auto',
    maxSteps: input.maxSteps || agent?.budget?.maxSteps || 12,
    timeoutSeconds: agent?.budget?.maxRuntimeSeconds || 300,
    maxDelegations: 6,
    maxParallelChildren: 3,
    tokenBudget: input.tokenBudget ?? 60_000,
    costBudget: input.costBudget ?? 0.5,
  };

  const modelPolicy = {
    preferredProvider: 'openai-compatible',
    preferredModel: agent?.modelSlot || 'default',
    temperature: 0.3,
  };

  const contextManifest = {
    taskId: input.taskId || null,
    sessionId: input.sessionId || null,
    memoryScope: input.memoryScope || ['global'],
    artifactRefs: input.artifactRefs || [],
    reviewerIsolated: Boolean(input.reviewerIsolated),
  };

  db.insert(agentRunSnapshots)
    .values({
      id: snapshotId,
      runId: input.runId,
      agentId: input.agentId,
      agentVersion: '1.0.0',
      promptHash,
      systemPrompt,
      skillsJson: resolvedSkills,
      toolsJson: allowedTools,
      modelPolicyJson: modelPolicy,
      executionPolicyJson: executionPolicy,
      outputSchemaJson: input.outputSchema || null,
      contextManifestJson: contextManifest,
      createdAt: nowIso(),
    })
    .run();

  return {
    snapshotId,
    runId: input.runId,
    agentId: input.agentId,
    agentVersion: '1.0.0',
    promptHash,
    systemPrompt,
    skills: resolvedSkills,
    allowedTools,
    modelPolicy,
    executionPolicy,
    outputSchema: input.outputSchema || null,
    contextManifest,
  };
}
