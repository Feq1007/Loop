import { asc, eq } from 'drizzle-orm';
import {
  ERROR_CODES,
  WorkPlatformError,
  type SessionExportPayload,
  type SessionExportRun,
} from '@workplatform/shared';
import { db } from '../db/index.js';
import { agentRuns, agentRunSteps } from '../db/schema.js';
import { nowIso } from '../config.js';
import { getSessionDetail, getSessionSpaceInfo } from './session-service.js';

const SENSITIVE_KEY_RE = /secret|token|password|api_?key|authorization/i;
const MAX_EXPORT_RUNS = 40;
const PROMPT_EXCERPT_LIMIT = 800;

export function redactSensitiveText(input: string): string {
  if (!input) return input;
  return input
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]{6,}/gi, '$1[REDACTED]')
    .replace(/\bsk-[A-Za-z0-9_-]{8,}/g, '[REDACTED]')
    .replace(/\b(?:ghp|gho)_[A-Za-z0-9]{12,}/g, '[REDACTED]')
    .replace(/\bgithub_pat_[A-Za-z0-9_]{12,}/g, '[REDACTED]')
    .replace(
      /\b([A-Za-z0-9_]*(?:secret|token|password|api_?key|authorization)[A-Za-z0-9_]*)\s*([=:])\s*([^\s"',;}\]]+)/gi,
      '$1$2[REDACTED]'
    );
}

export function redactSensitiveValue(value: unknown, seen = new WeakSet<object>()): unknown {
  if (typeof value === 'string') return redactSensitiveText(value);
  if (value === null || value === undefined || typeof value !== 'object') return value;
  if (seen.has(value as object)) return '[CIRCULAR]';
  seen.add(value as object);
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveValue(item, seen));
  }
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_RE.test(key)) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = redactSensitiveValue(val, seen);
    }
  }
  return out;
}

function buildSafeFileBase(titleOrId: string, exportedAt: string): string {
  const safeName = titleOrId
    .replace(/[\\/:*?"<>|\r\n]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  const d = new Date(exportedAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = Number.isNaN(d.getTime())
    ? 'export'
    : `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  return `session-${safeName || 'untitled'}-${stamp}`;
}

function truncatePrompt(text: string, limit = PROMPT_EXCERPT_LIMIT): string {
  const cleaned = text.trim();
  if (cleaned.length <= limit) return cleaned;
  return `${cleaned.slice(0, limit)}…（已截断，原长 ${cleaned.length} 字符）`;
}

function renderExportMarkdown(payload: Omit<SessionExportPayload, 'markdown' | 'suggestedFileName'>): string {
  const { exportedAt, session, messages, parseJobs, runs, sessionSpaceFiles } = payload;
  const lines: string[] = [];

  lines.push(`# 会话诊断报告：${session.title || session.id}`);
  lines.push('');
  lines.push('## 1. 会话元信息');
  lines.push(`- **导出时间**：${exportedAt}`);
  lines.push(`- **会话 ID**：\`${session.id}\``);
  lines.push(`- **标题**：${session.title || '（未命名）'}`);
  lines.push(`- **分组**：${session.topicGroup || '（未分组）'}`);
  lines.push(`- **状态**：${session.status}`);
  lines.push(`- **频道**：${session.channel}`);
  lines.push(`- **Agent**：${session.agentProfile || '（默认）'}`);
  lines.push(`- **关联任务**：${session.taskId || '（无）'}`);
  lines.push(`- **创建时间**：${session.createdAt}`);
  lines.push(`- **更新时间**：${session.updatedAt}`);
  lines.push('');

  lines.push(`## 2. 对话消息记录（${messages.length} 条）`);
  if (messages.length === 0) {
    lines.push('（无消息）');
  } else {
    for (let i = 0; i < messages.length; i += 1) {
      const m = messages[i];
      const meta = (m.metaJson || {}) as Record<string, unknown>;
      const tags: string[] = [];
      if (typeof meta.channel === 'string' && meta.channel) tags.push(`channel=${meta.channel}`);
      if (typeof meta.parseEvent === 'string' && meta.parseEvent) tags.push(`parseEvent=${meta.parseEvent}`);
      const intentObj = meta.intent as Record<string, unknown> | undefined;
      if (intentObj && typeof intentObj.intent === 'string') tags.push(`intent=${intentObj.intent}`);
      const tagSuffix = tags.length > 0 ? ` · ${tags.join(', ')}` : '';
      lines.push(`### #${i + 1} ${m.role} · ${m.createdAt}${tagSuffix}`);
      lines.push('');
      lines.push(m.content || '（空消息）');
      if (typeof meta.parsedTitle === 'string' && meta.parsedTitle) {
        lines.push('');
        lines.push(`> 解析标题：${meta.parsedTitle}`);
      }
      if (typeof meta.parsedExcerpt === 'string' && meta.parsedExcerpt) {
        lines.push('');
        lines.push(`> 解析摘录：${meta.parsedExcerpt}`);
      }
      lines.push('');
    }
  }

  lines.push(`## 3. 解析任务记录（${parseJobs.length} 项）`);
  if (parseJobs.length === 0) {
    lines.push('（无解析任务）');
  } else {
    for (const j of parseJobs) {
      lines.push(`- \`${j.id}\` | 类型=${j.jobType} | 状态=${j.status} | 进度=${j.progress}%`);
      if (j.sourceLabel) lines.push(`  - 来源：${j.sourceLabel}`);
      if (j.resultDocumentPath) lines.push(`  - 结果路径：\`${j.resultDocumentPath}\``);
      if (j.errorMessage) lines.push(`  - 错误：${j.errorMessage}`);
    }
  }
  lines.push('');

  lines.push(`## 4. Agent 运行与步骤轨迹（${runs.length} 次）`);
  if (runs.length === 0) {
    lines.push('（无运行记录）');
  } else {
    for (const r of runs) {
      lines.push(`### Run \`${r.id}\` · ${r.agentId} · ${r.status}`);
      lines.push(`- 模式：${r.mode}${r.teamId ? ` (team=${r.teamId})` : ''} | 步数：${r.stepCount}/${r.maxSteps}`);
      lines.push(`- 起止：${r.startedAt} → ${r.finishedAt || '（未结束）'}`);
      if (r.errorMessage) lines.push(`- 错误：${r.errorMessage}`);
      if (r.summary) lines.push(`- 摘要：${r.summary}`);
      if (r.prompt) {
        lines.push('- Prompt 摘录：');
        lines.push('```text');
        lines.push(truncatePrompt(r.prompt));
        lines.push('```');
      }
      if (r.steps.length > 0) {
        lines.push('- 步骤明细：');
        for (const s of r.steps) {
          const toolPart = s.toolName ? ` tool=\`${s.toolName}\`` : '';
          const durPart = s.durationMs !== null ? ` (${s.durationMs}ms)` : '';
          lines.push(`  ${s.stepNo}. [${s.stepType}]${toolPart}${durPart} ${s.summary}`);
        }
      }
      lines.push('');
    }
  }

  lines.push(`## 5. 会话空间文件列表（${sessionSpaceFiles.length} 个）`);
  if (sessionSpaceFiles.length === 0) {
    lines.push('（无文件）');
  } else {
    for (const f of sessionSpaceFiles) {
      lines.push(`- \`${f}\``);
    }
  }
  lines.push('');
  return lines.join('\n');
}

export function buildSessionExport(sessionId: string): SessionExportPayload {
  const detail = getSessionDetail(sessionId);
  if (!detail) {
    throw new WorkPlatformError(ERROR_CODES.NOT_FOUND, `SESSION_NOT_FOUND: ${sessionId}`, 404);
  }

  const runRows = db
    .select()
    .from(agentRuns)
    .where(eq(agentRuns.sessionId, sessionId))
    .orderBy(asc(agentRuns.startedAt))
    .limit(MAX_EXPORT_RUNS)
    .all();

  const runs: SessionExportRun[] = runRows.map((row) => {
    const stepRows = db
      .select()
      .from(agentRunSteps)
      .where(eq(agentRunSteps.runId, row.id))
      .orderBy(asc(agentRunSteps.stepNo), asc(agentRunSteps.createdAt))
      .all();
    return {
      id: row.id,
      agentId: row.agentId,
      teamId: row.teamId ?? null,
      mode: row.mode,
      status: row.status,
      prompt: redactSensitiveText(row.prompt),
      stepCount: row.stepCount,
      maxSteps: row.maxSteps,
      summary: row.summary ? redactSensitiveText(row.summary) : null,
      errorMessage: row.errorMessage ? redactSensitiveText(row.errorMessage) : null,
      startedAt: row.startedAt,
      finishedAt: row.finishedAt ?? null,
      steps: stepRows.map((s) => ({
        id: s.id,
        stepNo: s.stepNo,
        stepType: s.stepType,
        toolName: s.toolName ?? null,
        summary: redactSensitiveText(s.summary),
        durationMs: s.durationMs ?? null,
        createdAt: s.createdAt,
      })),
    };
  });

  let sessionSpaceFiles: string[] = [];
  try {
    sessionSpaceFiles = getSessionSpaceInfo(sessionId).files;
  } catch {
    sessionSpaceFiles = [];
  }

  const messages = detail.messages.map((m) => ({
    ...m,
    content: redactSensitiveText(m.content),
    metaJson: m.metaJson
      ? (redactSensitiveValue(m.metaJson) as Record<string, unknown>)
      : null,
  }));

  const parseJobs = detail.parseJobs.map((j) => {
    const strOrNull = (v: unknown): string | null =>
      typeof v === 'string' && v.length > 0 ? redactSensitiveText(v) : v === '' ? '' : null;
    return {
      id: j.id,
      sessionId: j.sessionId,
      taskId: j.taskId,
      jobType: j.jobType,
      status: j.status,
      progress: j.progress,
      errorMessage: j.errorMessage ? redactSensitiveText(j.errorMessage) : null,
      sourceType: strOrNull(j.sourceType),
      sourceLabel: strOrNull(j.sourceLabel),
      workspaceKind: strOrNull(j.workspaceKind),
      workspacePath: strOrNull(j.workspacePath),
      resultDocumentPath: strOrNull(j.resultDocumentPath),
      createdAt: j.createdAt,
      updatedAt: j.updatedAt,
    };
  });

  const exportedAt = nowIso();
  const basePayload = {
    exportedAt,
    session: {
      ...detail.session,
      title: detail.session.title ? redactSensitiveText(detail.session.title) : null,
    },
    messages,
    parseJobs,
    runs,
    sessionSpaceFiles,
  };

  const markdown = redactSensitiveText(renderExportMarkdown(basePayload));
  const suggestedFileName = buildSafeFileBase(
    basePayload.session.title || basePayload.session.id,
    exportedAt
  );

  return {
    ...basePayload,
    markdown,
    suggestedFileName,
  };
}
