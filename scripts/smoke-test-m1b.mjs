/**
 * M1-B 端到端全链路自动化冒烟测试
 * 验证：
 * 1) v3 插件宿主自动发现（video-studio / wealth-ledger / reading）与热重载
 * 2) Mobile SDUI 声明式卡片契约输出
 * 3) 五域存量目录结构无损扫描（--dry-run + 正式导入 + 幂等防重）
 * 4) 双轨并行安全保护：historical legacy README.md 绝不被覆写
 * 5) FTS5 知识库全文检索（02_阅读计划/_library）
 * 6) MCP 归档任务产物至 11_素材中心
 * 7) HTTP Range 206 流媒体分段播放与路径穿越防护
 */
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.TS_CORE_URL || 'http://127.0.0.1:3891';

async function req(p, opts = {}) {
  const res = await fetch(`${BASE}${p}`, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${p} failed (${res.status}): ${JSON.stringify(json)}`);
  return json.data ?? json;
}

console.log('=== WorkPlatform AI v3.0 M1-B Smoke Test ===');

const health = await req('/api/v1/health');
console.log('[1/8] Health OK:', health.version, 'ProjectionMode:', health.vaultProjectionMode);

// 2. Plugin Host & Hot Reload
const plugins = await req('/api/v1/plugins/refresh', { method: 'POST', body: '{}' });
const ids = plugins.map((p) => p.id);
for (const expected of ['video-studio', 'wealth-ledger', 'reading']) {
  if (!ids.includes(expected)) throw new Error(`Missing plugin: ${expected}`);
}
console.log('[2/8] v3 Plugin Host Discovered:', ids.join(', '));

// 3. Mobile SDUI Cards
for (const pid of ['video-studio', 'wealth-ledger', 'reading']) {
  const card = await req(`/api/v1/plugins/${pid}/mobile/hub-card`);
  if (card.schemaVersion !== '1.0' || !Array.isArray(card.blocks)) {
    throw new Error(`Invalid SDUI card for ${pid}`);
  }
}
console.log('[3/8] Mobile SDUI Hub Cards Verified for All 3 Plugins');

// 4. Construct realistic legacy fixture inside vaultRoot and run migration
const vRoot = health.vaultRoot;
const legacyTaskRel = '03_视频制作/VID-202611-99_历史存量视频任务';
const legacyTaskDir = path.join(vRoot, legacyTaskRel);
fs.mkdirSync(legacyTaskDir, { recursive: true });
const legacyReadmeContent = '# 原始 v2 历史 README\n请保持原样不被覆写！';
fs.writeFileSync(path.join(legacyTaskDir, 'README.md'), legacyReadmeContent, 'utf-8');
fs.writeFileSync(
  path.join(legacyTaskDir, 'task.json'),
  JSON.stringify(
    {
      id: 'VID-202611-99',
      title: '历史存量视频任务：CPU架构演进',
      status: 'done',
      goal: '验证存量 task.json 无损迁入',
      closure: [{ text: '成片发布', done: true }],
      closureSummary: '已发布至B站',
      completedAt: '2026-11-28T10:00:00.000Z',
    },
    null,
    2
  ),
  'utf-8'
);

const libDir = path.join(vRoot, '02_阅读计划', '_library');
fs.mkdirSync(libDir, { recursive: true });
fs.writeFileSync(
  path.join(libDir, 'books.json'),
  JSON.stringify([
    {
      id: 'bk_ddia',
      title: '数据密集型应用系统设计',
      author: 'Martin Kleppmann',
      summary: '深入探讨分布式事务、共识算法、Transactional Outbox 与日志结构存储引擎。',
    },
  ]),
  'utf-8'
);

const ledgerDir = path.join(vRoot, '08_财富记录', '_ledger');
fs.mkdirSync(ledgerDir, { recursive: true });
fs.writeFileSync(
  path.join(ledgerDir, '2026-12.json'),
  JSON.stringify([{ id: 'tx_m1b_01', amount: -48.5, category: '餐饮', note: '工作午餐' }]),
  'utf-8'
);

const dryRep = await req('/api/v1/migration/scan', {
  method: 'POST',
  body: JSON.stringify({ dryRun: true }),
});
if (dryRep.tasks.found < 1 || dryRep.library.found < 1 || dryRep.ledger.found < 1) {
  throw new Error(`Dry-run scan missed legacy items: ${JSON.stringify(dryRep)}`);
}
console.log('[4/8] Legacy Migration Dry-Run OK:', JSON.stringify(dryRep));

// 5. Execute live migration + second run idempotency check
await req('/api/v1/migration/scan', {
  method: 'POST',
  body: JSON.stringify({ dryRun: false }),
});
const secondRep = await req('/api/v1/migration/scan', {
  method: 'POST',
  body: JSON.stringify({ dryRun: false }),
});
if (secondRep.tasks.imported !== 0 || secondRep.ledger.imported !== 0) {
  throw new Error(`Idempotency failed on second migration run: ${JSON.stringify(secondRep)}`);
}
// Verify legacy README untouched
if (fs.readFileSync(path.join(legacyTaskDir, 'README.md'), 'utf-8') !== legacyReadmeContent) {
  throw new Error('Dual-track protection violated: legacy README.md was overwritten!');
}
console.log('[5/8] Live Migration Idempotent & Legacy README.md Protected');

// 6. FTS5 Knowledge Search
const kbHits = await req('/api/v1/knowledge/search?q=Transactional');
if (!kbHits.length || !kbHits[0].sourceTitle.includes('数据密集型')) {
  throw new Error(`FTS5 knowledge search failed: ${JSON.stringify(kbHits)}`);
}
console.log(`[6/8] FTS5 Knowledge Search Hit: "${kbHits[0].sourceTitle}" (${kbHits[0].locator})`);

// 7. Archive artifact to 11_素材中心 via MCP
const tasks = await req('/api/v1/tasks');
const taskWithArt = tasks.find((t) => t.categoryDir === '03_视频制作' && t.createdBy !== 'legacy_migration');
if (taskWithArt) {
  const detail = await req(`/api/v1/tasks/${taskWithArt.id}`);
  if (detail.artifacts.length > 0) {
    const archived = await req('/api/v1/assets/archive', {
      method: 'POST',
      body: JSON.stringify({
        artifactId: detail.artifacts[0].id,
        assetCategory: 'templates',
        tags: ['M1B验证', '分镜模板'],
      }),
    });
    if (!archived.vaultPath.startsWith('11_素材中心/')) {
      throw new Error(`Unexpected archive path: ${archived.vaultPath}`);
    }
    console.log(`[7/8] Artifact Archived to Asset Center: ${archived.vaultPath}`);
  } else {
    console.log('[7/8] Skipped artifact archive (no prior M1-A artifact)');
  }
} else {
  console.log('[7/8] Skipped artifact archive (no prior M1-A task)');
}

// 8. HTTP Range 206 Streaming + Path Traversal Guard
const streamRes = await fetch(
  `${BASE}/api/v1/vault/stream?relPath=${encodeURIComponent(`${legacyTaskRel}/README.md`)}`,
  { headers: { Range: 'bytes=0-15' } }
);
if (streamRes.status !== 206) {
  throw new Error(`Expected HTTP 206 Partial Content, got ${streamRes.status}`);
}
const traversalRes = await fetch(`${BASE}/api/v1/vault/stream?relPath=${encodeURIComponent('../.env')}`);
if (traversalRes.status !== 404) {
  throw new Error(`Path traversal guard failed! Expected 404, got ${traversalRes.status}`);
}
console.log('[8/8] HTTP Range 206 Streaming & Path Traversal 404 Guard Verified');
console.log('=== ALL M1-B PIPELINE CHECKS PASSED ===');
