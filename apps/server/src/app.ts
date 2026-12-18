import Fastify, { type FastifyInstance } from 'fastify';
import { config, corsHeadersForOrigin, isOriginAllowed } from './config.js';
import { initDatabase } from './db/index.js';
import { registerRoutes } from './routes/api.js';
import { registerLoopRoutes } from './routes/loop-api.js';
import { discoverPlugins } from './plugins/plugin-host.js';
import {
  hasValidBearerAuth,
  hasValidInternalSecret,
  isInternalApiPath,
  isMcpPath,
  isPublicRequestPath,
  isToolGatewayPath,
  resolveMcpAuth,
} from './http-auth.js';

export interface BuildAppOptions {
  logger?: boolean;
}

/**
 * 构造一个可测试、可嵌入的 Fastify 实例（不启动监听与后台 Outbox/Sentinel/Reconciler）。
 * index.ts 负责进程级启动；Vitest 用 app.inject() 在临时库上测试。
 */
export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  initDatabase();
  discoverPlugins();

  const app = Fastify({
    logger: options.logger ?? { level: 'info' },
    bodyLimit: 20 * 1024 * 1024,
  });

  app.addHook('onRequest', async (req, reply) => {
    const origin = req.headers.origin;
    if (origin && !isOriginAllowed(origin)) {
      return reply.code(403).send({ error: 'ORIGIN_NOT_ALLOWED' });
    }
    if (origin) reply.headers(corsHeadersForOrigin(origin));
    if (req.method === 'OPTIONS') return reply.code(204).send();

    const pathname = req.url.split('?')[0];
    const headers = req.headers;

    // 内部回调：即使来自 127.0.0.1 也必须带内部密钥。
    if (isInternalApiPath(pathname)) {
      if (!hasValidInternalSecret(headers)) {
        return reply.code(401).send({ error: 'INVALID_INTERNAL_SECRET' });
      }
      return;
    }

    // MCP：只接受内部密钥或合法 CapabilityToken（不再因环回地址免密）。
    if (isMcpPath(pathname)) {
      if (!resolveMcpAuth(headers)) {
        return reply.code(401).send({ error: 'UNAUTHORIZED' });
      }
      return;
    }

    // Tool Gateway 自行校验 CapabilityToken；不要让 Bearer 鉴权抢先阻断 Harness 调用。
    if (isToolGatewayPath(pathname)) return;

    if (!config.authToken) return;
    if (isPublicRequestPath(pathname)) return;
    if (hasValidBearerAuth(headers)) return;
    return reply.code(401).send({ error: 'UNAUTHORIZED' });
  });

  await registerRoutes(app);
  registerLoopRoutes(app);
  return app;
}
