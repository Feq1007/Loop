import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';

export const STATIC_MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.hdr': 'application/octet-stream',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.bcmap': 'application/octet-stream',
  '.ftl': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8'
};

export function isInsideDir(baseDir, targetPath) {
  const rel = path.relative(path.resolve(baseDir), path.resolve(targetPath));
  return !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * Serve a static file with ETag / 304 support.
 * - immutable: vendor libraries (1 year immutable cache)
 * - default: `no-cache` + ETag so browser reuses cache on unchanged files (<1ms 304)
 *   while picking up edits immediately on refresh.
 */
export async function serveStaticFile(req, res, filePath, opts = {}) {
  const {
    baseDir = null,
    immutable = false,
    noStore = false,
    contentType = null
  } = opts;

  const resolved = path.resolve(filePath);
  if (baseDir && !isInsideDir(baseDir, resolved)) {
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Forbidden' }));
    return true;
  }

  let stat;
  try {
    stat = await fs.stat(resolved);
    if (!stat.isFile()) return false;
  } catch {
    return false;
  }

  const ext = path.extname(resolved).toLowerCase();
  const mime = contentType || STATIC_MIME_MAP[ext] || 'application/octet-stream';
  const etag = `W/"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
  const cacheControl = noStore
    ? 'no-store'
    : immutable
      ? 'public, max-age=31536000, immutable'
      : 'no-cache';

  const inm = req.headers['if-none-match'];
  if (!noStore && inm && inm === etag) {
    res.writeHead(304, {
      ETag: etag,
      'Cache-Control': cacheControl
    });
    res.end();
    return true;
  }

  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': stat.size,
    ETag: etag,
    'Cache-Control': cacheControl
  });
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  const stream = createReadStream(resolved);
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
  stream.pipe(res);
  return true;
}
