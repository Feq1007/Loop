import fs from 'node:fs';
import path from 'node:path';
import { ulid } from 'ulid';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { assets, artifacts } from '../db/schema.js';
import { ASSET_CATEGORIES, config, isInsideDir, nowIso, sanitizeFolderPart } from '../config.js';
import { appendDomainEventTx, broadcastSse } from './events.js';

export function listAssets(filters?: { assetCategory?: string; query?: string; limit?: number }) {
  const limit = filters?.limit ?? 30;
  const all = db.select().from(assets).orderBy(desc(assets.updatedAt)).all();
  return all
    .filter((a) => (!filters?.assetCategory ? true : a.assetCategory === filters.assetCategory))
    .filter((a) => {
      if (!filters?.query || !filters.query.trim()) return true;
      const q = filters.query.toLowerCase();
      return (
        a.title.toLowerCase().includes(q) ||
        (a.tagsJson || []).some((t) => t.toLowerCase().includes(q))
      );
    })
    .slice(0, limit);
}

/**
 * 幂等登记素材：以 assets.vault_path 唯一约束作为冲突仲裁键（onConflictDoUpdate）
 */
export function registerAsset(input: {
  id?: string;
  assetCategory: string;
  title: string;
  vaultPath: string;
  thumbPath?: string;
  mimeType?: string;
  tags?: string[];
  sourceTaskId?: string;
  meta?: Record<string, unknown>;
}) {
  const normPath = input.vaultPath.replace(/\\/g, '/');
  const ts = nowIso();
  const id = input.id || `ast_${ulid()}`;

  db.insert(assets)
    .values({
      id,
      assetCategory: input.assetCategory,
      title: input.title,
      vaultPath: normPath,
      thumbPath: input.thumbPath || null,
      mimeType: input.mimeType || null,
      tagsJson: input.tags || [],
      sourceTaskId: input.sourceTaskId || null,
      metaJson: input.meta || {},
      createdAt: ts,
      updatedAt: ts,
    })
    .onConflictDoUpdate({
      target: assets.vaultPath,
      set: {
        title: input.title,
        assetCategory: input.assetCategory,
        thumbPath: input.thumbPath ?? null,
        tagsJson: input.tags || [],
        metaJson: input.meta || {},
        updatedAt: ts,
      },
    })
    .run();

  return db.select().from(assets).where(eq(assets.vaultPath, normPath)).get()!;
}

/**
 * 将任务产物原子归档至 11_素材中心/<assetCategory>/ 并建立元数据索引
 */
export function archiveArtifactToAssets(input: {
  artifactId: string;
  assetCategory: string;
  title?: string;
  tags?: string[];
  idempotencyKey?: string;
}) {
  const art = db.select().from(artifacts).where(eq(artifacts.id, input.artifactId)).get();
  if (!art) throw new Error(`Artifact not found: ${input.artifactId}`);

  if (art.archivedAssetId) {
    const already = db.select().from(assets).where(eq(assets.id, art.archivedAssetId)).get();
    if (already) return already;
  }

  const cat = (ASSET_CATEGORIES as readonly string[]).includes(input.assetCategory)
    ? input.assetCategory
    : 'other';

  const srcFull = path.resolve(config.vaultRoot, art.vaultPath);
  if (!isInsideDir(config.vaultRoot, srcFull) || !fs.existsSync(srcFull)) {
    throw new Error(`Artifact file missing on disk: ${art.vaultPath}`);
  }

  const ext = path.extname(srcFull) || '.md';
  const assetId = `ast_${ulid()}`;
  const destRel = `11_素材中心/${cat}/${assetId}_${sanitizeFolderPart(input.title || art.title)}${ext}`;
  const destFull = path.resolve(config.vaultRoot, destRel);

  if (!isInsideDir(config.vaultRoot, destFull)) {
    throw new Error('Security violation: destination escapes VAULT_ROOT');
  }

  fs.mkdirSync(path.dirname(destFull), { recursive: true });
  fs.copyFileSync(srcFull, destFull);

  const ts = nowIso();
  const created = db.transaction((tx) => {
    tx.insert(assets)
      .values({
        id: assetId,
        assetCategory: cat,
        title: input.title || art.title,
        vaultPath: destRel,
        mimeType: art.mimeType || 'text/markdown',
        tagsJson: input.tags || ['任务沉淀'],
        sourceTaskId: art.taskId,
        metaJson: { archivedFromArtifactId: art.id },
        createdAt: ts,
        updatedAt: ts,
      })
      .onConflictDoNothing()
      .run();

    tx.update(artifacts)
      .set({ archivedAssetId: assetId })
      .where(eq(artifacts.id, art.id))
      .run();

    appendDomainEventTx(tx, {
      aggregateType: 'asset',
      aggregateId: assetId,
      aggregateVersion: 1,
      eventType: 'asset.archived',
      actorType: 'agent',
      actorId: 'ai-worker',
      idempotencyKey: input.idempotencyKey,
      payload: { assetId, artifactId: art.id, vaultPath: destRel },
    });

    return tx.select().from(assets).where(eq(assets.id, assetId)).get()!;
  });

  broadcastSse('asset.archived', { asset: created });
  return created;
}
