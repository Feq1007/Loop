import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { ERROR_CODES, WorkPlatformError } from '@workplatform/shared';
import { db } from '../db/index.js';
import { aiSessions, artifacts, assets, jobs, tasks } from '../db/schema.js';
import { appendDomainEventTx, broadcastSse } from './events.js';
import { getJob, listJobs, submitJob } from './job-service.js';
import { config, isInsideDir } from '../config.js';
import { inferUrlHint, isDownloadRepoRequest } from './chat-intent-classifier.js';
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
  // 匹配标准 URL 字符，在中文 App 分享文案的汉字/全角标点/空格前自动截断
  const matches =
    String(content || '').match(/https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/gi) || [];
  const out: string[] = [];
  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;:!?)\]}'"]+$/g, '').trim();
    if (cleaned && !out.includes(cleaned)) out.push(cleaned);
  }
  return out;
}

export function isGithubRepoUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  return inferUrlHint(rawUrl.trim()).kind === 'github_repo';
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
  if (isDownloadRepoRequest(text) && !actions.includes('download_repo')) {
    actions.push('download_repo');
  }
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
  downloadRepo?: boolean;
  userMessageId?: string;
  idempotencyKey?: string;
}) {
  const source = normalizeSource(input.source);
  const fp = sourceFingerprint(source);
  const actions = [...input.requestedAction];
  const wantsRepo =
    input.downloadRepo !== undefined ? Boolean(input.downloadRepo) : actions.includes('download_repo');
  if (wantsRepo && !actions.includes('download_repo')) actions.push('download_repo');
  if (!wantsRepo) {
    const idx = actions.indexOf('download_repo');
    if (idx >= 0) actions.splice(idx, 1);
  }
  const actionKey = actions.join(',');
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
      requestedAction: actions,
      downloadRepo: wantsRepo,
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
  downloadRepo?: boolean;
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
    downloadRepo: input.downloadRepo,
    idempotencyKey: input.idempotencyKey,
  });
  return { ...out, workspace };
}

export function parseJobSummary(job: typeof jobs.$inferSelect) {
  const p = (job.paramsJson || {}) as Record<string, unknown>;
  const r = (job.resultJson || {}) as Record<string, unknown>;
  const dl = (r.download || {}) as Record<string, unknown>;
  const source = (p.source || {}) as Record<string, unknown>;
  const sourceUrl = source.type === 'url' ? String(source.url || '') : '';
  const actions = Array.isArray(p.requestedAction) ? (p.requestedAction as string[]) : [];
  const archivePath =
    typeof r.repoArchivePath === 'string' && r.repoArchivePath
      ? r.repoArchivePath
      : typeof dl.repoArchivePath === 'string' && dl.repoArchivePath
        ? dl.repoArchivePath
        : null;
  const rawArchiveBytes = r.repoArchiveBytes ?? dl.repoArchiveBytes;
  const rawArchiveFileCount = r.repoArchiveFileCount ?? dl.repoArchiveFileCount;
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
    isGithubRepo: source.type === 'url' ? isGithubRepoUrl(sourceUrl) : false,
    downloadRepo: Boolean(p.downloadRepo) || actions.includes('download_repo'),
    repoArchivePath: archivePath,
    repoArchiveBytes: typeof rawArchiveBytes === 'number' && Number.isFinite(rawArchiveBytes) ? Math.trunc(rawArchiveBytes) : null,
    repoArchiveFileCount: typeof rawArchiveFileCount === 'number' && Number.isFinite(rawArchiveFileCount) ? Math.trunc(rawArchiveFileCount) : null,
    keywords: Array.isArray(r.keywords)
      ? (r.keywords as unknown[]).filter((item): item is string => typeof item === 'string' && item.trim().length > 0).slice(0, 12)
      : undefined,
    ocrEngine: typeof r.ocrEngine === 'string' && r.ocrEngine.trim() ? r.ocrEngine.trim() : null,
    parsedSummary: typeof r.summary === 'string' && r.summary.trim() ? r.summary.trim().slice(0, 300) : null,
    sourceTitle: typeof r.title === 'string' && r.title.trim() ? r.title.trim().slice(0, 160) : null,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}

function countFilesRecursive(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  let count = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) count += countFilesRecursive(full);
    else if (entry.isFile()) count += 1;
  }
  return count;
}

export function retryParseJob(
  jobId: string,
  extraInstruction?: string,
  options?: { downloadRepo?: boolean }
) {
  const existing = getParseJob(jobId);
  if (!existing) {
    throw new WorkPlatformError(ERROR_CODES.NOT_FOUND, 'PARSE_JOB_NOT_FOUND', 404);
  }
  const params = (existing.paramsJson || {}) as Record<string, unknown>;
  const rawSource = params.source as ParseSource | undefined;
  if (!rawSource || typeof rawSource !== 'object' || !('type' in rawSource)) {
    throw new WorkPlatformError(
      ERROR_CODES.VALIDATION_ERROR,
      'INVALID_SOURCE: missing source on parse job',
      400
    );
  }

  let workspaceKind: 'session_temp' | 'task' | undefined =
    params.workspaceKind === 'task' || params.workspaceKind === 'session_temp'
      ? params.workspaceKind
      : undefined;
  let workspacePath =
    typeof params.workspacePath === 'string' && params.workspacePath.trim()
      ? params.workspacePath.trim()
      : undefined;
  let taskVaultPath: string | null = null;
  let sessionId = existing.sessionId || '';
  let taskId = existing.taskId || null;

  if (existing.sessionId && (!workspaceKind || !workspacePath)) {
    const ws = getSessionWorkspace({
      sessionId: existing.sessionId,
      taskId: existing.taskId || undefined,
    });
    workspaceKind = ws.workspaceKind;
    workspacePath = ws.workspacePath;
    taskVaultPath = ws.taskVaultPath;
    sessionId = ws.sessionId;
    taskId = ws.taskId;
  } else if (taskId) {
    const task = db.select().from(tasks).where(eq(tasks.id, taskId)).get();
    if (task) {
      taskVaultPath = task.vaultPath;
      if (!workspacePath) workspacePath = task.vaultPath;
      if (!workspaceKind) workspaceKind = 'task';
    }
  }

  if (!workspacePath || !workspaceKind) {
    throw new WorkPlatformError(
      ERROR_CODES.VALIDATION_ERROR,
      'INVALID_SOURCE: missing workspacePath on parse job',
      400
    );
  }

  const baseInstruction = String(params.instruction || '').trim() || '下载并分析该内容';
  const extra = String(extraInstruction || '').trim();
  const instruction = extra ? `${baseInstruction}\n补充要求：${extra}` : baseInstruction;
  const requestedAction =
    Array.isArray(params.requestedAction) && params.requestedAction.length > 0
      ? (params.requestedAction as string[]).filter((item) => typeof item === 'string' && item.trim())
      : ['download', 'analyze'];
  const existingDownloadRepo =
    Boolean(params.downloadRepo) || requestedAction.includes('download_repo');
  const nextDownloadRepo =
    options?.downloadRepo !== undefined ? Boolean(options.downloadRepo) : existingDownloadRepo;

  const out = createParseJobForSource({
    sessionId: existing.sessionId || undefined,
    taskId,
    workspaceKind,
    workspacePath,
    source: rawSource,
    instruction,
    requestedAction,
    downloadRepo: nextDownloadRepo,
  });

  const workspace = {
    sessionId,
    taskId,
    taskVaultPath,
    workspaceKind,
    workspacePath,
  };
  const summary = parseJobSummary(out.job);

  if (existing.sessionId) {
    broadcastSse('parse_job.created', {
      sessionId: existing.sessionId,
      jobs: [summary],
    });
  }

  return {
    job: out.job,
    reused: out.reused,
    workspace,
    summary,
  };
}

export function deleteParseJob(jobId: string): {
  deleted: true;
  jobId: string;
  deletedFilesCount: number;
  sessionId: string | null;
} {
  const existing = getParseJob(jobId);
  if (!existing) {
    throw new WorkPlatformError(ERROR_CODES.NOT_FOUND, 'PARSE_JOB_NOT_FOUND', 404);
  }

  const params = (existing.paramsJson || {}) as Record<string, unknown>;
  const result = (existing.resultJson || {}) as Record<string, unknown>;
  const workspacePath = String(result.workspacePath || params.workspacePath || '').trim();

  let deletedFilesCount = 0;
  if (workspacePath && /^[A-Za-z0-9_-]+$/.test(jobId)) {
    const cleanWorkspace = workspacePath.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    const relJobDir = path.posix.join(cleanWorkspace, 'parse', jobId);
    const absJobDir = resolveVaultRel(relJobDir);
    const normalizedAbs = absJobDir.replace(/\\/g, '/');
    const expectedSuffix = `/parse/${jobId}`;
    if (isInsideDir(config.vaultRoot, absJobDir) && normalizedAbs.endsWith(expectedSuffix)) {
      if (fs.existsSync(absJobDir)) {
        deletedFilesCount = countFilesRecursive(absJobDir);
        fs.rmSync(absJobDir, { recursive: true, force: true });
      }
    }
  }

  db.transaction((tx) => {
    tx.delete(jobs).where(eq(jobs.id, jobId)).run();
    appendDomainEventTx(tx, {
      aggregateType: 'job',
      aggregateId: jobId,
      aggregateVersion: 1,
      eventType: 'parse_job.deleted',
      actorType: 'user',
      actorId: 'user',
      payload: {
        jobId,
        sessionId: existing.sessionId,
        taskId: existing.taskId,
        deletedFilesCount,
      },
    });
  });

  broadcastSse('parse_job.deleted', {
    jobId,
    sessionId: existing.sessionId,
    taskId: existing.taskId,
    deletedFilesCount,
  });

  return {
    deleted: true as const,
    jobId,
    deletedFilesCount,
    sessionId: existing.sessionId,
  };
}
