import { api } from '../api/client';
import { errorMessage } from '../lib/format';
import type { HubRoute } from './routes';

export const SEARCH_MIN_LENGTH = 2;

export const SEARCH_SOURCE_ORDER = ['task', 'goal', 'memory', 'session', 'knowledge'] as const;
export type SearchSource = (typeof SEARCH_SOURCE_ORDER)[number];

export const SEARCH_SOURCE_LABELS: Record<SearchSource, string> = {
  task: '任务',
  goal: '目标',
  memory: '记忆',
  session: '会话',
  knowledge: '知识库',
};

export const SEARCH_SOURCE_ROUTES: Record<SearchSource, HubRoute> = {
  task: 'execute',
  goal: 'goals',
  memory: 'memory',
  session: 'explore',
  knowledge: 'memory',
};

// 搜索 DTO 一律从 `api` 的 shared 契约解析结果推导，禁止在 Web 侧另写一份字段定义。
type ApiTask = Awaited<ReturnType<typeof api.listTasks>>[number];
type ApiGoal = Awaited<ReturnType<typeof api.listGoals>>[number];
type ApiMemory = Awaited<ReturnType<typeof api.listMemories>>[number];
type ApiSession = Awaited<ReturnType<typeof api.searchSessions>>[number];
type ApiKnowledge = Awaited<ReturnType<typeof api.searchKnowledge>>[number];

export type SearchTaskRecord = Pick<
  ApiTask,
  'id' | 'displayCode' | 'categoryDir' | 'title' | 'goalNote' | 'tagsJson' | 'status'
>;

export type SearchGoalRecord = Pick<
  ApiGoal,
  'id' | 'title' | 'description' | 'status' | 'progressPct' | 'linkedTaskCount'
>;

export type SearchMemoryRecord = Pick<ApiMemory, 'id' | 'content' | 'scope' | 'type'>;

export type SearchSessionRecord = Pick<
  ApiSession,
  'id' | 'channel' | 'status' | 'messageCount' | 'firstUserMessage' | 'lastMessagePreview' | 'linkedTask'
>;

export type SearchKnowledgeRecord = Pick<
  ApiKnowledge,
  'chunkId' | 'sourceId' | 'sourceTitle' | 'snippet'
>;

export interface SearchFetchers {
  listTasks: () => Promise<SearchTaskRecord[]>;
  listGoals: () => Promise<SearchGoalRecord[]>;
  listMemories: (query: string) => Promise<SearchMemoryRecord[]>;
  searchSessions: (query: string) => Promise<SearchSessionRecord[]>;
  searchKnowledge: (query: string) => Promise<SearchKnowledgeRecord[]>;
}

export interface SearchResult {
  id: string;
  source: SearchSource;
  title: string;
  subtitle: string;
  route: HubRoute;
}

export interface SearchFailure {
  source: SearchSource;
  message: string;
}

export interface SearchResponse {
  results: SearchResult[];
  errors: SearchFailure[];
}

export function createDefaultSearchFetchers(): SearchFetchers {
  return {
    listTasks: () => api.listTasks(),
    listGoals: () => api.listGoals(),
    listMemories: (query) => api.listMemories(query),
    searchSessions: (query) => api.searchSessions(query),
    searchKnowledge: (query) => api.searchKnowledge(query),
  };
}

function truncate(value: string, max: number): string {
  const singleLine = value.replace(/\s+/g, ' ').trim();
  return singleLine.length > max ? `${singleLine.slice(0, max - 1)}…` : singleLine;
}

function matchesQuery(query: string, values: Array<string | null | undefined | string[]>): boolean {
  const needle = query.toLocaleLowerCase();
  return values.some((value) => {
    if (Array.isArray(value)) {
      return value.some((item) => item.toLocaleLowerCase().includes(needle));
    }
    return typeof value === 'string' && value.toLocaleLowerCase().includes(needle);
  });
}

function takeFulfilled<T>(
  settled: PromiseSettledResult<T>,
  source: SearchSource,
  errors: SearchFailure[]
): T | null {
  if (settled.status === 'fulfilled') return settled.value;
  errors.push({ source, message: errorMessage(settled.reason) });
  return null;
}

export async function searchGlobal(
  rawQuery: string,
  fetchers: SearchFetchers = createDefaultSearchFetchers()
): Promise<SearchResponse> {
  const query = rawQuery.trim();
  if (query.length < SEARCH_MIN_LENGTH) return { results: [], errors: [] };

  const [tasksSettled, goalsSettled, memoriesSettled, sessionsSettled, knowledgeSettled] =
    await Promise.allSettled([
      fetchers.listTasks(),
      fetchers.listGoals(),
      fetchers.listMemories(query),
      fetchers.searchSessions(query),
      fetchers.searchKnowledge(query),
    ] as const);

  const errors: SearchFailure[] = [];
  const tasks = takeFulfilled(tasksSettled, 'task', errors) ?? [];
  const goals = takeFulfilled(goalsSettled, 'goal', errors) ?? [];
  const memories = takeFulfilled(memoriesSettled, 'memory', errors) ?? [];
  const sessions = takeFulfilled(sessionsSettled, 'session', errors) ?? [];
  const knowledge = takeFulfilled(knowledgeSettled, 'knowledge', errors) ?? [];

  const results: SearchResult[] = [];

  for (const task of tasks
    .filter((item) =>
      matchesQuery(query, [item.title, item.goalNote, item.displayCode, item.categoryDir, item.tagsJson])
    )
    .slice(0, 5)) {
    results.push({
      id: task.id,
      source: 'task',
      title: task.title,
      subtitle: `${task.displayCode} · ${task.categoryDir} · ${task.status}`,
      route: SEARCH_SOURCE_ROUTES.task,
    });
  }

  for (const goal of goals
    .filter((item) => matchesQuery(query, [item.title, item.description, item.status]))
    .slice(0, 5)) {
    results.push({
      id: goal.id,
      source: 'goal',
      title: goal.title,
      subtitle: `${goal.progressPct}% · ${goal.linkedTaskCount} 个任务 · ${goal.status}`,
      route: SEARCH_SOURCE_ROUTES.goal,
    });
  }

  for (const memory of memories.slice(0, 5)) {
    results.push({
      id: memory.id,
      source: 'memory',
      title: truncate(memory.content, 72),
      subtitle: `${memory.type} · ${memory.scope}`,
      route: SEARCH_SOURCE_ROUTES.memory,
    });
  }

  for (const session of sessions.slice(0, 5)) {
    const fallback = session.firstUserMessage ?? session.lastMessagePreview ?? `会话 ${session.id.slice(-6)}`;
    results.push({
      id: session.id,
      source: 'session',
      title: session.linkedTask?.title ?? truncate(fallback, 64),
      subtitle: `${session.channel} · ${session.status} · ${session.messageCount} 条消息`,
      route: SEARCH_SOURCE_ROUTES.session,
    });
  }

  for (const chunk of knowledge.slice(0, 5)) {
    results.push({
      id: chunk.chunkId,
      source: 'knowledge',
      title: chunk.sourceTitle,
      subtitle: truncate(chunk.snippet, 96),
      route: SEARCH_SOURCE_ROUTES.knowledge,
    });
  }

  return { results, errors };
}
