import { EventEmitter } from 'node:events';
import { ulid } from 'ulid';
import { db } from '../db/index.js';
import { domainEvents, outboxEvents } from '../db/schema.js';
import { nowIso } from '../config.js';

export const sseBus = new EventEmitter();
sseBus.setMaxListeners(100);

export interface EmitEventInput {
  aggregateType: string;
  aggregateId: string;
  aggregateVersion: number;
  eventType: string;
  actorType: 'user' | 'agent' | 'plugin' | 'system';
  actorId: string;
  idempotencyKey?: string;
  payload: Record<string, unknown>;
}

/**
 * 必须在同步 SQLite 事务内部调用，保证业务表 + domain_events + outbox_events 原子提交。
 */
export function appendDomainEventTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  input: EmitEventInput
) {
  const eventId = `evt_${ulid()}`;
  const outboxId = `obx_${ulid()}`;
  const ts = nowIso();

  tx.insert(domainEvents)
    .values({
      id: eventId,
      aggregateType: input.aggregateType,
      aggregateId: input.aggregateId,
      aggregateVersion: input.aggregateVersion,
      eventType: input.eventType,
      actorType: input.actorType,
      actorId: input.actorId,
      idempotencyKey: input.idempotencyKey ?? null,
      payloadJson: input.payload,
      occurredAt: ts,
    })
    .run();

  tx.insert(outboxEvents)
    .values({
      id: outboxId,
      eventId,
      eventType: input.eventType,
      payloadJson: input.payload,
      status: 'pending',
      attempts: 0,
      createdAt: ts,
    })
    .run();

  return { eventId, outboxId };
}

export function broadcastSse(type: string, data: Record<string, unknown>) {
  sseBus.emit('event', {
    id: `sse_${ulid()}`,
    type,
    timestamp: nowIso(),
    data,
  });
}
