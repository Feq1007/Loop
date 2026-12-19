import fs from 'node:fs';
import path from 'node:path';
import { ulid } from 'ulid';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { customTools } from '../db/schema.js';
import { config, isInsideDir, nowIso } from '../config.js';
import { broadcastSse } from './events.js';

export interface RuntimeSkillDef {
  id: string;
  name: string;
  description: string;
  tags: string[];
  requiredTools: string[];
  content: string;
  source: 'runtime' | 'plugin';
  pluginId?: string;
  filePath: string;
  editable: boolean;
}

export interface RuntimeAgentDef {
  id: string;
  name: string;
  description: string;
  modelSlot: string;
  systemPrompt: string;
  skills: string[];
  tools: string[];
  memoryScopes: string[];
  canDelegateTo: string[];
  interruptBefore: string[];
  budget: {
    maxSteps: number;
    maxRuntimeSeconds: number;
    maxToolCalls: number;
  };
  source: 'runtime' | 'plugin';
  pluginId?: string;
  filePath: string;
  editable: boolean;
}

export interface RuntimeTeamMember {
  agentId: string;
  role: string;
  handoffRule: string;
}

export interface RuntimeTeamDef {
  id: string;
  name: string;
  description: string;
  mode: 'supervisor' | 'parallel_fanout' | 'pipeline';
  leadAgent: string;
  sharedMemoryScope: string;
  members: RuntimeTeamMember[];
  budget: {
    maxSteps: number;
    maxRuntimeSeconds: number;
  };
  filePath: string;
  editable: boolean;
}

export interface RuntimeToolDescriptor {
  id: string;
  name: string;
  description: string;
  source: 'mcp' | 'builtin_worker' | 'custom';
  toolType: string;
  riskLevel: 'R0' | 'R1' | 'R2' | 'R3';
  enabled: boolean;
  schema: Record<string, unknown>;
  config?: Record<string, unknown>;
  editable: boolean;
}

const SAFE_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,63}$/;
const SAFE_TOOL_NAME_RE = /^[a-zA-Z][a-zA-Z0-9._-]{2,79}$/;

function assertSafeId(id: string, kind: string) {
  if (!SAFE_ID_RE.test(id)) {
    throw new Error(`INVALID_${kind.toUpperCase()}_ID: must match /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,63}$/`);
  }
}

function ensureRuntimeDirs() {
  for (const sub of ['skills', 'agents', 'teams']) {
    fs.mkdirSync(path.join(config.runtimeRoot, sub), { recursive: true });
  }
}

function parseScalar(raw: string): unknown {
  const s = raw.trim();
  if (s === '' || s === 'null' || s === '~') return '';
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  if (s.startsWith('[') && s.endsWith(']')) {
    const inner = s.slice(1, -1).trim();
    if (!inner) return [];
    return inner
      .split(',')
      .map((item) => String(parseScalar(item)))
      .filter(Boolean);
  }
  return s;
}

/**
 * 轻量零依赖 YAML 子集解析器：支持标量、多行 | 块、字符串列表、对象列表与一级嵌套对象。
 */
export function parseSimpleYaml(text: string): Record<string, any> {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const root: Record<string, any> = {};
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith('#')) {
      i += 1;
      continue;
    }

    const topMatch = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (!topMatch) {
      i += 1;
      continue;
    }

    const key = topMatch[1];
    const rest = topMatch[2].trim();

    if (rest === '|' || rest === '>') {
      const blockLines: string[] = [];
      i += 1;
      let baseIndent: number | null = null;
      while (i < lines.length) {
        const cur = lines[i];
        if (cur.trim() === '') {
          blockLines.push('');
          i += 1;
          continue;
        }
        const indent = cur.match(/^(\s*)/)?.[1].length || 0;
        if (indent === 0) break;
        if (baseIndent === null) baseIndent = indent;
        blockLines.push(cur.slice(Math.min(baseIndent, indent)));
        i += 1;
      }
      root[key] = blockLines.join('\n').trimEnd();
      continue;
    }

    if (rest !== '') {
      root[key] = parseScalar(rest);
      i += 1;
      continue;
    }

    // Empty value -> inspect indented children (array or object)
    i += 1;
    const childLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i];
      if (!cur.trim() || cur.trim().startsWith('#')) {
        i += 1;
        continue;
      }
      const indent = cur.match(/^(\s*)/)?.[1].length || 0;
      if (indent === 0) break;
      childLines.push(cur);
      i += 1;
    }

    if (childLines.length === 0) {
      root[key] = [];
      continue;
    }

    if (childLines[0].trim().startsWith('- ')) {
      const list: any[] = [];
      let currentObj: Record<string, any> | null = null;
      for (const cl of childLines) {
        const trimmed = cl.trim();
        if (trimmed.startsWith('- ')) {
          const afterDash = trimmed.slice(2).trim();
          const kv = afterDash.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
          if (kv) {
            currentObj = { [kv[1]]: parseScalar(kv[2]) };
            list.push(currentObj);
          } else {
            currentObj = null;
            list.push(parseScalar(afterDash));
          }
        } else if (currentObj) {
          const kv = trimmed.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
          if (kv) {
            currentObj[kv[1]] = parseScalar(kv[2]);
          }
        }
      }
      root[key] = list;
    } else {
      const obj: Record<string, any> = {};
      for (const cl of childLines) {
        const kv = cl.trim().match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
        if (kv) {
          obj[kv[1]] = parseScalar(kv[2]);
        }
      }
      root[key] = obj;
    }
  }

  return root;
}

function quoteYamlStr(v: string): string {
  if (/[:#[\]{}\n"']/.test(v) || v.trim() !== v || v === '') {
    return JSON.stringify(v);
  }
  return v;
}

function serializeAgentYaml(a: Omit<RuntimeAgentDef, 'source' | 'pluginId' | 'filePath' | 'editable'>): string {
  const lines: string[] = [
    `id: ${a.id}`,
    `name: ${quoteYamlStr(a.name)}`,
    `description: ${quoteYamlStr(a.description)}`,
    `model_slot: ${a.modelSlot || 'cloud-reasoning'}`,
  ];
  if (a.systemPrompt.trim()) {
    lines.push('system_prompt: |');
    for (const pl of a.systemPrompt.replace(/\r\n/g, '\n').split('\n')) {
      lines.push(`  ${pl}`);
    }
  }
  const emitList = (k: string, arr: string[]) => {
    if (!arr.length) {
      lines.push(`${k}: []`);
      return;
    }
    lines.push(`${k}:`);
    for (const item of arr) lines.push(`  - ${quoteYamlStr(item)}`);
  };
  emitList('skills', a.skills);
  emitList('tools', a.tools);
  emitList('memory_scopes', a.memoryScopes);
  emitList('can_delegate_to', a.canDelegateTo);
  emitList('interrupt_before', a.interruptBefore);
  lines.push('budget:');
  lines.push(`  max_steps: ${Math.max(1, Math.min(30, Number(a.budget.maxSteps || 12)))}`);
  lines.push(
    `  max_runtime_seconds: ${Math.max(30, Math.min(900, Number(a.budget.maxRuntimeSeconds || 240)))}`
  );
  lines.push(`  max_tool_calls: ${Math.max(1, Math.min(50, Number(a.budget.maxToolCalls || 20)))}`);
  return lines.join('\n') + '\n';
}

function serializeTeamYaml(t: Omit<RuntimeTeamDef, 'filePath' | 'editable'>): string {
  const lines: string[] = [
    `id: ${t.id}`,
    `name: ${quoteYamlStr(t.name)}`,
    `description: ${quoteYamlStr(t.description)}`,
    `mode: ${t.mode}`,
    `lead_agent: ${t.leadAgent}`,
    `shared_memory_scope: ${t.sharedMemoryScope || 'global'}`,
    'members:',
  ];
  for (const m of t.members) {
    lines.push(`  - agent_id: ${m.agentId}`);
    lines.push(`    role: ${quoteYamlStr(m.role)}`);
    lines.push(`    handoff_rule: ${quoteYamlStr(m.handoffRule)}`);
  }
  lines.push('budget:');
  lines.push(`  max_steps: ${Math.max(2, Math.min(40, Number(t.budget.maxSteps || 16)))}`);
  lines.push(
    `  max_runtime_seconds: ${Math.max(60, Math.min(1200, Number(t.budget.maxRuntimeSeconds || 300)))}`
  );
  return lines.join('\n') + '\n';
}

function parseSkillMarkdown(
  raw: string,
  fallbackId: string,
  source: 'runtime' | 'plugin',
  filePath: string,
  pluginId?: string
): RuntimeSkillDef {
  let meta: Record<string, any> = {};
  let body = raw;
  const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (fm) {
    meta = parseSimpleYaml(fm[1]);
    body = fm[2].trim();
  }
  const heading = body.match(/^#\s+(.+)$/m)?.[1]?.trim();
  const id = String(meta.id || fallbackId);
  return {
    id,
    name: String(meta.name || heading || id),
    description: String(meta.description || body.split('\n').find((l) => l.trim() && !l.startsWith('#')) || ''),
    tags: Array.isArray(meta.tags) ? meta.tags.map(String) : [],
    requiredTools: Array.isArray(meta.required_tools) ? meta.required_tools.map(String) : [],
    content: body,
    source,
    pluginId,
    filePath,
    editable: source === 'runtime',
  };
}

function serializeSkillMarkdown(input: {
  id: string;
  name: string;
  description: string;
  tags: string[];
  requiredTools: string[];
  content: string;
}): string {
  const fmLines = [
    '---',
    `id: ${input.id}`,
    `name: ${quoteYamlStr(input.name)}`,
    `description: ${quoteYamlStr(input.description)}`,
    `tags: [${input.tags.map((t) => quoteYamlStr(t)).join(', ')}]`,
  ];
  if (input.requiredTools.length > 0) {
    fmLines.push('required_tools:');
    for (const tool of input.requiredTools) fmLines.push(`  - ${tool}`);
  } else {
    fmLines.push('required_tools: []');
  }
  fmLines.push('---', '');
  return fmLines.join('\n') + input.content.trim() + '\n';
}

// ==========================================
// 1. Skills CRUD
// ==========================================

export function listRuntimeSkills(): RuntimeSkillDef[] {
  ensureRuntimeDirs();
  const out: RuntimeSkillDef[] = [];
  const seen = new Set<string>();

  const runtimeSkillsDir = path.join(config.runtimeRoot, 'skills');
  if (fs.existsSync(runtimeSkillsDir)) {
    for (const file of fs.readdirSync(runtimeSkillsDir).sort()) {
      if (!file.endsWith('.md')) continue;
      const full = path.join(runtimeSkillsDir, file);
      const skill = parseSkillMarkdown(
        fs.readFileSync(full, 'utf-8'),
        file.replace(/\.md$/, ''),
        'runtime',
        `runtime/skills/${file}`
      );
      seen.add(skill.id);
      out.push(skill);
    }
  }

  if (fs.existsSync(config.pluginsRoot)) {
    for (const entry of fs.readdirSync(config.pluginsRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const pSkillsDir = path.join(config.pluginsRoot, entry.name, 'skills');
      if (!fs.existsSync(pSkillsDir)) continue;
      for (const file of fs.readdirSync(pSkillsDir).sort()) {
        if (!file.endsWith('.md')) continue;
        const full = path.join(pSkillsDir, file);
        const fallbackId = `${entry.name}/${file.replace(/\.md$/, '')}`;
        const skill = parseSkillMarkdown(
          fs.readFileSync(full, 'utf-8'),
          fallbackId,
          'plugin',
          `plugins/${entry.name}/skills/${file}`,
          entry.name
        );
        if (!seen.has(skill.id)) {
          seen.add(skill.id);
          out.push(skill);
        }
      }
    }
  }

  return out;
}

export function upsertRuntimeSkill(input: {
  id: string;
  name: string;
  description?: string;
  tags?: string[];
  requiredTools?: string[];
  content: string;
}): RuntimeSkillDef {
  ensureRuntimeDirs();
  assertSafeId(input.id, 'skill');
  const target = path.resolve(config.runtimeRoot, 'skills', `${input.id}.md`);
  if (!isInsideDir(config.runtimeRoot, target)) {
    throw new Error('PATH_TRAVERSAL_BLOCKED');
  }
  const md = serializeSkillMarkdown({
    id: input.id,
    name: input.name.trim() || input.id,
    description: (input.description || '').trim(),
    tags: (input.tags || []).map((t) => t.trim()).filter(Boolean),
    requiredTools: (input.requiredTools || []).map((t) => t.trim()).filter(Boolean),
    content: input.content || '',
  });
  fs.writeFileSync(target, md, 'utf-8');
  const saved = parseSkillMarkdown(md, input.id, 'runtime', `runtime/skills/${input.id}.md`);
  broadcastSse('runtime.registry_updated', { kind: 'skill', id: saved.id });
  return saved;
}

export function deleteRuntimeSkill(skillId: string): { deleted: boolean; id: string } {
  assertSafeId(skillId, 'skill');
  const target = path.resolve(config.runtimeRoot, 'skills', `${skillId}.md`);
  if (!isInsideDir(config.runtimeRoot, target) || !fs.existsSync(target)) {
    throw new Error(`SKILL_NOT_FOUND_OR_READONLY: ${skillId}`);
  }
  fs.unlinkSync(target);
  broadcastSse('runtime.registry_updated', { kind: 'skill', id: skillId, deleted: true });
  return { deleted: true, id: skillId };
}

// ==========================================
// 2. Agents CRUD
// ==========================================

function normalizeAgentFromYaml(
  raw: Record<string, any>,
  fallbackId: string,
  source: 'runtime' | 'plugin',
  filePath: string,
  pluginId?: string
): RuntimeAgentDef {
  const budget = (raw.budget && typeof raw.budget === 'object' ? raw.budget : {}) as Record<string, any>;
  return {
    id: String(raw.id || fallbackId),
    name: String(raw.name || raw.id || fallbackId),
    description: String(raw.description || ''),
    modelSlot: String(raw.model_slot || 'cloud-reasoning'),
    systemPrompt: String(raw.system_prompt || ''),
    skills: Array.isArray(raw.skills) ? raw.skills.map(String) : [],
    tools: Array.isArray(raw.tools) ? raw.tools.map(String) : [],
    memoryScopes: Array.isArray(raw.memory_scopes) ? raw.memory_scopes.map(String) : ['global'],
    canDelegateTo: Array.isArray(raw.can_delegate_to) ? raw.can_delegate_to.map(String) : [],
    interruptBefore: Array.isArray(raw.interrupt_before) ? raw.interrupt_before.map(String) : [],
    budget: {
      maxSteps: Number(budget.max_steps || 12),
      maxRuntimeSeconds: Number(budget.max_runtime_seconds || 240),
      maxToolCalls: Number(budget.max_tool_calls || 20),
    },
    source,
    pluginId,
    filePath,
    editable: source === 'runtime',
  };
}

export function listRuntimeAgents(): RuntimeAgentDef[] {
  ensureRuntimeDirs();
  const out: RuntimeAgentDef[] = [];
  const seen = new Set<string>();

  const runtimeAgentsDir = path.join(config.runtimeRoot, 'agents');
  if (fs.existsSync(runtimeAgentsDir)) {
    for (const file of fs.readdirSync(runtimeAgentsDir).sort()) {
      if (!file.endsWith('.yaml') && !file.endsWith('.yml')) continue;
      const full = path.join(runtimeAgentsDir, file);
      const parsed = parseSimpleYaml(fs.readFileSync(full, 'utf-8'));
      const agent = normalizeAgentFromYaml(
        parsed,
        file.replace(/\.ya?ml$/, ''),
        'runtime',
        `runtime/agents/${file}`
      );
      seen.add(agent.id);
      out.push(agent);
    }
  }

  if (fs.existsSync(config.pluginsRoot)) {
    for (const entry of fs.readdirSync(config.pluginsRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const pAgentsDir = path.join(config.pluginsRoot, entry.name, 'agents');
      if (!fs.existsSync(pAgentsDir)) continue;
      for (const file of fs.readdirSync(pAgentsDir).sort()) {
        if (!file.endsWith('.yaml') && !file.endsWith('.yml')) continue;
        const full = path.join(pAgentsDir, file);
        const parsed = parseSimpleYaml(fs.readFileSync(full, 'utf-8'));
        const agent = normalizeAgentFromYaml(
          parsed,
          file.replace(/\.ya?ml$/, ''),
          'plugin',
          `plugins/${entry.name}/agents/${file}`,
          entry.name
        );
        if (!seen.has(agent.id)) {
          seen.add(agent.id);
          out.push(agent);
        }
      }
    }
  }

  return out;
}

export function getRuntimeAgent(agentId: string): RuntimeAgentDef | null {
  return listRuntimeAgents().find((a) => a.id === agentId) || null;
}

export function upsertRuntimeAgent(input: {
  id: string;
  name: string;
  description?: string;
  modelSlot?: string;
  systemPrompt?: string;
  skills?: string[];
  tools?: string[];
  memoryScopes?: string[];
  canDelegateTo?: string[];
  interruptBefore?: string[];
  budget?: { maxSteps?: number; maxRuntimeSeconds?: number; maxToolCalls?: number };
}): RuntimeAgentDef {
  ensureRuntimeDirs();
  assertSafeId(input.id, 'agent');
  const target = path.resolve(config.runtimeRoot, 'agents', `${input.id}.yaml`);
  if (!isInsideDir(config.runtimeRoot, target)) {
    throw new Error('PATH_TRAVERSAL_BLOCKED');
  }
  const normalized = {
    id: input.id,
    name: input.name.trim() || input.id,
    description: (input.description || '').trim(),
    modelSlot: input.modelSlot || 'cloud-reasoning',
    systemPrompt: input.systemPrompt || '',
    skills: (input.skills || []).map((s) => s.trim()).filter(Boolean),
    tools: (input.tools || []).map((s) => s.trim()).filter(Boolean),
    memoryScopes:
      input.memoryScopes && input.memoryScopes.length > 0
        ? input.memoryScopes.map((s) => s.trim()).filter(Boolean)
        : ['global'],
    canDelegateTo: (input.canDelegateTo || []).map((s) => s.trim()).filter(Boolean),
    interruptBefore: (input.interruptBefore || []).map((s) => s.trim()).filter(Boolean),
    budget: {
      maxSteps: Number(input.budget?.maxSteps || 12),
      maxRuntimeSeconds: Number(input.budget?.maxRuntimeSeconds || 240),
      maxToolCalls: Number(input.budget?.maxToolCalls || 20),
    },
  };
  fs.writeFileSync(target, serializeAgentYaml(normalized), 'utf-8');
  const saved: RuntimeAgentDef = {
    ...normalized,
    source: 'runtime',
    filePath: `runtime/agents/${input.id}.yaml`,
    editable: true,
  };
  broadcastSse('runtime.registry_updated', { kind: 'agent', id: saved.id });
  return saved;
}

export function deleteRuntimeAgent(agentId: string): { deleted: boolean; id: string } {
  assertSafeId(agentId, 'agent');
  const target = path.resolve(config.runtimeRoot, 'agents', `${agentId}.yaml`);
  if (!isInsideDir(config.runtimeRoot, target) || !fs.existsSync(target)) {
    throw new Error(`AGENT_NOT_FOUND_OR_READONLY: ${agentId}`);
  }
  fs.unlinkSync(target);
  broadcastSse('runtime.registry_updated', { kind: 'agent', id: agentId, deleted: true });
  return { deleted: true, id: agentId };
}

// ==========================================
// 3. Agent Teams CRUD
// ==========================================

function normalizeTeamFromYaml(raw: Record<string, any>, fallbackId: string, filePath: string): RuntimeTeamDef {
  const budget = (raw.budget && typeof raw.budget === 'object' ? raw.budget : {}) as Record<string, any>;
  const modeRaw = String(raw.mode || 'supervisor');
  const mode: RuntimeTeamDef['mode'] =
    modeRaw === 'parallel_fanout' || modeRaw === 'pipeline' ? modeRaw : 'supervisor';
  const rawMembers = Array.isArray(raw.members) ? raw.members : [];
  const members: RuntimeTeamMember[] = rawMembers
    .filter((m) => m && typeof m === 'object' && m.agent_id)
    .map((m) => ({
      agentId: String(m.agent_id),
      role: String(m.role || m.agent_id),
      handoffRule: String(m.handoff_rule || ''),
    }));

  return {
    id: String(raw.id || fallbackId),
    name: String(raw.name || raw.id || fallbackId),
    description: String(raw.description || ''),
    mode,
    leadAgent: String(raw.lead_agent || 'general_executor_agent'),
    sharedMemoryScope: String(raw.shared_memory_scope || 'global'),
    members,
    budget: {
      maxSteps: Number(budget.max_steps || 16),
      maxRuntimeSeconds: Number(budget.max_runtime_seconds || 300),
    },
    filePath,
    editable: true,
  };
}

export function listRuntimeTeams(): RuntimeTeamDef[] {
  ensureRuntimeDirs();
  const dir = path.join(config.runtimeRoot, 'teams');
  const out: RuntimeTeamDef[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const file of fs.readdirSync(dir).sort()) {
    if (!file.endsWith('.yaml') && !file.endsWith('.yml')) continue;
    const full = path.join(dir, file);
    const parsed = parseSimpleYaml(fs.readFileSync(full, 'utf-8'));
    out.push(normalizeTeamFromYaml(parsed, file.replace(/\.ya?ml$/, ''), `runtime/teams/${file}`));
  }
  return out;
}

export function getRuntimeTeam(teamId: string): RuntimeTeamDef | null {
  return listRuntimeTeams().find((t) => t.id === teamId) || null;
}

export function upsertRuntimeTeam(input: {
  id: string;
  name: string;
  description?: string;
  mode?: 'supervisor' | 'parallel_fanout' | 'pipeline';
  leadAgent: string;
  sharedMemoryScope?: string;
  members: Array<{ agentId: string; role?: string; handoffRule?: string }>;
  budget?: { maxSteps?: number; maxRuntimeSeconds?: number };
}): RuntimeTeamDef {
  ensureRuntimeDirs();
  assertSafeId(input.id, 'team');
  const target = path.resolve(config.runtimeRoot, 'teams', `${input.id}.yaml`);
  if (!isInsideDir(config.runtimeRoot, target)) {
    throw new Error('PATH_TRAVERSAL_BLOCKED');
  }
  const normalized = {
    id: input.id,
    name: input.name.trim() || input.id,
    description: (input.description || '').trim(),
    mode: input.mode || 'supervisor',
    leadAgent: input.leadAgent || 'general_executor_agent',
    sharedMemoryScope: input.sharedMemoryScope || 'global',
    members: (input.members || [])
      .filter((m) => m.agentId && m.agentId.trim())
      .map((m) => ({
        agentId: m.agentId.trim(),
        role: (m.role || m.agentId).trim(),
        handoffRule: (m.handoffRule || '').trim(),
      })),
    budget: {
      maxSteps: Number(input.budget?.maxSteps || 16),
      maxRuntimeSeconds: Number(input.budget?.maxRuntimeSeconds || 300),
    },
  };
  fs.writeFileSync(target, serializeTeamYaml(normalized), 'utf-8');
  const saved: RuntimeTeamDef = {
    ...normalized,
    filePath: `runtime/teams/${input.id}.yaml`,
    editable: true,
  };
  broadcastSse('runtime.registry_updated', { kind: 'team', id: saved.id });
  return saved;
}

export function deleteRuntimeTeam(teamId: string): { deleted: boolean; id: string } {
  assertSafeId(teamId, 'team');
  const target = path.resolve(config.runtimeRoot, 'teams', `${teamId}.yaml`);
  if (!isInsideDir(config.runtimeRoot, target) || !fs.existsSync(target)) {
    throw new Error(`TEAM_NOT_FOUND: ${teamId}`);
  }
  fs.unlinkSync(target);
  broadcastSse('runtime.registry_updated', { kind: 'team', id: teamId, deleted: true });
  return { deleted: true, id: teamId };
}

// ==========================================
// 4. Built-in Worker Tools + Custom Tools CRUD
// ==========================================

export const BUILTIN_WORKER_TOOLS: RuntimeToolDescriptor[] = [
  {
    id: 'builtin_net_fetch_url',
    name: 'net.fetch_url',
    description: '安全抓取网页或文档 URL（内置 SSRF 防护），提取标题、正文纯文本与元信息',
    source: 'builtin_worker',
    toolType: 'builtin_http',
    riskLevel: 'R0',
    enabled: true,
    editable: false,
    schema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: '待抓取的 http/https 链接' },
        maxChars: { type: 'integer', description: '最大提取字符数，默认 8000' },
      },
      required: ['url'],
    },
  },
  {
    id: 'builtin_net_download_url',
    name: 'net.download_url',
    description: '智能下载任意链接至任务 Vault 目录：自动识别视频网站调用 yt-dlp，或流式下载文档/PDF/图片，并可选登记任务 Artifact 与知识索引',
    source: 'builtin_worker',
    toolType: 'builtin_downloader',
    riskLevel: 'R1',
    enabled: true,
    editable: false,
    schema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: '待下载的 http/https 链接' },
        subDir: { type: 'string', description: '保存到任务目录下的子目录（如 downloads 或 media_ref）' },
        fileName: { type: 'string', description: '可选自定义文件名' },
        registerArtifact: { type: 'boolean', description: '是否自动登记为任务 Artifact，默认 true' },
        indexKnowledge: { type: 'boolean', description: '若为文本/网页文件，是否同步写入 FTS5 知识库，默认 true' },
      },
      required: ['url'],
    },
  },
  {
    id: 'builtin_net_web_search',
    name: 'net.web_search',
    description: '联网检索公开资料并返回标题、链接与摘要列表',
    source: 'builtin_worker',
    toolType: 'builtin_search',
    riskLevel: 'R0',
    enabled: true,
    editable: false,
    schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '搜索关键词' },
        maxResults: { type: 'integer', description: '最多返回条数，默认 5' },
      },
      required: ['query'],
    },
  },
  {
    id: 'builtin_vault_list_files',
    name: 'vault.list_files',
    description: '列出当前任务 Vault 目录（或指定子路径）下的所有文件',
    source: 'builtin_worker',
    toolType: 'builtin_vault',
    riskLevel: 'R0',
    enabled: true,
    editable: false,
    schema: {
      type: 'object',
      properties: {
        subPath: { type: 'string', description: '相对于当前任务目录的子路径，留空列根目录' },
      },
    },
  },
  {
    id: 'builtin_vault_read_file',
    name: 'vault.read_file',
    description: '读取 VAULT_ROOT 内指定文本/Markdown/JSON 文件内容（强路径穿越防护）',
    source: 'builtin_worker',
    toolType: 'builtin_vault',
    riskLevel: 'R0',
    enabled: true,
    editable: false,
    schema: {
      type: 'object',
      properties: {
        relPath: { type: 'string', description: '相对任务目录或 VAULT_ROOT 的文件路径' },
        maxChars: { type: 'integer', description: '最大读取字符数，默认 12000' },
      },
      required: ['relPath'],
    },
  },
  {
    id: 'builtin_vault_write_file',
    name: 'vault.write_file',
    description: '在当前任务 Vault 目录内创建或更新 Markdown/JSON/文本文件（严禁越界）',
    source: 'builtin_worker',
    toolType: 'builtin_vault',
    riskLevel: 'R1',
    enabled: true,
    editable: false,
    schema: {
      type: 'object',
      properties: {
        relPath: { type: 'string', description: '相对当前任务目录的文件名或路径，如 notes/summary.md' },
        content: { type: 'string', description: '要写入的完整文本内容' },
        registerArtifact: { type: 'boolean', description: '是否同时登记为任务 Artifact' },
        artifactTitle: { type: 'string', description: '登记 Artifact 时展示的标题' },
      },
      required: ['relPath', 'content'],
    },
  },
  {
    id: 'builtin_media_video_breakdown',
    name: 'media.video_breakdown',
    description: '派发本地媒体拉片与 SenseVoice CLI ASR 转录任务（yt-dlp + ffmpeg 抽帧 + 离线语音转录）',
    source: 'builtin_worker',
    toolType: 'builtin_media',
    riskLevel: 'R1',
    enabled: true,
    editable: false,
    schema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: '参考视频链接' },
      },
      required: ['url'],
    },
  },
  {
    id: 'builtin_code_sandbox_list',
    name: 'code.sandbox_list',
    description: '列出当前任务隔离 Git Worktree 沙箱内的源码与测试文件',
    source: 'builtin_worker',
    toolType: 'builtin_sandbox',
    riskLevel: 'R0',
    enabled: true,
    editable: false,
    schema: { type: 'object', properties: {} },
  },
  {
    id: 'builtin_code_sandbox_read',
    name: 'code.sandbox_read',
    description: '读取隔离沙箱内的源代码或测试文件',
    source: 'builtin_worker',
    toolType: 'builtin_sandbox',
    riskLevel: 'R0',
    enabled: true,
    editable: false,
    schema: {
      type: 'object',
      properties: {
        filePath: { type: 'string', description: '相对沙箱根目录的文件路径' },
      },
      required: ['filePath'],
    },
  },
  {
    id: 'builtin_code_sandbox_write',
    name: 'code.sandbox_write',
    description: '向隔离 Git Worktree 沙箱写入实现代码或单元测试文件',
    source: 'builtin_worker',
    toolType: 'builtin_sandbox',
    riskLevel: 'R1',
    enabled: true,
    editable: false,
    schema: {
      type: 'object',
      properties: {
        filePath: { type: 'string', description: '相对沙箱根目录的文件路径，如 src/feature.js' },
        content: { type: 'string', description: '完整文件内容' },
      },
      required: ['filePath', 'content'],
    },
  },
  {
    id: 'builtin_code_sandbox_run_test',
    name: 'code.sandbox_run_test',
    description: '在隔离沙箱内运行受限测试命令（node --test / npm test）并返回退出码与日志',
    source: 'builtin_worker',
    toolType: 'builtin_sandbox',
    riskLevel: 'R1',
    enabled: true,
    editable: false,
    schema: {
      type: 'object',
      properties: {
        testRunner: { type: 'string', enum: ['node_test', 'npm_test'], description: '测试执行器，默认 node_test' },
      },
    },
  },
  {
    id: 'builtin_team_delegate',
    name: 'team.delegate',
    description: '向团队内的专职子 Agent 委派子任务并等待其结构化汇报（作为子运行记录全链路可追踪）',
    source: 'builtin_worker',
    toolType: 'builtin_team',
    riskLevel: 'R0',
    enabled: true,
    editable: false,
    schema: {
      type: 'object',
      properties: {
        agentId: { type: 'string', description: '目标子 Agent ID，如 research_subagent 或 media_downloader_agent' },
        instruction: { type: 'string', description: '清晰的子任务指令与期望输出格式' },
      },
      required: ['agentId', 'instruction'],
    },
  },
  {
    id: 'builtin_team_fanout',
    name: 'team.fanout',
    description: '并行委派多个专职子 Agent 同时执行互不依赖的子任务，汇总所有子 Agent 报告',
    source: 'builtin_worker',
    toolType: 'builtin_team',
    riskLevel: 'R0',
    enabled: true,
    editable: false,
    schema: {
      type: 'object',
      properties: {
        assignments: {
          type: 'array',
          description: '并行任务列表',
          items: {
            type: 'object',
            properties: {
              agentId: { type: 'string' },
              instruction: { type: 'string' },
            },
            required: ['agentId', 'instruction'],
          },
        },
      },
      required: ['assignments'],
    },
  },
];

export function listCustomTools() {
  return db.select().from(customTools).orderBy(desc(customTools.updatedAt)).all();
}

export function upsertCustomTool(input: {
  name: string;
  description: string;
  toolType: 'http_webhook' | 'shell_template';
  riskLevel?: 'R0' | 'R1' | 'R2' | 'R3';
  schemaJson?: Record<string, unknown>;
  configJson: Record<string, unknown>;
  enabled?: boolean;
}) {
  const name = input.name.trim();
  if (!SAFE_TOOL_NAME_RE.test(name)) {
    throw new Error('INVALID_TOOL_NAME: must start with letter and contain only letters/digits/._-');
  }
  // Phase 0：shell_template 属 R1 宿主机命令执行面，禁止通过任何入口注册；旧记录也不得执行。
  if (input.toolType === 'shell_template') {
    throw new Error('SHELL_TEMPLATE_DISABLED');
  }
  const ts = nowIso();
  const existing = db.select().from(customTools).where(eq(customTools.name, name)).get();

  if (existing) {
    db.update(customTools)
      .set({
        description: input.description.trim(),
        toolType: input.toolType,
        riskLevel: input.riskLevel || (existing.riskLevel as any),
        schemaJson: input.schemaJson || existing.schemaJson,
        configJson: input.configJson,
        enabled: input.enabled ?? existing.enabled,
        updatedAt: ts,
      })
      .where(eq(customTools.id, existing.id))
      .run();
    const updated = db.select().from(customTools).where(eq(customTools.id, existing.id)).get()!;
    broadcastSse('runtime.registry_updated', { kind: 'tool', id: updated.id, name: updated.name });
    return updated;
  }

  const id = `ctool_${ulid()}`;
  db.insert(customTools)
    .values({
      id,
      name,
      description: input.description.trim(),
      toolType: input.toolType,
      riskLevel: input.riskLevel || 'R1',
      schemaJson: input.schemaJson || { type: 'object', properties: {} },
      configJson: input.configJson,
      enabled: input.enabled ?? true,
      createdAt: ts,
      updatedAt: ts,
    })
    .run();
  const created = db.select().from(customTools).where(eq(customTools.id, id)).get()!;
  broadcastSse('runtime.registry_updated', { kind: 'tool', id: created.id, name: created.name });
  return created;
}

export function deleteCustomTool(toolIdOrName: string) {
  const existing =
    db.select().from(customTools).where(eq(customTools.id, toolIdOrName)).get() ||
    db.select().from(customTools).where(eq(customTools.name, toolIdOrName)).get();
  if (!existing) throw new Error(`CUSTOM_TOOL_NOT_FOUND: ${toolIdOrName}`);
  db.delete(customTools).where(eq(customTools.id, existing.id)).run();
  broadcastSse('runtime.registry_updated', { kind: 'tool', id: existing.id, deleted: true });
  return { deleted: true, id: existing.id, name: existing.name };
}

export function listAllRuntimeTools(
  mcpTools: Array<{ name: string; description: string; riskLevel: 'R0' | 'R1' | 'R2' | 'R3'; inputSchema?: Record<string, unknown> }>
): RuntimeToolDescriptor[] {
  const custom = listCustomTools().map<RuntimeToolDescriptor>((c) => ({
    id: c.id,
    name: c.name,
    description: c.description,
    source: 'custom',
    toolType: c.toolType,
    riskLevel: (c.riskLevel as any) || 'R1',
    enabled: Boolean(c.enabled),
    schema: c.schemaJson || { type: 'object', properties: {} },
    config: c.configJson || {},
    editable: true,
  }));

  const mcpList = mcpTools.map<RuntimeToolDescriptor>((m) => ({
    id: `mcp_${m.name}`,
    name: m.name,
    description: m.description,
    source: 'mcp',
    toolType: 'mcp_tool',
    riskLevel: m.riskLevel,
    enabled: true,
    schema: m.inputSchema || { type: 'object', properties: {} },
    editable: false,
  }));

  return [...BUILTIN_WORKER_TOOLS, ...custom, ...mcpList];
}
