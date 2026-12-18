/**
 * 存量文件系统五域无损导入器（M1-B 完整版）
 * 支持扫描：
 *   1. 00_个人看板/profile.json        -> plugin_records + memories (user_confirmed)
 *   2. 01_idea记录 ~ 09_其他/task.json  -> tasks + acceptance_criteria + acceptance_evidence
 *   3. 08_财富记录/_ledger/*            -> plugin_records (wealth-ledger)
 *   4. 02_阅读计划/_library/*           -> knowledge_sources + document_chunks + FTS5
 *   5. 11_素材中心/assets-meta.json     -> assets
 *
 * 用法：
 *   npm run migrate:legacy -- --dry-run
 *   npm run migrate:legacy -- --only=tasks
 *   npm run migrate:legacy
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { ulid } from 'ulid';
import { and, eq } from 'drizzle-orm';
import { CATEGORY_MAP, config, nowIso } from '../config.js';
import { db, initDatabase, sqlite } from '../db/index.js';
import {
  tasks,
  acceptanceCriteria,
  acceptanceEvidence,
  pluginRecords,
  memories,
} from '../db/schema.js';
import { indexKnowledgeSource } from '../domain/knowledge-service.js';
import { registerAsset } from '../domain/asset-service.js';

const RESERVED_PREFIXES = ['.', '_'];

export interface MigrationReport {
  vaultRoot: string;
  dryRun: boolean;
  tasks: { found: number; imported: number; skipped: number };
  profile: { found: number; imported: number; skipped: number };
  ledger: { found: number; imported: number; skipped: number };
  library: { found: number; imported: number; skipped: number };
  assets: { found: number; imported: number; skipped: number };
}

function deterministicId(prefix: string, seed: string): string {
  const hash = crypto.createHash('sha1').update(seed).digest('hex').slice(0, 20);
  return `${prefix}_${hash}`;
}

function findTaskJsonFiles(dir: string, depth = 0, out: string[] = []): string[] {
  if (!fs.existsSync(dir) || depth > 3) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (RESERVED_PREFIXES.some((p) => entry.name.startsWith(p))) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const candidate = path.join(full, 'task.json');
      if (fs.existsSync(candidate)) {
        out.push(candidate);
      } else {
        findTaskJsonFiles(full, depth + 1, out);
      }
    }
  }
  return out;
}

function mapLegacyStatus(s: string): string {
  if (s === 'in_progress') return 'doing';
  if (['todo', 'doing', 'done', 'archived', 'inbox'].includes(s)) return s;
  return 'todo';
}

export function runLegacyMigration(opts?: {
  vaultRoot?: string;
  dryRun?: boolean;
  only?: string;
}): MigrationReport {
  initDatabase();
  const root = opts?.vaultRoot ? path.resolve(opts.vaultRoot) : config.vaultRoot;
  const dryRun = Boolean(opts?.dryRun);
  const only = opts?.only;

  const report: MigrationReport = {
    vaultRoot: root,
    dryRun,
    tasks: { found: 0, imported: 0, skipped: 0 },
    profile: { found: 0, imported: 0, skipped: 0 },
    ledger: { found: 0, imported: 0, skipped: 0 },
    library: { found: 0, imported: 0, skipped: 0 },
    assets: { found: 0, imported: 0, skipped: 0 },
  };

  // 1. 01_idea记录 ~ 09_其他/**/task.json
  if (!only || only === 'tasks') {
    for (const categoryDir of Object.keys(CATEGORY_MAP)) {
      const catPath = path.join(root, categoryDir);
      const taskFiles = findTaskJsonFiles(catPath);
      for (const file of taskFiles) {
        report.tasks.found++;
        const raw = JSON.parse(fs.readFileSync(file, 'utf-8'));
        const displayCode = String(raw.id || path.basename(path.dirname(file)).split('_')[0]);
        const relVaultPath = path.relative(root, path.dirname(file)).replace(/\\/g, '/');

        const exists = db.select().from(tasks).where(eq(tasks.displayCode, displayCode)).get();
        if (exists) {
          report.tasks.skipped++;
          continue;
        }
        if (dryRun) {
          report.tasks.imported++;
          continue;
        }

        const taskId = `tsk_${ulid()}`;
        const ts = nowIso();
        const status = mapLegacyStatus(raw.status || 'todo');

        db.transaction((tx) => {
          tx.insert(tasks)
            .values({
              id: taskId,
              displayCode,
              categoryDir,
              parentDir: raw.parentDir || null,
              vaultPath: relVaultPath,
              title: raw.title || displayCode,
              goalNote: raw.goal || null,
              progress: raw.progress || null,
              tagsJson: Array.isArray(raw.tags) ? raw.tags : [],
              todosJson: Array.isArray(raw.todos) ? raw.todos : [],
              conclusionsJson: Array.isArray(raw.conclusions) ? raw.conclusions : [],
              referencesJson: Array.isArray(raw.references)
                ? raw.references.map((r: any) => (typeof r === 'string' ? { url: r } : r))
                : [],
              status,
              closureStatus: status === 'done' ? 'verified' : 'pending_evidence',
              closureSummary: raw.closureSummary || null,
              createdAt: raw.createdAt || ts,
              updatedAt: raw.updatedAt || ts,
              completedAt: raw.completedAt || null,
              version: 1,
              createdBy: 'legacy_migration',
            })
            .run();

          const closures = Array.isArray(raw.closure) ? raw.closure : [];
          for (const c of closures) {
            const crtId = `crt_${ulid()}`;
            tx.insert(acceptanceCriteria)
              .values({
                id: crtId,
                taskId,
                criteriaVersion: 1,
                kind: 'checklist',
                title: c.text || '历史闭环项',
                required: true,
                createdAt: ts,
                updatedAt: ts,
              })
              .run();

            if (c.done) {
              tx.insert(acceptanceEvidence)
                .values({
                  id: `evd_${ulid()}`,
                  criteriaId: crtId,
                  criteriaVersion: 1,
                  evidenceType: 'legacy_import',
                  summary: '原工作台已勾选完成',
                  source: 'system',
                  verificationStatus: 'accepted',
                  verifiedBy: 'legacy_migration',
                  verifiedAt: raw.completedAt || ts,
                  createdAt: ts,
                })
                .run();
            }
          }
        });
        report.tasks.imported++;
      }
    }
  }

  // 2. 00_个人看板/profile.json
  if (!only || only === 'profile') {
    const profilePath = path.join(root, '00_个人看板', 'profile.json');
    if (fs.existsSync(profilePath)) {
      report.profile.found = 1;
      const recId = deterministicId('plr', 'personal-board::profile');
      const existing = db.select().from(pluginRecords).where(eq(pluginRecords.id, recId)).get();
      if (existing) {
        report.profile.skipped = 1;
      } else if (!dryRun) {
        const raw = JSON.parse(fs.readFileSync(profilePath, 'utf-8'));
        const ts = nowIso();
        db.insert(pluginRecords)
          .values({
            id: recId,
            pluginId: 'personal-board',
            recordType: 'profile',
            dataJson: raw,
            version: 1,
            createdAt: ts,
            updatedAt: ts,
          })
          .run();

        // 将明确宣言/目标沉淀为 user_confirmed 记忆
        const facts: string[] = [];
        if (raw.name || raw.role) facts.push(`用户档案：${raw.name || ''} ${raw.role || ''}`.trim());
        if (Array.isArray(raw.principles)) {
          for (const p of raw.principles.slice(0, 5)) facts.push(String(p));
        }
        for (const f of facts) {
          const memId = deterministicId('mem', `profile::${f}`);
          const mExists = db.select().from(memories).where(eq(memories.id, memId)).get();
          if (!mExists) {
            db.insert(memories)
              .values({
                id: memId,
                scope: 'global',
                type: 'semantic',
                content: f,
                sourceType: 'legacy_profile',
                confidence: 1.0,
                confirmationStatus: 'user_confirmed',
                createdAt: ts,
                updatedAt: ts,
              })
              .run();
            sqlite
              .prepare('INSERT INTO memories_fts (memory_id, scope, content) VALUES (?, ?, ?)')
              .run(memId, 'global', f);
          }
        }
        report.profile.imported = 1;
      } else {
        report.profile.imported = 1;
      }
    }
  }

  // 3. 08_财富记录/_ledger/*.json
  if (!only || only === 'ledger') {
    const ledgerDir = path.join(root, '08_财富记录', '_ledger');
    if (fs.existsSync(ledgerDir)) {
      for (const f of fs.readdirSync(ledgerDir)) {
        if (!f.endsWith('.json')) continue;
        const raw = JSON.parse(fs.readFileSync(path.join(ledgerDir, f), 'utf-8'));
        const items = Array.isArray(raw) ? raw : Array.isArray(raw.transactions) ? raw.transactions : [raw];
        for (let idx = 0; idx < items.length; idx++) {
          const item = items[idx];
          if (!item || typeof item !== 'object') continue;
          report.ledger.found++;
          const keySeed = `wealth::${f}::${item.id || idx}`;
          const recId = deterministicId('plr', keySeed);
          const exists = db.select().from(pluginRecords).where(eq(pluginRecords.id, recId)).get();
          if (exists) {
            report.ledger.skipped++;
            continue;
          }
          if (!dryRun) {
            const ts = nowIso();
            db.insert(pluginRecords)
              .values({
                id: recId,
                pluginId: 'wealth-ledger',
                recordType: 'ledger_entry',
                dataJson: item,
                version: 1,
                createdAt: ts,
                updatedAt: ts,
              })
              .run();
          }
          report.ledger.imported++;
        }
      }
    }
  }

  // 4. 02_阅读计划/_library/* -> knowledge_sources + document_chunks (FTS5)
  if (!only || only === 'library') {
    const libDir = path.join(root, '02_阅读计划', '_library');
    if (fs.existsSync(libDir)) {
      for (const f of fs.readdirSync(libDir)) {
        const full = path.join(libDir, f);
        if (!fs.statSync(full).isFile()) continue;
        if (f.endsWith('.json')) {
          const raw = JSON.parse(fs.readFileSync(full, 'utf-8'));
          const books = Array.isArray(raw) ? raw : Array.isArray(raw.books) ? raw.books : [raw];
          for (let idx = 0; idx < books.length; idx++) {
            const b = books[idx];
            if (!b || !b.title) continue;
            report.library.found++;
            const srcId = deterministicId('ksrc', `library::${f}::${b.id || b.title}`);
            if (!dryRun) {
              const chunks: Array<{ locator?: string; content: string }> = [];
              if (b.summary) chunks.push({ locator: '核心摘要', content: String(b.summary) });
              if (Array.isArray(b.notes)) {
                b.notes.forEach((n: any, nIdx: number) => {
                  const text = typeof n === 'string' ? n : n.content || n.text || '';
                  if (text) chunks.push({ locator: n.chapter || `笔记 #${nIdx + 1}`, content: text });
                });
              }
              if (chunks.length === 0) {
                chunks.push({ locator: '书目信息', content: `${b.title} ${b.author || ''}` });
              }
              indexKnowledgeSource({
                id: srcId,
                sourceType: 'book',
                title: String(b.title),
                author: b.author ? String(b.author) : undefined,
                vaultPath: path.relative(root, full).replace(/\\/g, '/'),
                meta: b,
                chunks,
              });
            }
            report.library.imported++;
          }
        } else if (f.endsWith('.md')) {
          report.library.found++;
          const content = fs.readFileSync(full, 'utf-8');
          const title = path.basename(f, '.md');
          const srcId = deterministicId('ksrc', `library_md::${f}`);
          if (!dryRun) {
            const paras = content
              .split(/\n{2,}/)
              .map((p) => p.trim())
              .filter(Boolean)
              .slice(0, 40);
            indexKnowledgeSource({
              id: srcId,
              sourceType: 'note',
              title,
              vaultPath: path.relative(root, full).replace(/\\/g, '/'),
              chunks: paras.map((p, i) => ({ locator: `段落 #${i + 1}`, content: p })),
            });
          }
          report.library.imported++;
        }
      }
    }
  }

  // 5. 11_素材中心/assets-meta.json -> assets
  if (!only || only === 'assets') {
    const metaPath = path.join(root, '11_素材中心', 'assets-meta.json');
    if (fs.existsSync(metaPath)) {
      const raw = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
      const list = Array.isArray(raw) ? raw : Array.isArray(raw.items) ? raw.items : [];
      for (const item of list) {
        if (!item || !item.path) continue;
        report.assets.found++;
        const relPath = item.path.startsWith('11_素材中心')
          ? item.path
          : `11_素材中心/${item.path}`;
        if (!dryRun) {
          registerAsset({
            assetCategory: item.category || 'other',
            title: item.title || path.basename(relPath),
            vaultPath: relPath,
            thumbPath: item.thumbPath || undefined,
            tags: Array.isArray(item.tags) ? item.tags : [],
            meta: item,
          });
        }
        report.assets.imported++;
      }
    }
  }

  return report;
}

// CLI 直接执行入口
const isDirectCli =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectCli) {
  const dryRun = process.argv.includes('--dry-run');
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const only = onlyArg ? onlyArg.slice('--only='.length) : undefined;
  const rep = runLegacyMigration({ dryRun, only });
  console.log(JSON.stringify(rep, null, 2));
}
