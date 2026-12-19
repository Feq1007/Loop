import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  CrystallizeIdeaResponseSchema,
  KnowledgeOverviewResponseSchema,
  KnowledgeSearchResponseSchema,
  KnowledgeSourceResponseSchema,
  MigrationScanResponseSchema,
  SessionChatResponseSchema,
  SessionResponseSchema,
  VaultFileResponseSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('Phase 1 knowledge, ideas, migration and chat contracts', () => {
  it('validates knowledge indexing, overview and search', async () => {
    const source = await app!.inject({
      method: 'POST',
      url: '/api/v1/knowledge/sources',
      payload: {
        sourceType: 'book',
        title: 'Phase 1 contract source',
        author: 'Contract Author',
        chunks: [{ locator: 'p1', content: 'phase1 knowledge contract unique term' }],
      },
    });
    expect(source.statusCode).toBe(200);
    const sourceBody = KnowledgeSourceResponseSchema.parse(source.json()).data;
    expect(sourceBody.title).toBe('Phase 1 contract source');

    const overview = await app!.inject({ method: 'GET', url: '/api/v1/knowledge/overview' });
    expect(overview.statusCode).toBe(200);
    expect(
      KnowledgeOverviewResponseSchema.parse(overview.json()).data.totalSources
    ).toBeGreaterThanOrEqual(1);

    const search = await app!.inject({
      method: 'GET',
      url: '/api/v1/knowledge/search?q=phase1',
    });
    expect(search.statusCode).toBe(200);
    const results = KnowledgeSearchResponseSchema.parse(search.json()).data;
    expect(results.some((r) => r.sourceId === sourceBody.id)).toBe(true);
  });

  it('validates idea crystallize, vault file read and migration scan', async () => {
    const crystallized = await app!.inject({
      method: 'POST',
      url: '/api/v1/ideas/crystallize',
      payload: {
        title: 'contract crystallized idea',
        goalNote: 'from contract test',
        summaryMarkdown: '# Crystallized contract idea',
      },
    });
    expect(crystallized.statusCode).toBe(200);
    const idea = CrystallizeIdeaResponseSchema.parse(crystallized.json()).data;
    expect(idea.task.title).toBe('contract crystallized idea');
    expect(idea.artifact.vaultPath).toBeTruthy();

    const vaultFile = await app!.inject({
      method: 'GET',
      url: `/api/v1/vault/file?relPath=${encodeURIComponent(idea.artifact.vaultPath)}`,
    });
    expect(vaultFile.statusCode).toBe(200);
    const file = VaultFileResponseSchema.parse(vaultFile.json()).data;
    expect(file.content).toContain('Crystallized contract idea');

    const migration = await app!.inject({
      method: 'POST',
      url: '/api/v1/migration/scan',
      payload: { dryRun: true },
    });
    expect(migration.statusCode).toBe(200);
    const report = MigrationScanResponseSchema.parse(migration.json()).data;
    expect(report.dryRun).toBe(true);
    expect(report.tasks.found).toBeGreaterThanOrEqual(0);
  });

  it('validates fast-lane and parse-task chat responses', async () => {
    const sessionRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: { agentProfile: 'chat_contract_agent' },
    });
    expect(sessionRes.statusCode).toBe(200);
    const session = SessionResponseSchema.parse(sessionRes.json()).data;

    const fast = await app!.inject({
      method: 'POST',
      url: `/api/v1/sessions/${session.id}/messages`,
      payload: { content: 'contract fast lane chat' },
    });
    expect(fast.statusCode).toBe(200);
    const fastBody = SessionChatResponseSchema.parse(fast.json()).data;
    expect(fastBody.mode).toBe('fast_lane');
    expect(fastBody.assistantMessage).toBeTruthy();

    const parse = await app!.inject({
      method: 'POST',
      url: `/api/v1/sessions/${session.id}/messages`,
      payload: { content: 'please parse https://example.com/contract.pdf' },
    });
    expect(parse.statusCode).toBe(200);
    const parseBody = SessionChatResponseSchema.parse(parse.json()).data;
    expect(parseBody.mode).toBe('parse_task');
    expect(parseBody.parseJobs?.length).toBeGreaterThanOrEqual(1);
  });
});
