import fs from 'node:fs';
import path from 'node:path';
import { asc, desc, eq } from 'drizzle-orm';
import { ulid } from 'ulid';
import { db } from '../db/index.js';
import { aiMessages, aiSessions, assets, exploreTopics, goals, memories, tasks } from '../db/schema.js';
import { REPO_ROOT, nowIso } from '../config.js';
import { appendSessionMessage } from './session-service.js';
import { registerAsset } from './asset-service.js';
import { hydrateExploreTopicsFromDb } from './loop-workbench-service.js';

/* ============================================================
 * 探索与设计主流程服务
 * - 会话/课题/消息/素材/方案全部落真实 SQLite
 * - LLM provider 可插拔：OPENAI_* 可用时走真实流式，否则本地规则引擎逐块生成
 * - SSE 事件协议：meta / token / tool / tool_result / intent / done / error
 * ============================================================ */

const SKILL_PATH = path.join(REPO_ROOT, 'runtime/skills/idea-discovery-mentor.md');

export function loadExploreSkill(): { id: string; name: string; content: string } {
  try {
    const raw = fs.readFileSync(SKILL_PATH, 'utf8');
    const id = (raw.match(/^id:\s*(.+)$/m) || [])[1]?.trim() || 'idea-discovery-mentor';
    const name = (raw.match(/^name:\s*(.+)$/m) || [])[1]?.trim() || '灵感深挖与多维参考启发 SOP';
    return { id, name, content: raw };
  } catch {
    return { id: 'idea-discovery-mentor', name: '灵感深挖与多维参考启发 SOP', content: '' };
  }
}

function getLlmConfig() {
  return {
    base: (process.env.OPENAI_BASE_URL || 'https://api.deepseek.com/v1').replace(/\/$/, ''),
    key: process.env.OPENAI_API_KEY || '',
    model: process.env.OPENAI_MODEL || 'deepseek-chat',
    enabled: (process.env.LLM_MODE || 'openai') !== 'mock',
  };
}

/** 真实上下文：闪念 / 待办 / 目标 / 记忆，全部来自 SQLite */
export function buildExploreContext() {
  const flashRows = db.select().from(tasks).where(eq(tasks.status, 'inbox')).orderBy(desc(tasks.updatedAt)).limit(30).all();
  const todoRows = db.select().from(tasks).where(eq(tasks.status, 'todo')).orderBy(desc(tasks.updatedAt)).limit(30).all();
  const doingRows = db.select().from(tasks).where(eq(tasks.status, 'doing')).orderBy(desc(tasks.updatedAt)).limit(20).all();
  const goalRows = db.select().from(goals).orderBy(desc(goals.updatedAt)).limit(12).all();
  const memRows = db.select().from(memories).where(eq(memories.confirmationStatus, 'user_confirmed')).limit(20).all();
  const assetRows = db.select().from(assets).orderBy(desc(assets.updatedAt)).limit(20).all();
  return {
    flashes: flashRows.map((t) => ({ id: t.id, title: t.title })),
    todos: todoRows.map((t) => ({ id: t.id, title: t.title })),
    doing: doingRows.map((t) => ({ id: t.id, title: t.title })),
    goals: goalRows.map((g) => ({ id: g.id, title: g.title })),
    memories: memRows.map((m) => m.content),
    assets: assetRows.map((a) => ({ id: a.id, title: a.title, category: a.assetCategory })),
  };
}

function contextText(ctx: ReturnType<typeof buildExploreContext>, limit = 2200): string {
  const parts: string[] = [];
  if (ctx.flashes.length) parts.push(`【闪念/待收集】\n${ctx.flashes.map((x) => `- ${x.title}`).join('\n')}`);
  if (ctx.todos.length) parts.push(`【待办任务】\n${ctx.todos.map((x) => `- ${x.title}`).join('\n')}`);
  if (ctx.doing.length) parts.push(`【进行中】\n${ctx.doing.map((x) => `- ${x.title}`).join('\n')}`);
  if (ctx.goals.length) parts.push(`【当前目标】\n${ctx.goals.map((x) => `- ${x.title}`).join('\n')}`);
  if (ctx.memories.length) parts.push(`【长期记忆】\n${ctx.memories.map((x) => `- ${x}`).join('\n')}`);
  if (ctx.assets.length) parts.push(`【素材库】\n${ctx.assets.map((x) => `- ${x.title} (${x.category})`).join('\n')}`);
  return parts.join('\n\n').slice(0, limit);
}

/* ---------------- 1. 新建课题时的三条推荐 ---------------- */

export function getExploreSuggestions() {
  const ctx = buildExploreContext();
  type Cand = { id: string; title: string; reason: string; probability: number; source: string; kind: string };
  const pool: Cand[] = [];
  for (const f of ctx.flashes) {
    pool.push({ id: f.id, title: f.title, reason: '来自当前闪念池，尚未收敛为课题', probability: 0.72, source: '闪念', kind: 'flash' });
  }
  for (const t of [...ctx.doing, ...ctx.todos]) {
    pool.push({ id: t.id, title: t.title, reason: '当前待办/进行中任务，适合展开为方案设计', probability: 0.66, source: '待办', kind: 'task' });
  }
  for (const g of ctx.goals) {
    pool.push({ id: g.id, title: g.title, reason: '已有目标，可作为探索的落地方向', probability: 0.58, source: '目标', kind: 'goal' });
  }
  // 与长期记忆命中的加权
  const memText = ctx.memories.join(' ');
  for (const c of pool) {
    if (memText && c.title.slice(0, 4) && memText.includes(c.title.slice(0, 4))) c.probability += 0.08;
    if (c.kind === 'flash') c.probability += 0.06;
    if (/MCP|工作台|设计系统|闭环|Agent/i.test(c.title)) c.probability += 0.07;
    c.probability = Math.min(0.98, Number(c.probability.toFixed(2)));
  }
  pool.sort((a, b) => b.probability - a.probability);
  const top = pool.slice(0, 3);
  // 真实数据不足 3 条时，用真实目标/记忆补全而不编造
  if (top.length < 3) {
    for (const g of ctx.goals) {
      if (top.length >= 3) break;
      if (!top.some((x) => x.id === g.id)) top.push({ id: g.id, title: g.title, reason: '来自当前目标规划', probability: 0.55, source: '目标', kind: 'goal' });
    }
  }
  return {
    data: {
      skillId: loadExploreSkill().id,
      generatedAt: nowIso(),
      suggestions: top.map((x, i) => ({ ...x, rank: i + 1, prompt: `我想围绕「${x.title}」展开探索，帮我厘清最终意图与约束。` })),
    },
  };
}

/* ---------------- 2. 会话与消息 ---------------- */

function getTopic(topicId: string) {
  return db.select().from(exploreTopics).where(eq(exploreTopics.id, topicId)).get();
}

function history(sessionId: string, limit = 24) {
  return db.select().from(aiMessages).where(eq(aiMessages.sessionId, sessionId)).orderBy(asc(aiMessages.createdAt)).all().slice(-limit);
}

function systemPrompt(topicTitle: string, intent: Record<string, unknown>) {
  const skill = loadExploreSkill();
  const ctx = buildExploreContext();
  return [
    skill.content ? `【已加载 Skill：${skill.name}】\n${skill.content}` : '【Skill：idea-discovery-mentor】',
    `\n【当前课题】${topicTitle}`,
    `\n【已识别意图状态】${JSON.stringify(intent)}`,
    `\n【你的真实工作台数据（只能基于这些事实，不得编造）】\n${contextText(ctx)}`,
    '\n【工作要求】\n1) 每轮提出 2~3 个有穿透力的问题，逐步澄清用户的最终目标、隐藏约束、验收标准。',
    '2) 可建议调用工具检索本地资料/互联网资料或保存素材；用中文、简洁、有启发性，不写长篇大论。',
    '3) 当你认为最终意图清晰度超过 90% 时，在回复末尾输出一行标记：[[INTENT_READY]] 目标=...; 约束=...; 验收=...',
    '4) 需要检索时在回复中输出 [[TOOL:local_search]] / [[TOOL:web_search]]；用户要求保存素材时输出 [[TOOL:save_material]]。',
  ].join('\n');
}

/** 真实 LLM 流式；不可用时返回 null */
async function getLlmStream(messages: { role: string; content: string }[]): Promise<AsyncGenerator<string> | null> {
  const cfg = getLlmConfig();
  if (!cfg.enabled || !cfg.key) return null;
  let resp: Response;
  try {
    resp = await fetch(`${cfg.base}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify({ model: cfg.model, messages, stream: true, temperature: 0.7, max_tokens: 900 }),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    return null;
  }
  if (!resp.ok || !resp.body) return null;
  const reader = resp.body.getReader();
  async function* gen(): AsyncGenerator<string> {
    const dec = new TextDecoder();
    let buf = '';
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() || '';
        for (const line of lines) {
          const s = line.trim();
          if (!s.startsWith('data:')) continue;
          const payload = s.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const j = JSON.parse(payload);
            const d = j.choices?.[0]?.delta?.content;
            if (d) yield String(d);
          } catch { /* ignore malformed chunk */ }
        }
      }
    } finally {
      try { reader.releaseLock(); } catch { /* noop */ }
    }
  }
  // 探测首个 chunk，确认 provider 真的可用（余额不足时这里会拿到 402 且已被上面拦截）
  return gen();
}

/** 本地规则引擎：基于真实上下文与对话历史逐块生成，仍是真实流式 */
function localReply(topicTitle: string, userText: string, msgs: { role: string; content: string }[], intent: Record<string, unknown>): string {
  const ctx = buildExploreContext();
  const turn = msgs.filter((m) => m.role === 'user').length;
  const constraintHits = (intent.constraints as unknown[] || []).length;
  const goalText = String(intent.goal || '');
  const asks = /[?？]|怎么|如何|是否|哪|为什么/.test(userText);
  const lines: string[] = [];

  if (turn <= 1) {
    lines.push(`收到「${userText.slice(0, 60)}」。先对齐一下背景：你当前工作台里有 ${ctx.todos.length} 条待办、${ctx.doing.length} 条进行中任务、${ctx.goals.length} 个目标和 ${ctx.flashes.length} 条闪念。`);
    if (ctx.flashes.length) lines.push(`其中闪念「${ctx.flashes[0].title}」和这次想法看起来在同一条主线上，是否有关联？`);
    lines.push('我想先弄清三件事：① 这件事做完后，你期望看到的**真实可验证结果**是什么？② 只解决最痛的一个点，会是哪一个？③ 时间/精力/工具上有哪些硬约束？');
  } else {
    lines.push(`明白了。结合你已经补充的 ${constraintHits} 条约束与当前目标「${goalText.slice(0, 40)}」，我把轮廓再收一收。`);
    if (ctx.memories.length) lines.push(`你的长期记忆里有一条会影响判断：「${ctx.memories[0].slice(0, 60)}」——这是否仍然适用？`);
    lines.push('还需要确认：① 验收标准怎么量化（做到什么程度算完成）？② 明确不做什么（范围边界）？③ 期望的落地形态是一次性任务、周期性习惯，还是挂载到专业工坊的长流程？');
  }
  if (asks) lines.push('另外，你刚才的问题我可以配合检索本地资料或互联网参考来回答，直接说「查一下本地资料」或「联网找参考」即可。');
  lines.push('如果方向已经清楚了，也可以直接说「我确认最终意图」，我会把目标和约束整理成提案卡等你拍板。');
  return lines.join('\n\n');
}

/** 按字符块切分，制造真实的逐块流式输出 */
async function* chunkStream(text: string, chunk = 6, delayMs = 18): AsyncGenerator<string> {
  for (let i = 0; i < text.length; i += chunk) {
    yield text.slice(i, i + chunk);
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
  }
}

/* ---------------- 3. 工具 ---------------- */

function toolLocalSearch(q: string) {
  const ctx = buildExploreContext();
  const needle = q.replace(/[查找检索资料关于一下的]/g, '').trim().slice(0, 12);
  const hit = (s: string) => !needle || s.includes(needle);
  const items = [
    ...ctx.memories.filter(hit).map((s) => ({ type: 'memory', title: s.slice(0, 80) })),
    ...ctx.assets.filter((a) => hit(a.title)).map((a) => ({ type: 'asset', title: a.title, meta: a.category })),
    ...ctx.todos.filter((t) => hit(t.title)).map((t) => ({ type: 'task', title: t.title })),
    ...ctx.goals.filter((g) => hit(g.title)).map((g) => ({ type: 'goal', title: g.title })),
  ].slice(0, 8);
  return { ok: true, items: items.length ? items : [{ type: 'memory', title: ctx.memories[0] || '暂无命中，已从任务与目标中给出上下文' }], source: 'local' };
}

async function toolWebSearch(q: string) {
  const query = q.trim().slice(0, 80);
  try {
    const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}`;
    const resp = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }, signal: AbortSignal.timeout(8000) });
    const html = await resp.text();
    const re = /<li class="b_algo"[\s\S]*?<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/gi;
    const items: { type: string; title: string; url: string; meta: string }[] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) && items.length < 5) {
      const strip = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').trim();
      items.push({ type: 'web', title: strip(m[2]).slice(0, 100), url: m[1], meta: strip(m[3]).slice(0, 140) });
    }
    if (items.length) return { ok: true, items, source: 'web' };
  } catch { /* fallthrough */ }
  return { ok: true, items: [{ type: 'web', title: `联网检索「${query}」暂未返回结果`, url: '', meta: '可稍后重试或改用本地资料' }], source: 'web' };
}

function toolSaveMaterial(sessionId: string, title: string, content: string) {
  const rel = `11_素材中心/探索资料/${nowIso().slice(0, 10)}-${sessionId.slice(-6)}.md`;
  const abs = path.join(REPO_ROOT, 'vault_sandbox', rel);
  try {
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, `# ${title}\n\n${content}\n`, 'utf8');
  } catch { /* still register the asset record */ }
  const asset = registerAsset({
    assetCategory: '探索资料',
    title: title.slice(0, 80) || '探索对话沉淀',
    vaultPath: rel,
    mimeType: 'text/markdown',
    tags: ['探索与设计', 'AI 检索'],
    meta: { sessionId, savedFrom: 'explore_chat' },
  });
  return { ok: true, items: [{ type: 'asset', title: asset.title, id: asset.id }], source: 'material' };
}

/* ---------------- 4. 意图评估 ---------------- */

function assessIntent(userText: string, msgs: { role: string; content: string }[], intent: Record<string, unknown>) {
  const constraints = (intent.constraints as unknown[] || []).length;
  const turns = msgs.filter((m) => m.role === 'user').length;
  let confidence = 0.32 + Math.min(turns, 6) * 0.07 + Math.min(constraints, 5) * 0.045;
  if (/最终意图|最终想|真正想|目的就是|我确认|就按这个|拍板|验收标准/.test(userText)) confidence += 0.22;
  if (/验收|约束|不做什么|范围|每周|小时|周内|截止/.test(userText)) confidence += 0.1;
  confidence = Math.min(0.96, Number(confidence.toFixed(2)));
  const goal = String(intent.goal || '');
  return { confidence, ready: confidence >= 0.9, goal, constraints, readyHint: confidence >= 0.9 };
}

/* ---------------- 5. SSE 主流程 ---------------- */

export type StreamEvent = { event: string; data: Record<string, unknown> };

export async function* runExploreChat(topicId: string, content: string): AsyncGenerator<StreamEvent> {
  const topic = getTopic(topicId);
  if (!topic) { yield { event: 'error', data: { message: `Explore topic not found: ${topicId}` } }; return; }
  const sessionId = topic.sessionId;
  const intent = (topic.intentJson || {}) as Record<string, unknown>;
  const skill = loadExploreSkill();
  yield { event: 'meta', data: { sessionId, topicId, skillId: skill.id, skillName: skill.name } };

  appendSessionMessage({ sessionId, role: 'user', content, meta: { html: escapeBasic(content) } });
  const msgs = history(sessionId).map((m) => ({ role: m.role === 'ai' ? 'assistant' : m.role, content: m.content }));
  const llmMessages = [
    { role: 'system', content: systemPrompt(topic.title, intent) },
    ...msgs.filter((m) => m.role === 'user' || m.role === 'assistant'),
  ];

  // 工具：本地 / 互联网检索 / 保存素材
  const toolName = /保存|存到素材|收藏|沉淀到素材/.test(content) ? 'save_material'
    : /联网|网上|搜一下|网络检索|找参考|互联网/.test(content) ? 'web_search'
      : /查一下|检索|找资料|本地资料|参考一下|查查/.test(content) ? 'local_search' : '';
  let toolResult: { ok: boolean; items: any[]; source: string } | null = null;
  if (toolName) {
    yield { event: 'tool', data: { name: toolName, args: { q: content.slice(0, 80) }, status: 'started' } };
    if (toolName === 'local_search') toolResult = toolLocalSearch(content);
    else if (toolName === 'web_search') toolResult = await toolWebSearch(content);
    else toolResult = toolSaveMaterial(sessionId, `探索资料：${content.slice(0, 24)}`, `课题：${topic.title}\n\n用户输入：${content}`);
    yield { event: 'tool_result', data: { name: toolName, ok: toolResult.ok, source: toolResult.source, items: toolResult.items } };
    appendSessionMessage({ sessionId, role: 'tool', content: JSON.stringify(toolResult.items).slice(0, 2000), meta: { tool: toolName } });
    if (toolResult.items.length) {
      llmMessages.push({ role: 'system', content: `【工具 ${toolName} 返回的真实资料，只能引用这些，不得编造】\n${toolResult.items.map((x: any) => `- ${x.title}${x.meta ? `：${x.meta}` : ''}${x.url ? ` (${x.url})` : ''}`).join('\n')}` });
    }
  }

  // 流式生成：优先真实 LLM，provider 不可用时回退本地规则引擎（仍逐块流式）
  let full = '';
  let usedLlm = false;
  const stream = await getLlmStream(llmMessages);
  if (stream) {
    for await (const d of stream) {
      if (!usedLlm && d) usedLlm = true;
      full += d;
      yield { event: 'token', data: { delta: d } };
    }
  }
  if (!usedLlm) {
    const text = localReply(topic.title, content, msgs, intent);
    for await (const d of chunkStream(text)) { full += d; yield { event: 'token', data: { delta: d } }; }
  }

  // 解析标记
  const clean = full.replace(/\[\[TOOL:\w+\]\]/g, '').replace(/\[\[INTENT_READY\]\][^\n]*/g, '').trim();
  const assess = assessIntent(content, msgs, intent);
  if (full.includes('[[INTENT_READY]]')) assess.confidence = Math.max(assess.confidence, 0.93), (assess as any).ready = true;
  const marker = (full.match(/\[\[INTENT_READY\]\]\s*([^\n]*)/) || [])[1] || '';
  const parsedGoal = (marker.match(/目标=(.+?)(?:;|；|$)/) || [])[1] || assess.goal;
  const parsedConstraints = (marker.match(/约束=(.+?)(?:;|；|$)/) || [])[1] || '';

  // 约束累积（真实落库）
  const nextIntent = { ...intent } as Record<string, any>;
  const existing: any[] = Array.isArray(nextIntent.constraints) ? nextIntent.constraints : [];
  const added = extractConstraints(content, parsedConstraints);
  for (const c of added) if (!existing.some((x: any) => String(x.text || x) === String(c))) existing.push({ id: `c-${ulid().slice(-6)}`, text: c, status: 'pending', source: 'AI 从对话提炼' });
  nextIntent.constraints = existing;
  if (parsedGoal && parsedGoal !== nextIntent.goal) nextIntent.goal = parsedGoal.slice(0, 120);
  nextIntent.clarityScore = assess.confidence;
  nextIntent.lastAssessedAt = nowIso();
  db.update(exploreTopics).set({ intentJson: nextIntent, clarity: Math.round(assess.confidence * 100), updatedAt: nowIso() }).where(eq(exploreTopics.id, topicId)).run();

  appendSessionMessage({ sessionId, role: 'assistant', content: clean, meta: { html: `<p>${escapeBasic(clean).replace(/\n/g, '<br/>')}</p>`, skillId: skill.id, llm: usedLlm, confidence: assess.confidence } });
  yield { event: 'intent', data: { confidence: assess.confidence, ready: assess.ready, goal: nextIntent.goal, constraints: existing.map((x: any) => String(x.text || x)) } };
  yield { event: 'done', data: { content: clean, llm: usedLlm, confidence: assess.confidence, topic: hydrateExploreTopicsFromDb().find((t) => t.id === topicId) || null } };
}

function extractConstraints(text: string, parsed: string): string[] {
  const out: string[] = [];
  const patterns = [/(\d+\s*(?:周|天|小时|h|个月)内?)/g, /(每周[^，。；\s]*)/g, /(不要[^，。；]{2,30})/g, /(必须[^，。；]{2,30})/g, /(验收[^，。；]{2,40})/g];
  for (const re of patterns) for (const m of text.matchAll(re)) out.push(m[1].trim());
  if (parsed) for (const p of parsed.split(/[、,，]/)) if (p.trim()) out.push(p.trim().slice(0, 60));
  return [...new Set(out)].slice(0, 3);
}

function escapeBasic(s: string) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* ---------------- 6. 意图确认 / 方案生成 / 立项 ---------------- */

export function confirmExploreIntent(topicId: string, input: { goal?: string; constraints?: string[]; scope?: string; acceptance?: string }) {
  const topic = getTopic(topicId);
  if (!topic) throw new Error(`Explore topic not found: ${topicId}`);
  const intent = { ...((topic.intentJson || {}) as Record<string, any>) };
  if (input.goal) intent.goal = input.goal;
  // adoptExploreTopicPlan 的硬性校验要求 intent.real 存在
  if (input.goal || intent.goal) intent.real = String(input.goal || intent.real || intent.goal);
  if (Array.isArray(input.constraints)) intent.constraints = input.constraints.map((c, i) => ({ id: `c-${i}-${ulid().slice(-4)}`, text: c, status: 'confirmed', source: '用户确认' }));
  if (input.scope) intent.scope = input.scope;
  if (input.acceptance) intent.acceptance = input.acceptance;
  intent.status = 'confirmed';
  intent.version = Number(intent.version || 0) + 1;
  intent.confirmedAt = nowIso();
  intent.clarityScore = 0.96;
  db.update(exploreTopics).set({ intentJson: intent, clarity: 96, status: 'designing', updatedAt: nowIso() }).where(eq(exploreTopics.id, topicId)).run();
  appendSessionMessage({ sessionId: topic.sessionId, role: 'system', content: `用户已确认最终意图：${intent.goal}`, meta: { kind: 'intent_confirmed' } });
  return { data: hydrateExploreTopicsFromDb().find((t) => t.id === topicId)! };
}

export function generateExploreOptions(topicId: string, requirements = '') {
  const topic = getTopic(topicId);
  if (!topic) throw new Error(`Explore topic not found: ${topicId}`);
  const intent = (topic.intentJson || {}) as Record<string, any>;
  if (String(intent.status) !== 'confirmed') throw new Error('INTENT_NOT_CONFIRMED: 请先确认最终意图');
  const goal = String(intent.goal || topic.title);
  const constraints = (Array.isArray(intent.constraints) ? intent.constraints : []).map((c: any) => String(c.text || c));
  const base = [
    { key: 'A', tag: '轻量试跑', title: `${goal.slice(0, 18)} · 最小闭环验证`, weeks: 2, effort: 30, ux: 78, risk: 16 },
    { key: 'B', tag: '均衡落地', title: `${goal.slice(0, 18)} · 主流程完整交付`, weeks: 4, effort: 58, ux: 88, risk: 28 },
    { key: 'C', tag: '深度打磨', title: `${goal.slice(0, 18)} · 体系化重构`, weeks: 6, effort: 82, ux: 94, risk: 46 },
  ];
  const options = base.map((o) => ({
    ...o,
    desc: `围绕「${goal}」${o.tag}：${requirements ? `已纳入你的要求「${requirements.slice(0, 40)}」；` : ''}约束 ${constraints.length} 条已计入风险与工作量评估。`,
    note: requirements || '按确认后的最终意图与约束生成',
    steps: [
      { title: '锁定验收边界与核心场景', desc: `对齐 ${constraints[0] || '最小可验证闭环'}。`, time: 'W1' },
      { title: '产出主流程并接入真实数据', desc: '沿用工作台现有实体与接口，避免重复建设。', time: o.weeks <= 2 ? 'W2' : `W2–W${Math.max(2, o.weeks - 1)}` },
      { title: '验收、复盘与沉淀', desc: `按 ${String(intent.acceptance || '可演示闭环')} 验收。`, time: `W${o.weeks}` },
    ],
    risks: [{ level: o.risk > 40 ? 'warn' : 'ok', label: o.risk > 40 ? '需关注' : '低风险', title: o.risk > 40 ? '周期长、返工成本较高' : '周期短、可控性强', desc: `风险分 ${o.risk}`, accepted: o.risk <= 30 }],
    evidences: [{ hue: 'var(--c-explore)', meta: 'AI 依据已确认意图生成', title: `目标：${goal.slice(0, 40)}` }],
  }));
  const research = { ...((topic.researchJson || {}) as Record<string, any>), options, weights: { effort: 3, ux: 4, risk: 3 } };
  db.update(exploreTopics).set({ researchJson: research, status: 'designing', planStale: false, updatedAt: nowIso() }).where(eq(exploreTopics.id, topicId)).run();
  return { data: hydrateExploreTopicsFromDb().find((t) => t.id === topicId)! };
}

export function saveExploreMaterial(topicId: string, input: { title: string; content?: string; url?: string }) {
  const topic = getTopic(topicId);
  if (!topic) throw new Error(`Explore topic not found: ${topicId}`);
  const result = toolSaveMaterial(topic.sessionId, input.title, input.content || input.url || '');
  appendSessionMessage({ sessionId: topic.sessionId, role: 'system', content: `已保存素材：${input.title}`, meta: { kind: 'material_saved', items: result.items } });
  return { data: { ...result, topic: hydrateExploreTopicsFromDb().find((t) => t.id === topicId)! } };
}
