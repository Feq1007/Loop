import fs from 'node:fs';
import path from 'node:path';
import { ulid } from 'ulid';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { tasks, idempotencyCache } from '../db/schema.js';
import { config, isInsideDir, nowIso, sanitizeFolderPart } from '../config.js';
import { listTasks, createIdeaTask } from './task-service.js';
import { listApprovals } from './approval-service.js';
import { listProposals } from '../ai-control/proposals/proposal-service.js';
import { listJobs } from './job-service.js';
import { searchMemories } from './memory-service.js';
import { createParseJobsFromRequest } from './parse-job-service.js';
import { evaluateSentinelAlerts } from './sentinel-service.js';
import { listPlugins, buildMobileHubCard } from '../plugins/plugin-host.js';
import { registerAsset } from './asset-service.js';
import { broadcastSse } from './events.js';

const MAX_MOBILE_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

const EXT_TO_ASSET_CAT: Record<string, string> = {
  '.jpg': 'images',
  '.jpeg': 'images',
  '.png': 'images',
  '.webp': 'images',
  '.gif': 'images',
  '.m4a': 'audio',
  '.mp3': 'audio',
  '.wav': 'audio',
  '.aac': 'audio',
  '.mp4': 'videos',
  '.mov': 'videos',
  '.pdf': 'documents',
  '.md': 'documents',
  '.txt': 'documents',
};

/**
 * 移动端首屏单次聚合查询（减少弱网往返 RTT）
 */
export function getMobileHomePayload() {
  const allTasks = listTasks();
  const pendingApprovals = listApprovals('pending');
  const pendingProposals = listProposals({ status: 'pending_approval', limit: 30 });
  const sentinelAlerts = evaluateSentinelAlerts().slice(0, 10);
  const todayFocus = allTasks
    .filter((t) => (t.status === 'doing' || t.status === 'todo') && t.categoryDir !== '01_idea记录')
    .slice(0, 8);
  const inboxIdeas = allTasks
    .filter((t) => t.categoryDir === '01_idea记录' && !t.promotedToTaskId && t.status !== 'done')
    .slice(0, 8);
  const runningJobs = listJobs()
    .filter((j) => j.status === 'running' || j.status === 'queued')
    .slice(0, 5);
  const pendingMemories = searchMemories({ confirmedOnly: false, limit: 15 })
    .filter((m) => m.confirmationStatus === 'inferred')
    .slice(0, 5);

  const plugins = listPlugins();
  const pluginCards = plugins.map((p) => buildMobileHubCard(p.id));

  return {
    serverTime: nowIso(),
    counts: {
      pendingApprovals: pendingApprovals.length,
      todayFocus: todayFocus.length,
      inboxIdeas: inboxIdeas.length,
      runningJobs: runningJobs.length,
      pendingMemories: pendingMemories.length,
    },
    pendingApprovals,
    pendingProposals,
    sentinelAlerts,
    todayFocus,
    inboxIdeas,
    runningJobs,
    pendingMemories,
    pluginCards,
  };
}

/**
 * 移动端拍照 / 截图 / 语音附件上传（Base64 JSON 传输，无需额外 multipart 依赖，完美兼容离线队列重放）
 */
export function uploadMobileAttachment(input: {
  fileName: string;
  mimeType?: string;
  base64Data: string;
  taskId?: string;
  createIdeaTitle?: string;
  goalNote?: string;
  tags?: string[];
  triggerParse?: boolean;
  idempotencyKey?: string;
}) {
  if (input.idempotencyKey) {
    const scopeKey = `mobile.upload::${input.idempotencyKey}`;
    const cached = db
      .select()
      .from(idempotencyCache)
      .where(eq(idempotencyCache.scopeKey, scopeKey))
      .get();
    if (cached) return cached.responseJson;
  }

  const rawBase64 = input.base64Data.replace(/^data:[^;]+;base64,/, '');
  const buf = Buffer.from(rawBase64, 'base64');
  if (buf.length === 0) {
    throw new Error('EMPTY_ATTACHMENT');
  }
  if (buf.length > MAX_MOBILE_UPLOAD_BYTES) {
    throw new Error(`ATTACHMENT_TOO_LARGE: max ${MAX_MOBILE_UPLOAD_BYTES} bytes`);
  }

  const ext = (path.extname(input.fileName) || '.bin').toLowerCase();
  const safeBase = sanitizeFolderPart(path.basename(input.fileName, ext));
  const fileId = `att_${ulid()}`;

  let targetRelDir = '01_idea记录/_mobile_inbox';
  let createdIdea = null;

  if (input.taskId) {
    const linked = db.select().from(tasks).where(eq(tasks.id, input.taskId)).get();
    if (!linked) throw new Error(`Linked task not found: ${input.taskId}`);
    targetRelDir = `${linked.vaultPath}/attachments`;
  } else if (input.createIdeaTitle) {
    createdIdea = createIdeaTask({
      title: input.createIdeaTitle,
      goalNote: input.goalNote || `来自移动端附件捕获：${input.fileName}`,
      tags: input.tags || ['移动端捕获'],
      actorType: 'user',
      idempotencyKey: input.idempotencyKey ? `idea_${input.idempotencyKey}` : undefined,
    });
    targetRelDir = `${createdIdea.vaultPath}/attachments`;
  }

  const relPath = `${targetRelDir}/${fileId}_${safeBase}${ext}`.replace(/\\/g, '/');
  const fullPath = path.resolve(config.vaultRoot, relPath);

  if (!isInsideDir(config.vaultRoot, fullPath)) {
    throw new Error('Security violation: attachment path escapes VAULT_ROOT');
  }

  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, buf);

  const assetCat = EXT_TO_ASSET_CAT[ext] || 'other';
  const asset = registerAsset({
    assetCategory: assetCat,
    title: input.createIdeaTitle || input.fileName,
    vaultPath: relPath,
    mimeType: input.mimeType || 'application/octet-stream',
    tags: input.tags || ['移动端附件'],
    sourceTaskId: createdIdea?.id || input.taskId,
    meta: { sizeBytes: buf.length, originalFileName: input.fileName },
  });

  let parseJobId: string | null = null;
  const targetTaskId = createdIdea?.id || input.taskId;
  if (input.triggerParse && targetTaskId) {
    const parseOut = createParseJobsFromRequest({
      taskId: targetTaskId,
      source: {
        type: 'attachment',
        assetId: asset.id,
        vaultPath: relPath,
        fileName: input.fileName,
        mimeType: input.mimeType,
        sizeBytes: buf.length,
      },
      instruction: input.goalNote || `解析移动端上传附件：${input.fileName}`,
      idempotencyKey: input.idempotencyKey ? `parse_${input.idempotencyKey}` : undefined,
    });
    parseJobId = parseOut.job.id;
  }

  const payload = {
    relPath,
    sizeBytes: buf.length,
    asset,
    createdIdea,
    parseJobId,
  };

  if (input.idempotencyKey) {
    db.insert(idempotencyCache)
      .values({
        scopeKey: `mobile.upload::${input.idempotencyKey}`,
        responseJson: payload,
        createdAt: nowIso(),
      })
      .onConflictDoNothing()
      .run();
  }

  broadcastSse('mobile.attachment_uploaded', {
    relPath,
    taskId: createdIdea?.id || input.taskId || null,
  });

  return payload;
}
