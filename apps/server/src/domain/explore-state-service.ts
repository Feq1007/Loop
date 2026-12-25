import { eq } from 'drizzle-orm';
import { ulid } from 'ulid';
import {
  zonedDateTimeToUtcIso,
  ERROR_CODES,
  ExploreWorkspaceStateSchema,
  WorkPlatformError,
  type AdoptExploreOptionInput,
  type ExploreOption,
  type ExploreVerifyItem,
  type ExploreWorkspaceState,
  type PatchExploreStateInput,
  type SynthesizeExploreInput,
} from '@workplatform/shared';
import { db } from '../db/index.js';
import { aiMessages, aiSessions, goals, tasks } from '../db/schema.js';
import { createIdeaTask } from './task-service.js';
import { config, nowIso } from '../config.js';
import { broadcastSse } from './events.js';
import { createGoal, linkTaskToGoal } from './goal-service.js';
import { confirmMemory, proposeCandidateMemory, searchMemories } from './memory-service.js';
import { listParseJobs, parseJobSummary } from './parse-job-service.js';
import { appendSessionMessage, confirmIdeaFromSession, getSessionDetail } from './session-service.js';

export function defaultExploreState(initialText = ''): ExploreWorkspaceState {
  const cleanInitial = initialText.trim().slice(0, 300);
  return {
    clarity: cleanInitial ? 28 : 15,
    planStale: false,
    intent: {
      initial: cleanInitial,
      goal: cleanInitial,
      real: '',
      scope: '',
      acceptance: '',
      outOfScope: '',
      status: 'exploring',
      version: 1,
      confirmedAt: null,
      confirmedBy: null,
      awaitingRevision: false,
      history: [],
      constraints: [],
      memories: [],
    },
    weights: { effort: 35, ux: 40, risk: 25 },
    pinnedSourceIds: [],
    options: [],
    archive: null,
  };
}

export function normalizeExploreState(
  raw: unknown,
  fallbackInitial = ''
): ExploreWorkspaceState {
  if (raw && typeof raw === 'object') {
    const parsed = ExploreWorkspaceStateSchema.safeParse(raw);
    if (parsed.success) {
      if (!parsed.data.intent.initial && fallbackInitial.trim()) {
        return {
          ...parsed.data,
          intent: {
            ...parsed.data.intent,
            initial: fallbackInitial.trim().slice(0, 300),
            goal: parsed.data.intent.goal || fallbackInitial.trim().slice(0, 300),
          },
        };
      }
      return parsed.data;
    }
  }
  return defaultExploreState(fallbackInitial);
}

function recomputeClarity(state: ExploreWorkspaceState, parseJobCount: number): number {
  let score = 20;
  if (state.intent.initial) score += 10;
  if (state.intent.real) score += 18;
  if (state.intent.status === 'proposed') score += 12;
  if (state.intent.status === 'confirmed') score += 28;
  const confirmedConstraints = state.intent.constraints.filter((c) => c.status === 'confirmed').length;
  const confirmedMemories = state.intent.memories.filter((m) => m.status === 'confirmed').length;
  score += Math.min(10, confirmedConstraints * 4);
  score += Math.min(6, confirmedMemories * 3);
  score += Math.min(8, parseJobCount * 4);
  if (state.options.length > 0 && !state.planStale) score += 10;
  if (state.archive) score = 100;
  return Math.max(0, Math.min(100, score));
}

function saveExploreState(sessionId: string, state: ExploreWorkspaceState): ExploreWorkspaceState {
  const ts = nowIso();
  db.update(aiSessions)
    .set({ exploreStateJson: state as unknown as Record<string, unknown>, updatedAt: ts })
    .where(eq(aiSessions.id, sessionId))
    .run();
  broadcastSse('session.updated', { sessionId, exploreUpdated: true });
  return state;
}

function extractConstraintCandidates(userTexts: string[], existing: ExploreVerifyItem[]): ExploreVerifyItem[] {
  const seen = new Set(existing.map((item) => item.text.trim().toLowerCase()));
  const out: ExploreVerifyItem[] = [];
  const cueRe = /(不能|不要|必须|限制|约束|预算|周期|不超过|控制在|至少|优先|保持|兼容|离线|本地|安全|零依赖|只看|仅做|不改|尽量)/;
  for (const raw of userTexts) {
    const clauses = raw
      .replace(/https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/gi, ' ')
      .split(/[\n。；;！？!?]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 6 && s.length <= 90);
    for (const clause of clauses) {
      if (!cueRe.test(clause)) continue;
      if (/记住|记一下|以后都|偏好是|我不喜欢|我喜欢/.test(clause)) continue;
      const key = clause.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        id: `c_${ulid().slice(-8)}`,
        text: clause,
        status: 'pending',
        source: '对话提取',
      });
      if (out.length >= 5) return out;
    }
  }
  return out;
}

function extractNewMemoryCandidates(userTexts: string[], existing: ExploreVerifyItem[]): ExploreVerifyItem[] {
  const seen = new Set(existing.map((item) => item.text.trim().toLowerCase()));
  const out: ExploreVerifyItem[] = [];
  for (const raw of userTexts) {
    const clauses = raw
      .split(/[\n。；;！？!?]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 5 && s.length <= 120);
    for (const clause of clauses) {
      if (!/(记住|记一下|以后都|偏好是|我不喜欢|我喜欢|默认用|习惯用)/.test(clause)) continue;
      const clean = clause.replace(/^(请)?(帮我)?(记住|记一下)[，,:：\s]*/, '').trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        id: `m_new_${ulid().slice(-8)}`,
        text: clean,
        status: 'pending',
        source: '对话新偏好',
        isNew: true,
        memoryId: null,
      });
      if (out.length >= 4) return out;
    }
  }
  return out;
}

interface ExtractedStep {
  title: string;
  desc: string;
  time: string;
}

function extractDiscussionPoints(messages: Array<{ role: string; content: string }>): {
  userPoints: string[];
  assistantSteps: ExtractedStep[];
} {
  const userPoints: string[] = [];
  const seenPoints = new Set<string>();
  const addPoint = (raw: string) => {
    const clean = raw
      .replace(/https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/gi, '')
      .replace(/^\s*(?:\d+[.、)）]|[-*•])\s*/, '')
      .trim();
    if (clean.length < 4 || clean.length > 100) return;
    if (/^(嗯|好|可以|行|是的|继续|再聊聊|帮我|谢谢)$/.test(clean)) return;
    const key = clean.toLowerCase();
    if (seenPoints.has(key)) return;
    seenPoints.add(key);
    userPoints.push(clean);
  };

  for (const m of messages) {
    if (m.role !== 'user') continue;
    const lines = m.content.split(/[\n；;。]+/);
    for (const line of lines) {
      addPoint(line);
    }
  }

  const assistantSteps: ExtractedStep[] = [];
  const seenSteps = new Set<string>();
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m.role !== 'assistant') continue;
    // 提取 Markdown 表格中的步骤行（如 | t1 | 步骤描述 | 30min |）
    for (const line of m.content.split('\n')) {
      const tableMatch = /^\|\s*(?:t?\d+|P\d+|阶段\d+)\s*\|\s*([^|]{4,80})\s*\|\s*([^|]{1,24})\s*\|/i.exec(line.trim());
      if (tableMatch) {
        const rawTitle = tableMatch[1].replace(/\*\*/g, '').trim();
        const rawTime = tableMatch[2].replace(/\*\*/g, '').trim();
        const key = rawTitle.toLowerCase();
        if (rawTitle && !seenSteps.has(key)) {
          seenSteps.add(key);
          assistantSteps.push({
            title: rawTitle.slice(0, 48),
            desc: rawTitle.length > 48 ? rawTitle : '依据对话中讨论的具体步骤执行并确认',
            time: rawTime || '待估时',
          });
        }
      }
    }
    if (assistantSteps.length >= 2) break;
  }

  return {
    userPoints: userPoints.slice(0, 12),
    assistantSteps: assistantSteps.reverse().slice(0, 8),
  };
}

function buildOptionsFromContext(input: {
  topicTitle: string;
  scope: string;
  keywords: string[];
  userPoints: string[];
  assistantSteps: ExtractedStep[];
  constraintsCount: number;
  sourcesCount: number;
  memoriesCount: number;
  pinnedCount: number;
  existingOptions: ExploreOption[];
  mode: 'options' | 'iterate';
  instruction?: string;
}): ExploreOption[] {
  const subject = input.topicTitle.slice(0, 28) || '当前课题';
  const kwHint = input.keywords.length > 0 ? input.keywords.slice(0, 3).join('、') : subject;
  const evidencesBase = [
    {
      hue: 'var(--c-explore)',
      meta: input.sourcesCount > 0 ? `来自 ${input.sourcesCount} 项解析资料` : '来自对话诉求',
      title: input.sourcesCount > 0 ? `已提取关键词：${kwHint}` : `提炼自 ${Math.max(1, input.userPoints.length)} 条对话要点`,
    },
    {
      hue: 'var(--c-plan)',
      meta: input.constraintsCount > 0 ? `命中 ${input.constraintsCount} 条约束` : '默认轻量约束',
      title: input.constraintsCount > 0 ? '方案已纳入当前确认的约束条件' : '支持随时增删与重排任务步骤',
    },
    {
      hue: 'var(--c-memory)',
      meta: input.memoriesCount > 0 ? `参考 ${input.memoriesCount} 条记忆` : '本地闭环优先',
      title: input.memoriesCount > 0 ? '复用历史工作习惯与偏好' : '可沉淀为可复用的目标模板',
    },
  ];

  // 从对话提取动态任务源（优先使用对话中已对齐的步骤，其次使用用户关键诉求）
  const dynamicSeedSteps: ExtractedStep[] =
    input.assistantSteps.length >= 2
      ? input.assistantSteps
      : input.userPoints.map((pt, idx) => ({
          title: pt.slice(0, 34),
          desc: `围绕「${pt}」完成设计、执行或核验`,
          time: idx === 0 ? '第 1–2 天' : '按需推进',
        }));

  if (input.mode === 'iterate') {
    const nextIdx = input.existingOptions.length;
    const key = String.fromCharCode(65 + Math.min(nextIdx, 25));
    const reqText = (input.instruction || '融合最优方案并压缩交付周期').trim();
    const isCompress = /压缩|缩短|快|周|天|精简|mvp|砍/i.test(reqText);
    const isExpand = /详细|完整|拆细|细化|增加|扩展|全部/i.test(reqText);
    const isMerge = /融合|合并|结合|a\s*\+\s*b|折中/i.test(reqText);
    const optTitle = isCompress
      ? `${subject} · 精简加速版`
      : isExpand
        ? `${subject} · 细化扩展版`
        : isMerge
          ? `${subject} · 融合均衡版`
          : `${subject} · 定制迭代版`;

    let iterSteps: ExtractedStep[];
    if (isCompress) {
      const top = dynamicSeedSteps.slice(0, 2);
      iterSteps = top.length > 0
        ? top
        : [{ title: `完成「${reqText.slice(0, 20)}」核心链路`, desc: `聚焦最关键产出`, time: '1–2 天' }];
      if (iterSteps.length < 2) {
        iterSteps.push({ title: '快速实测验收', desc: '对照核心诉求验证可用并收尾', time: '收尾日' });
      }
    } else if (isExpand && dynamicSeedSteps.length >= 2) {
      iterSteps = [
        ...dynamicSeedSteps.slice(0, 5),
        { title: `落实补充要求：${reqText.slice(0, 24)}`, desc: reqText, time: '机动阶段' },
        { title: '全链路验收与经验沉淀', desc: '核验每项交付物并归档复盘结论', time: '收尾阶段' },
      ];
    } else {
      const base = dynamicSeedSteps.slice(0, 3);
      iterSteps = [
        ...base,
        { title: `调整重点：${reqText.slice(0, 26)}`, desc: `按用户最新指令定制调整：${reqText}`, time: '重点阶段' },
      ];
    }

    const newOpt: ExploreOption = {
      key,
      tag: '对话实时生成',
      title: optTitle,
      weeks: isCompress ? 1 : isExpand ? 3 : 2,
      desc: `依据指令「${reqText.slice(0, 60)}」动态生成（共 ${iterSteps.length} 项可调步骤）。`,
      effort: isCompress ? 28 : isExpand ? 66 : 44,
      ux: isMerge ? 86 : isExpand ? 90 : 76,
      risk: isCompress ? 26 : 22,
      note: '',
      steps: iterSteps,
      risks: [
        {
          level: 'mid',
          label: '范围',
          title: '可根据实测反馈继续增删步骤',
          desc: '进入方案详情后支持随时添加、删除、重排或修改每个步骤的验收标准。',
          accepted: false,
        },
      ],
      evidences: evidencesBase,
    };
    return [...input.existingOptions, newOpt];
  }

  const pinBonus = Math.min(8, input.pinnedCount * 2);

  // 方案 A：极简核心路径（动态取前 2 项最关键步骤；无足够素材时 2 步）
  const mvpSteps: ExtractedStep[] =
    dynamicSeedSteps.length >= 2
      ? dynamicSeedSteps.slice(0, 2)
      : [
          {
            title: `锁定「${subject}」最小目标`,
            desc: `围绕 ${input.scope || kwHint} 明确本轮必须交付的核心结果`,
            time: '第 1 天',
          },
          {
            title: `跑通「${kwHint}」核心验证`,
            desc: '做出可查看/可使用的最小版本并实测反馈',
            time: '第 2–3 天',
          },
        ];

  // 方案 B：均衡闭环（动态覆盖 3–5 项对话要点 + 验收）
  const balancedBase =
    dynamicSeedSteps.length >= 3
      ? dynamicSeedSteps.slice(0, 4)
      : [
          { title: `梳理「${subject}」关键信息与约束`, desc: `汇总 ${kwHint}、已知资料与红线要求`, time: '第 1 天' },
          ...dynamicSeedSteps.slice(0, 2),
          { title: '核心能力联调与实测', desc: `完成主链路实现并对照诉求核验`, time: '第 3–6 天' },
        ];
  const balancedSteps: ExtractedStep[] = [
    ...balancedBase,
    { title: '验收核对与档案沉淀', desc: '对照最终意图逐项验收，保留路径线索与文档记录', time: '收尾阶段' },
  ];

  // 方案 C：完整体系化（动态覆盖最多 5–6 项，并补充规范/自动化/复盘）
  const fullCore =
    dynamicSeedSteps.length >= 3
      ? dynamicSeedSteps.slice(0, 5)
      : [
          { title: '摸底现状与复用资产', desc: `盘点已有资料、路径线索与「${kwHint}」边界`, time: '第 1 周' },
          ...dynamicSeedSteps,
          { title: '制定统一规范与模板', desc: '保证后续新增同类内容按统一格式沉淀', time: '第 2 周' },
        ];
  const fullSteps: ExtractedStep[] = [
    ...fullCore,
    { title: '补充自动化工作流与长期复用', desc: '结合已有工具与实践沉淀 SOP、验证用例与复盘机制', time: '后期演进' },
  ];

  return [
    {
      key: 'A',
      tag: '轻量快速',
      title: `${subject} · 快速验证版（MVP）`,
      weeks: 1,
      desc: `聚焦对话中最核心的 ${mvpSteps.length} 个动作，用最小成本先跑通「${kwHint}」闭环。`,
      effort: 26,
      ux: Math.min(96, 68 + pinBonus),
      risk: 20,
      note: '',
      steps: mvpSteps,
      risks: [
        {
          level: 'low',
          label: '扩展',
          title: '覆盖面精简，后续可能需补充进阶步骤',
          desc: '适合快速验证方向；确定值得投入后可随时在步骤里继续追加。',
          accepted: false,
        },
      ],
      evidences: evidencesBase,
    },
    {
      key: 'B',
      tag: '推荐均衡',
      title: `${subject} · 标准闭环方案`,
      weeks: 2,
      desc: `依据当前对话要点动态拆出 ${balancedSteps.length} 项步骤，兼顾交付完整度与投入产出。`,
      effort: 50,
      ux: Math.min(98, 86 + pinBonus),
      risk: 28,
      note: '',
      steps: balancedSteps,
      risks: [
        {
          level: 'mid',
          label: '周期',
          title: '需要按个人可支配时间持续推进',
          desc: '可在个人中心配置工作日/周末可支配时段，交给排期优化器合理落盘。',
          accepted: false,
        },
      ],
      evidences: evidencesBase,
    },
    {
      key: 'C',
      tag: '深度稳健',
      title: `${subject} · 完整体系化方案`,
      weeks: 4,
      desc: `涵盖 ${fullSteps.length} 个递进步骤，从核心交付延伸到统一规范与长期自动化复用。`,
      effort: 78,
      ux: Math.min(99, 92 + pinBonus),
      risk: 44,
      note: '',
      steps: fullSteps,
      risks: [
        {
          level: 'high',
          label: '投入',
          title: '步骤较多，建议先删减非核心项再立项',
          desc: '点击方案即可自由删除不需要的步骤，或在第一阶段设立评审闸门。',
          accepted: false,
        },
      ],
      evidences: evidencesBase,
    },
  ];
}

export function getExploreStateForSession(sessionId: string): ExploreWorkspaceState {
  const session = db.select().from(aiSessions).where(eq(aiSessions.id, sessionId)).get();
  if (!session) {
    throw new WorkPlatformError(ERROR_CODES.NOT_FOUND, `SESSION_NOT_FOUND: ${sessionId}`, 404);
  }
  const firstUser = db
    .select()
    .from(aiMessages)
    .where(eq(aiMessages.sessionId, sessionId))
    .all()
    .find((m) => m.role === 'user')?.content;
  return normalizeExploreState(session.exploreStateJson, firstUser || session.title || '');
}

export function patchExploreState(
  sessionId: string,
  patch: PatchExploreStateInput
): ExploreWorkspaceState {
  const session = db.select().from(aiSessions).where(eq(aiSessions.id, sessionId)).get();
  if (!session) {
    throw new WorkPlatformError(ERROR_CODES.NOT_FOUND, `SESSION_NOT_FOUND: ${sessionId}`, 404);
  }
  const current = getExploreStateForSession(sessionId);
  const ts = nowIso();

  let nextIntent = { ...current.intent };
  let nextPlanStale = patch.planStale !== undefined ? patch.planStale : current.planStale;

  if (patch.intent) {
    const incomingStatus = patch.intent.status;
    // 若用户将已确认的最终意图退回修订，自动归档旧版本并标记既有方案过期
    if (current.intent.status === 'confirmed' && incomingStatus === 'exploring') {
      const historyEntry = {
        version: current.intent.version,
        real: current.intent.real,
        scope: current.intent.scope,
        acceptance: current.intent.acceptance,
        outOfScope: current.intent.outOfScope,
        confirmedAt: current.intent.confirmedAt || ts,
      };
      nextIntent = {
        ...nextIntent,
        ...patch.intent,
        version: current.intent.version + 1,
        confirmedAt: null,
        confirmedBy: null,
        awaitingRevision: true,
        history: [...current.intent.history, historyEntry].slice(-10),
      };
      if (current.options.length > 0) nextPlanStale = true;
    } else {
      nextIntent = { ...nextIntent, ...patch.intent };
      if (incomingStatus === 'confirmed' && current.intent.status !== 'confirmed') {
        nextIntent.confirmedAt = ts;
        nextIntent.confirmedBy = 'user';
        nextIntent.awaitingRevision = false;
      }
    }

    // 确认 isNew 的候选记忆时，自动写入正式记忆表并标为 user_confirmed
    if (patch.intent.memories) {
      const prevById = new Map(current.intent.memories.map((m) => [m.id, m]));
      nextIntent.memories = patch.intent.memories.map((item) => {
        const prev = prevById.get(item.id);
        const justConfirmed = item.status === 'confirmed' && prev?.status !== 'confirmed';
        if (justConfirmed && item.isNew && !item.memoryId) {
          try {
            const proposed = proposeCandidateMemory({
              scope: 'global',
              type: 'semantic',
              content: item.text,
              sourceType: 'explore_intent',
              sourceId: sessionId,
              confidence: 0.9,
            });
            const confirmed = confirmMemory({
              memoryId: proposed.memory.id,
              action: 'confirm',
            });
            return { ...item, memoryId: confirmed.id };
          } catch {
            return item;
          }
        }
        return item;
      });
    }
  }

  const nextState: ExploreWorkspaceState = {
    ...current,
    intent: nextIntent,
    weights: patch.weights ? { ...patch.weights } : current.weights,
    pinnedSourceIds: patch.pinnedSourceIds ? [...patch.pinnedSourceIds] : current.pinnedSourceIds,
    options: patch.options ? [...patch.options] : current.options,
    planStale: nextPlanStale,
    clarity: patch.clarity !== undefined ? patch.clarity : current.clarity,
  };

  if (patch.clarity === undefined) {
    const parseCount = listParseJobs({ sessionId, limit: 50 }).length;
    nextState.clarity = recomputeClarity(nextState, parseCount);
  }

  return saveExploreState(sessionId, nextState);
}

export function synthesizeExploreWorkspace(
  sessionId: string,
  input: SynthesizeExploreInput
): ExploreWorkspaceState {
  const detail = getSessionDetail(sessionId);
  if (!detail) {
    throw new WorkPlatformError(ERROR_CODES.NOT_FOUND, `SESSION_NOT_FOUND: ${sessionId}`, 404);
  }
  const current = getExploreStateForSession(sessionId);
  const userMessages = detail.messages.filter((m) => m.role === 'user').map((m) => m.content);
  const firstUser = userMessages[0] || detail.session.title || '当前探索课题';
  const latestUser = userMessages[userMessages.length - 1] || firstUser;
  const parseJobs = listParseJobs({ sessionId, limit: 20 }).map(parseJobSummary);
  const completedJobs = parseJobs.filter((j) => j.status === 'completed');

  const keywords = Array.from(
    new Set(
      completedJobs.flatMap((j) => [
        ...(j.keywords ?? []),
        ...(j.sourceTitle ? [j.sourceTitle.slice(0, 18)] : []),
      ])
    )
  ).slice(0, 8);

  const cleanTopic = (
    detail.session.title?.trim() ||
    completedJobs[0]?.sourceTitle?.trim() ||
    firstUser.replace(/https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/gi, '').trim() ||
    '新探索课题'
  ).slice(0, 60);

  let nextIntent = { ...current.intent };
  let nextOptions = [...current.options];
  let nextPlanStale = current.planStale;

  if (input.mode === 'intent' || input.mode === 'all') {
    const newConstraints = extractConstraintCandidates(userMessages, current.intent.constraints);
    const newMemCandidates = extractNewMemoryCandidates(userMessages, current.intent.memories);

    const memQuery = keywords[0] || cleanTopic.slice(0, 12);
    const matchedDbMemories = memQuery
      ? searchMemories({ query: memQuery, confirmedOnly: false, limit: 5 })
      : [];
    const seenMemIds = new Set(current.intent.memories.map((m) => m.memoryId).filter(Boolean));
    const seenMemTexts = new Set(
      [...current.intent.memories, ...newMemCandidates].map((m) => m.text.trim().toLowerCase())
    );
    const dbMemItems: ExploreVerifyItem[] = [];
    for (const mem of matchedDbMemories) {
      if (seenMemIds.has(mem.id) || seenMemTexts.has(mem.content.trim().toLowerCase())) continue;
      dbMemItems.push({
        id: `m_${mem.id.slice(-8)}`,
        text: mem.content.slice(0, 140),
        status: mem.confirmationStatus === 'user_confirmed' ? 'pending' : 'pending',
        source: mem.confirmationStatus === 'user_confirmed' ? '命中已确认记忆' : '待确认记忆候选',
        isNew: false,
        memoryId: mem.id,
      });
    }

    const hintSummary =
      keywords.length > 0
        ? `结合解析关键词（${keywords.slice(0, 4).join('、')}）`
        : '结合当前对话上下文';
    const userNote = input.instruction?.trim()
      ? `补充关注：${input.instruction.trim().slice(0, 80)}`
      : '';

    const realIntent =
      nextIntent.real && nextIntent.status === 'confirmed'
        ? nextIntent.real
        : `围绕「${cleanTopic}」，${hintSummary}完成方案评估并沉淀可执行计划。${userNote ? ` ${userNote}` : ''}`.trim();
    const scope =
      keywords.length > 0
        ? `基于「${keywords.slice(0, 4).join('、')}」梳理核心方案、风险边界与落地步骤`
        : `完成「${cleanTopic}」的需求收敛、候选方案对比与任务拆解`;
    const acceptance = `确认至少 1 套可执行方案并明确关键里程碑、风险应对与验收标准${
      completedJobs.length > 0 ? '（引用已解析资料作为依据）' : ''
    }`;
    const outOfScope =
      latestUser && /先不做|暂不做|不用|不要/.test(latestUser)
        ? latestUser.slice(0, 60)
        : '暂不展开非核心扩展功能与跨阶段重构';

    nextIntent = {
      ...nextIntent,
      initial: nextIntent.initial || firstUser.slice(0, 300),
      goal: nextIntent.goal || firstUser.slice(0, 300),
      real: realIntent,
      scope,
      acceptance,
      outOfScope,
      status: nextIntent.status === 'confirmed' ? 'confirmed' : 'proposed',
      awaitingRevision: false,
      constraints: [...nextIntent.constraints, ...newConstraints],
      memories: [...nextIntent.memories, ...newMemCandidates, ...dbMemItems],
    };

    appendSessionMessage({
      sessionId,
      role: 'assistant',
      content: `我已根据当前对话${completedJobs.length > 0 ? `与 ${completedJobs.length} 项解析资料` : ''}归纳出候选意图：\n\n**${nextIntent.real}**\n\n请在下方卡片或右侧「意图与资料」面板中确认最终意图、约束与命中记忆。`,
      meta: {
        channel: 'intent_proposal',
        intentCard: true,
        version: nextIntent.version,
      },
    });
  }

  if (input.mode === 'options' || input.mode === 'all' || input.mode === 'iterate') {
    const activeConstraints = nextIntent.constraints.filter((c) => c.status !== 'rejected').length;
    const activeMemories = nextIntent.memories.filter((m) => m.status !== 'rejected').length;
    const extracted = extractDiscussionPoints(detail.messages);
    nextOptions = buildOptionsFromContext({
      topicTitle: cleanTopic,
      scope: nextIntent.scope,
      keywords,
      userPoints: extracted.userPoints,
      assistantSteps: extracted.assistantSteps,
      constraintsCount: activeConstraints,
      sourcesCount: completedJobs.length,
      memoriesCount: activeMemories,
      pinnedCount: current.pinnedSourceIds.length,
      existingOptions: current.options,
      mode: input.mode === 'iterate' ? 'iterate' : 'options',
      instruction: input.instruction,
    });
    if (input.mode === 'options' || input.mode === 'all') nextPlanStale = false;
  }

  const nextState: ExploreWorkspaceState = {
    ...current,
    intent: nextIntent,
    options: nextOptions,
    planStale: nextPlanStale,
  };
  nextState.clarity = recomputeClarity(nextState, parseJobs.length);
  return saveExploreState(sessionId, nextState);
}

export function adoptExploreOption(sessionId: string, input: AdoptExploreOptionInput) {
  const current = getExploreStateForSession(sessionId);
  if (current.intent.status !== 'confirmed') {
    throw new WorkPlatformError(
      ERROR_CODES.VALIDATION_ERROR,
      'INTENT_NOT_CONFIRMED: 请先确认最终意图后再采纳立项',
      400
    );
  }
  if (current.planStale) {
    throw new WorkPlatformError(
      ERROR_CODES.VALIDATION_ERROR,
      'PLAN_STALE: 最终意图已修订，请先重新生成方案后再采纳立项',
      400
    );
  }
  const option = current.options.find((opt) => opt.key === input.optionKey);
  if (!option) {
    throw new WorkPlatformError(
      ERROR_CODES.NOT_FOUND,
      `OPTION_NOT_FOUND: ${input.optionKey}`,
      404
    );
  }
  if (input.goalId) {
    const existingGoal = db.select().from(goals).where(eq(goals.id, input.goalId)).get();
    if (!existingGoal) {
      throw new WorkPlatformError(ERROR_CODES.NOT_FOUND, `GOAL_NOT_FOUND: ${input.goalId}`, 404);
    }
  }

  const finalTitle = input.title?.trim() || option.title;
  const rationale = input.rationale?.trim() || option.note.trim() || option.desc;

  // Materialize the session first. A busy session must not leave a new goal behind.
  const previousGoal = current.archive?.adoptedKey === option.key ? current.archive.goalId : null;
  const goalId = input.goalId || (input.createGoal ? previousGoal : null) || undefined;
  const newPlan = !goalId && input.createGoal;
  if (newPlan && (!option.steps.length || option.steps.some(step => !step.title.trim()))) {
    throw new WorkPlatformError(ERROR_CODES.VALIDATION_ERROR, '请至少填写一个有效的规划步骤', 400);
  }
  const actions = option.steps.map(step => {
    const criterion = step.desc.trim() || current.intent.acceptance.trim() || step.title.trim();
    return {
      title: step.title.trim(),
      goalNote: criterion,
      customCriteria: [criterion],
      closureType: step.closureType ?? 'check',
      dueAt: step.targetDate ? zonedDateTimeToUtcIso(step.targetDate, 23, 59, config.appTimezone) : undefined,
    };
  });
  // The first action owns the session materials. Do not count a second umbrella task.
  const first = newPlan ? actions[0] : undefined;
  const confirmed = confirmIdeaFromSession({
    sessionId,
    title: first?.title ?? finalTitle,
    goalNote: first?.goalNote ?? rationale,
    firstAction: first,
    categoryDir: input.categoryDir,
    goalId,
  });

  return db.transaction(() => {
    let targetGoalId = goalId || confirmed.goalId;
    if (newPlan) {
      const goal = createGoal({
        title: finalTitle,
        description: [current.intent.real, current.intent.scope, current.intent.acceptance,
          ...current.intent.constraints.filter(c => c.status === 'confirmed').map(c => c.text),
          rationale].filter(Boolean).join('\n'),
        targetDate: option.steps.map(s => s.targetDate).filter((d): d is string => !!d).sort().at(-1),
        stages: option.steps.map((step, index) => ({
          title: step.title.trim(),
          outcome: [step.time, actions[index].goalNote].filter(Boolean).join(' · '),
          targetDate: step.targetDate,
          milestones: [{ title: step.title.trim() + ' · 验收', targetDate: step.targetDate }],
        })),
      });
      targetGoalId = goal.goal.id;
      for (const [index, stage] of goal.stages.entries()) {
        // A prior confirmation may refer to an already promoted or completed Idea.
        // Keep it as the source of materials, never as completed work in the new plan.
        const task = index === 0 && !confirmed.alreadyMaterialized
          ? confirmed.task
          : createIdeaTask({ ...actions[index], sourceTaskId: confirmed.task.id });
        if (input.studioId) {
          db.update(tasks)
            .set({ ownerPluginId: input.studioId, updatedAt: nowIso() })
            .where(eq(tasks.id, task.id))
            .run();
        }
        linkTaskToGoal({ goalId: goal.goal.id, taskId: task.id, stageId: stage.id });
      }
    } else if (confirmed.alreadyMaterialized && targetGoalId && targetGoalId !== previousGoal) {
      linkTaskToGoal({ goalId: targetGoalId, taskId: confirmed.task.id });
    }

    if (input.studioId) {
      db.update(tasks)
        .set({ ownerPluginId: input.studioId, updatedAt: nowIso() })
        .where(eq(tasks.id, confirmed.task.id))
        .run();
    }

    const updatedTask = input.studioId
      ? db.select().from(tasks).where(eq(tasks.id, confirmed.task.id)).get() ?? confirmed.task
      : confirmed.task;

    const ts = nowIso();
    const nextState: ExploreWorkspaceState = {
      ...current,
      clarity: 100,
      planStale: false,
      archive: {
        adoptedKey: option.key,
        adoptedTitle: option.title,
        adoptedAt: ts,
        rationale,
        taskId: updatedTask.id,
        goalId: targetGoalId || confirmed.goalId || null,
        studioId: input.studioId ?? null,
      },
    };
    saveExploreState(sessionId, nextState);

    return {
      exploreState: nextState,
      task: updatedTask,
      goalId: nextState.archive?.goalId ?? null,
      movedFiles: confirmed.movedFiles,
      warnings: confirmed.warnings,
    };
  });
}
