import Fastify from 'fastify';
import { config } from './config.js';
import { initDatabase } from './db/index.js';
import { registerRoutes } from './routes/api.js';
import { registerLoopRoutes } from './routes/loop-api.js';
import { startOutboxWorker, stopOutboxWorker } from './outbox/worker.js';
import { startSentinelScheduler, stopSentinelScheduler } from './domain/sentinel-service.js';
import { startReconcilerWorker, stopReconcilerWorker } from './ai-control/orchestrator/reconciler-worker.js';
import { discoverPlugins } from './plugins/plugin-host.js';
import { initDefaultWorkspaceOnBoot, activateWorkspaceByUid } from './domain/workspace-auth-service.js';

initDatabase();
initDefaultWorkspaceOnBoot();
const loadedPlugins = discoverPlugins();

const app = Fastify({
  logger: { level: 'info' },
  bodyLimit: 20 * 1024 * 1024,
});

function isOriginAllowed(origin?: string): boolean {
  if (!origin) return true;
  if (config.allowedOrigins.includes(origin)) return true;
  try {
    const u = new URL(origin);
    if (u.hostname.endsWith('.ts.net')) return true;
  } catch {
    return false;
  }
  return false;
}

app.addHook('onRequest', async (req, reply) => {
  const origin = req.headers.origin;
  if (origin && !isOriginAllowed(origin)) {
    return reply.code(403).send({ error: 'ORIGIN_NOT_ALLOWED' });
  }
  if (origin) {
    reply.header('Access-Control-Allow-Origin', origin);
    reply.header('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    reply.header('Access-Control-Allow-Headers', 'Content-Type,Authorization,Idempotency-Key,X-Workspace-Uid');
  }
  if (req.method === 'OPTIONS') {
    return reply.code(204).send();
  }

  const wsUid = req.headers['x-workspace-uid'];
  if (typeof wsUid === 'string' && wsUid.trim()) {
    activateWorkspaceByUid(wsUid.trim());
  }

  if (!config.authToken) return;
  const pathname = req.url.split('?')[0];
  if (
    pathname === '/' ||
    pathname === '/api/v1/health' ||
    pathname.startsWith('/assets/') ||
    pathname === '/favicon.ico' ||
    pathname === '/favicon.svg' ||
    (!pathname.startsWith('/api/') && !pathname.startsWith('/mcp'))
  ) {
    return;
  }

  const remoteIp = req.ip;
  const isLoopback = remoteIp === '127.0.0.1' || remoteIp === '::1' || remoteIp === '::ffff:127.0.0.1';
  const auth = req.headers.authorization;
  const queryToken = (req.query as Record<string, string | undefined>)?.token;

  if (auth === `Bearer ${config.authToken}` || queryToken === config.authToken) {
    return;
  }
  if (isLoopback && !req.headers['x-enforce-auth']) {
    return;
  }

  return reply.code(401).send({ error: 'UNAUTHORIZED' });
});

await registerRoutes(app);
registerLoopRoutes(app);
startOutboxWorker();
startSentinelScheduler();
startReconcilerWorker();

const shutdown = async () => {
  stopReconcilerWorker();
  stopSentinelScheduler();
  stopOutboxWorker();
  await app.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

await app.listen({ host: config.host, port: config.port });
console.log(`\n[WorkPlatform v3 Core] Ready at http://${config.host}:${config.port}`);
console.log(`[WorkPlatform v3 Core] Version: 3.6.0-runtime (Unified Agentic Runtime + Skills/Tools/Teams/Interrupts)`);
console.log(`[WorkPlatform v3 Core] Vault Root: ${config.vaultRoot} (projection=${config.vaultProjectionMode})`);
console.log(`[WorkPlatform v3 Core] Plugins Loaded: ${loadedPlugins.map((p) => p.id).join(', ') || 'none'}`);
console.log(`[WorkPlatform v3 Core] MCP Server: http://${config.host}:${config.port}/mcp\n`);
