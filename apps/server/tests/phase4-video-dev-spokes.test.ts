import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  CreateSpokeTaskResponseSchema,
  DevMergeResponseSchema,
  DevPrepareResponseSchema,
  DevTestResponseSchema,
  ParseJobCreateResponseSchema,
  ParseJobListResponseSchema,
  ProposalApproveResponseSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv('workplatform-phase4-s2-');
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;
let approvalModule: typeof import('../src/domain/approval-service.js') | undefined;

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  approvalModule = await import('../src/domain/approval-service.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('Phase 4 slice 4.2: video-studio & dev-studio spokes', () => {
  it('scrubs sensitive env vars in dev sandbox tests and enforces R3 merge gate', async () => {
    const prevDeepseek = process.env.DEEPSEEK_API_KEY;
    const prevOpenai = process.env.OPENAI_API_KEY;
    const prevInternal = process.env.WORKPLATFORM_INTERNAL_SECRET;
    const prevAuth = process.env.WORKPLATFORM_AUTH_TOKEN;
    const prevCap = process.env.WORKPLATFORM_CAP_TOKEN;
    try {
      process.env.DEEPSEEK_API_KEY = 'sk-deepseek-secret-never-leak';
      process.env.OPENAI_API_KEY = 'sk-openai-secret-never-leak';
      process.env.WORKPLATFORM_INTERNAL_SECRET = 'internal-secret-never-leak';
      process.env.WORKPLATFORM_AUTH_TOKEN = 'auth-token-never-leak';
      process.env.WORKPLATFORM_CAP_TOKEN = 'cap-token-never-leak';

      const taskRes = await app!.inject({
        method: 'POST',
        url: '/api/v1/plugins/dev-studio/tasks',
        payload: { title: 'Sandbox Env Scrub Check' },
      });
      expect(taskRes.statusCode).toBe(200);
      const taskItem = CreateSpokeTaskResponseSchema.parse(taskRes.json()).data;
      expect(taskItem.task.ownerPluginId).toBe('dev-studio');

      const prepRes = await app!.inject({
        method: 'POST',
        url: `/api/v1/dev-sandbox/${taskItem.task.id}/prepare`,
        payload: { baseBranch: 'main' },
      });
      expect(prepRes.statusCode).toBe(200);
      const prep = DevPrepareResponseSchema.parse(prepRes.json()).data;
      expect(prep.state.isolationBoundary).toBe('git_worktree_process_only');

      const worktreeDir = path.resolve(env.vaultRoot, prep.worktreeRelPath);
      fs.writeFileSync(
        path.join(worktreeDir, 'env_leak.test.mjs'),
        [
          "import test from 'node:test';",
          "import assert from 'node:assert/strict';",
          "test('sensitive env vars are stripped', () => {",
          "  for (const key of [",
          "    'DEEPSEEK_API_KEY',",
          "    'OPENAI_API_KEY',",
          "    'WORKPLATFORM_INTERNAL_SECRET',",
          "    'WORKPLATFORM_AUTH_TOKEN',",
          "    'WORKPLATFORM_CAP_TOKEN',",
          "    'WORKPLATFORM_CAP_TOKEN_SECRET',",
          "    'WORKBENCH_DB_PATH',",
          "    'CHECKPOINT_DB_PATH',",
          "    'VAULT_ROOT',",
          "  ]) {",
          "    assert.equal(process.env[key], undefined, `${key} leaked`);",
          "  }",
          "  assert.equal(process.env.NODE_ENV, 'test');",
          '});',
        ].join('\n'),
        'utf-8'
      );

      const testRes = await app!.inject({
        method: 'POST',
        url: `/api/v1/dev-sandbox/${taskItem.task.id}/run-tests`,
      });
      expect(testRes.statusCode).toBe(200);
      const testOut = DevTestResponseSchema.parse(testRes.json()).data;
      expect(testOut.testPassed).toBe(true);
      expect(testOut.reportArtifact.artifactType).toBe('test_report');
      expect(testOut.diffArtifact.artifactType).toBe('git_diff');
      expect(testOut.mergeApproval.riskLevel).toBe('R3');
      expect(testOut.mergeApproval.capability).toBe('git.merge_main');

      // Negative: merging before approval is blocked
      const blockedRes = await app!.inject({
        method: 'POST',
        url: '/api/v1/dev-sandbox/merge',
        payload: { approvalId: testOut.mergeApproval.id },
      });
      expect(blockedRes.statusCode).toBe(400);
      expect(blockedRes.body).toContain('R3_GATE_BLOCKED');

      // Approve via unified proposals endpoint
      const approveRes = await app!.inject({
        method: 'POST',
        url: `/api/v1/proposals/${testOut.mergeApproval.id}/approve`,
        payload: { decisionNote: 'tests clean, merge approved' },
      });
      expect(approveRes.statusCode).toBe(200);
      expect(ProposalApproveResponseSchema.parse(approveRes.json()).data.proposal.status).toBe(
        'executed'
      );

      // Positive: merge executes and closes the task
      const mergeRes = await app!.inject({
        method: 'POST',
        url: '/api/v1/dev-sandbox/merge',
        payload: { approvalId: testOut.mergeApproval.id },
      });
      expect(mergeRes.statusCode).toBe(200);
      const merged = DevMergeResponseSchema.parse(mergeRes.json()).data;
      expect(merged.merged).toBe(true);
      expect(merged.mergeCommit).toBeTruthy();
      expect(merged.task.status).toBe('done');

      // Idempotent repeat merge returns same commit
      const repeatRes = await app!.inject({
        method: 'POST',
        url: '/api/v1/dev-sandbox/merge',
        payload: { approvalId: testOut.mergeApproval.id },
      });
      expect(repeatRes.statusCode).toBe(200);
      expect(DevMergeResponseSchema.parse(repeatRes.json()).data.mergeCommit).toBe(
        merged.mergeCommit
      );
    } finally {
      const restore = (k: string, v: string | undefined) => {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      };
      restore('DEEPSEEK_API_KEY', prevDeepseek);
      restore('OPENAI_API_KEY', prevOpenai);
      restore('WORKPLATFORM_INTERNAL_SECRET', prevInternal);
      restore('WORKPLATFORM_AUTH_TOKEN', prevAuth);
      restore('WORKPLATFORM_CAP_TOKEN', prevCap);
    }
  });

  it('creates video-studio parse job linked to task and approves topic proposal', async () => {
    const taskRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/plugins/video-studio/tasks',
      payload: { title: 'Video Studio Slot Test' },
    });
    expect(taskRes.statusCode).toBe(200);
    const taskItem = CreateSpokeTaskResponseSchema.parse(taskRes.json()).data;

    const parseRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/parse-jobs',
      payload: {
        taskId: taskItem.task.id,
        source: { type: 'url', url: 'https://www.bilibili.com/video/BV1test42' },
        instruction: '拆解前 15 秒钩子与分镜节奏',
      },
    });
    expect(parseRes.statusCode).toBe(200);
    const createdJob = ParseJobCreateResponseSchema.parse(parseRes.json()).data;
    expect(createdJob.job.taskId).toBe(taskItem.task.id);

    const listRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/parse-jobs?taskId=${encodeURIComponent(taskItem.task.id)}`,
    });
    expect(listRes.statusCode).toBe(200);
    const jobs = ParseJobListResponseSchema.parse(listRes.json()).data;
    expect(jobs.some((j) => j.id === createdJob.job.id)).toBe(true);

    const proposal = approvalModule!.createPendingApproval({
      capability: 'video.topic_select',
      riskLevel: 'R2',
      targetType: 'task',
      targetId: taskItem.task.id,
      title: '选题方向审批：反常识结构',
      idempotencyKey: `vid_topic_${taskItem.task.id}`,
    });

    const approveRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/proposals/${proposal.id}/approve`,
      payload: { decisionNote: '采用方案 B' },
    });
    expect(approveRes.statusCode).toBe(200);
    expect(ProposalApproveResponseSchema.parse(approveRes.json()).data.proposal.status).toBe(
      'executed'
    );
  });
});
