import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  CreateSpokeTaskResponseSchema,
  ImportWealthBillsResponseSchema,
  KnowledgeOverviewResponseSchema,
  KnowledgeSearchResponseSchema,
  KnowledgeSourceResponseSchema,
  PluginRecordListResponseSchema,
  PluginRecordResponseSchema,
  ProposeCandidateMemoryResponseSchema,
  ReverseWealthLedgerRecordResponseSchema,
} from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv('workplatform-phase4-s3-');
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

describe('Phase 4 slice 4.3: wealth-ledger & reading spokes', () => {
  it('imports CSV bills linked to a wealth-ledger task, adds quick entry and reverses it', async () => {
    const taskRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/plugins/wealth-ledger/tasks',
      payload: { title: '12 月账单核对' },
    });
    expect(taskRes.statusCode).toBe(200);
    const taskItem = CreateSpokeTaskResponseSchema.parse(taskRes.json()).data;

    const csv = [
      '交易时间,交易分类,交易对方,商品说明,收/支,金额',
      '2026-12-20 12:15:00,餐饮,麦当劳,工作午餐,支出,35.50',
      '2026-12-21 09:00:00,工资,公司,月度发薪,收入,12000.00',
    ].join('\n');

    const importRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/plugins/wealth-ledger/import-bills',
      payload: {
        provider: 'alipay',
        fileName: 'alipay_dec.csv',
        rawText: csv,
        taskId: taskItem.task.id,
      },
    });
    expect(importRes.statusCode).toBe(200);
    const imported = ImportWealthBillsResponseSchema.parse(importRes.json()).data;
    expect(imported.parsedCount).toBe(2);
    expect(imported.totalExpense).toBe(35.5);
    expect(imported.totalIncome).toBe(12000);
    expect(imported.artifact).toBeTruthy();

    const quickRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/plugins/wealth-ledger/records',
      payload: {
        date: '2026-12-22',
        direction: 'expense',
        category: '交通',
        amount: 18,
        merchant: '地铁',
        note: '通勤',
      },
    });
    expect(quickRes.statusCode).toBe(200);
    const quickRec = PluginRecordResponseSchema.parse(quickRes.json()).data;

    const revRes = await app!.inject({
      method: 'POST',
      url: `/api/v1/plugins/wealth-ledger/records/${quickRec.id}/reverse`,
      payload: { reason: '重复记账' },
    });
    expect(revRes.statusCode).toBe(200);
    const rev = ReverseWealthLedgerRecordResponseSchema.parse(revRes.json()).data;
    expect(rev.original.dataJson.reversed).toBe(true);
    expect(rev.reversal.recordType).toBe('ledger_reversal');

    const listRes = await app!.inject({
      method: 'GET',
      url: '/api/v1/plugins/wealth-ledger/records?limit=50',
    });
    expect(listRes.statusCode).toBe(200);
    const allRecs = PluginRecordListResponseSchema.parse(listRes.json()).data;
    expect(allRecs.some((r) => r.recordType === 'ledger_reversal')).toBe(true);
  });

  it('indexes knowledge chunks linked to a reading task, searches via FTS5 and proposes reading memory', async () => {
    const taskRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/plugins/reading/tasks',
      payload: { title: '精读系统设计指南' },
    });
    expect(taskRes.statusCode).toBe(200);
    const taskItem = CreateSpokeTaskResponseSchema.parse(taskRes.json()).data;

    const srcRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/knowledge/sources',
      payload: {
        sourceType: 'book',
        title: '设计数据密集型应用',
        author: 'Martin Kleppmann',
        linkedTaskId: taskItem.task.id,
        chunks: [
          {
            locator: '第 1 章',
            content: '可靠性、可扩展性与可维护性是评估本地优先数据系统的三大核心维度。',
          },
          {
            locator: '第 3 章',
            content: 'WAL 日志与追加写索引让 SQLite 在崩溃恢复场景下保持强一致性。',
          },
        ],
      },
    });
    expect(srcRes.statusCode).toBe(200);
    const src = KnowledgeSourceResponseSchema.parse(srcRes.json()).data;
    expect(src.linkedTaskId).toBe(taskItem.task.id);

    const overviewRes = await app!.inject({
      method: 'GET',
      url: '/api/v1/knowledge/overview',
    });
    expect(overviewRes.statusCode).toBe(200);
    const overview = KnowledgeOverviewResponseSchema.parse(overviewRes.json()).data;
    expect(overview.totalSources).toBeGreaterThanOrEqual(1);
    expect(overview.totalChunks).toBeGreaterThanOrEqual(2);

    const searchRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/knowledge/search?q=${encodeURIComponent('SQLite')}&sourceType=book`,
    });
    expect(searchRes.statusCode).toBe(200);
    const hits = KnowledgeSearchResponseSchema.parse(searchRes.json()).data;
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits[0].locator).toBe('第 3 章');

    const memRes = await app!.inject({
      method: 'POST',
      url: '/api/v1/memories/candidates',
      payload: {
        scope: 'reading',
        type: 'semantic',
        content: `[${hits[0].sourceTitle} · ${hits[0].locator}] ${hits[0].snippet}`,
        sourceType: 'knowledge_chunk',
        sourceId: hits[0].sourceId,
        confidence: 0.8,
      },
    });
    expect(memRes.statusCode).toBe(200);
    const mem = ProposeCandidateMemoryResponseSchema.parse(memRes.json()).data;
    expect(mem.memory.scope).toBe('reading');
    expect(mem.memory.confirmationStatus).toBe('inferred');
  });
});
