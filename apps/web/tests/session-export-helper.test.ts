import { describe, expect, it } from 'vitest';
import type { SessionExportPayload } from '@workplatform/shared';
import { formatSessionExportJson } from '../src/lib/export-download';

describe('session export helper', () => {
  it('omits duplicated markdown while preserving session, messages, parseJobs and runs', () => {
    const payload: SessionExportPayload = {
      exportedAt: '2026-12-20T06:00:00.000Z',
      session: {
        id: 'ses_1',
        taskId: null,
        channel: 'deep_worker',
        agentProfile: 'idea_mentor_agent',
        title: '调试课题',
        topicGroup: null,
        pinned: false,
        workerThreadId: null,
        status: 'active',
        createdAt: '2026-12-20T05:00:00.000Z',
        updatedAt: '2026-12-20T05:30:00.000Z',
      },
      messages: [
        {
          id: 'msg_1',
          sessionId: 'ses_1',
          role: 'user',
          content: '测试消息',
          metaJson: null,
          createdAt: '2026-12-20T05:00:00.000Z',
        },
      ],
      parseJobs: [],
      runs: [
        {
          id: 'run_1',
          agentId: 'idea_mentor_agent',
          teamId: null,
          mode: 'single',
          status: 'failed',
          prompt: '测试 prompt',
          stepCount: 0,
          maxSteps: 4,
          summary: null,
          errorMessage: 'HTTP 401',
          startedAt: '2026-12-20T05:00:01.000Z',
          finishedAt: '2026-12-20T05:00:02.000Z',
          steps: [],
        },
      ],
      sessionSpaceFiles: ['parse/job_1/result.md'],
      markdown: '# should be omitted from json export',
      suggestedFileName: 'session-test-20261220-0600',
    };

    const raw = formatSessionExportJson(payload);
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    expect(parsed.markdown).toBeUndefined();
    expect((parsed.session as { id: string }).id).toBe('ses_1');
    expect((parsed.messages as unknown[]).length).toBe(1);
    expect((parsed.runs as unknown[]).length).toBe(1);
    expect(parsed.sessionSpaceFiles).toEqual(['parse/job_1/result.md']);
  });
});
