import { ulid } from 'ulid';
import { desc, eq, inArray } from 'drizzle-orm';
import { db, sqlite } from '../db/index.js';
import { knowledgeSources, documentChunks } from '../db/schema.js';
import { nowIso } from '../config.js';

export function getReadingOverview() {
  const sources = db.select().from(knowledgeSources).orderBy(desc(knowledgeSources.updatedAt)).all();
  const chunkCount = sqlite.prepare('SELECT COUNT(*) as c FROM document_chunks').get() as { c: number };
  return {
    totalSources: sources.length,
    totalChunks: chunkCount.c,
    recentSources: sources.slice(0, 12),
  };
}

export function indexKnowledgeSource(input: {
  id?: string;
  sourceType: string;
  title: string;
  author?: string;
  url?: string;
  vaultPath?: string;
  linkedTaskId?: string;
  meta?: Record<string, unknown>;
  chunks: Array<{ locator?: string; content: string }>;
}) {
  const sourceId = input.id || `ksrc_${ulid()}`;
  const ts = nowIso();

  db.transaction((tx) => {
    const existing = tx.select().from(knowledgeSources).where(eq(knowledgeSources.id, sourceId)).get();
    if (existing) {
      tx.update(knowledgeSources)
        .set({
          title: input.title,
          author: input.author ?? existing.author,
          url: input.url ?? existing.url,
          vaultPath: input.vaultPath ?? existing.vaultPath,
          linkedTaskId: input.linkedTaskId ?? existing.linkedTaskId,
          metaJson: input.meta ?? existing.metaJson,
          parseStatus: 'indexed',
          updatedAt: ts,
        })
        .where(eq(knowledgeSources.id, sourceId))
        .run();
      sqlite.prepare('DELETE FROM document_chunks_fts WHERE source_id = ?').run(sourceId);
      tx.delete(documentChunks).where(eq(documentChunks.sourceId, sourceId)).run();
    } else {
      tx.insert(knowledgeSources)
        .values({
          id: sourceId,
          sourceType: input.sourceType,
          title: input.title,
          author: input.author || null,
          url: input.url || null,
          vaultPath: input.vaultPath || null,
          parseStatus: 'indexed',
          linkedTaskId: input.linkedTaskId || null,
          metaJson: input.meta || {},
          createdAt: ts,
          updatedAt: ts,
        })
        .run();
    }

    input.chunks.forEach((ch, idx) => {
      if (!ch.content || !ch.content.trim()) return;
      const chunkId = `chk_${ulid()}`;
      tx.insert(documentChunks)
        .values({
          id: chunkId,
          sourceId,
          chunkIndex: idx,
          locator: ch.locator || `片段 #${idx + 1}`,
          content: ch.content.trim(),
          createdAt: ts,
        })
        .run();

      sqlite
        .prepare('INSERT INTO document_chunks_fts (chunk_id, source_id, content) VALUES (?, ?, ?)')
        .run(chunkId, sourceId, ch.content.trim());
    });
  });

  return db.select().from(knowledgeSources).where(eq(knowledgeSources.id, sourceId)).get()!;
}

export function searchKnowledge(input: { query: string; sourceType?: string; limit?: number }) {
  const limit = input.limit ?? 8;
  const cleanQ = (input.query || '').replace(/["'*()]/g, ' ').trim();
  const sources = db.select().from(knowledgeSources).all();
  const sourceMap = new Map(sources.map((s) => [s.id, s]));

  if (!cleanQ) {
    const recentChunks = db.select().from(documentChunks).limit(limit).all();
    return recentChunks
      .map((c) => {
        const src = sourceMap.get(c.sourceId);
        if (!src) return null;
        if (input.sourceType && src.sourceType !== input.sourceType) return null;
        return {
          chunkId: c.id,
          sourceId: src.id,
          sourceTitle: src.title,
          sourceType: src.sourceType,
          author: src.author,
          locator: c.locator,
          snippet: c.content.slice(0, 260),
        };
      })
      .filter(Boolean);
  }

  // FTS5 match with LIKE fallback for CJK substrings without whitespace
  let matchedIds: string[] = [];
  try {
    const ftsRows = sqlite
      .prepare('SELECT chunk_id FROM document_chunks_fts WHERE document_chunks_fts MATCH ? LIMIT ?')
      .all(cleanQ, limit * 3) as Array<{ chunk_id: string }>;
    matchedIds = ftsRows.map((r) => r.chunk_id);
  } catch {
    matchedIds = [];
  }

  const hits =
    matchedIds.length > 0
      ? db.select().from(documentChunks).where(inArray(documentChunks.id, matchedIds)).all()
      : db
          .select()
          .from(documentChunks)
          .all()
          .filter((c) => c.content.toLowerCase().includes(cleanQ.toLowerCase()));

  return hits
    .map((c) => {
      const src = sourceMap.get(c.sourceId);
      if (!src) return null;
      if (input.sourceType && src.sourceType !== input.sourceType) return null;
      return {
        chunkId: c.id,
        sourceId: src.id,
        sourceTitle: src.title,
        sourceType: src.sourceType,
        author: src.author,
        locator: c.locator,
        snippet: c.content.slice(0, 320),
      };
    })
    .filter(Boolean)
    .slice(0, limit);
}
