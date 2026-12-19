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
  it('registers exactly 32 unique motions across all 11 demo groups', () => {
    expect(MOTION_CATALOG).toHaveLength(32);
    expect(new Set(MOTION_CATALOG.map((entry) => entry.id)).size).toBe(32);
    expect(MOTION_CATALOG.map((entry) => entry.no).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 32 }, (_, index) => index + 1)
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

  it('lists the disabled custom cursor as permanently disabled', () => {
    const cursor = MOTION_CATALOG.find((entry) => entry.id === 'custom-cursor');
    expect(cursor?.disabled).toBe(true);
    expect(cursor?.keyframes).toEqual([]);
  });
});
