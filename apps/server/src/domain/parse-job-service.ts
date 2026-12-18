import crypto from 'node:crypto';
import fs from 'node:fs';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { aiSessions, artifacts, assets, jobs, tasks } from '../db/schema.js';
import { getJob, listJobs, submitJob } from './job-service.js';
import { config, isInsideDir } from '../config.js';
import {
  ensureSessionSpace,
  getSessionSpaceRel,
  isInsideSessionSpace,
  isInsideTaskSpace,
  resolveVaultRel,
} from './session-workspace-service.js';

export type ParseSource =
  | { type: 'url'; url: string; title?: string }
  | {
      type: 'attachment';
      assetId?: string;
      vaultPath: string;
      fileName: string;
      mimeType?: string;
      sizeBytes?: number;
    }
  | {
      type: 'vault_file';
      assetId?: string;
      artifactId?: string;
      vaultPath: string;
      fileName?: string;
      mimeType?: string;
    };

export interface ParseAttachmentInput {
  assetId?: string;
  vaultPath?: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
}

export function extractUrls(content: string): string[] {
  const matches = String(content || '').match(/https?:\/\/[^\s<>"'\u3000）】》]+/gi) || [];
  const out: string[] = [];
  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;:!?，。；：！？)\]}>]+$/g, '').trim();
    if (cleaned && !out.includes(cleaned)) out.push(cleaned);
  }
  return out;
}

export function extractRequestedActions(content: string): string[] {
  const text = String(content || '');
  const actions = ['download', 'analyze'];
  if (/只下载|仅下载|不要分析|不用分析|先别分析/.test(text)) {
    const idx = actions.indexOf('analyze');
    if (idx >= 0) actions.splice(idx, 1);
  }
  if (/转写|转录|语音识别|\basr\b/i.test(text) && !actions.includes('transcribe')) actions.push('transcribe');
  if (/拉片|拆解/.test(text) && !actions.includes('breakdown')) actions.push('breakdown');
  if (/ocr|识图|提取文字|文字提取/i.test(text) && !actions.includes('ocr')) actions.push('ocr');
  return actions;
}

function normalizeSource(source: ParseSource): ParseSource {
  if (source.type === 'url') {
    try {
      const u = new URL(source.url);
      u.hash = '';
      return { type: 'url', url: u.toString().replace(/\/$/, '') };
    } catch {
      throw new Error(`INVALID_SOURCE: invalid url ${source.url}`);
    }
  }
  const rel = source.vaultPath.replace(/\\/g, '/').replace(/^\/+/, '');
  return { ...source, vaultPath: rel };
}

export function sourceFingerprint(source: ParseSource): string {
  const normalized = normalizeSource(source);
  const basis =
    normalized.type === 'url'
      ? `url:${normalized.url}`
      : `file:${normalized.vaultPath}`;
  return crypto.createHash('sha1').update(basis).digest('hex');
}

function sourceTitle(source: ParseSource): string {
  if (source.type === 'url') return source.title || source.url;
  return source.fileName || source.vaultPath;
}

export function sourceLabel(source: ParseSource): string {
  if (source.type === 'url') return source.url;
  return source.vaultPath;
}

function attachmentFromDb(assetRow: typeof assets.$inferSelect): ParseSource {
  return {
    type: 'attachment',
    assetId: assetRow.id,
    vaultPath: assetRow.vaultPath,
    fileName: assetRow.title,
    mimeType: assetRow.mimeType || undefined,
    sizeBytes: undefined,
  };
}

function resolveAttachmentInput(input: ParseAttachmentInput): ParseSource {
  let assetRow: typeof assets.$inferSelect | undefined;
  if (input.assetId) {
    assetRow = db.select().from(assets).where(eq(assets.id, input.assetId)).get();
    if (!assetRow) throw new Error(`INVALID_SOURCE: asset not found ${input.assetId}`);
  }
  const vaultPath = (input.vaultPath || assetRow?.vaultPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!vaultPath) throw new Error('INVALID_SOURCE: attachment requires assetId or vaultPath');
  const full = resolveVaultRel(vaultPath);
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
    throw new Error(`INVALID_SOURCE: attachment file not found ${vaultPath}`);
  }
  return {
    type: 'attachment',
    assetId: input.assetId || assetRow?.id,
    vaultPath,
    fileName: input.fileName || assetRow?.title || vaultPath.split('/').pop() || 'attachment',
    mimeType: input.mimeType || assetRow?.mimeType || undefined,
    sizeBytes: input.sizeBytes,
  };
}

/**
 * 提取消息中的来源并校验附件归属：
 * - URL：自动提取；
 * - 附件：必须位于当前会话临时空间、当前任务空间，或为已有 asset/artifact 记录（只读引用）。
 */
export function extractParseSources(input: {
  sessionId: string;
  taskVaultPath?: string | null;
  content: string;
  attachments?: ParseAttachmentInput[];
}): { sources: ParseSource[]; requestFailure?: string } {
  const sources: ParseSource[] = [];
  const seen = new Set<string>();

  for (const url of extractUrls(input.content)) {
    const src: ParseSource = { type: 'url', url };
    const fp = sourceFingerprint(src);
    if (!seen.has(fp)) {
      seen.add(fp);
      sources.push(normalizeSource(src));
    }
  }

  for (const att of input.attachments || []) {
    const src = normalizeSource(resolveAttachmentInput(att));
    if (src.type === 'url') continue;
    const fp = sourceFingerprint(src);
    if (seen.has(fp)) continue;
    const vaultPath = src.vaultPath;
    const taskSpaceOk = input.taskVaultPath ? isInsideTaskSpace(input.taskVaultPath, vaultPath) : false;
    const sessionSpaceOk = isInsideSessionSpace(input.sessionId, vaultPath);
    const knownAsset = db.select().from(assets).where(eq(assets.vaultPath, vaultPath)).get();
    const knownArtifact = db.select().from(artifacts).where(eq(artifacts.vaultPath, vaultPath)).get();
    if (!sessionSpaceOk && !taskSpaceOk && !knownAsset && !knownArtifact) {
      throw new Error(`INVALID_SOURCE: attachment is outside session/task workspace: ${vaultPath}`);
    }
    seen.add(fp);
    sources.push(src);
  }

  return { sources };
}

export function getSessionWorkspace(input: {
  sessionId: string;
  taskId?: string | null;
}): { sessionId: string; taskId: string | null; taskVaultPath: string | null; workspaceKind: 'session_temp' | 'task'; workspacePath: string } {
  const session = db.select().from(aiSessions).where(eq(aiSessions.id, input.sessionId)).get();
  if (!session) throw new Error(`SESSION_NOT_FOUND: ${input.sessionId}`);
  const taskId = input.taskId || session.taskId || null;
  if (taskId) {
    const task = db.select().from(tasks).where(eq(tasks.id, taskId)).get();
    if (!task) throw new Error(`TASK_NOT_FOUND: ${taskId}`);
    return {
      sessionId: session.id,
      taskId: task.id,
      taskVaultPath: task.vaultPath,
      workspaceKind: 'task',
      workspacePath: task.vaultPath,
    };
  }
  const workspacePath = ensureSessionSpace(session.id);
  return {
    sessionId: session.id,
    taskId: null,
    taskVaultPath: null,
    workspaceKind: 'session_temp',
    workspacePath,
  };
}

export function listParseJobs(filter?: {
  sessionId?: string;
  taskId?: string;
  status?: string;
  limit?: number;
}) {
  let rows = listJobs(filter?.taskId, filter?.sessionId).filter((j) => j.jobType === 'content.parse');
  if (filter?.status) rows = rows.filter((j) => j.status === filter.status);
  if (filter?.limit) rows = rows.slice(0, filter.limit);
  return rows;
}

export function getParseJob(jobId: string) {
  const job = getJob(jobId);
  if (!job || job.jobType !== 'content.parse') return null;
  return job;
}

export function createParseJobForSource(input: {
  sessionId?: string;
  taskId?: string | null;
  workspaceKind: 'session_temp' | 'task';
  workspacePath: string;
  source: ParseSource;
  instruction: string;
  requestedAction: string[];
  userMessageId?: string;
  idempotencyKey?: string;
}) {
  const source = normalizeSource(input.source);
  const fp = sourceFingerprint(source);
  const actionKey = input.requestedAction.join(',');
  const existing = listParseJobs({
    sessionId: input.sessionId,
    taskId: input.taskId || undefined,
    limit: 200,
  }).find((j) => {
    if (j.status !== 'queued' && j.status !== 'running') return false;
    const p = (j.paramsJson || {}) as Record<string, unknown>;
    return p.sourceFingerprint === fp && Array.isArray(p.requestedAction) && (p.requestedAction as string[]).join(',') === actionKey;
  });
  if (existing) return { job: existing, reused: true };

  const job = submitJob({
    taskId: input.taskId || undefined,
    sessionId: input.sessionId,
    jobType: 'content.parse',
    params: {
      source,
      sourceFingerprint: fp,
      instruction: input.instruction,
      requestedAction: input.requestedAction,
      sessionId: input.sessionId || null,
      userMessageId: input.userMessageId || null,
      workspaceKind: input.workspaceKind,
      workspacePath: input.workspacePath,
    },
    onCompleteEvent: 'content.parse_ready',
    onFailedEvent: 'content.parse_failed',
    idempotencyKey: input.idempotencyKey,
  });
  return { job, reused: false };
}

export function createParseJobsFromRequest(input: {
  sessionId?: string;
  taskId?: string;
  source: ParseSource;
  instruction?: string;
  requestedAction?: string[];
  idempotencyKey?: string;
}) {
  if (!input.sessionId && !input.taskId) {
    throw new Error('INVALID_SOURCE: sessionId or taskId is required');
  }
  if (!input.source) throw new Error('INVALID_SOURCE: source is required');

  let sessionId = input.sessionId;
  let session: typeof aiSessions.$inferSelect | undefined;
  if (sessionId) {
    session = db.select().from(aiSessions).where(eq(aiSessions.id, sessionId)).get();
    if (!session) throw new Error(`SESSION_NOT_FOUND: ${sessionId}`);
  }

  let workspace: ReturnType<typeof getSessionWorkspace>;
  if (sessionId) {
    workspace = getSessionWorkspace({ sessionId, taskId: input.taskId });
  } else if (input.taskId) {
    const task = db.select().from(tasks).where(eq(tasks.id, input.taskId)).get();
    if (!task) throw new Error(`TASK_NOT_FOUND: ${input.taskId}`);
    workspace = {
      sessionId: '',
      taskId: task.id,
      taskVaultPath: task.vaultPath,
      workspaceKind: 'task',
      workspacePath: task.vaultPath,
    };
  } else {
    throw new Error('INVALID_SOURCE');
  }

  const normalized = normalizeSource(input.source);
  if (normalized.type === 'attachment' || normalized.type === 'vault_file') {
    const vaultPath = normalized.vaultPath;
    const allowed =
      (workspace.taskVaultPath ? isInsideTaskSpace(workspace.taskVaultPath, vaultPath) : false) ||
      (sessionId ? isInsideSessionSpace(sessionId, vaultPath) : false) ||
      Boolean(db.select().from(assets).where(eq(assets.vaultPath, vaultPath)).get()) ||
      Boolean(db.select().from(artifacts).where(eq(artifacts.vaultPath, vaultPath)).get());
    if (!allowed) {
      throw new Error(`INVALID_SOURCE: attachment is outside session/task workspace: ${vaultPath}`);
    }
    if (!fs.existsSync(resolveVaultRel(vaultPath))) {
      throw new Error(`INVALID_SOURCE: source file not found ${vaultPath}`);
    }
  } else if (normalized.type === 'url') {
    // SSRF 的最终校验在 Worker 下载前执行；此处做基础协议/主机校验。
    const parsed = new URL(normalized.url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`UNSUPPORTED_URL_SCHEME: ${parsed.protocol}`);
    }
  }

  const instruction = (input.instruction || '').trim() || '下载并分析该内容';
  const actions = input.requestedAction && input.requestedAction.length > 0
    ? input.requestedAction
    : extractRequestedActions(instruction);
  const out = createParseJobForSource({
    sessionId: workspace.sessionId || undefined,
    taskId: workspace.taskId,
    workspaceKind: workspace.workspaceKind,
    workspacePath: workspace.workspacePath,
    source: normalized,
    instruction,
    requestedAction: actions,
    idempotencyKey: input.idempotencyKey,
  });
  return { ...out, workspace };
}

export function parseJobSummary(job: typeof jobs.$inferSelect) {
  const p = (job.paramsJson || {}) as Record<string, unknown>;
  const r = (job.resultJson || {}) as Record<string, unknown>;
  const source = (p.source || {}) as Record<string, unknown>;
  return {
    id: job.id,
    status: job.status,
    progress: job.progress,
    jobType: job.jobType,
    sessionId: job.sessionId,
    taskId: job.taskId,
    sourceType: source.type || null,
    sourceLabel: source.type === 'url' ? source.url : source.vaultPath || null,
    workspaceKind: p.workspaceKind || null,
    workspacePath: p.workspacePath || r.workspacePath || null,
    resultDocumentPath: r.parsedDocumentPath || null,
    errorMessage: job.errorMessage,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}
