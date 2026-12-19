import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  MOTION_BASE_MS,
  MOTION_TIERS,
  motionMs,
  prefersReducedMotion,
} from '../src/design-system/motion';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tokensCss = fs.readFileSync(
  path.join(rootDir, 'src', 'design-system', 'tokens.css'),
  'utf8'
);

describe('Loop motion engine', () => {
  it('offers full, reduced and off tiers', () => {
    expect(MOTION_TIERS).toEqual(['full', 'reduced', 'off']);
  });

  it('scales the same durations by tier', () => {
    expect(motionMs('--d-1', 'full')).toBe(120);
    expect(motionMs('--d-2', 'reduced')).toBeCloseTo(110, 3);
    expect(motionMs('--d-4', 'off')).toBeGreaterThan(0);
    expect(motionMs('--d-4', 'off')).toBeLessThan(1);
  });

  it('keeps JS base durations in sync with tokens.css', () => {
    for (const [token, base] of Object.entries(MOTION_BASE_MS)) {
      const pattern = new RegExp(
        `${token}:\\s*calc\\(${base}ms \\* var\\(--m\\)\\)`
      );
      expect(tokensCss, `${token} should match ${base}ms`).toMatch(pattern);
    }
  });

  it('does not report reduced motion without a browser media query', () => {
    expect(prefersReducedMotion()).toBe(false);
  });
});
