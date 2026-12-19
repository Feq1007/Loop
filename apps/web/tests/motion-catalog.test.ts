import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOTION_CATALOG, MOTION_GROUPS } from '../src/design-system/motion-catalog';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');

function walkCss(dir: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkCss(full));
    else if (entry.name.endsWith('.css')) files.push(full);
  }
  return files;
}

function definedKeyframes(): string[] {
  const names = new Set<string>();
  for (const file of walkCss(SRC)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(/@keyframes\s+([A-Za-z0-9_-]+)/g)) {
      names.add(match[1]);
    }
  }
  return [...names].sort();
}

describe('motion atlas catalogue governance', () => {
  it('registers exactly 33 unique motions across all 11 demo groups', () => {
    expect(MOTION_CATALOG).toHaveLength(33);
    expect(new Set(MOTION_CATALOG.map((entry) => entry.id)).size).toBe(33);
    expect(MOTION_CATALOG.map((entry) => entry.no).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 33 }, (_, index) => index + 1)
    );
    const groupNos = new Set<string>(MOTION_GROUPS.map((group) => group.no));
    for (const entry of MOTION_CATALOG) {
      expect(groupNos.has(entry.groupNo)).toBe(true);
      expect(entry.summary.length).toBeGreaterThan(4);
    }
    for (const group of MOTION_GROUPS) {
      expect(MOTION_CATALOG.some((entry) => entry.groupNo === group.no)).toBe(true);
    }
  });

  it('keeps every CSS @keyframes inside the atlas (no private motion outside the catalogue)', () => {
    const defined = definedKeyframes();
    const catalogued = new Set(MOTION_CATALOG.flatMap((entry) => entry.keyframes));
    const outsideAtlas = defined.filter((name) => !catalogued.has(name));
    expect(outsideAtlas).toEqual([]);
    const staleEntries = [...catalogued].filter((name) => !defined.includes(name));
    expect(staleEntries).toEqual([]);
  });

  it('keeps the custom cursor as a JS-driven motion (no CSS keyframes) with a real atlas demo', () => {
    const cursor = MOTION_CATALOG.find((entry) => entry.id === 'custom-cursor');
    expect(cursor).toBeTruthy();
    expect(cursor?.disabled).toBeUndefined();
    expect(cursor?.keyframes).toEqual([]);
  });

  it('keeps every atlas motion mounted on the MotionAtlasPage (data-motion-id present in source)', () => {
    const pageSource = fs.readFileSync(path.join(SRC, 'pages', 'MotionAtlasPage.tsx'), 'utf8');
    // MotionDemo 的 switch 必须覆盖目录里的每个 id（否则卡片里会没有任何演示）。
    for (const entry of MOTION_CATALOG) {
      expect(pageSource.includes(`case '${entry.id}'`), `missing demo for ${entry.id}`).toBe(true);
    }
  });

  it('routes every production segmented control through SegmentedControl (no raw .seg / legacy loop-seg markup)', () => {
    const consumers = [
      'app/AppearanceMenu.tsx',
      'components/TimeRecordsDialog.tsx',
      'pages/ExecutePage.tsx',
      'pages/GoalsPage.tsx',
      'pages/MemoryPage.tsx',
      'pages/ReviewPage.tsx',
      'pages/TodayPage.tsx',
    ];
    for (const rel of consumers) {
      const source = fs.readFileSync(path.join(SRC, rel), 'utf8');
      expect(source.includes('<SegmentedControl'), `${rel} should use SegmentedControl`).toBe(true);
    }

    function walkTsx(dir: string): string[] {
      const files: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) files.push(...walkTsx(full));
        else if (entry.name.endsWith('.tsx')) files.push(full);
      }
      return files;
    }

    const rawMarkup: string[] = [];
    for (const file of walkTsx(SRC)) {
      const base = path.basename(file);
      if (base === 'MotionAtlasPage.tsx' || base === 'SegmentedControl.tsx') continue;
      const text = fs.readFileSync(file, 'utf8');
      if (text.includes('className="seg"') || text.includes('loop-seg')) rawMarkup.push(file);
    }
    expect(rawMarkup).toEqual([]);
  });
});
