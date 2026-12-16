import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { tasks, acceptanceCriteria, acceptanceEvidence, artifacts } from '../db/schema.js';
import { config, isInsideDir } from '../config.js';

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
    `version: ${task.version}`,
    `vault_path: ${task.vaultPath}`,
    '',
    '## Goal',
    task.goalNote || task.title,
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
    '',
  ].join('\n');

  atomicWrite(path.join(fullDir, 'README.md'), readme);
  atomicWrite(path.join(fullDir, 'CONTEXT.md'), contextMd);
}
