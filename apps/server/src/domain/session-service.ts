import fs from 'node:fs';
import path from 'node:path';
import { ulid } from 'ulid';
import { asc, desc, eq } from 'drizzle-orm';
import { ERROR_CODES, WorkPlatformError, type UpdateSessionInput } from '@workplatform/shared';
import { db } from '../db/index.js';
import { aiMessages, aiSessions, artifacts, jobs, tasks } from '../db/schema.js';
import { nowIso } from '../config.js';
import { appendDomainEventTx, broadcastSse } from './events.js';
import { createIdeaTask, promoteIdeaTask, registerArtifact } from './task-service.js';
import {
  getActiveRunForSession,
  interruptAgentRun,
  listAgentRuns,
  startAgentRun,
} from './runtime-run-service.js';
import {
  createParseJobForSource,
  extractParseSources,
  extractRequestedActions,
  extractUrls,
  getParseJob,
  getSessionWorkspace,
  listParseJobs,
  parseJobSummary,
  type ParseAttachmentInput,
  type ParseSource,
} from './parse-job-service.js';
import {
  cleanupSessionSpace,
  ensureSessionSpace,
  getSessionSpaceAbs,
  getSessionSpaceRel,
  moveSessionSpaceToTask,
  resolveVaultRel,
  rollbackMoves,
  rewriteJsonPathPrefix,
  rewritePathInText,
  toVaultRel,
} from './session-workspace-service.js';

const DEEP_TRIGGERS = [
  '搜索',
  '查一下',
  '调研',
  '对比',
  '拆解',
  '怎么做好',
  '切入点',
  '系列',
  '大纲',
  '深入',
  '展开',
  '分析一下',
  '下载',
  '抓取',
  '拉片',
  '总结这个',
  '读取链接',
  '帮我',
  '执行',
  '排期',
  '写代码',
  '团队',
  '委派',
];

const MAX_SESSION_ATTACHMENT_BYTES = 15 * 1024 * 1024;

function shouldEscalateToDeepWorker(
  content: string,
  forceDeep?: boolean,
  agentId?: string,
  teamId?: string
): boolean {
  if (forceDeep || agentId || teamId) return true;
  if (content.length >= 90) return true;
  return DEEP_TRIGGERS.some((kw) => content.includes(kw));
}

function extractUrl(text: string): string | undefined {
  const m = text.match(/https?:\/\/[^\s)]+/);
  return m ? m[0] : undefined;
}

function isStatusQuery(text: string): boolean {
  const s = String(text || '').trim();
  if (!s || s.length > 80) return false;
  return /(解析|任务).*(进度|状态|好了|完成|到哪)|进度|好了吗|完成了吗|还在解析|还在处理|解析好了吗/.test(s);
}

function safeAttachmentName(fileName: string): string {
  const base = path.basename(String(fileName || 'attachment').replace(/\\/g, '/'));
  const cleaned = base.replace(/[\\/:*?"<>|\r\n]+/g, '_').replace(/\s+/g, '_').slice(0, 90);
  return cleaned.replace(/^\.+/, '') || 'attachment';
}

function guessMimeType(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  const map: Record<string, string> = {
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
    '.mkv': 'video/x-matroska',
    '.webm': 'video/webm',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.m4a': 'audio/mp4',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.pdf': 'application/pdf',
    '.md': 'text/markdown',
    '.txt': 'text/plain',
    '.json': 'application/json',
    '.csv': 'text/csv',
    '.html': 'text/html',
    '.htm': 'text/html',
  };
  return map[ext] || 'application/octet-stream';
}

function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function artifactTypeForSource(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (['.mp4', '.mov', '.mkv', '.webm', '.avi', '.m4v', '.flv'].includes(ext)) return 'video';
  if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp'].includes(ext)) return 'image';
  if (['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg'].includes(ext)) return 'audio';
  return 'download';
}

function registerMaterializedArtifacts(
  sessionId: string,
  task: typeof tasks.$inferSelect
): { registered: number; warnings: string[] } {
  const existing = db.select().from(artifacts).where(eq(artifacts.taskId, task.id)).all();
  const existingPaths = new Set(existing.map((a) => a.vaultPath));
  const warnings: string[] = [];
  let registered = 0;
  const taskAbs = resolveVaultRel(task.vaultPath);

  const add = (
    absFile: string,
    artifactType: string,
    title: string,
    meta: Record<string, unknown> = {}
  ) => {
    if (!fs.existsSync(absFile) || !fs.statSync(absFile).isFile()) return;
    const rel = toVaultRel(absFile);
    if (existingPaths.has(rel)) return;
    try {
      registerArtifact({
        taskId: task.id,
        artifactType,
        title,
        vaultPath: rel,
        mimeType: guessMimeType(absFile),
        meta,
        createdBy: 'system',
      });
      existingPaths.add(rel);
      registered++;
    } catch (err) {
      warnings.push(`register artifact failed: ${rel}: ${(err as Error).message}`);
    }
  };

  // 1) 会话附件
  const attachDir = path.join(taskAbs, 'attachments');
  for (const file of walkFiles(attachDir)) {
    add(file, 'attachment', path.basename(file), { source: 'session_temp_attachments', sessionId });
  }

  // 2) 解析任务目录
  const parseRoot = path.join(taskAbs, 'parse');
  if (fs.existsSync(parseRoot)) {
    for (const entry of fs.readdirSync(parseRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const jobId = entry.name;
      const jobDir = path.join(parseRoot, jobId);
      const sourceDir = path.join(jobDir, 'source');
      for (const file of walkFiles(sourceDir)) {
        add(file, artifactTypeForSource(file), `原始内容 · ${path.basename(file)}`, { parseJobId: jobId });
      }
      add(path.join(jobDir, 'result.md'), 'parse_result', `解析结果 · ${jobId}`, { parseJobId: jobId });
      add(path.join(jobDir, 'result.json'), 'parse_json', `结构化解析结果 · ${jobId}`, { parseJobId: jobId });
      add(path.join(jobDir, 'transcript.json'), 'transcript', `转写文本 · ${jobId}`, { parseJobId: jobId });
      add(path.join(jobDir, 'analysis.md'), 'analysis', `初步分析 · ${jobId}`, { parseJobId: jobId });
    }
  }
  return { registered, warnings };
}

export function listSessions(limit = 20) {
  return db
    .select()
    .from(aiSessions)
    .orderBy(desc(aiSessions.updatedAt))
    .limit(limit)
    .all();
}

export function querySessionHistory(filter?: {
  q?: string;
  status?: string;
  channel?: string;
  binding?: string; // all | with_task | temp_only | with_parse
  limit?: number;
}) {
  const limit = Math.min(Math.max(filter?.limit ?? 60, 1), 200);
  const q = String(filter?.q || '').trim().toLowerCase();
  const statusFilter = filter?.status && filter.status !== 'all' ? filter.status : null;
  const channelFilter = filter?.channel && filter.channel !== 'all' ? filter.channel : null;
  const bindingFilter = filter?.binding && filter.binding !== 'all' ? filter.binding : null;

  const allSessions = db
    .select()
    .from(aiSessions)
    .orderBy(desc(aiSessions.pinned), desc(aiSessions.updatedAt))
    .limit(300)
    .all();
  const allTasks = db.select().from(tasks).all();
  const taskMap = new Map(allTasks.map((t) => [t.id, t]));

  const results = [];
  for (const s of allSessions) {
    if (statusFilter && s.status !== statusFilter) continue;
    if (channelFilter && s.channel !== channelFilter) continue;

    const linkedTask = s.taskId ? taskMap.get(s.taskId) || null : null;
    const msgs = db
      .select()
      .from(aiMessages)
      .where(eq(aiMessages.sessionId, s.id))
      .orderBy(asc(aiMessages.createdAt))
      .all();
    const parseJobs = listParseJobs({ sessionId: s.id, limit: 50 }).map(parseJobSummary);

    if (bindingFilter === 'with_task' && !s.taskId) continue;
    if (bindingFilter === 'temp_only' && Boolean(s.taskId)) continue;
    if (bindingFilter === 'with_parse' && parseJobs.length === 0) continue;

    if (q) {
      const haystacks = [
        s.id,
        s.title || '',
        s.topicGroup || '',
        s.agentProfile || '',
        linkedTask?.displayCode || '',
        linkedTask?.title || '',
        ...msgs.map((m) => m.content),
        ...parseJobs.map((j) => j.sourceLabel || ''),
      ];
      const matched = haystacks.some((h) => String(h || '').toLowerCase().includes(q));
      if (!matched) continue;
    }

    const firstUserMsg = msgs.find((m) => m.role === 'user')?.content || null;
    const lastMsg = msgs.length > 0 ? msgs[msgs.length - 1] : null;

    results.push({
      ...s,
      messageCount: msgs.length,
      firstUserMessage: firstUserMsg ? firstUserMsg.slice(0, 140) : null,
      lastMessagePreview: lastMsg ? lastMsg.content.slice(0, 140) : null,
      lastMessageRole: lastMsg?.role || null,
      linkedTask: linkedTask
        ? {
            id: linkedTask.id,
            displayCode: linkedTask.displayCode,
            title: linkedTask.title,
            categoryDir: linkedTask.categoryDir,
            status: linkedTask.status,
          }
        : null,
      parseJobCount: parseJobs.length,
      parseJobsCompleted: parseJobs.filter((j) => j.status === 'completed').length,
      parseJobsRunning: parseJobs.filter((j) => j.status === 'queued' || j.status === 'running').length,
      parseJobsFailed: parseJobs.filter((j) => j.status === 'failed').length,
    });

    if (results.length >= limit) break;
  }

  return results;
}

export function createSession(input: {
  taskId?: string;
  agentProfile?: string;
  title?: string;
  topicGroup?: string;
}) {
  const id = `ses_${ulid()}`;
  const ts = nowIso();
  const normalizedTitle = input.title?.trim() || null;
  const normalizedGroup = input.topicGroup?.trim() || null;
  db.insert(aiSessions)
    .values({
      id,
      taskId: input.taskId || null,
      channel: 'fast_lane',
      agentProfile: input.agentProfile || null,
      title: normalizedTitle,
      topicGroup: normalizedGroup,
      pinned: false,
      status: 'active',
      createdAt: ts,
      updatedAt: ts,
    })
    .run();

  return db.select().from(aiSessions).where(eq(aiSessions.id, id)).get()!;
}

export function updateSession(sessionId: string, patch: UpdateSessionInput) {
  const current = db.select().from(aiSessions).where(eq(aiSessions.id, sessionId)).get();
  if (!current) {
    throw new WorkPlatformError(ERROR_CODES.NOT_FOUND, `SESSION_NOT_FOUND: ${sessionId}`, 404);
  }
  const ts = nowIso();
  const nextTitle =
    patch.title === undefined ? current.title : patch.title?.trim() ? patch.title.trim() : null;
  const nextGroup =
    patch.topicGroup === undefined
      ? current.topicGroup
      : patch.topicGroup?.trim()
        ? patch.topicGroup.trim()
        : null;
  const nextPinned = patch.pinned ?? current.pinned;
  const nextStatus = patch.status ?? current.status;

  const updated = db.transaction((tx) => {
    tx.update(aiSessions)
      .set({
        title: nextTitle,
        topicGroup: nextGroup,
        pinned: nextPinned,
        status: nextStatus,
        updatedAt: ts,
      })
      .where(eq(aiSessions.id, sessionId))
      .run();

    appendDomainEventTx(tx, {
      aggregateType: 'session',
      aggregateId: sessionId,
      aggregateVersion: 1,
      eventType: 'session.updated',
      actorType: 'user',
      actorId: 'user',
      payload: {
        sessionId,
        title: nextTitle,
        topicGroup: nextGroup,
        pinned: nextPinned,
        status: nextStatus,
      },
    });

    return tx.select().from(aiSessions).where(eq(aiSessions.id, sessionId)).get()!;
  });

  broadcastSse('session.updated', {
    sessionId,
    title: updated.title,
    topicGroup: updated.topicGroup,
    pinned: updated.pinned,
    status: updated.status,
  });

  return updated;
}

export function deleteSessionPermanently(sessionId: string): { deleted: true; sessionId: string } {
  const current = db.select().from(aiSessions).where(eq(aiSessions.id, sessionId)).get();
  if (!current) {
    throw new WorkPlatformError(ERROR_CODES.NOT_FOUND, `SESSION_NOT_FOUND: ${sessionId}`, 404);
  }

  db.transaction((tx) => {
    tx.delete(aiSessions).where(eq(aiSessions.id, sessionId)).run();
    appendDomainEventTx(tx, {
      aggregateType: 'session',
      aggregateId: sessionId,
      aggregateVersion: 1,
      eventType: 'session.deleted',
      actorType: 'user',
      actorId: 'user',
      payload: { sessionId },
    });
  });

  try {
    cleanupSessionSpace(sessionId);
  } catch {
    // 临时空间目录不存在或已清理时忽略
  }

  broadcastSse('session.deleted', { sessionId });
  return { deleted: true, sessionId };
}

export function getSessionDetail(sessionId: string) {
  const session = db.select().from(aiSessions).where(eq(aiSessions.id, sessionId)).get();
  if (!session) return null;
  const messages = db
    .select()
    .from(aiMessages)
    .where(eq(aiMessages.sessionId, sessionId))
    .orderBy(asc(aiMessages.createdAt))
    .all();
  const parseJobs = listParseJobs({ sessionId, limit: 20 }).map(parseJobSummary);
  return {
    session,
    messages,
    parseJobs,
    sessionSpacePath: getSessionSpaceRel(sessionId),
  };
}

export function appendSessionMessage(input: {
  sessionId: string;
  role: 'user' | 'assistant' | 'tool' | 'system';
  content: string;
  meta?: Record<string, unknown>;
}) {
  const id = `msg_${ulid()}`;
  const ts = nowIso();
  db.insert(aiMessages)
    .values({
      id,
      sessionId: input.sessionId,
      role: input.role,
      content: input.content,
      metaJson: input.meta || {},
      createdAt: ts,
    })
    .run();

  db.update(aiSessions)
    .set({ updatedAt: ts })
    .where(eq(aiSessions.id, input.sessionId))
    .run();

  const row = db.select().from(aiMessages).where(eq(aiMessages.id, id)).get()!;
  broadcastSse('session.message', { sessionId: input.sessionId, message: row });
  return row;
}

export function uploadSessionAttachment(input: {
  sessionId: string;
  fileName: string;
  mimeType?: string;
  base64Data: string;
}) {
  const session = db.select().from(aiSessions).where(eq(aiSessions.id, input.sessionId)).get();
  if (!session) throw new Error(`SESSION_NOT_FOUND: ${input.sessionId}`);
  const raw = String(input.base64Data || '').replace(/^data:[^;]+;base64,/, '');
  const buf = Buffer.from(raw, 'base64');
  if (buf.length === 0) throw new Error('EMPTY_ATTACHMENT');
  if (buf.length > MAX_SESSION_ATTACHMENT_BYTES) {
    throw new Error(`ATTACHMENT_TOO_LARGE: max ${MAX_SESSION_ATTACHMENT_BYTES} bytes`);
  }
  const spaceRel = ensureSessionSpace(input.sessionId);
  const dirAbs = path.join(getSessionSpaceAbs(input.sessionId), 'attachments');
  fs.mkdirSync(dirAbs, { recursive: true });
  const safeName = safeAttachmentName(input.fileName);
  const ext = path.extname(safeName).toLowerCase();
  const stem = path.basename(safeName, ext).slice(0, 60) || 'attachment';
  const fileId = `att_${ulid()}`;
  const rel = `${spaceRel}/attachments/${fileId}_${stem}${ext}`;
  fs.writeFileSync(resolveVaultRel(rel), buf);
  return {
    sessionId: input.sessionId,
    relPath: rel,
    vaultPath: rel,
    fileName: input.fileName,
    mimeType: input.mimeType || guessMimeType(safeName),
    sizeBytes: buf.length,
    sessionSpacePath: spaceRel,
  };
}

export function getSessionSpaceInfo(sessionId: string) {
  const session = db.select().from(aiSessions).where(eq(aiSessions.id, sessionId)).get();
  if (!session) throw new Error(`SESSION_NOT_FOUND: ${sessionId}`);
  const rel = getSessionSpaceRel(sessionId);
  const abs = getSessionSpaceAbs(sessionId);
  const files = walkFiles(abs).slice(0, 200).map((f) => toVaultRel(f));
  return { sessionId, sessionSpacePath: rel, exists: fs.existsSync(abs), files };
}

function deriveIdeaTitle(detail: ReturnType<typeof getSessionDetail> & object): string {
  const userMsg = detail.messages.find((m) => m.role === 'user');
  if (userMsg) {
    const cleaned = userMsg.content.replace(/https?:\/\/[^\s)]+/g, '').replace(/\s+/g, ' ').trim();
    if (cleaned) return cleaned.slice(0, 80);
  }
  if (detail.session.taskId) {
    const task = db.select().from(tasks).where(eq(tasks.id, detail.session.taskId)).get();
    if (task?.title) return task.title;
  }
  return '会话 Idea';
}

export function confirmIdeaFromSession(input: {
  sessionId: string;
  title?: string;
  goalNote?: string;
  categoryDir?: string;
  idempotencyKey?: string;
}) {
  const detail = getSessionDetail(input.sessionId);
  if (!detail) throw new Error(`SESSION_NOT_FOUND: ${input.sessionId}`);
  if (input.categoryDir && input.categoryDir !== '01_idea记录') {
    throw new Error('IDEA_CONFIRM_FAILED: categoryDir must be 01_idea记录');
  }
  if (detail.session.taskId) {
    const existingTask = db.select().from(tasks).where(eq(tasks.id, detail.session.taskId)).get();
    if (!existingTask) throw new Error(`IDEA_CONFIRM_FAILED: linked task missing ${detail.session.taskId}`);
    return {
      task: existingTask,
      parseJobs: detail.parseJobs,
      movedFiles: [],
      alreadyMaterialized: true,
      warnings: [] as string[],
    };
  }

  const allParseJobs = listParseJobs({ sessionId: input.sessionId, limit: 500 });
  if (allParseJobs.some((j) => j.status === 'queued' || j.status === 'running')) {
    throw new Error('IDEA_CONFIRM_FAILED: parse jobs still running; wait for notification first');
  }
  if (getActiveRunForSession(input.sessionId)) {
    throw new Error('IDEA_CONFIRM_FAILED: session agent is still running; wait for it to finish');
  }
  const title = (input.title || '').trim() || deriveIdeaTitle(detail);
  const goalNote =
    (input.goalNote || '').trim() ||
    detail.messages.find((m) => m.role === 'user')?.content?.trim() ||
    title;
  const references: Array<{ title?: string; url: string }> = [];
  for (const m of detail.messages) {
    if (m.role !== 'user') continue;
    for (const url of extractUrls(m.content)) {
      if (!references.some((r) => r.url === url)) references.push({ title: '会话参考链接', url });
    }
  }

  let task: typeof tasks.$inferSelect | null = null;
  let moved: Array<{ from: string; to: string }> = [];
  let dbCommitted = false;
  const fromPrefix = getSessionSpaceRel(input.sessionId);

  try {
    task = createIdeaTask({
      title,
      goalNote,
      tags: allParseJobs.length > 0 ? ['会话采集'] : [],
      references,
      actorType: 'user',
      idempotencyKey: input.idempotencyKey || `confirm_idea_${input.sessionId}`,
    });
    const createdTask = task;
    moved = moveSessionSpaceToTask(input.sessionId, createdTask.vaultPath);
    const toPrefix = createdTask.vaultPath;
    const ts = nowIso();

    db.transaction((tx) => {
      tx.update(aiSessions)
        .set({ taskId: createdTask.id, updatedAt: ts })
        .where(eq(aiSessions.id, input.sessionId))
        .run();

      const sessionJobs = tx.select().from(jobs).where(eq(jobs.sessionId, input.sessionId)).all();
      for (const job of sessionJobs) {
        const params = rewriteJsonPathPrefix(
          (job.paramsJson || {}) as Record<string, unknown>,
          fromPrefix,
          toPrefix
        );
        params.workspaceKind = 'task';
        params.workspacePath = toPrefix;
        let result: Record<string, unknown> | null = job.resultJson
          ? rewriteJsonPathPrefix(job.resultJson as Record<string, unknown>, fromPrefix, toPrefix)
          : null;
        if (result) {
          result.workspaceKind = 'task';
          result.workspacePath = toPrefix;
          result.materializedTaskId = createdTask.id;
          result.materializedAt = ts;
        }
        tx.update(jobs)
          .set({ taskId: createdTask.id, paramsJson: params, resultJson: result, updatedAt: ts })
          .where(eq(jobs.id, job.id))
          .run();
      }

      const sessionMessages = tx
        .select()
        .from(aiMessages)
        .where(eq(aiMessages.sessionId, input.sessionId))
        .all();
      for (const m of sessionMessages) {
        const meta = m.metaJson
          ? rewriteJsonPathPrefix(m.metaJson as Record<string, unknown>, fromPrefix, toPrefix)
          : m.metaJson;
        const content = rewritePathInText(m.content, fromPrefix, toPrefix);
        tx.update(aiMessages)
          .set({ metaJson: meta, content })
          .where(eq(aiMessages.id, m.id))
          .run();
      }
    });
    dbCommitted = true;
  } catch (err) {
    if (!dbCommitted) {
      if (moved.length > 0) rollbackMoves(moved);
      if (task) {
        try {
          db.delete(tasks).where(eq(tasks.id, task.id)).run();
        } catch {
          // 清理失败任务记录尽力而为
        }
        try {
          fs.rmSync(resolveVaultRel(task.vaultPath), { recursive: true, force: true });
        } catch {
          // 目录清理尽力而为
        }
      }
    }
    throw err;
  }

  if (!task) throw new Error('IDEA_CONFIRM_FAILED: task creation returned null');

  let artifactResult = { registered: 0, warnings: [] as string[] };
  try {
    artifactResult = registerMaterializedArtifacts(input.sessionId, task);
  } catch (err) {
    artifactResult.warnings.push(`artifact registration failed: ${(err as Error).message}`);
  }
  cleanupSessionSpace(input.sessionId);

  appendSessionMessage({
    sessionId: input.sessionId,
    role: 'system',
    content: `已生成 Idea **${task.displayCode}《${task.title}》**，临时会话内容已迁入 Idea 任务空间并登记产物。`,
    meta: {
      channel: 'idea_confirmed',
      ideaTaskId: task.id,
      parseJobIds: allParseJobs.map((j) => j.id),
      artifactsRegistered: artifactResult.registered,
      warnings: artifactResult.warnings,
    },
  });
  broadcastSse('session.idea_confirmed', {
    sessionId: input.sessionId,
    ideaTaskId: task.id,
    displayCode: task.displayCode,
  });

  const updatedDetail = getSessionDetail(input.sessionId);
  return {
    task,
    parseJobs: updatedDetail?.parseJobs || [],
    movedFiles: moved.map((m) => toVaultRel(m.to)),
    alreadyMaterialized: false,
    warnings: artifactResult.warnings,
  };
}

function summarizeSources(sources: ParseSource[]): Array<Record<string, unknown>> {
  return sources.map((s) => {
    if (s.type === 'url') return { type: 'url', url: s.url };
    return { type: s.type, assetId: s.assetId, vaultPath: s.vaultPath, fileName: s.fileName, mimeType: s.mimeType };
  });
}

export async function handleUserChatTurn(input: {
  sessionId: string;
  content: string;
  forceDeep?: boolean;
  agentId?: string;
  teamId?: string;
  attachments?: ParseAttachmentInput[];
}) {
  const detail = getSessionDetail(input.sessionId);
  if (!detail) throw new Error(`Session not found: ${input.sessionId}`);

  const sessionTask = detail.session.taskId
    ? db.select().from(tasks).where(eq(tasks.id, detail.session.taskId)).get()
    : null;
  const { sources } = extractParseSources({
    sessionId: input.sessionId,
    taskVaultPath: sessionTask?.vaultPath || null,
    content: input.content,
    attachments: input.attachments,
  });
  const requestedAction = sources.length > 0 ? extractRequestedActions(input.content) : [];
  const intent =
    sources.length > 0
      ? {
          intent: 'content.parse',
          confidence: 0.95,
          sources: summarizeSources(sources),
          requestedAction,
          needsParseTask: true,
          reason: '消息包含可解析来源（URL/附件）',
        }
      : null;

  const userMsg = appendSessionMessage({
    sessionId: input.sessionId,
    role: 'user',
    content: input.content,
    meta: {
      forceDeep: Boolean(input.forceDeep),
      agentId: input.agentId || null,
      teamId: input.teamId || null,
      attachments: input.attachments || [],
      intent,
    },
  });

  // 若当前会话有正在运行的 Agent Run，且本条消息没有新的解析来源，则注入纠偏信号
  const activeRun = getActiveRunForSession(input.sessionId);
  if (activeRun && sources.length === 0) {
    await interruptAgentRun({
      runId: activeRun.id,
      signal: 'steer',
      steeringNote: input.content,
    });
    const sysMsg = appendSessionMessage({
      sessionId: input.sessionId,
      role: 'system',
      content: `已将新指令实时注入正在执行的运行实例 (${activeRun.id})，Agent 将在下一步自动纠偏响应。`,
      meta: { steeredRunId: activeRun.id },
    });
    return {
      mode: 'deep_worker' as const,
      steeredRunId: activeRun.id,
      sessionId: input.sessionId,
      taskId: detail.session.taskId || '',
      createdIdea: null,
      userMessage: userMsg,
      assistantMessage: sysMsg,
    };
  }

  // 1) 有来源：创建解析任务并立即返回，会话继续
  if (sources.length > 0) {
    const workspace = getSessionWorkspace({
      sessionId: input.sessionId,
      taskId: detail.session.taskId || undefined,
    });
    const created = sources.map((source) =>
      createParseJobForSource({
        sessionId: input.sessionId,
        taskId: workspace.taskId,
        workspaceKind: workspace.workspaceKind,
        workspacePath: workspace.workspacePath,
        source,
        instruction: input.content,
        requestedAction,
        userMessageId: userMsg.id,
      })
    );
    const jobsCreated = created.map((c) => c.job);
    const jobLines = jobsCreated
      .map((j) => {
        const p = (j.paramsJson || {}) as Record<string, unknown>;
        const src = (p.source || {}) as Record<string, unknown>;
        const label = src.type === 'url' ? src.url : src.vaultPath;
        return `- \`${j.id}\`（${src.type}）：${label}`;
      })
      .join('\n');
    const spaceNote =
      workspace.workspaceKind === 'session_temp'
        ? `内容会先保存在临时会话空间 \`${workspace.workspacePath}\`，不会写入素材库，也不会创建 Idea 任务。解析完成后会自动通知本会话并补充分析；确认生成 Idea 后才会迁入 Idea 任务空间。`
        : `内容会保存到当前任务空间 \`${workspace.workspacePath}\`。解析完成后会自动通知本会话并补充分析。`;
    const assistantMsg = appendSessionMessage({
      sessionId: input.sessionId,
      role: 'assistant',
      content: `已识别为「内容解析」意图。\n\n已登记 ${jobsCreated.length} 个解析任务：\n${jobLines}\n\n${spaceNote}\n\n你现在可以继续对话。`,
      meta: {
        channel: 'parse_task',
        intent,
        jobIds: jobsCreated.map((j) => j.id),
        parseJobs: jobsCreated.map(parseJobSummary),
        workspaceKind: workspace.workspaceKind,
        workspacePath: workspace.workspacePath,
        temporary: workspace.workspaceKind === 'session_temp',
      },
    });
    broadcastSse('parse_job.created', {
      sessionId: input.sessionId,
      jobs: jobsCreated.map(parseJobSummary),
    });
    return {
      mode: 'parse_task' as const,
      intent,
      sessionId: input.sessionId,
      taskId: workspace.taskId,
      sessionSpacePath: workspace.workspaceKind === 'session_temp' ? workspace.workspacePath : null,
      parseJobs: jobsCreated.map(parseJobSummary),
      reused: created.map((c) => c.reused),
      userMessage: userMsg,
      assistantMessage: assistantMsg,
    };
  }

  // 2) 会话已有解析任务：状态查询直接回答，其余问题进入内容分析 Agent
  const existingParseJobs = listParseJobs({ sessionId: input.sessionId, limit: 100 });
  if (existingParseJobs.length > 0) {
    if (isStatusQuery(input.content)) {
      const lines = existingParseJobs
        .slice(0, 8)
        .map((j) => {
          const s = parseJobSummary(j);
          const doc = s.resultDocumentPath ? `，结果：\`${s.resultDocumentPath}\`` : '';
          return `- \`${j.id}\`：${j.status}（${j.progress}%）${doc}`;
        })
        .join('\n');
      const replyText = `当前会话的解析任务状态：\n\n${lines}`;
      const assistantMsg = appendSessionMessage({
        sessionId: input.sessionId,
        role: 'assistant',
        content: replyText,
        meta: {
          channel: 'parse_task_status',
          jobIds: existingParseJobs.map((j) => j.id),
        },
      });
      return {
        mode: 'parse_task_status' as const,
        sessionId: input.sessionId,
        taskId: detail.session.taskId,
        sessionSpacePath: detail.sessionSpacePath,
        parseJobs: existingParseJobs.slice(0, 8).map(parseJobSummary),
        userMessage: userMsg,
        assistantMessage: assistantMsg,
      };
    }

    const workspace = getSessionWorkspace({
      sessionId: input.sessionId,
      taskId: detail.session.taskId || undefined,
    });
    const run = await startAgentRun({
      sessionId: input.sessionId,
      taskId: workspace.taskId || undefined,
      agentId: input.teamId ? undefined : input.agentId || 'content_analyst_agent',
      teamId: input.teamId,
      prompt: input.content,
      maxSteps: 6,
      workspacePath: workspace.workspacePath,
      metadata: {
        source: 'content_followup',
        workspacePath: workspace.workspacePath,
      },
    });
    broadcastSse('session.followup_started', {
      sessionId: input.sessionId,
      runId: run.id,
      workspacePath: workspace.workspacePath,
    });
    return {
      mode: 'deep_worker' as const,
      runId: run.id,
      sessionId: input.sessionId,
      taskId: workspace.taskId || '',
      sessionSpacePath: workspace.workspaceKind === 'session_temp' ? workspace.workspacePath : null,
      createdIdea: null,
      userMessage: userMsg,
      assistantMessage: null,
    };
  }

  // 3) 无来源、无解析任务：保持原有 Fast Lane / 自动建 Idea / 升维行为
  // Runtime 模式（forceDeep/agentId/teamId）不在对话开始时自动建 Idea：
  // 立项必须通过显式 confirm-idea，避免每次 Agent 对话都污染收件箱。
  let taskId = detail.session.taskId;
  let createdIdea = null;
  const runtimeMode = Boolean(input.forceDeep || input.agentId || input.teamId);
  if (!taskId && !runtimeMode) {
    const url = extractUrl(input.content);
    const title = input.content.replace(/https?:\/\/[^\s)]+/g, '').trim().slice(0, 32) || 'App 闪念灵感';
    createdIdea = createIdeaTask({
      title,
      goalNote: input.content,
      references: url ? [{ url, title: '会话附带参考链接' }] : [],
      tags: ['弹性对话'],
      actorType: 'user',
    });
    taskId = createdIdea.id;
    db.update(aiSessions)
      .set({ taskId, updatedAt: nowIso() })
      .where(eq(aiSessions.id, input.sessionId))
      .run();
  }

  const escalate = shouldEscalateToDeepWorker(
    input.content,
    input.forceDeep,
    input.agentId,
    input.teamId
  );

  if (escalate) {
    const chosenAgentId = input.agentId || 'general_executor_agent';
    const workspace = getSessionWorkspace({
      sessionId: input.sessionId,
      taskId: taskId || undefined,
    });
    const run = await startAgentRun({
      sessionId: input.sessionId,
      taskId: taskId || undefined,
      agentId: input.teamId ? undefined : chosenAgentId,
      teamId: input.teamId,
      prompt: input.content,
      workspacePath: workspace.workspacePath,
      metadata: { source: 'elastic_session', workspacePath: workspace.workspacePath },
    });

    broadcastSse('session.escalated', {
      sessionId: input.sessionId,
      taskId,
      runId: run.id,
      agentProfile: input.teamId ? `team:${input.teamId}` : chosenAgentId,
      message: input.teamId
        ? `已唤醒 Agent Team (${input.teamId}) 接管会话执行...`
        : `已唤醒统一运行时 Agent (${chosenAgentId}) 接管会话并启用工具链...`,
    });

    return {
      mode: 'deep_worker' as const,
      runId: run.id,
      sessionId: input.sessionId,
      taskId,
      createdIdea,
      userMessage: userMsg,
      assistantMessage: null,
    };
  }

  // Fast Lane 快速结构化回复
  const replyText = createdIdea
    ? `已为你秒记灵感 **${createdIdea.displayCode}《${createdIdea.title}》**。\n\n如果现在没空，直接关闭即可；如果有时间继续聊，回复「帮我调研切入点」或点「深化探讨」，我会自动切入深度模式为你拆解系列方向。`
    : `已记录到当前灵感上下文中。你可以补充参考视频链接，或者直接告诉我「帮我调研同类切入点」进入深度头脑风暴；方向定好后点「转为视频任务」即可自动开始拉片筹备。`;

  const assistantMsg = appendSessionMessage({
    sessionId: input.sessionId,
    role: 'assistant',
    content: replyText,
    meta: { channel: 'fast_lane', taskId },
  });

  return {
    mode: 'fast_lane',
    sessionId: input.sessionId,
    taskId,
    createdIdea,
    userMessage: userMsg,
    assistantMessage: assistantMsg,
  };
}

export async function handleParseJobReady(jobId: string) {
  const job = getParseJob(jobId);
  if (!job) return { ok: false, error: 'JOB_NOT_FOUND' };
  if (!job.sessionId) return { ok: false, skipped: true };

  const detail = getSessionDetail(job.sessionId);
  if (!detail) return { ok: false, skipped: true };

  const params = (job.paramsJson || {}) as Record<string, unknown>;
  const result = (job.resultJson || {}) as Record<string, unknown>;
  const workspacePath = String(result.workspacePath || params.workspacePath || '');
  const resultDocPath = String(result.parsedDocumentPath || '');
  const analysisRel =
    workspacePath && !result.analysisPath
      ? `${workspacePath}/parse/${job.id}/analysis.md`
      : String(result.analysisPath || '');
  if (analysisRel && !result.analysisPath) {
    db.update(jobs)
      .set({ resultJson: { ...result, analysisPath: analysisRel } })
      .where(eq(jobs.id, job.id))
      .run();
  }

  const alreadyNotified = detail.messages.some((m) => {
    const meta = (m.metaJson || {}) as Record<string, unknown>;
    return meta.parseJobId === job.id && meta.parseEvent === 'ready';
  });
  if (!alreadyNotified) {
    appendSessionMessage({
      sessionId: job.sessionId,
      role: 'system',
      content: `解析任务 \`${job.id}\` 已完成。结果文档：\`${resultDocPath || '（无）'}\`。正在读取结果并补充分析...`,
      meta: {
        channel: 'parse_task',
        parseEvent: 'ready',
        parseJobId: job.id,
        workspacePath,
        resultDocumentPath: resultDocPath,
        analysisPath: analysisRel || null,
        jobType: job.jobType,
      },
    });
  }

  broadcastSse('content.parse_ready', {
    jobId: job.id,
    sessionId: job.sessionId,
    taskId: job.taskId,
    workspacePath,
    resultDocumentPath: resultDocPath,
  });

  let docExists = false;
  if (resultDocPath) {
    try {
      docExists = fs.existsSync(resolveVaultRel(resultDocPath));
    } catch {
      docExists = false;
    }
  }

  const runs = listAgentRuns({ sessionId: job.sessionId, limit: 100 });
  const existingFollow = runs.find((r) => {
    const meta = (r.metaJson || {}) as Record<string, unknown>;
    return meta.kind === 'parse_followup' && meta.parseJobId === job.id;
  });

  if (!existingFollow && docExists) {
    const workspaceRelDoc =
      workspacePath && resultDocPath.startsWith(`${workspacePath}/`)
        ? resultDocPath.slice(workspacePath.length + 1)
        : resultDocPath;
    const analysisRelOut = `parse/${job.id}/analysis.md`;
    const instruction = String(params.instruction || '分析该内容');
    const actionList = Array.isArray(params.requestedAction)
      ? (params.requestedAction as string[]).join(', ')
      : 'download, analyze';
    const prompt = `[解析任务完成回调]
解析任务 ID: ${job.id}
用户原始要求: ${instruction}
请求动作: ${actionList}
工作空间: ${workspacePath}
解析结果文档（相对工作空间）: ${workspaceRelDoc}
解析结果文档（Vault 相对路径）: ${resultDocPath}

请仅使用 vault.read_file / vault.list_files / vault.write_file：
1. 读取上述解析结果文档；
2. 结合用户原始要求，输出初步分析（一句话摘要、内容要点、方法/步骤清单、关键片段、标签、局限与后续建议）；
3. 将分析写入工作空间相对路径 \`${analysisRelOut}\`；
4. 在最终回复中给出简洁的中文摘要与可继续追问的方向。
禁止重新下载源内容，禁止修改 result.md/result.json。`;

    try {
      await startAgentRun({
        sessionId: job.sessionId,
        taskId: job.taskId || undefined,
        agentId: 'content_analyst_agent',
        prompt,
        maxSteps: 6,
        workspacePath,
        metadata: {
          kind: 'parse_followup',
          parseJobId: job.id,
          workspacePath,
        },
      });
    } catch (err) {
      appendSessionMessage({
        sessionId: job.sessionId,
        role: 'assistant',
        content: `解析结果已生成，但自动分析启动失败：${(err as Error).message}`,
        meta: { channel: 'parse_task_error', parseJobId: job.id },
      });
    }
  } else if (!docExists) {
    appendSessionMessage({
      sessionId: job.sessionId,
      role: 'assistant',
      content: `解析任务 \`${job.id}\` 已结束，但结果文档不存在：\`${resultDocPath || '（空）'}\`。请稍后重试或补充来源。`,
      meta: { channel: 'parse_task_error', parseJobId: job.id, parseEvent: 'missing_document' },
    });
  }

  return { ok: true, notified: !alreadyNotified, followupStarted: !existingFollow && docExists };
}

export async function handleParseJobFailed(jobId: string) {
  const job = getParseJob(jobId);
  if (!job) return { ok: false, error: 'JOB_NOT_FOUND' };
  if (!job.sessionId) return { ok: false, skipped: true };

  const detail = getSessionDetail(job.sessionId);
  if (!detail) return { ok: false, skipped: true };
  const params = (job.paramsJson || {}) as Record<string, unknown>;
  const result = (job.resultJson || {}) as Record<string, unknown>;
  const errorCode = String(result.errorCode || 'PARSE_FAILED');
  const retryable = result.retryable !== false;
  const workspacePath = String(result.workspacePath || params.workspacePath || '');

  const alreadyNotified = detail.messages.some((m) => {
    const meta = (m.metaJson || {}) as Record<string, unknown>;
    return meta.parseJobId === job.id && meta.parseEvent === 'failed';
  });
  if (!alreadyNotified) {
    appendSessionMessage({
      sessionId: job.sessionId,
      role: 'assistant',
      content: `解析任务 \`${job.id}\` 未能完成：${errorCode}。${job.errorMessage || ''}\n\n内容仍保留在 \`${workspacePath || '原工作空间'}\`，无需重新上传。${retryable ? '稍后可以重试，' : ''}可以补充更清晰的来源或检查链接权限后再次发起。`,
      meta: {
        channel: 'parse_task_error',
        parseEvent: 'failed',
        parseJobId: job.id,
        workspacePath,
        errorCode,
        retryable,
      },
    });
  }
  broadcastSse('content.parse_failed', {
    jobId: job.id,
    sessionId: job.sessionId,
    taskId: job.taskId,
    workspacePath,
    errorCode,
    retryable,
    errorMessage: job.errorMessage || '',
  });
  return { ok: true, notified: !alreadyNotified };
}

export function promoteSessionToCategory(input: {
  sessionId: string;
  targetCategoryDir: string;
  title?: string;
}) {
  const detail = getSessionDetail(input.sessionId);
  if (!detail) throw new Error(`Session not found: ${input.sessionId}`);
  if (!detail.session.taskId) {
    throw new Error('SESSION_HAS_NO_IDEA_TASK: confirm-idea first');
  }

  const idea = db.select().from(tasks).where(eq(tasks.id, detail.session.taskId)).get();
  if (!idea) throw new Error(`Linked task not found: ${detail.session.taskId}`);

  // 把会话中的用户补充链接汇总进 Idea references
  const extraRefs: Array<{ title?: string; url: string }> = [];
  for (const m of detail.messages) {
    if (m.role === 'user') {
      const u = extractUrl(m.content);
      if (u && !(idea.referencesJson || []).some((r) => r.url === u)) {
        extraRefs.push({ url: u, title: '对话补充参考链接' });
      }
    }
  }
  if (extraRefs.length > 0) {
    db.update(tasks)
      .set({ referencesJson: [...(idea.referencesJson || []), ...extraRefs] })
      .where(eq(tasks.id, idea.id))
      .run();
  }

  const promoted = promoteIdeaTask({
    ideaTaskId: idea.id,
    targetCategoryDir: input.targetCategoryDir,
    title: input.title,
    actorType: 'user',
  });

  appendSessionMessage({
    sessionId: input.sessionId,
    role: 'system',
    content: `灵感已正式转化为 ${promoted.promotedTask.displayCode}（${input.targetCategoryDir}），领域 Agent 已自动启动筹备。`,
    meta: { promotedTaskId: promoted.promotedTask.id },
  });

  return promoted;
}
