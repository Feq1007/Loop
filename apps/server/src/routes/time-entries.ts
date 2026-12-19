import type { FastifyInstance } from 'fastify';
import {
  CreateTimeEntryInputSchema,
  TimeEntryListResponseSchema,
  TimeEntryResponseSchema,
} from '@workplatform/shared';
import { createTimeEntry, listTimeEntries } from '../domain/time-entry-service.js';

export function registerTimeEntryRoutes(app: FastifyInstance) {
  app.get('/api/v1/time-entries', async (req) => {
    const q = req.query as { limit?: string };
    const requested = Number(q.limit);
    const limit = Number.isFinite(requested) ? Math.min(Math.max(Math.floor(requested), 1), 500) : 120;
    return TimeEntryListResponseSchema.parse({ data: listTimeEntries(limit) });
  });

  app.post('/api/v1/time-entries', async (req) => {
    const body = CreateTimeEntryInputSchema.parse(req.body ?? {});
    return TimeEntryResponseSchema.parse({ data: createTimeEntry(body) });
  });
}
