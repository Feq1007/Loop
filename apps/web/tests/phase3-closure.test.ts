import { describe, expect, it } from 'vitest';
import { resolveTaskJumpTargets } from '../src/components/TaskJumpCapsules';
import {
  computeWeekOffsetForDate,
  findLocalAllocationConflicts,
} from '../src/pages/SchedulePage';

describe('Slice A pure helpers', () => {
  it('resolves jump targets only from real linked records', () => {
    const task = {
      id: 'tsk_1',
      ownerPluginId: 'video-studio',
      plannedStartAt: null,
      sourceTaskId: null,
    };
    const goals = [
      { id: 'gol_1', title: '目标 A', linkedTaskIds: ['tsk_other'] },
      { id: 'gol_2', title: '目标 B', linkedTaskIds: ['tsk_1'] },
    ];
    const sessions = [
      { id: 'ses_1', taskId: 'tsk_other' },
      { id: 'ses_2', taskId: 'tsk_1' },
    ];
    const allocations = [
      { taskId: 'tsk_1', startAt: '2026-12-23T11:00:00.000Z' },
      { taskId: 'tsk_1', startAt: '2026-12-22T11:00:00.000Z' },
    ];
    const targets = resolveTaskJumpTargets(
      task,
      goals,
      sessions,
      allocations,
      new Set(['video-studio'])
    );
    expect(targets).toEqual({
      goalId: 'gol_2',
      goalTitle: '目标 B',
      sessionId: 'ses_2',
      scheduleDate: '2026-12-22T11:00:00.000Z',
      pluginId: 'video-studio',
    });

    const unlinked = resolveTaskJumpTargets(
      { id: 'tsk_none', ownerPluginId: 'unknown-plugin', plannedStartAt: null, sourceTaskId: null },
      goals,
      sessions,
      allocations,
      new Set(['video-studio'])
    );
    expect(unlinked).toEqual({
      goalId: null,
      goalTitle: null,
      sessionId: null,
      scheduleDate: null,
      pluginId: null,
    });

    const promoted = resolveTaskJumpTargets(
      { id: 'tsk_promoted', ownerPluginId: null, plannedStartAt: null, sourceTaskId: 'tsk_1' },
      goals,
      sessions,
      allocations,
      new Set(['video-studio'])
    );
    expect(promoted.sessionId).toBe('ses_2');
  });

  it('computes week offset relative to the current local week', () => {
    const now = new Date('2026-12-20T12:00:00+08:00');
    expect(computeWeekOffsetForDate('2026-12-18T10:00:00+08:00', now)).toBe(0);
    expect(computeWeekOffsetForDate('2026-12-23T10:00:00+08:00', now)).toBe(1);
    expect(computeWeekOffsetForDate('2026-12-10T10:00:00+08:00', now)).toBe(-1);
    expect(computeWeekOffsetForDate('invalid-date', now)).toBe(0);
  });

  it('detects overlapping schedule allocations locally', () => {
    const taskById = new Map([
      ['tsk_1', { title: '任务一' } as never],
      ['tsk_2', { title: '任务二' } as never],
    ]);
    const allocations = [
      {
        id: 'alc_1',
        taskId: 'tsk_1',
        title: null,
        startAt: '2026-12-21T10:00:00.000Z',
        endAt: '2026-12-21T11:00:00.000Z',
      },
      {
        id: 'alc_2',
        taskId: 'tsk_2',
        title: '自定义标题',
        startAt: '2026-12-21T11:00:00.000Z',
        endAt: '2026-12-21T12:00:00.000Z',
      },
    ] as never[];

    expect(
      findLocalAllocationConflicts(
        'alc_2',
        '2026-12-21T10:30:00.000Z',
        '2026-12-21T11:30:00.000Z',
        allocations,
        taskById
      )
    ).toEqual([
      {
        id: 'alc_1',
        title: '任务一',
        startAt: '2026-12-21T10:00:00.000Z',
        endAt: '2026-12-21T11:00:00.000Z',
      },
    ]);

    expect(
      findLocalAllocationConflicts(
        'alc_2',
        '2026-12-21T11:00:00.000Z',
        '2026-12-21T12:00:00.000Z',
        allocations,
        taskById
      )
    ).toEqual([]);
  });
});
