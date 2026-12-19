import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import { eq } from 'drizzle-orm';
import { ERROR_CODES, WorkPlatformError } from '@workplatform/shared';
import { config, corsHeadersForOrigin, isOriginAllowed, nowIso } from './config.js';
import { db, initDatabase } from './db/index.js';
import { idempotencyCache } from './db/schema.js';
import { registerRoutes } from './routes/api.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerTimeEntryRoutes } from './routes/time-entries.js';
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

  app.setErrorHandler((error, req, reply) => {
    const err = error as Error & { statusCode?: number };
    if (err instanceof ZodError) {
      return reply.code(400).send({
        error: ERROR_CODES.VALIDATION_ERROR,
        details: err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    const statusCode =
      err instanceof WorkPlatformError
        ? err.httpStatus
        : typeof err.statusCode === 'number'
          ? err.statusCode
          : 500;
    if (statusCode >= 500) {
      req.log.error({ err }, 'unhandled request error');
    }
    return reply.code(statusCode).send({
      error: err instanceof WorkPlatformError ? err.code : err.message || 'INTERNAL_ERROR',
    });
  });

  const writeMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
  const idempotencyScopes = new WeakMap<FastifyRequest, string>();

  app.addHook('preHandler', async (req, reply) => {
    if (!writeMethods.has(req.method)) return;
    const pathname = req.url.split('?')[0];
    if (!pathname.startsWith('/api/v1/')) return;
    const header = req.headers['idempotency-key'];
    const rawKey = Array.isArray(header) ? header[0] : header;
    const key = typeof rawKey === 'string' ? rawKey.trim() : '';
    if (!key) return;

    const scopeKey = `http:${req.method}:${pathname}:${key}`;
    idempotencyScopes.set(req, scopeKey);
    const cached = db
      .select()
      .from(idempotencyCache)
      .where(eq(idempotencyCache.scopeKey, scopeKey))
      .get();
    if (!cached) return;
    const stored = cached.responseJson as { statusCode?: unknown; body?: unknown } | null;
    if (stored && typeof stored.statusCode === 'number') {
      return reply.code(stored.statusCode).send(stored.body);
    }
  });

  app.addHook('onSend', async (req, reply, payload) => {
    const scopeKey = idempotencyScopes.get(req);
    if (!scopeKey) return payload;
    if (reply.statusCode < 200 || reply.statusCode >= 300) return payload;
    if (typeof payload !== 'string' || !payload.trim()) return payload;
    try {
      const body = JSON.parse(payload);
      db.insert(idempotencyCache)
        .values({
          scopeKey,
          responseJson: { statusCode: reply.statusCode, body },
          createdAt: nowIso(),
        })
        .onConflictDoNothing()
        .run();
    } catch {
      // 非 JSON 响应不缓存；保留原响应。
    }
    return payload;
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
  registerAuthRoutes(app);
  registerTimeEntryRoutes(app);
  return app;
}
