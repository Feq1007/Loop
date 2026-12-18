/**
 * M3 正式版 Web 前端工程与服务端增量契约端到端冒烟测试
 * 验证：
 * 1) Health 3.5.0-m3 + webUiMode === 'react-spa' + Worker Online
 * 2) React SPA 静态托管（/、/assets/*.js MIME、客户端路由 SPA 回退、路径穿越 404 防护）
 * 3) 4 大 v3 插件自动发现与 SDUI Hub Card（含 dev-studio）
 * 4) Fast Lane (<2s) 意图分类与账单打标
 * 5) 财富账本写入 + 不可篡改冲正（ledger_reversal）审计闭环
 * 6) 阅读知识库入库 + SQLite FTS5 原文 locator 精准溯源检索
 * 7) 单任务编辑 + 乐观锁冲突拦截 (409) + Markdown 产物保存 + 证据登记
 * 8) 哨兵只读查询、跨端会话列表与 PlanVersion 历史查询
 */

const BASE = process.env.TS_CORE_URL || 'http://127.0.0.1:3891';

async function req(p, opts = {}) {
  const res = await fetch(`${BASE}${p}`, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const txt = await res.text();
  let json = null;
  try {
    json = JSON.parse(txt);
  } catch {
    json = txt;
  }
  if (!res.ok) throw new Error(`${p} failed (${res.status}): ${txt.slice(0, 240)}`);
  return json && typeof json === 'object' && 'data' in json ? json.data : json;
}

console.log('=== WorkPlatform AI v3.0 M3 Smoke Test ===');

// 1) Health
const health = await req('/api/v1/health');
if (!health.ok || !String(health.version || '').startsWith('3.')) {
  throw new Error(`Expected v3 version, got ${JSON.stringify(health)}`);
}
if (health.webUiMode !== 'react-spa') {
  throw new Error(`Expected webUiMode=react-spa (run npm run build:web first), got ${health.webUiMode}`);
}
if (!health.workerOnline) {
  throw new Error('Python AI Worker is offline');
}
console.log(`[1/8] Health OK: ${health.version} (webUiMode=${health.webUiMode}, plugins=${health.pluginsCount})`);

// 2) React SPA Static Serving & Security
const rootRes = await fetch(`${BASE}/`);
const rootHtml = await rootRes.text();
if (!rootRes.ok || !rootHtml.includes('<div id="root"></div>')) {
  throw new Error('Root HTML is not the built React SPA');
}
const assetMatch = rootHtml.match(/\/assets\/[^"']+\.js/);
if (!assetMatch) {
  throw new Error('Could not locate built JS bundle reference in dist/index.html');
}
const jsRes = await fetch(`${BASE}${assetMatch[0]}`);
const jsCt = jsRes.headers.get('content-type') || '';
if (!jsRes.ok || !jsCt.includes('javascript')) {
  throw new Error(`Asset fetch failed: ${jsRes.status} (${jsCt})`);
}
const spaFallbackRes = await fetch(`${BASE}/goals`);
const spaFallbackHtml = await spaFallbackRes.text();
if (!spaFallbackRes.ok || !spaFallbackHtml.includes('<div id="root"></div>')) {
  throw new Error('SPA client route fallback failed for /goals');
}
const travRes = await fetch(`${BASE}/assets/..%2F..%2F.env`);
if (travRes.status !== 404) {
  throw new Error(`Expected 404 for asset path traversal, got ${travRes.status}`);
}
console.log(`[2/8] React SPA Static Hosting & Security OK (${assetMatch[0]})`);

// 3) All 4 Plugins & SDUI Hub Cards
const plugins = await req('/api/v1/plugins');
const pluginIds = plugins.map((p) => p.id);
for (const expected of ['video-studio', 'wealth-ledger', 'reading', 'dev-studio']) {
  if (!pluginIds.includes(expected)) {
    throw new Error(`Missing expected v3 plugin: ${expected}`);
  }
  const card = await req(`/api/v1/plugins/${expected}/mobile/hub-card`);
  if (!card || !Array.isArray(card.blocks) || card.blocks.length === 0) {
    throw new Error(`Invalid SDUI hub card for ${expected}`);
  }
}
console.log(`[3/8] 4 v3 Plugins & SDUI Hub Cards OK: ${pluginIds.join(', ')}`);

// 4) Fast Lane (<2s)
const t0 = Date.now();
const cls = await req('/api/v1/fast-lane/classify', {
  method: 'POST',
  body: JSON.stringify({ text: '明天花 90 分钟剪辑一段 B站 显卡光追科普视频分镜，挺紧急的' }),
});
const bill = await req('/api/v1/fast-lane/bill-tag', {
  method: 'POST',
  body: JSON.stringify({ text: '今天在瑞幸买咖啡花了 19.9 元' }),
});
const fastMs = Date.now() - t0;
if (cls.categoryDir !== '03_视频制作' || cls.priority !== 1 || cls.estimatedMinutes !== 90) {
  throw new Error(`Unexpected Fast Lane classify output: ${JSON.stringify(cls)}`);
}
if (bill.category !== '餐饮美食' || bill.amount !== 19.9 || bill.direction !== 'expense') {
  throw new Error(`Unexpected Fast Lane bill output: ${JSON.stringify(bill)}`);
}
if (fastMs > 2000) {
  throw new Error(`Fast Lane exceeded 2s latency SLA: ${fastMs}ms`);
}
console.log(`[4/8] Fast Lane OK in ${fastMs}ms (classify=${cls.categoryDir}, bill=${bill.category} ¥${bill.amount})`);

// 5) Wealth Ledger Add + Reversal
const rec = await req('/api/v1/plugins/wealth-ledger/records', {
  method: 'POST',
  body: JSON.stringify({ rawText: 'M3冒烟测试：充值 DeepSeek API 50 元' }),
});
const rev = await req(`/api/v1/plugins/wealth-ledger/records/${rec.id}/reverse`, {
  method: 'POST',
  body: JSON.stringify({ reason: 'M3冒烟测试冲正验证' }),
});
if (!rev.original?.dataJson?.reversed || Number(rev.reversal?.dataJson?.amount) !== -50) {
  throw new Error(`Unexpected wealth reversal result: ${JSON.stringify(rev)}`);
}
console.log(`[5/8] Wealth Ledger Add + Immutable Reversal OK (${rec.id} -> ${rev.reversal.id})`);

// 6) Reading FTS5 Index & Search
const tokenTag = `M3LocatorToken${Date.now().toString().slice(-5)}`;
await req('/api/v1/knowledge/sources', {
  method: 'POST',
  body: JSON.stringify({
    sourceType: 'book',
    title: 'M3 架构精读笔记',
    author: 'WorkPlatform',
    chunks: [
      {
        locator: '第 3 章 · 确定性边界',
        content: `核心架构原则 ${tokenTag}：业务真相永远留在 TS Core SQLite WAL 中。`,
      },
    ],
  }),
});
const hits = await req(`/api/v1/knowledge/search?q=${encodeURIComponent(tokenTag)}`);
if (!Array.isArray(hits) || hits.length === 0 || hits[0].locator !== '第 3 章 · 确定性边界') {
  throw new Error(`Knowledge FTS5 search failed: ${JSON.stringify(hits)}`);
}
console.log(`[6/8] Reading FTS5 Index & Locator Search OK (${hits[0].locator})`);

// 7) Task CRUD + Optimistic Lock Conflict + Artifact + Evidence
const created = await req('/api/v1/tasks', {
  method: 'POST',
  body: JSON.stringify({
    categoryDir: '06_个人成长',
    title: 'M3 冒烟：工作区编辑与乐观锁验证',
    estimatedMinutes: 45,
  }),
});
const updated = await req(`/api/v1/tasks/${created.id}`, {
  method: 'PATCH',
  body: JSON.stringify({
    status: 'doing',
    progress: '已完成初版验证',
    expectedVersion: created.version,
  }),
});
const conflictRes = await fetch(`${BASE}/api/v1/tasks/${created.id}`, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ progress: 'stale write', expectedVersion: created.version }),
});
if (conflictRes.status !== 409) {
  throw new Error(`Expected 409 VERSION_CONFLICT on stale version, got ${conflictRes.status}`);
}
const art = await req(`/api/v1/tasks/${created.id}/artifacts/markdown`, {
  method: 'POST',
  body: JSON.stringify({
    relFileName: 'notes/m3_note.md',
    title: 'M3 笔记产物',
    content: '# M3 Note\nVerified.',
  }),
});
await req(`/api/v1/tasks/${created.id}/evidence`, {
  method: 'POST',
  body: JSON.stringify({ summary: 'M3 冒烟证据登记成功', evidenceRef: art.vaultPath }),
});
console.log(`[7/8] Task Edit, 409 Optimistic Lock, Artifact & Evidence OK (${updated.displayCode} v${updated.version})`);

// 8) Sentinel Read, Sessions List, Plan Versions
const alerts = await req('/api/v1/sentinel/alerts');
const sessions = await req('/api/v1/sessions');
const planVersions = await req('/api/v1/plans/versions');
if (!Array.isArray(alerts) || !Array.isArray(sessions) || !Array.isArray(planVersions)) {
  throw new Error('Expected array responses for alerts/sessions/planVersions');
}
console.log(
  `[8/8] Read APIs OK (alerts=${alerts.length}, sessions=${sessions.length}, planVersions=${planVersions.length})`
);
console.log('\n=== ALL M3 PIPELINE CHECKS PASSED ===');
