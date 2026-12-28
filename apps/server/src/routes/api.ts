import type { FastifyInstance } from 'fastify';
import { registerGoalsScheduleRoutes } from './goals-schedule.js';
import { registerMcpRoutes } from './mcp.js';
import { registerPluginExtensionRoutes } from './plugins-extensions.js';
import { registerReviewMemoryRoutes } from './review-memory.js';
import { registerRuntimeOrchestratorRoutes } from './runtime-orchestrator.js';
import { registerSessionParseRoutes } from './sessions-parse.js';
import { registerSystemRoutes } from './system.js';
import { registerTaskRoutes } from './tasks.js';
import { registerWorkspaceLauncherRoutes } from './workspace-launcher.js';
import { registerResourceHubRoutes } from './resource-hub.js';
import { registerSpaFallbackRoute, registerWebHostingRoutes } from './web-hosting.js';

/**
 * 路由总装配入口（Phase 1/收口切片 B 按领域拆分）。
 * registerSpaFallbackRoute 必须严格保持最后一个注册，避免拦截任何 /api/* 或 /mcp 路由。
 */
export async function registerRoutes(app: FastifyInstance) {
  registerWebHostingRoutes(app);
  registerSystemRoutes(app);
  registerGoalsScheduleRoutes(app);
  registerReviewMemoryRoutes(app);
  registerPluginExtensionRoutes(app);
  registerSessionParseRoutes(app);
  registerTaskRoutes(app);
  registerWorkspaceLauncherRoutes(app);
  registerResourceHubRoutes(app);
  registerRuntimeOrchestratorRoutes(app);
  registerMcpRoutes(app);
  registerSpaFallbackRoute(app);
}
