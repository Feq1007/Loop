import { describe, expect, it } from 'vitest';
import {
  collectFlashTags,
  extractInboxFlashes,
  filterFlashes,
  type FlashTaskLike,
} from '../src/components/flash-pool-utils';

function makeTask(overrides: Partial<FlashTaskLike> & { id: string }): FlashTaskLike {
  return {
    categoryDir: '01_idea记录',
    displayCode: `IDEA-${overrides.id}`,
    title: '闪念标题',
    goalNote: null,
    tagsJson: [],
    status: 'inbox',
    createdAt: '2026-12-20T01:00:00.000Z',
    updatedAt: '2026-12-20T01:00:00.000Z',
    ...overrides,
  };
}

describe('flash pool helpers', () => {
  it('filters inbox flashes sorted by updatedAt desc', () => {
    const tasks = [
      makeTask({ id: 'linked', hasGoal: true }),
      makeTask({ id: 'task', categoryDir: '05_开发计划' }),
      makeTask({ id: '1', status: 'todo', title: '正式任务' }),
      makeTask({ id: '2', title: '旧闪念', updatedAt: '2026-12-20T02:00:00.000Z' }),
      makeTask({ id: '3', title: '新闪念', updatedAt: '2026-12-20T05:00:00.000Z' }),
    ];
    const flashes = extractInboxFlashes(tasks);
    expect(flashes.map((item) => item.id)).toEqual(['3', '2']);
  });

  it('aggregates unique tag counts and filters by keyword and tag', () => {
    const flashes = [
      makeTask({ id: '1', title: '开源 Agent 框架对比', tagsJson: ['开源', 'AI'], goalNote: '重点看评测' }),
      makeTask({ id: '2', title: '科普视频脚本', tagsJson: ['科普', '开源', '开源'] }),
      makeTask({ id: '3', title: '年度阅读清单', tagsJson: ['阅读'] }),
    ];
    expect(collectFlashTags(flashes)).toEqual([
      { tag: '开源', count: 2 },
      { tag: '科普', count: 1 },
      { tag: '阅读', count: 1 },
      { tag: 'AI', count: 1 },
    ]);

    expect(filterFlashes(flashes, '', '开源').map((f) => f.id)).toEqual(['1', '2']);
    expect(filterFlashes(flashes, '评测', '').map((f) => f.id)).toEqual(['1']);
    expect(filterFlashes(flashes, '脚本', '开源').map((f) => f.id)).toEqual(['2']);
    expect(filterFlashes(flashes, '脚本', '阅读')).toEqual([]);
  });
});
