import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_MOTION_EFFECTS, parseMotionEffects } from '../src/stores/ui-store';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');

describe('Slice D: quiet motion defaults, streamlined nav & one-click task closure', () => {
  it('defaults to quiet motion effects keeping only pointerBackground enabled', () => {
    expect(DEFAULT_MOTION_EFFECTS).toEqual({
      cursor: false,
      pointerBackground: true,
      trail: false,
      danmaku: false,
    });
  });

  it('parses stored motion effects safely per key with fallback to quiet defaults', () => {
    expect(parseMotionEffects(null)).toEqual(DEFAULT_MOTION_EFFECTS);
    expect(parseMotionEffects('{invalid-json')).toEqual(DEFAULT_MOTION_EFFECTS);
    expect(parseMotionEffects('{"cursor":true}')).toEqual({
      cursor: true,
      pointerBackground: true,
      trail: false,
      danmaku: false,
    });
    expect(parseMotionEffects('{"pointerBackground":false,"danmaku":true}')).toEqual({
      cursor: false,
      pointerBackground: false,
      trail: false,
      danmaku: true,
    });
  });

  it('moves motion atlas out of primary Sidebar into ProfileMenu and AppearanceMenu while keeping the page', () => {
    const sidebar = fs.readFileSync(path.join(SRC, 'app', 'Sidebar.tsx'), 'utf8');
    const profileMenu = fs.readFileSync(path.join(SRC, 'app', 'ProfileMenu.tsx'), 'utf8');
    const appearanceMenu = fs.readFileSync(path.join(SRC, 'app', 'AppearanceMenu.tsx'), 'utf8');
    const atlasPage = fs.readFileSync(path.join(SRC, 'pages', 'MotionAtlasPage.tsx'), 'utf8');

    expect(sidebar.includes('route="motion"')).toBe(false);
    expect(profileMenu.includes("navigateHub('motion')")).toBe(true);
    expect(appearanceMenu.includes("navigateHub('motion')")).toBe(true);
    expect(atlasPage.length).toBeGreaterThan(200);
  });

  it('wires one-click closure submission into both TodayPage and ExecutePage', () => {
    const today = fs.readFileSync(path.join(SRC, 'pages', 'TodayPage.tsx'), 'utf8');
    const execute = fs.readFileSync(path.join(SRC, 'pages', 'ExecutePage.tsx'), 'utf8');

    expect(today.includes('submitClosureProof')).toBe(true);
    expect(today.includes('api.createTask')).toBe(true);
    expect(execute.includes('submitClosureProof')).toBe(true);
  });
});
