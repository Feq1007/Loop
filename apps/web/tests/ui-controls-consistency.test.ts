import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildCalendarCells,
  formatDateLabelCn,
  formatDurationLabel,
  formatHourMinute,
  parseDateKey,
  parseHourMinute,
  shiftYearMonth,
  toLocalDateKey,
} from '../src/design-system/TimeField';

const SRC_ROOT = join(import.meta.dirname, '..', 'src');

function collectFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      out.push(...collectFiles(full));
    } else if (/\.(ts|tsx|css)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

describe('UI controls consistency guardrails', () => {
  it('removes native select, exec-sel, and native date/time inputs from apps/web/src', () => {
    const files = collectFiles(SRC_ROOT);
    const violations: string[] = [];

    for (const file of files) {
      const rel = relative(SRC_ROOT, file).replace(/\\/g, '/');
      const content = readFileSync(file, 'utf8');
      if (/<select\b/.test(content)) violations.push(`${rel}: contains native <select>`);
      if (/className\s*=\s*["'][^"']*\bexec-sel\b/.test(content)) {
        violations.push(`${rel}: still uses .exec-sel class`);
      }
      if (/type\s*=\s*["']date["']/.test(content)) {
        violations.push(`${rel}: still uses native type="date"`);
      }
      if (/type\s*=\s*["']time["']/.test(content)) {
        violations.push(`${rel}: still uses native type="time"`);
      }
      if (/type\s*=\s*["']file["']/.test(content) && /className\s*=\s*["'][^"']*\bloop-input\b/.test(content)) {
        const lines = content.split(/\r?\n/);
        lines.forEach((line, idx) => {
          const nearby = lines.slice(Math.max(0, idx - 3), idx + 4).join(' ');
          if (line.includes('type="file"') && nearby.includes('loop-input')) {
            violations.push(`${rel}:${idx + 1}: file input uses .loop-input`);
          }
        });
      }
    }

    expect(violations).toEqual([]);
  });

  it('keeps GoalsPage free of inline explore-archive-form hacks', () => {
    const goalsPath = join(SRC_ROOT, 'pages', 'GoalsPage.tsx');
    const content = readFileSync(goalsPath, 'utf8');
    expect(content).not.toContain('explore-archive-form');
  });
});

describe('TimeField pure helpers', () => {
  it('parses and formats date keys safely', () => {
    expect(parseDateKey('2026-12-20')).toEqual({ year: 2026, month: 12, day: 20 });
    expect(parseDateKey('2026-02-30')).toBeNull();
    expect(parseDateKey('')).toBeNull();
    expect(toLocalDateKey(new Date(2026, 11, 20))).toBe('2026-12-20');
    expect(formatDateLabelCn('')).toBe('不设截止日');
    expect(formatDateLabelCn('2029-05-01')).toBe('2029/5/1');
  });

  it('shifts months across year boundaries accurately', () => {
    expect(shiftYearMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftYearMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftYearMonth(2026, 6, 12)).toEqual({ year: 2027, month: 6 });
    expect(shiftYearMonth(2026, 6, -12)).toEqual({ year: 2025, month: 6 });
  });

  it('builds monday-first calendar cells and formats durations/times', () => {
    const cells = buildCalendarCells(2026, 12);
    // 2026-12-01 is Tuesday -> 1 leading null (Monday)
    expect(cells[0]).toBeNull();
    expect(cells[1]).toBe(1);
    expect(cells[cells.length - 1]).toBe(31);

    expect(formatDurationLabel(30)).toBe('30 分钟');
    expect(formatDurationLabel(60)).toBe('1 小时');
    expect(formatDurationLabel(90)).toBe('1 小时 30 分钟');

    expect(parseHourMinute('09:35')).toEqual({ hour: 9, minute: 35 });
    expect(parseHourMinute('24:00')).toBeNull();
    expect(formatHourMinute(8, 5)).toBe('08:05');
  });
});
