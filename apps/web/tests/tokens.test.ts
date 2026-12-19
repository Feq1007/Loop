import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tokensCss = fs.readFileSync(
  path.join(rootDir, 'src', 'design-system', 'tokens.css'),
  'utf8'
);
const motionCss = fs.readFileSync(
  path.join(rootDir, 'src', 'design-system', 'motion.css'),
  'utf8'
);

function readBlock(selector: string): string {
  const start = tokensCss.indexOf(selector);
  if (start < 0) throw new Error(`missing token block: ${selector}`);
  const open = tokensCss.indexOf('{', start);
  let depth = 0;
  for (let index = open; index < tokensCss.length; index += 1) {
    if (tokensCss[index] === '{') depth += 1;
    if (tokensCss[index] === '}') {
      depth -= 1;
      if (depth === 0) return tokensCss.slice(open + 1, index);
    }
  }
  throw new Error(`unclosed token block: ${selector}`);
}

function readVars(selector: string): Record<string, string> {
  const vars: Record<string, string> = {};
  const pattern = /--([a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(readBlock(selector))) !== null) {
    vars[`--${match[1]}`] = match[2].trim();
  }
  return vars;
}

function hexToRgb(hex: string): [number, number, number] {
  const normalized = hex.trim().replace(/^#/, '');
  const expanded =
    normalized.length === 3
      ? normalized
          .split('')
          .map((char) => `${char}${char}`)
          .join('')
      : normalized;
  if (!/^[0-9a-f]{6}$/i.test(expanded)) {
    throw new Error(`not a hex color: ${hex}`);
  }
  return [
    Number.parseInt(expanded.slice(0, 2), 16),
    Number.parseInt(expanded.slice(2, 4), 16),
    Number.parseInt(expanded.slice(4, 6), 16),
  ];
}

function luminance(hex: string): number {
  const channels = hexToRgb(hex).map((value) => value / 255);
  const linear = channels.map((value) =>
    value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4)
  );
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrast(fg: string, bg: string): number {
  const first = luminance(fg);
  const second = luminance(bg);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

const rootVars = readVars(':root');
const lightVars = { ...rootVars, ...readVars('[data-theme="light"]') };
const darkVars = { ...rootVars, ...readVars('[data-theme="dark"]') };

const FOREGROUNDS = [
  '--ink',
  '--ink-2',
  '--ink-3',
  '--ink-4',
  '--accent',
  '--ok',
  '--warn',
  '--err',
] as const;

const BACKGROUNDS = ['--bg', '--bg-2', '--surface', '--surface-2', '--surface-3'] as const;

describe('Loop design tokens', () => {
  it('keeps the 7 module hues and 3 motion tiers available', () => {
    for (const hue of [
      '--c-explore',
      '--c-research',
      '--c-plan',
      '--c-schedule',
      '--c-execute',
      '--c-review',
      '--c-memory',
    ]) {
      expect(rootVars[hue]).toBeTruthy();
    }
    expect(tokensCss).toContain('[data-motion="full"]');
    expect(tokensCss).toContain('[data-motion="reduced"]');
    expect(tokensCss).toContain('[data-motion="off"]');
  });

  it.each(['light', 'dark'] as const)(
    'meets WCAG AA 4.5:1 for every text token on every surface in %s',
    (theme) => {
      const vars = theme === 'light' ? lightVars : darkVars;
      for (const foreground of FOREGROUNDS) {
        for (const background of BACKGROUNDS) {
          const ratio = contrast(vars[foreground], vars[background]);
          expect(ratio, `${theme}: ${foreground} on ${background}`).toBeGreaterThanOrEqual(4.5);
        }
      }
      expect(contrast(vars['--accent-ink'], vars['--accent'])).toBeGreaterThanOrEqual(4.5);
    }
  );

  it('ships reduced-motion fallbacks in both CSS and JS-facing semantics', () => {
    expect(motionCss).toContain('@media (prefers-reduced-motion: reduce)');
    expect(motionCss).toContain('[data-motion="off"]');
    expect(motionCss).toContain('animation-iteration-count: 1');
    expect(tokensCss).toContain('--d-skeleton');
  });
});
