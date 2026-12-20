import { describe, expect, it } from 'vitest';
import {
  buildCronExpression,
  buildLocalDaySlotIso,
  describeCronExpression,
  extractBusyHours,
  findSlotConflicts,
  normalizeTagInput,
  suggestFreeSlots,
} from '../src/design-system/quick-capture-utils';

describe('quick capture pure helpers', () => {
  const day = new Date(2026, 11, 20); // 2026-12-20 local
  const slot10to11 = buildLocalDaySlotIso('10:00', 60, day)!;
  const slot1030to1130 = buildLocalDaySlotIso('10:30', 60, day)!;
  const slot14to15 = buildLocalDaySlotIso('14:00', 60, day)!;

  const existing = [
    {
      id: 'alc_1',
      taskId: 'tsk_1',
      title: '评审排期',
      startAt: slot10to11.startIso,
      endAt: slot10to11.endIso,
    },
    {
      id: 'alc_2',
      taskId: 'tsk_2',
      title: '录制演示',
      startAt: slot14to15.startIso,
      endAt: slot14to15.endIso,
    },
  ];

  it('extracts busy hours and detects overlap conflicts accurately', () => {
    const busy = extractBusyHours(existing, day);
    expect(busy.has(10)).toBe(true);
    expect(busy.has(11)).toBe(false);
    expect(busy.has(14)).toBe(true);

    const conflicts = findSlotConflicts(slot1030to1130.startIso, slot1030to1130.endIso, existing);
    expect(conflicts.map((item) => item.id)).toEqual(['alc_1']);
  });

  it('suggests non-overlapping free slots of requested duration', () => {
    const suggestions = suggestFreeSlots(60, existing, {
      dayDate: day,
      preferredStartMinutes: 10 * 60,
      maxSuggestions: 3,
    });
    expect(suggestions.length).toBe(3);
    expect(suggestions[0].startTime).toBe('11:00');
  });

  it('builds and describes cron expressions and normalizes tags', () => {
    expect(buildCronExpression('daily', { time: '09:30' })).toBe('30 9 * * *');
    expect(buildCronExpression('weekday', { time: '21:00' })).toBe('0 21 * * 1-5');
    expect(buildCronExpression('weekly', { time: '21:00', daysOfWeek: [3, 1, 2] })).toBe(
      '0 21 * * 1,2,3'
    );

    expect(describeCronExpression('0 21 * * 1,2,3')).toEqual({
      valid: true,
      text: '每周一、周二、周三 21:00 触发',
    });
    expect(describeCronExpression('invalid')).toEqual({
      valid: false,
      text: '需要 5 段表达式（分 时 日 月 周）',
    });
    expect(normalizeTagInput('##加急')).toBe('加急');
  });
});
