import { describe, expect, it } from 'vitest';
import {
  buildMonthGridDays,
  buildYearMonths,
  findFreeSlotsForDay,
} from '../src/pages/SchedulePage';

describe('Schedule multi-view helpers', () => {
  it('builds a full Mon-Sun month grid containing all days of the target month', () => {
    const cells = buildMonthGridDays(new Date(2026, 11, 15)); // Dec 2026
    expect(cells.length % 7).toBe(0);
    expect(cells[0].date.getDay()).toBe(1); // Monday
    expect(cells[cells.length - 1].date.getDay()).toBe(0); // Sunday
    const inMonth = cells.filter((cell) => cell.inCurrentMonth);
    expect(inMonth).toHaveLength(31);
  });

  it('builds 12 year months with accurate day counts and leading Monday-aligned blanks', () => {
    const months = buildYearMonths(2026);
    expect(months).toHaveLength(12);
    expect(months[0].label).toBe('1 月');
    expect(months[0].daysInMonth).toBe(31);
    expect(months[1].daysInMonth).toBe(28);
    expect(months[11].daysInMonth).toBe(31);
    expect(months.every((m) => m.leadingBlanks >= 0 && m.leadingBlanks <= 6)).toBe(true);
  });

  it('suggests conflict-free time slots avoiding existing allocations', () => {
    const existing = [
      {
        id: 'alc_1',
        taskId: 'tsk_1',
        planVersionId: null,
        startAt: new Date(2026, 11, 21, 19, 0, 0).toISOString(),
        endAt: new Date(2026, 11, 21, 20, 0, 0).toISOString(),
        energyCost: 2,
        locked: true,
        reasonCodesJson: [],
        title: 'Busy slot',
        note: null,
        createdAt: new Date(2026, 11, 21, 10, 0, 0).toISOString(),
      },
    ];
    const free = findFreeSlotsForDay('2026-12-21', 60, existing);
    expect(free[0].startTime).toBe('09:00');
    expect(free.some((slot) => slot.startTime === '19:00')).toBe(false);
  });
});
