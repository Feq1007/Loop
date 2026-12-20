import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { config, isInsideDir } from '../config.js';

export const MIME_MAP: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

export function getWebDistIndex(): string | null {
  const idx = path.join(config.webDistDir, 'index.html');
  return fs.existsSync(idx) ? idx : null;
}

export function registerWebHostingRoutes(app: FastifyInstance) {
  const serveIndexHtml = () => {
    const distIdx = getWebDistIndex();
    return distIdx ? fs.readFileSync(distIdx, 'utf-8') : null;
  };

  app.get('/', async (_req, reply) => {
    const html = serveIndexHtml();
    if (!html) return reply.code(503).send({ error: 'WEB_UI_NOT_BUILT' });
    return reply
      .header('Cache-Control', 'no-store')
      .type('text/html; charset=utf-8')
      .send(html);
  });

  app.get('/assets/*', async (req, reply) => {
    const rel = (req.params as { '*': string })['*'];
    const target = path.resolve(config.webDistDir, 'assets', rel);
    if (!isInsideDir(config.webDistDir, target) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
      return reply.code(404).send({ error: 'ASSET_NOT_FOUND' });
    }
    const ext = path.extname(target).toLowerCase();
    return reply
      .header('Cache-Control', 'public, max-age=31536000, immutable')
      .type(MIME_MAP[ext] || 'application/octet-stream')
      .send(fs.createReadStream(target));
  });
}

/**
 * 必须严格作为最后一个路由注册函数调用，避免吞掉任何 /api/* 或 /mcp 路由。
 */
export function registerSpaFallbackRoute(app: FastifyInstance) {
  app.setNotFoundHandler((req, reply) => {
    const urlPath = req.url.split('?')[0];
    if (urlPath.startsWith('/api/') || urlPath.startsWith('/mcp')) {
      return reply.code(404).send({ error: 'ROUTE_NOT_FOUND', path: urlPath });
    }
    const distIdx = getWebDistIndex();
    if (distIdx && req.method === 'GET') {
      const maybeStatic = path.resolve(config.webDistDir, urlPath.replace(/^\/+/, ''));
      if (isInsideDir(config.webDistDir, maybeStatic) && fs.existsSync(maybeStatic) && fs.statSync(maybeStatic).isFile()) {
        const ext = path.extname(maybeStatic).toLowerCase();
        return reply.type(MIME_MAP[ext] || 'application/octet-stream').send(fs.createReadStream(maybeStatic));
      }
      return reply
        .header('Cache-Control', 'no-store')
        .type('text/html; charset=utf-8')
        .send(fs.readFileSync(distIdx, 'utf-8'));
    }
    return reply.code(404).send({ error: 'NOT_FOUND', path: urlPath });
  });
}
