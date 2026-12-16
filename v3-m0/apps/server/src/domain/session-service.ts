import { ulid } from 'ulid';
import { asc, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { aiSessions, aiMessages, tasks } from '../db/schema.js';
import { config, nowIso } from '../config.js';
import { broadcastSse } from './events.js';
import { createIdeaTask, promoteIdeaTask } from './task-service.js';
import {
  getActiveRunForSession,
  interruptAgentRun,
  startAgentRun,
} from './runtime-run-service.js';

const DEEP_TRIGGERS = [
  '搜索',
  '查一下',
  '调研',
  '对比',
  '拆解',
  '怎么做好',
  '切入点',
  '系列',
  '大纲',
  '深入',
  '展开',
  '分析一下',
  '下载',
  '抓取',
  '拉片',
  '总结这个',
  '读取链接',
  '帮我',
  '执行',
  '排期',
  '写代码',
  '团队',
  '委派',
];

function shouldEscalateToDeepWorker(
  content: string,
  forceDeep?: boolean,
  agentId?: string,
  teamId?: string
): boolean {
  if (forceDeep || agentId || teamId) return true;
  if (content.length >= 90) return true;
  return DEEP_TRIGGERS.some((kw) => content.includes(kw));
}

function extractUrl(text: string): string | undefined {
  const m = text.match(/https?:\/\/[^\s)]+/);
  return m ? m[0] : undefined;
}

export function listSessions(limit = 20) {
  return db
    .select()
    .from(aiSessions)
    .orderBy(desc(aiSessions.updatedAt))
    .limit(limit)
    .all();
}

export function createSession(input: { taskId?: string; agentProfile?: string }) {
  const id = `ses_${ulid()}`;
  const ts = nowIso();
  db.insert(aiSessions)
    .values({
      id,
      taskId: input.taskId || null,
      channel: 'fast_lane',
      agentProfile: input.agentProfile || null,
      status: 'active',
      createdAt: ts,
      updatedAt: ts,
    })
    .run();

  return db.select().from(aiSessions).where(eq(aiSessions.id, id)).get()!;
}

export function getSessionDetail(sessionId: string) {
  const session = db.select().from(aiSessions).where(eq(aiSessions.id, sessionId)).get();
  if (!session) return null;
  const messages = db
    .select()
    .from(aiMessages)
    .where(eq(aiMessages.sessionId, sessionId))
    .orderBy(asc(aiMessages.createdAt))
    .all();
  return { session, messages };
}

export function appendSessionMessage(input: {
  sessionId: string;
  role: 'user' | 'assistant' | 'tool' | 'system';
  content: string;
  meta?: Record<string, unknown>;
}) {
  const id = `msg_${ulid()}`;
  const ts = nowIso();
  db.insert(aiMessages)
    .values({
      id,
      sessionId: input.sessionId,
      role: input.role,
      content: input.content,
      metaJson: input.meta || {},
      createdAt: ts,
    })
    .run();

  db.update(aiSessions)
    .set({ updatedAt: ts })
    .where(eq(aiSessions.id, input.sessionId))
    .run();

  const row = db.select().from(aiMessages).where(eq(aiMessages.id, id)).get()!;
  broadcastSse('session.message', { sessionId: input.sessionId, message: row });
  return row;
}

/**
 * 弹性会话入口：
 * 1) 默认走 Fast Lane (<2s)：快速理解意图，未绑定任务时自动创建 IDEA 卡片，给出精炼追问；
 * 2) 若检测到需要联网调研/多步拆解，自动升维至 Python Deep Worker（挂载 idea_brainstorm_agent）。
 */
export async function handleUserChatTurn(input: {
  sessionId: string;
  content: string;
  forceDeep?: boolean;
  agentId?: string;
  teamId?: string;
}) {
  const detail = getSessionDetail(input.sessionId);
  if (!detail) throw new Error(`Session not found: ${input.sessionId}`);

  const userMsg = appendSessionMessage({
    sessionId: input.sessionId,
    role: 'user',
    content: input.content,
    meta: {
      forceDeep: Boolean(input.forceDeep),
      agentId: input.agentId || null,
      teamId: input.teamId || null,
    },
  });

  // 若当前会话有正在运行的 Agent Run，直接将用户新消息注入为 mid-flight 纠偏（Steer）信号
  const activeRun = getActiveRunForSession(input.sessionId);
  if (activeRun) {
    await interruptAgentRun({
      runId: activeRun.id,
      signal: 'steer',
      steeringNote: input.content,
    });
    const sysMsg = appendSessionMessage({
      sessionId: input.sessionId,
      role: 'system',
      content: `已将新指令实时注入正在执行的运行实例 (${activeRun.id})，Agent 将在下一步自动纠偏响应。`,
      meta: { steeredRunId: activeRun.id },
    });
    return {
      mode: 'deep_worker' as const,
      steeredRunId: activeRun.id,
      sessionId: input.sessionId,
      taskId: detail.session.taskId || '',
      createdIdea: null,
      userMessage: userMsg,
      assistantMessage: sysMsg,
    };
  }

  let taskId = detail.session.taskId;
  let createdIdea = null;

  // 若会话尚未关联任何任务，在快通道秒级建一条 Idea 卡片兜底防丢失
  if (!taskId) {
    const url = extractUrl(input.content);
    const title = input.content.replace(/https?:\/\/[^\s)]+/g, '').trim().slice(0, 32) || 'App 闪念灵感';
    createdIdea = createIdeaTask({
      title,
      goalNote: input.content,
      references: url ? [{ url, title: '会话附带参考链接' }] : [],
      tags: ['弹性对话'],
      actorType: 'user',
    });
    taskId = createdIdea.id;
    db.update(aiSessions)
      .set({ taskId, updatedAt: nowIso() })
      .where(eq(aiSessions.id, input.sessionId))
      .run();
  }

  const escalate = shouldEscalateToDeepWorker(
    input.content,
    input.forceDeep,
    input.agentId,
    input.teamId
  );

  if (escalate) {
    const chosenAgentId = input.agentId || 'general_executor_agent';
    const run = await startAgentRun({
      sessionId: input.sessionId,
      taskId,
      agentId: input.teamId ? undefined : chosenAgentId,
      teamId: input.teamId,
      prompt: input.content,
      metadata: { source: 'elastic_session' },
    });

    broadcastSse('session.escalated', {
      sessionId: input.sessionId,
      taskId,
      runId: run.id,
      agentProfile: input.teamId ? `team:${input.teamId}` : chosenAgentId,
      message: input.teamId
        ? `已唤醒 Agent Team (${input.teamId}) 接管会话执行...`
        : `已唤醒统一运行时 Agent (${chosenAgentId}) 接管会话并启用工具链...`,
    });

    return {
      mode: 'deep_worker' as const,
      runId: run.id,
      sessionId: input.sessionId,
      taskId,
      createdIdea,
      userMessage: userMsg,
      assistantMessage: null,
    };
  }

  // Fast Lane 快速结构化回复
  const replyText = createdIdea
    ? `已为你秒记灵感 **${createdIdea.displayCode}《${createdIdea.title}》**。\n\n如果现在没空，直接关闭即可；如果有时间继续聊，回复「帮我调研切入点」或点「深化探讨」，我会自动切入深度模式为你拆解系列方向。`
    : `已记录到当前灵感上下文中。你可以补充参考视频链接，或者直接告诉我「帮我调研同类切入点」进入深度头脑风暴；方向定好后点「转为视频任务」即可自动开始拉片筹备。`;

  const assistantMsg = appendSessionMessage({
    sessionId: input.sessionId,
    role: 'assistant',
    content: replyText,
    meta: { channel: 'fast_lane', taskId },
  });

  return {
    mode: 'fast_lane',
    sessionId: input.sessionId,
    taskId,
    createdIdea,
    userMessage: userMsg,
    assistantMessage: assistantMsg,
  };
}

export function promoteSessionToCategory(input: {
  sessionId: string;
  targetCategoryDir: string;
  title?: string;
}) {
  const detail = getSessionDetail(input.sessionId);
  if (!detail) throw new Error(`Session not found: ${input.sessionId}`);
  if (!detail.session.taskId) {
    throw new Error('SESSION_HAS_NO_IDEA_TASK: send at least one message first');
  }

  const idea = db.select().from(tasks).where(eq(tasks.id, detail.session.taskId)).get();
  if (!idea) throw new Error(`Linked task not found: ${detail.session.taskId}`);

  // 把会话中的用户补充链接汇总进 Idea references
  const extraRefs: Array<{ title?: string; url: string }> = [];
  for (const m of detail.messages) {
    if (m.role === 'user') {
      const u = extractUrl(m.content);
      if (u && !(idea.referencesJson || []).some((r) => r.url === u)) {
        extraRefs.push({ url: u, title: '对话补充参考链接' });
      }
    }
  }
  if (extraRefs.length > 0) {
    db.update(tasks)
      .set({ referencesJson: [...(idea.referencesJson || []), ...extraRefs] })
      .where(eq(tasks.id, idea.id))
      .run();
  }

  const promoted = promoteIdeaTask({
    ideaTaskId: idea.id,
    targetCategoryDir: input.targetCategoryDir,
    title: input.title,
    actorType: 'user',
  });

  appendSessionMessage({
    sessionId: input.sessionId,
    role: 'system',
    content: `灵感已正式转化为 ${promoted.promotedTask.displayCode}（${input.targetCategoryDir}），领域 Agent 已自动启动筹备。`,
    meta: { promotedTaskId: promoted.promotedTask.id },
  });

  return promoted;
}
