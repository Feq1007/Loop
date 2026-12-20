import { describe, expect, it } from 'vitest';
import { groupTopics, resolveTopicTitle, type TopicHistoryLike } from '../src/pages/explore-topics-utils';

function makeTopic(overrides: Partial<TopicHistoryLike> & { id: string }): TopicHistoryLike {
  return {
    status: 'active',
    updatedAt: '2026-12-20T01:00:00.000Z',
    firstUserMessage: null,
    linkedTask: null,
    title: null,
    topicGroup: null,
    pinned: false,
    ...overrides,
  };
}

describe('explore topic helpers', () => {
  it('prefers custom title over linked task title and first message', () => {
    expect(
      resolveTopicTitle(
        makeTopic({
          id: '1',
          title: '自定义标题',
          linkedTask: { displayCode: 'DEV-1', title: '任务标题' },
          firstUserMessage: '首条消息',
        })
      )
    ).toBe('自定义标题');

    expect(
      resolveTopicTitle(
        makeTopic({
          id: '2',
          linkedTask: { displayCode: 'DEV-2', title: '任务标题' },
          firstUserMessage: '首条消息',
        })
      )
    ).toBe('任务标题');

    expect(resolveTopicTitle(makeTopic({ id: '3', firstUserMessage: '首条消息内容' }))).toBe(
      '首条消息内容'
    );
    expect(resolveTopicTitle(makeTopic({ id: '4' }))).toBe('新课题');
  });

  it('groups pinned topics first, separates archived view, and filters by group keyword', () => {
    const items = [
      makeTopic({ id: 't1', title: '普通未分组', updatedAt: '2026-12-20T05:00:00.000Z' }),
      makeTopic({ id: 't2', title: '已置顶研究', pinned: true, topicGroup: '产品', updatedAt: '2026-12-20T02:00:00.000Z' }),
      makeTopic({ id: 't3', title: '增长调研', topicGroup: '增长', updatedAt: '2026-12-20T04:00:00.000Z' }),
      makeTopic({ id: 't4', title: '归档课题', status: 'archived', topicGroup: '产品', updatedAt: '2026-12-20T03:00:00.000Z' }),
    ];

    const active = groupTopics(items, 'active', '');
    expect(active.activeCount).toBe(3);
    expect(active.archivedCount).toBe(1);
    expect(active.pinned.map((x) => x.id)).toEqual(['t2']);
    expect(active.groups.map((g) => g.name)).toEqual(['增长']);
    expect(active.ungrouped.map((x) => x.id)).toEqual(['t1']);
    expect(active.existingGroups).toEqual(['产品', '增长']);

    const archived = groupTopics(items, 'archived', '');
    expect(archived.ungrouped).toEqual([]);
    expect(archived.groups[0].items.map((x) => x.id)).toEqual(['t4']);

    const byGroup = groupTopics(items, 'active', '增长');
    expect(byGroup.pinned).toEqual([]);
    expect(byGroup.groups[0].items.map((x) => x.id)).toEqual(['t3']);
  });
});
