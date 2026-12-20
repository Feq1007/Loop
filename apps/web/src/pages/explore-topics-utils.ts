export interface TopicHistoryLike {
  id: string;
  title?: string | null;
  topicGroup?: string | null;
  pinned?: boolean;
  status: string;
  updatedAt: string;
  firstUserMessage: string | null;
  linkedTask: {
    displayCode: string;
    title: string;
  } | null;
}

export function resolveTopicTitle(item: TopicHistoryLike): string {
  const custom = item.title?.trim();
  if (custom) return custom;
  const linked = item.linkedTask?.title?.trim();
  if (linked) return linked;
  const text = item.firstUserMessage?.replace(/\s+/g, ' ').trim();
  if (text) return text.length > 28 ? `${text.slice(0, 28)}…` : text;
  return '新课题';
}

export interface GroupedTopics<T extends TopicHistoryLike> {
  pinned: T[];
  groups: Array<{ name: string; items: T[] }>;
  ungrouped: T[];
  existingGroups: string[];
  activeCount: number;
  archivedCount: number;
}

export function groupTopics<T extends TopicHistoryLike>(
  items: T[],
  view: 'active' | 'archived',
  query: string
): GroupedTopics<T> {
  const groupSet = new Set<string>();
  let activeCount = 0;
  let archivedCount = 0;

  for (const item of items) {
    if (item.status === 'archived') archivedCount += 1;
    else activeCount += 1;
    const grp = item.topicGroup?.trim();
    if (grp) groupSet.add(grp);
  }

  const needle = query.trim().toLowerCase();
  const filtered = items.filter((item) => {
    const isArchived = item.status === 'archived';
    if (view === 'archived' ? !isArchived : isArchived) return false;
    if (!needle) return true;
    const hay = [
      resolveTopicTitle(item),
      item.title ?? '',
      item.topicGroup ?? '',
      item.firstUserMessage ?? '',
      item.linkedTask?.title ?? '',
      item.linkedTask?.displayCode ?? '',
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(needle);
  });

  const sorted = [...filtered].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinDiff !== 0) return pinDiff;
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  const pinned: T[] = [];
  const groupBuckets = new Map<string, T[]>();
  const ungrouped: T[] = [];

  for (const item of sorted) {
    if (item.pinned) {
      pinned.push(item);
      continue;
    }
    const grp = item.topicGroup?.trim();
    if (grp) {
      const list = groupBuckets.get(grp);
      if (list) list.push(item);
      else groupBuckets.set(grp, [item]);
    } else {
      ungrouped.push(item);
    }
  }

  const groups = Array.from(groupBuckets.entries())
    .sort(([a], [b]) => a.localeCompare(b, 'zh-CN'))
    .map(([name, groupItems]) => ({ name, items: groupItems }));

  return {
    pinned,
    groups,
    ungrouped,
    existingGroups: Array.from(groupSet).sort((a, b) => a.localeCompare(b, 'zh-CN')),
    activeCount,
    archivedCount,
  };
}
