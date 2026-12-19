import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createIsolatedTestEnv } from './helpers/test-env.js';

const env = createIsolatedTestEnv();
let dbModule: typeof import('../src/db/index.js') | undefined;
let worker: typeof import('../src/outbox/worker.js') | undefined;
let schema: typeof import('../src/db/schema.js') | undefined;

beforeAll(async () => {
  dbModule = await import('../src/db/index.js');
  worker = await import('../src/outbox/worker.js');
  schema = await import('../src/db/schema.js');
  dbModule.initDatabase();
});

afterAll(() => {
  dbModule?.sqlite.close();
  env.restore();
});

function seedOutboxEvent(id: string, now: string, attempts = 0) {
  dbModule!.db
    .insert(schema!.domainEvents)
    .values({
      id: `evt_${id}`,
      aggregateType: 'test',
      aggregateId: id,
      aggregateVersion: 1,
      eventType: 'test.outbox',
      actorType: 'system',
      actorId: 'test',
      payloadJson: { test: true },
      occurredAt: now,
    })
    .run();
  dbModule!.db
    .insert(schema!.outboxEvents)
    .values({
      id,
      eventId: `evt_${id}`,
      eventType: 'test.outbox',
      payloadJson: { test: true },
      status: 'pending',
      attempts,
      nextRetryAt: null,
      createdAt: now,
    })
    .run();
}

describe('Phase 1 outbox backoff and timeout', () => {
  it('applies exponential backoff and only processes due events', async () => {
    const now = '2026-12-19T00:00:00.000Z';
    dbModule!.db.delete(schema!.outboxEvents).run();
    seedOutboxEvent('outbox_retry_test', now);

    const failed = await worker!.processPendingOutboxEvents({
      now,
      timeoutMs: 1000,
      handler: async () => {
        throw new Error('simulated failure');
      },
    });
    expect(failed).toEqual({ processed: 1, delivered: 0, failed: 1 });

    const failedRow = dbModule!.db
      .select()
      .from(schema!.outboxEvents)
      .where(eq(schema!.outboxEvents.id, 'outbox_retry_test'))
      .get();
    expect(failedRow?.attempts).toBe(1);
    expect(failedRow?.status).toBe('pending');
    expect(failedRow?.nextRetryAt).toBe('2026-12-19T00:00:01.000Z');

    const notDue = await worker!.processPendingOutboxEvents({
      now,
      timeoutMs: 1000,
      handler: async () => undefined,
    });
    expect(notDue.processed).toBe(0);

    const delivered = await worker!.processPendingOutboxEvents({
      now: '2026-12-19T00:00:02.000Z',
      timeoutMs: 1000,
      handler: async () => undefined,
    });
    expect(delivered).toEqual({ processed: 1, delivered: 1, failed: 0 });

    const deliveredRow = dbModule!.db
      .select()
      .from(schema!.outboxEvents)
      .where(eq(schema!.outboxEvents.id, 'outbox_retry_test'))
      .get();
    expect(deliveredRow?.status).toBe('delivered');
    expect(deliveredRow?.nextRetryAt).toBeNull();
    expect(deliveredRow?.deliveredAt).toBeTruthy();
  });

  it('exposes deterministic retry delays and dead-letters after max attempts', async () => {
    expect(worker!.outboxBackoffMs(1)).toBe(1_000);
    expect(worker!.outboxBackoffMs(2)).toBe(5_000);
    expect(worker!.outboxBackoffMs(4)).toBe(120_000);

    const now = '2026-12-19T00:00:00.000Z';
    dbModule!.db.delete(schema!.outboxEvents).run();
    seedOutboxEvent('outbox_dead_letter', now, 4);
    const result = await worker!.processPendingOutboxEvents({
      now,
      timeoutMs: 1000,
      handler: async () => {
        throw new Error('still failing');
      },
    });
    expect(result.failed).toBe(1);
    const row = dbModule!.db
      .select()
      .from(schema!.outboxEvents)
      .where(eq(schema!.outboxEvents.id, 'outbox_dead_letter'))
      .get();
    expect(row?.attempts).toBe(5);
    expect(row?.status).toBe('dead_letter');
    expect(row?.nextRetryAt).toBeNull();
  });
});
