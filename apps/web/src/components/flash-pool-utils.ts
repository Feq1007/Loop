import { isInboxFlash } from '@workplatform/shared';
export interface FlashTaskLike {
  categoryDir: string;
  hasGoal?: boolean;
  id: string;
  displayCode: string;
  title: string;
  goalNote: string | null;
  tagsJson: string[];
  status: string;
  createdAt: string;
  updatedAt: string;
}

export function extractInboxFlashes<T extends FlashTaskLike>(tasks: T[]): T[] {
  return tasks
    .filter(isInboxFlash)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.createdAt.localeCompare(a.createdAt));
}

export function collectFlashTags(flashes: FlashTaskLike[]): Array<{ tag: string; count: number }> {
  const counts = new Map<string, number>();
  for (const flash of flashes) {
    const unique = new Set(flash.tagsJson.map((t) => t.trim()).filter(Boolean));
    for (const tag of unique) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort(([tagA, countA], [tagB, countB]) => countB - countA || tagA.localeCompare(tagB, 'zh-CN'))
    .map(([tag, count]) => ({ tag, count }));
}

export function filterFlashes<T extends FlashTaskLike>(
  flashes: T[],
  keyword: string,
  selectedTag: string
): T[] {
  const needle = keyword.trim().toLowerCase();
  const tagFilter = selectedTag.trim();
  return flashes.filter((flash) => {
    if (tagFilter && !flash.tagsJson.some((t) => t.trim() === tagFilter)) {
      return false;
    }
    if (!needle) return true;
    const hay = [
      flash.displayCode,
      flash.title,
      flash.goalNote ?? '',
      ...flash.tagsJson,
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(needle);
  });
}
