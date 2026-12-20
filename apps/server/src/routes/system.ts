import type { FastifyInstance } from 'fastify';
import {
  CoreHealthResponseSchema,
  MigrationScanInputSchema,
  MigrationScanResponseSchema,
  WorkerEventInputSchema,
  WorkerEventResponseSchema,
} from '@workplatform/shared';
import { CATEGORY_MAP, config, workerRequestHeaders } from '../config.js';
import { broadcastSse, sseBus } from '../domain/events.js';
import { listPlugins } from '../plugins/plugin-host.js';
import { runLegacyMigration } from '../scripts/migrate-legacy.js';
import { getWebDistIndex } from './web-hosting.js';

export function registerSystemRoutes(app: FastifyInstance) {
  app.get('/api/v1/health', async () => {
    let workerOk = false;
    try {
      const r = await fetch(`${config.workerUrl}/health`, {
        headers: workerRequestHeaders(),
        signal: AbortSignal.timeout(1200),
      });
      workerOk = r.ok;
    } catch {
      workerOk = false;
    }
    const webSpaBuilt = Boolean(getWebDistIndex());
    return CoreHealthResponseSchema.parse({
      ok: true,
      service: 'workplatform-v3-core',
      version: '3.6.0-runtime',
      webUiMode: webSpaBuilt ? 'react-spa' : 'not-built',
      authRequired: Boolean(config.authToken),
      vaultRoot: config.vaultRoot,
      vaultProjectionMode: config.vaultProjectionMode,
      dbPath: config.dbPath,
      workerOnline: workerOk,
      categories: CATEGORY_MAP,
      pluginsCount: listPlugins().length,
    });
  });

  app.get('/api/v1/events/stream', async (req, reply) => {
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    reply.raw.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

    const onEvent = (evt: { id: string; type: string; timestamp: string; data: unknown }) => {
      reply.raw.write(`id: ${evt.id}\nevent: ${evt.type}\ndata: ${JSON.stringify(evt)}\n\n`);
    };
    const heartbeat = setInterval(() => reply.raw.write(': ping\n\n'), 15000);

    sseBus.on('event', onEvent);
    req.raw.on('close', () => {
      clearInterval(heartbeat);
      sseBus.off('event', onEvent);
    });
  });

  // --- 存量目录无损扫描与导入接口 ---
  app.post('/api/v1/migration/scan', async (req, reply) => {
    const body = MigrationScanInputSchema.parse(req.body ?? {});
    if (typeof body.vaultRoot === 'string' && body.vaultRoot.trim()) {
      return reply.code(403).send({
        error: 'MIGRATION_SCAN_VAULT_ROOT_FORBIDDEN',
        message: 'REST migration/scan 不接收自定义 vaultRoot；如需迁移请使用受控 CLI（npm run migrate:legacy）。',
      });
    }
    const report = runLegacyMigration({
      dryRun: body.dryRun ?? true,
      only: body.only,
    });
    return MigrationScanResponseSchema.parse({ data: report });
  });

  app.post('/api/v1/internal/worker-event', async (req) =>
    WorkerEventResponseSchema.parse(
      (() => {
        const body = WorkerEventInputSchema.parse(req.body ?? {});
        broadcastSse(body.type || 'worker.progress', body.data || {});
        return { ok: true };
      })()
    )
  );
}
