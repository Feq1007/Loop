import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { SessionResponseSchema } from '@workplatform/shared';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let app: FastifyInstance | null = null;
let dbModule: typeof import('../src/db/index.js') | undefined;
let schemaModule: typeof import('../src/db/schema.js') | undefined;
let parseJobService: typeof import('../src/domain/parse-job-service.js') | undefined;
let classifier: typeof import('../src/domain/chat-intent-classifier.js') | undefined;
let workspaceService: typeof import('../src/domain/session-workspace-service.js') | undefined;

beforeAll(async () => {
  const { buildApp } = await import('../src/app.js');
  dbModule = await import('../src/db/index.js');
  schemaModule = await import('../src/db/schema.js');
  parseJobService = await import('../src/domain/parse-job-service.js');
  classifier = await import('../src/domain/chat-intent-classifier.js');
  workspaceService = await import('../src/domain/session-workspace-service.js');
  app = await buildApp({ logger: false });
  await app.ready();
});

afterAll(async () => {
  await app?.close();
  dbModule?.sqlite.close();
  env.restore();
});

describe('Phase 3 multi-platform links, OCR keywords, and safe space preview', () => {
  it('extracts URLs from Douyin/XHS/X/WeChat/Zhihu share strings cleanly', () => {
    const douyinShare = '4.82 复制打开抖音，看看【工作台演示】https://v.douyin.com/iAbCdEf/ 一起学习';
    expect(parseJobService!.extractUrls(douyinShare)).toEqual(['https://v.douyin.com/iAbCdEf/']);
    const douyinHint = classifier!.inferUrlHint('https://v.douyin.com/iAbCdEf/');
    expect(douyinHint.kind).toBe('social_post');
    expect(douyinHint.platform).toBe('抖音');

    expect(classifier!.inferUrlHint('https://x.com/user/status/12345').kind).toBe('social_post');
    expect(classifier!.inferUrlHint('https://xhslink.com/a/xyz123').platform).toBe('小红书');
    expect(classifier!.inferUrlHint('https://mp.weixin.qq.com/s/abcdef').kind).toBe('article');
    expect(classifier!.inferUrlHint('https://zhuanlan.zhihu.com/p/123456').platform).toBe('知乎');
  });

  it('exposes OCR engine, extracted keywords, and summary in parseJobSummary', async () => {
    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: { title: 'OCR 关键词测试', agentProfile: 'idea_mentor_agent' },
    });
    const session = SessionResponseSchema.parse(created.json()).data;

    const job = parseJobService!.createParseJobForSource({
      sessionId: session.id,
      workspaceKind: 'session_temp',
      workspacePath: `.session_space/${session.id}`,
      source: {
        type: 'attachment',
        vaultPath: `.session_space/${session.id}/attachments/shot.png`,
        fileName: 'shot.png',
        mimeType: 'image/png',
      },
      instruction: '识别这张截图',
      requestedAction: ['ocr', 'analyze'],
    }).job;

    dbModule!.db
      .update(schemaModule!.jobs)
      .set({
        status: 'completed',
        progress: 100,
        resultJson: {
          title: '架构草图',
          ocrEngine: 'winrt-ocr',
          keywords: ['意图识别', '约束确认', '多方案对比'],
          summary: '包含探索页三栏与方案打分矩阵。',
        },
      })
      .where(eq(schemaModule!.jobs.id, job.id))
      .run();

    const updated = parseJobService!.getParseJob(job.id)!;
    const summary = parseJobService!.parseJobSummary(updated);
    expect(summary.ocrEngine).toBe('winrt-ocr');
    expect(summary.keywords).toEqual(['意图识别', '约束确认', '多方案对比']);
    expect(summary.parsedSummary).toContain('三栏');
    expect(summary.sourceTitle).toBe('架构草图');
  });

  it('serves session space files safely and blocks path traversal', async () => {
    const created = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: { title: '安全文件预览测试' },
    });
    const session = SessionResponseSchema.parse(created.json()).data;
    const spaceRel = workspaceService!.ensureSessionSpace(session.id);
    const mdRel = `${spaceRel}/note.md`;
    fs.writeFileSync(workspaceService!.resolveVaultRel(mdRel), '# 测试笔记\n内容正常', 'utf-8');

    const okRes = await app!.inject({
      method: 'GET',
      url: `/api/v1/sessions/${session.id}/space/file?path=${encodeURIComponent(mdRel)}`,
    });
    expect(okRes.statusCode).toBe(200);
    expect((okRes.json() as { data: { content: string } }).data.content).toContain('测试笔记');

    const badTraversal = await app!.inject({
      method: 'GET',
      url: `/api/v1/sessions/${session.id}/space/file?path=${encodeURIComponent('../workbench.db')}`,
    });
    expect(badTraversal.statusCode).toBe(403);

    const otherSession = await app!.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: { title: '另一个会话' },
    });
    const s2 = SessionResponseSchema.parse(otherSession.json()).data;
    const crossSession = await app!.inject({
      method: 'GET',
      url: `/api/v1/sessions/${s2.id}/space/file?path=${encodeURIComponent(mdRel)}`,
    });
    expect(crossSession.statusCode).toBe(403);
  });
});
