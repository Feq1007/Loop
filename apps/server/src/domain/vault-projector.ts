import fs from 'node:fs';
import path from 'node:path';
import { eq, inArray, and } from 'drizzle-orm';
import { ERROR_CODES, WorkPlatformError, type TaskHandoff } from '@workplatform/shared';
import { db } from '../db/index.js';
import {
  tasks,
  acceptanceCriteria,
  acceptanceEvidence,
  artifacts,
  goals,
  goalTasks,
  memories,
  pluginRecords,
} from '../db/schema.js';
import { config, isInsideDir, nowIso } from '../config.js';
import { getPluginById } from '../plugins/plugin-registry.js';

function atomicWrite(filePath: string, content: string) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, content, 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

/**
 * 单向投影：根据 SQLite 真相源，原子生成任务目录下的 README.md 与 CONTEXT.md
 * 双轨并行保护：默认 VAULT_PROJECTION_MODE=v3_only，跳过历史导入任务的目录写入，防止覆盖 v2 旧文件。
 */
export function projectTaskToVault(taskId: string) {
  if (config.vaultProjectionMode === 'disabled') return;

  const task = db.select().from(tasks).where(eq(tasks.id, taskId)).get();
  if (!task) return;

  if (config.vaultProjectionMode === 'v3_only' && task.createdBy === 'legacy_migration') {
    return;
  }

  const fullDir = path.resolve(config.vaultRoot, task.vaultPath);
  if (!isInsideDir(config.vaultRoot, fullDir)) {
    throw new Error(`Security violation: vaultPath escapes VAULT_ROOT (${task.vaultPath})`);
  }

  const criteriaList = db
    .select()
    .from(acceptanceCriteria)
    .where(eq(acceptanceCriteria.taskId, taskId))
    .all();

  const evidenceByCriteria = new Map<string, (typeof acceptanceEvidence.$inferSelect)[]>();
  for (const c of criteriaList) {
    const evs = db
      .select()
      .from(acceptanceEvidence)
      .where(eq(acceptanceEvidence.criteriaId, c.id))
      .all();
    evidenceByCriteria.set(c.id, evs);
  }

  const artifactList = db.select().from(artifacts).where(eq(artifacts.taskId, taskId)).all();

  const ownerPlugin = task.ownerPluginId ? getPluginById(task.ownerPluginId) : null;
  const pipelineRecord = ownerPlugin
    ? db
        .select()
        .from(pluginRecords)
        .where(
          and(
            eq(pluginRecords.pluginId, ownerPlugin.id),
            eq(pluginRecords.recordType, 'pipeline_state'),
            eq(pluginRecords.taskId, taskId)
          )
        )
        .get()
    : null;
  const rawStageMap = (pipelineRecord?.dataJson?.stages ?? {}) as Record<
    string,
    { done?: boolean; summary?: string | null; evidenceRef?: string | null }
  >;
  const pipelineStages = ownerPlugin?.pipeline?.stages ?? [];
  const nextPendingStage = pipelineStages.find((s) => !rawStageMap[s.stageId]?.done) ?? null;

  const goalLinks = db.select().from(goalTasks).where(eq(goalTasks.taskId, taskId)).all();
  const linkedGoals = goalLinks
    .map((link) => db.select().from(goals).where(eq(goals.id, link.goalId)).get())
    .filter((g): g is NonNullable<typeof g> => Boolean(g));

  const memoryScopes = task.ownerPluginId ? ['global', task.ownerPluginId] : ['global'];
  const relevantMemories = db
    .select()
    .from(memories)
    .where(
      and(
        eq(memories.confirmationStatus, 'user_confirmed'),
        inArray(memories.scope, memoryScopes)
      )
    )
    .all()
    .slice(0, 5);

  const readme = [
    `# ${task.displayCode} · ${task.title}`,
    '',
    `> **自动投影文档**：由 WorkPlatform v3 Core 生成，请勿直接编辑结构化字段。`,
    '',
    `- **分类**：\`${task.categoryDir}\``,
    `- **状态**：\`${task.status}\`（闭环状态：\`${task.closureStatus}\` · 版本 v${task.version}）`,
    `- **标签**：${(task.tagsJson || []).map((t) => `\`${t}\``).join(' ') || '无'}`,
    `- **更新时间**：${task.updatedAt}`,
    task.sourceTaskId ? `- **来源 Idea**：\`${task.sourceTaskId}\`` : '',
    task.promotedToTaskId ? `- **已转化为**：\`${task.promotedToTaskId}\`` : '',
    '',
    '## 目标与进展',
    task.goalNote || '_暂无目标说明_',
    '',
    task.progress ? `**当前进展**：${task.progress}` : '',
    '',
    '## 待办清单',
    ...(task.todosJson?.length
      ? task.todosJson.map((td) => `- [${td.done ? 'x' : ' '}] ${td.text}`)
      : ['- _暂无待办_']),
    '',
    '## 闭环验收标准与证据',
    ...(criteriaList.length
      ? criteriaList.map((c) => {
          const evs = evidenceByCriteria.get(c.id) || [];
          const accepted = evs.some((e) => e.verificationStatus === 'accepted');
          const evNote = evs.map((e) => `${e.evidenceType}:${e.summary || e.evidenceRef || ''}`).join('; ');
          return `- [${accepted ? 'x' : ' '}] **${c.title}**${evNote ? ` （证据：${evNote}）` : ''}`;
        })
      : ['- _未设置验收标准_']),
    '',
    '## 产物清单',
    ...(artifactList.length
      ? artifactList.map((a) => `- **${a.title}** (\`${a.artifactType}\`) → \`${a.vaultPath}\``)
      : ['- _暂无登记产物_']),
    '',
    task.closureSummary ? `## 闭环总结\n\n${task.closureSummary}\n` : '',
  ].join('\n');

  const contextMd = [
    `# AGENT CONTEXT · ${task.displayCode}`,
    '',
    `task_id: ${task.id}`,
    `category: ${task.categoryDir}`,
    `status: ${task.status}`,
    `closure_type: ${task.closureType}`,
    `version: ${task.version}`,
    `vault_path: ${task.vaultPath}`,
    task.ownerPluginId ? `owner_plugin: ${task.ownerPluginId}` : '',
    '',
    '## Goal',
    task.goalNote || task.title,
    '',
    '## Linked Goals',
    ...(linkedGoals.length
      ? linkedGoals.map((g) => `- ${g.title} (\`${g.id}\`)`)
      : ['- None']),
    '',
    '## Acceptance Criteria',
    ...(criteriaList.length
      ? criteriaList.map((c) => {
          const evs = evidenceByCriteria.get(c.id) || [];
          const accepted = evs.some((e) => e.verificationStatus === 'accepted');
          return `- [${accepted ? 'x' : ' '}] ${c.title} (\`${c.kind}\`)`;
        })
      : ['- None']),
    '',
    '## Confirmed Memories',
    ...(relevantMemories.length
      ? relevantMemories.map((m) => `- [${m.scope}/${m.type}] ${m.content}`)
      : ['- None']),
    '',
    '## References',
    ...(task.referencesJson?.length
      ? task.referencesJson.map((r) => `- ${r.title || r.url}: ${r.url} ${r.note ? `(${r.note})` : ''}`)
      : ['- None']),
    '',
    '## Key Conclusions',
    ...(task.conclusionsJson?.length ? task.conclusionsJson.map((c) => `- ${c}`) : ['- None']),
    '',
    '## Artifacts',
    ...(artifactList.length
      ? artifactList.map((a) => `- [${a.artifactType}] ${a.title}: ${a.vaultPath}`)
      : ['- None']),
    ...(pipelineStages.length
      ? [
          '',
          '## Spoke Pipeline',
          `plugin: ${ownerPlugin!.id} (${ownerPlugin!.name})`,
          nextPendingStage ? `current_stage: ${nextPendingStage.stageId} (${nextPendingStage.name})` : 'current_stage: all_done',
          ...pipelineStages.map((s) => {
            const st = rawStageMap[s.stageId];
            const mark = st?.done ? 'x' : ' ';
            const extras = [st?.summary, st?.evidenceRef].filter(Boolean).join(' | ');
            return `- [${mark}] ${s.stageId} · ${s.name} (closure: ${s.defaultClosureType})${extras ? ` — ${extras}` : ''}`;
          }),
        ]
      : []),
    '',
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');

  atomicWrite(path.join(fullDir, 'README.md'), readme);
  atomicWrite(path.join(fullDir, 'CONTEXT.md'), contextMd);
}

/**
 * 为外部 Agent（Antigravity / Claude Code / DeepSeek Harness 等）生成标准 MCP 交接包。
 * 严禁在 prompt 中嵌入任何真实密钥值。
 */
export function buildExternalAgentHandoff(taskId: string): TaskHandoff {
  const task = db.select().from(tasks).where(eq(tasks.id, taskId)).get();
  if (!task || task.deletedAt) {
    throw new WorkPlatformError(ERROR_CODES.NOT_FOUND, `TASK_NOT_FOUND: ${taskId}`, 404);
  }

  projectTaskToVault(taskId);

  const normalizedVaultPath = task.vaultPath.replaceAll('\\', '/').replace(/\/+$/, '');
  const contextPath = `${normalizedVaultPath}/CONTEXT.md`;
  const mcpEndpoint = `http://127.0.0.1:${config.port}/mcp`;
  const projectedAt = nowIso();

  const handoffPrompt = [
    `请通过 WorkPlatform MCP 接力执行以下任务：`,
    `- task_id: ${task.id}`,
    `- display_code: ${task.displayCode}`,
    `- title: ${task.title}`,
    `- category: ${task.categoryDir}`,
    `- closure_type: ${task.closureType}`,
    `- CONTEXT.md: ${contextPath}`,
    `- MCP Endpoint: ${mcpEndpoint}`,
    ``,
    `鉴权说明：调用 MCP 时请在请求头携带 \`X-Capability-Token\`（或受信任环境的 \`X-Internal-Secret\`），请勿在日志或产出中记录密钥值。`,
    ``,
    `建议调用流程：`,
    `1. [R0] 读取上下文与约束：阅读上述 CONTEXT.md，或调用 \`workbench.tasks.list\` / \`workbench.memory.search\``,
    `2. [R1] 上报中间进度、产物与证据：调用 \`workbench.tasks.update_progress\`、\`workbench.artifacts.register\`、\`workbench.tasks.add_evidence\``,
    `3. [R2/R3] 提交闭环或审批提案：调用 \`workbench.tasks.complete_closure\` 或 \`workbench.approvals.submit_proposal\`（写操作受 ToolGateway 审批闸门保护）`,
  ].join('\n');

  return {
    taskId: task.id,
    displayCode: task.displayCode,
    title: task.title,
    vaultPath: normalizedVaultPath,
    contextPath,
    mcpEndpoint,
    handoffPrompt,
    projectedAt,
  };
}
