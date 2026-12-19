import { describe, expect, it, vi } from 'vitest';
import {
  SEARCH_MIN_LENGTH,
  searchGlobal,
  type SearchFetchers,
  type SearchTaskRecord,
} from '../src/app/search';

function makeFetchers(overrides: Partial<SearchFetchers> = {}): SearchFetchers {
  return {
    listTasks: vi.fn(async () => []),
    listGoals: vi.fn(async () => []),
    listMemories: vi.fn(async () => []),
    searchSessions: vi.fn(async () => []),
    searchKnowledge: vi.fn(async () => []),
    ...overrides,
  };
}

const tasks: SearchTaskRecord[] = [
  {
    id: 't1',
    displayCode: 'DEV-001',
    categoryDir: '05_开发计划',
    title: '搭建视频工作台',
    goalNote: '用于 Phase 2 骨架验证',
    tagsJson: ['phase2', 'web'],
    status: 'todo',
  },
  {
    id: 't2',
    displayCode: 'DEV-002',
    categoryDir: '05_开发计划',
    title: '普通任务',
    goalNote: '命中 phase2 标签',
    tagsJson: ['phase2'],
    status: 'todo',
  },
];

describe('global search aggregation', () => {
  it('does not call any source before the minimum query length', async () => {
    const fetchers = makeFetchers();
    expect(SEARCH_MIN_LENGTH).toBe(2);
    expect(await searchGlobal('a', fetchers)).toEqual({ results: [], errors: [] });
    expect(fetchers.listTasks).not.toHaveBeenCalled();
    expect(fetchers.searchKnowledge).not.toHaveBeenCalled();
  });

  it('filters tasks and goals client-side and preserves source ordering', async () => {
    const fetchers = makeFetchers({
      listTasks: vi.fn(async () => tasks),
      listGoals: vi.fn(async () => [
        {
          id: 'g1',
          title: '视频内容系统',
          description: '把视频制作流程固定下来',
          status: 'active',
          progressPct: 40,
          linkedTaskCount: 2,
        },
        {
          id: 'g2',
          title: '无关目标',
          description: null,
          status: 'active',
          progressPct: 0,
          linkedTaskCount: 0,
        },
      ]),
      listMemories: vi.fn(async () => [
        { id: 'm1', content: '视频发布前先检查字幕', scope: 'project', type: 'semantic' },
      ]),
      searchSessions: vi.fn(async () => [
        {
          id: 's1',
          channel: 'web',
          status: 'active',
          messageCount: 4,
          firstUserMessage: '帮我分析一个视频',
          lastMessagePreview: null,
          linkedTask: null,
        },
      ]),
      searchKnowledge: vi.fn(async () => [
        {
          chunkId: 'k1',
          sourceId: 'src1',
          sourceTitle: '视频方法论文档',
          snippet: '视频开头三秒决定留存。',
        },
      ]),
    });

    const response = await searchGlobal('视频', fetchers);
    expect(response.errors).toEqual([]);
    expect(response.results.map((item) => item.source)).toEqual([
      'task',
      'goal',
      'memory',
      'session',
      'knowledge',
    ]);
    expect(response.results[0].title).toBe('搭建视频工作台');
    expect(response.results[0].route).toBe('execute');
    expect(response.results.some((item) => item.title === '无关目标')).toBe(false);

    const tagResponse = await searchGlobal('phase2', fetchers);
    expect(tagResponse.results.filter((item) => item.source === 'task')).toHaveLength(2);
  });

  it('caps each source at five results', async () => {
    const manyTasks = Array.from({ length: 8 }, (_, index) => ({
      ...tasks[0],
      id: `t-${index}`,
      title: `视频任务 ${index}`,
    }));
    const fetchers = makeFetchers({ listTasks: vi.fn(async () => manyTasks) });
    const response = await searchGlobal('视频', fetchers);
    expect(response.results.filter((item) => item.source === 'task')).toHaveLength(5);
  });

  it('keeps other sources when one source fails', async () => {
    const fetchers = makeFetchers({
      listTasks: vi.fn(async () => tasks),
      searchKnowledge: vi.fn(async () => {
        throw new Error('knowledge offline');
      }),
    });
    const response = await searchGlobal('视频', fetchers);
    expect(response.results.some((item) => item.source === 'task')).toBe(true);
    expect(response.errors).toEqual([{ source: 'knowledge', message: 'knowledge offline' }]);
  });
});
