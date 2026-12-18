import { config } from './config.js';
import { buildApp } from './app.js';
import { listPlugins } from './plugins/plugin-host.js';
import { startOutboxWorker, stopOutboxWorker } from './outbox/worker.js';
import { startSentinelScheduler, stopSentinelScheduler } from './domain/sentinel-service.js';
import { startReconcilerWorker, stopReconcilerWorker } from './ai-control/orchestrator/reconciler-worker.js';

const app = await buildApp();
const loadedPlugins = listPlugins();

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
