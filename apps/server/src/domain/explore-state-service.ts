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
import { aiMessages, aiSessions, goals } from '../db/schema.js';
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

function buildOptionsFromContext(input: {
  topicTitle: string;
  scope: string;
  keywords: string[];
  constraintsCount: number;
  sourcesCount: number;
  memoriesCount: number;
  pinnedCount: number;
  existingOptions: ExploreOption[];
  mode: 'options' | 'iterate';
  instruction?: string;
}): ExploreOption[] {
  const subject = input.topicTitle.slice(0, 28) || '当前课题';
  const kwHint = input.keywords.length > 0 ? input.keywords.slice(0, 3).join('、') : '核心需求';
  const evidencesBase = [
    {
      hue: 'var(--c-explore)',
      meta: input.sourcesCount > 0 ? `来自 ${input.sourcesCount} 项解析资料` : '来自对话诉求',
      title: input.sourcesCount > 0 ? `已提取关键词：${kwHint}` : `聚焦核心目标：${subject}`,
    },
    {
      hue: 'var(--c-plan)',
      meta: input.constraintsCount > 0 ? `命中 ${input.constraintsCount} 条约束` : '默认轻量约束',
      title: input.constraintsCount > 0 ? '方案已纳入当前确认的约束条件' : '优先保持可扩展与可验证',
    },
    {
      hue: 'var(--c-memory)',
      meta: input.memoriesCount > 0 ? `参考 ${input.memoriesCount} 条记忆` : '本地闭环优先',
      title: input.memoriesCount > 0 ? '复用历史工作习惯与偏好' : '可沉淀为可复用的目标模板',
    },
  ];

  if (input.mode === 'iterate') {
    const nextIdx = input.existingOptions.length;
    const key = String.fromCharCode(65 + Math.min(nextIdx, 25));
    const reqText = (input.instruction || '融合最优方案并压缩交付周期').trim();
    const isCompress = /压缩|缩短|快|周|天|精简|mvp/i.test(reqText);
    const isMerge = /融合|合并|结合|a\s*\+\s*b|折中/i.test(reqText);
    const optTitle = isCompress
      ? `${subject} · 极速精简迭代版`
      : isMerge
        ? `${subject} · 融合均衡方案`
        : `${subject} · 定制迭代方案`;
    const newOpt: ExploreOption = {
      key,
      tag: '对话实时生成',
      title: optTitle,
      weeks: isCompress ? 1 : 2,
      desc: `基于指令「${reqText.slice(0, 60)}」动态调整：保留核心价值路径，砍掉低优先级装饰，加快首次验收。`,
      effort: isCompress ? 28 : 42,
      ux: isMerge ? 84 : 76,
      risk: isCompress ? 26 : 22,
      note: '',
      steps: [
        { title: '收敛最小可行范围', desc: `围绕「${kwHint}」锁定本轮必须交付的 1 个核心结果`, time: '第 1–2 天' },
        { title: '实现主链路并验证', desc: `按「${reqText.slice(0, 40)}」完成关键能力搭建与自测`, time: '第 3–5 天' },
        { title: '实测验收与复盘', desc: '对照验收标准检查结果并沉淀下一步迭代清单', time: '收尾日' },
      ],
      risks: [
        {
          level: 'mid',
          label: '范围',
          title: '精简后可能延后次要能力',
          desc: '将非阻断需求放入 v2 迭代清单，确保主干先闭环。',
          accepted: false,
        },
      ],
      evidences: evidencesBase,
    };
    return [...input.existingOptions, newOpt];
  }

  const pinBonus = Math.min(8, input.pinnedCount * 2);
  return [
    {
      key: 'A',
      tag: '轻量快速',
      title: `${subject} · 快速验证版（MVP）`,
      weeks: 1,
      desc: `用最小成本围绕「${kwHint}」跑通一条端到端可验证闭环，先拿真实反馈再决定投入。`,
      effort: 26,
      ux: Math.min(96, 68 + pinBonus),
      risk: 20,
      note: '',
      steps: [
        { title: '锁定核心验证假设', desc: `明确 ${input.scope || subject} 最关键的 1 个成败指标`, time: '第 1 天' },
        { title: '搭建最小可用链路', desc: `基于 ${kwHint} 完成可演示/可运行的最小版本`, time: '第 2–4 天' },
        { title: '实测并决定是否扩建', desc: '收集真实使用反馈，整理下一步优化或归档决策', time: '第 5 天' },
      ],
      risks: [
        {
          level: 'low',
          label: '扩展',
          title: '覆盖面有限，后续可能需补齐边界',
          desc: '适合快速验证方向；确定值得投入后再升级为标准版。',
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
      desc: `兼顾完整性与投入产出：完整落地「${kwHint}」，配套清晰验收标准与可复用资料归档。`,
      effort: 50,
      ux: Math.min(98, 86 + pinBonus),
      risk: 28,
      note: '',
      steps: [
        { title: '对齐需求与验收标准', desc: `梳理资料摘要与约束，明确「${kwHint}」的范围边界`, time: '第 1–2 天' },
        { title: '完成核心实现与联调', desc: '分模块推进主流程，确保关键场景全部可用', time: '第 3–7 天' },
        { title: '验收测试与文档沉淀', desc: '执行端到端验收，将资料与经验归入目标档案', time: '第 8–10 天' },
      ],
      risks: [
        {
          level: 'mid',
          label: '周期',
          title: '需要持续投入 1–2 周专注时间',
          desc: '可通过时间安排拆分 2 小时深度块，降低中断成本。',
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
      desc: `从长期维护与扩展视角设计完整架构，覆盖「${kwHint}」的自动化测试、复用模板与后续演进。`,
      effort: 78,
      ux: Math.min(99, 92 + pinBonus),
      risk: 44,
      note: '',
      steps: [
        { title: '架构设计与风险评审', desc: '定义清晰边界、接口契约与长期扩展点', time: '第 1 周' },
        { title: '分阶段实现核心能力', desc: '按垂直切片推进并配套自动化验证用例', time: '第 2–3 周' },
        { title: '压测验收与知识固化', desc: '完成全链路验收并沉淀 SOP / Skill / 复盘记录', time: '第 4 周' },
      ],
      risks: [
        {
          level: 'high',
          label: '投入',
          title: '前期投入大，若方向调整沉没成本较高',
          desc: '建议在第一周设立里程碑评审闸门，及时校正方向。',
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
    nextOptions = buildOptionsFromContext({
      topicTitle: cleanTopic,
      scope: nextIntent.scope,
      keywords,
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
        linkTaskToGoal({ goalId: goal.goal.id, taskId: task.id, stageId: stage.id });
      }
    } else if (confirmed.alreadyMaterialized && targetGoalId && targetGoalId !== previousGoal) {
      linkTaskToGoal({ goalId: targetGoalId, taskId: confirmed.task.id });
    }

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
        taskId: confirmed.task.id,
        goalId: targetGoalId || confirmed.goalId || null,
        studioId: input.studioId ?? null,
      },
    };
    saveExploreState(sessionId, nextState);

    return {
      exploreState: nextState,
      task: confirmed.task,
      goalId: nextState.archive?.goalId ?? null,
      movedFiles: confirmed.movedFiles,
      warnings: confirmed.warnings,
    };
  });
}
