import { describe, expect, it } from 'vitest';
import {
  formatDuration,
  greetingFor,
  isoWeekNumber,
  isSameLocalDay,
  localDayKey,
} from '../src/lib/format';

describe('today date helpers', () => {
  it('formats durations for task summaries', () => {
    expect(formatDuration(0)).toBe('0m');
    expect(formatDuration(30 * 60)).toBe('30m');
    expect(formatDuration(60 * 60)).toBe('1h');
    expect(formatDuration(90 * 60)).toBe('1h30m');
  });

  it('compares days in local time rather than UTC', () => {
    const noon = new Date(2026, 11, 19, 12, 0, 0);
    const late = new Date(2026, 11, 19, 23, 59, 0);
    const nextDay = new Date(2026, 11, 20, 0, 1, 0);
    expect(localDayKey(noon)).toBe('2026-12-19');
    expect(isSameLocalDay(noon, late)).toBe(true);
    expect(isSameLocalDay(noon, nextDay)).toBe(false);
  });

  it('computes ISO week numbers across year boundaries', () => {
    expect(isoWeekNumber(new Date(2026, 0, 1))).toBe(1);
    expect(isoWeekNumber(new Date(2026, 11, 19))).toBe(51);
  });

  it('picks a greeting from the local hour', () => {
    expect(greetingFor(new Date(2026, 11, 19, 5))).toBe('夜深了');
    expect(greetingFor(new Date(2026, 11, 19, 8))).toBe('早上好');
    expect(greetingFor(new Date(2026, 11, 19, 15))).toBe('下午好');
    expect(greetingFor(new Date(2026, 11, 19, 22))).toBe('晚上好');
  });
});
