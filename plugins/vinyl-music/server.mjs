import fs from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import path from 'node:path';

const AUDIO_EXTS = new Set(['.mp3', '.wav', '.flac', '.aac', '.m4a', '.ogg', '.opus']);
const AUDIO_MIME = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/opus'
};

export async function register(ctx) {
  const MUSIC_DIR = path.join(ctx.rootDir, '00_个人看板', 'music');
  const META_PATH = path.join(MUSIC_DIR, 'vinyl-library.json');

  async function ensureMusicDir() {
    await fs.mkdir(MUSIC_DIR, { recursive: true });
  }

  async function readLibraryMeta() {
    await ensureMusicDir();
    try {
      const raw = JSON.parse(await fs.readFile(META_PATH, 'utf-8'));
      return {
        version: 1,
        tracksMeta: raw.tracksMeta && typeof raw.tracksMeta === 'object' ? raw.tracksMeta : {},
        links: Array.isArray(raw.links) ? raw.links : [],
        updatedAt: raw.updatedAt || ctx.nowIso()
      };
    } catch {
      return { version: 1, tracksMeta: {}, links: [], updatedAt: ctx.nowIso() };
    }
  }

  async function writeLibraryMeta(meta) {
    await ensureMusicDir();
    const next = {
      version: 1,
      tracksMeta: meta.tracksMeta || {},
      links: Array.isArray(meta.links) ? meta.links : [],
      updatedAt: ctx.nowIso()
    };
    await fs.writeFile(META_PATH, JSON.stringify(next, null, 2), 'utf-8');
    return next;
  }

  async function scanMusicLibrary() {
    const meta = await readLibraryMeta();
    const entries = await fs.readdir(MUSIC_DIR, { withFileTypes: true });
    const tracks = [];
    const albumSet = new Set();

    async function pushAudio(fullPath, fileName, albumName) {
      const ext = path.extname(fileName).toLowerCase();
      if (!AUDIO_EXTS.has(ext)) return;
      const stat = await fs.stat(fullPath);
      const relPath = albumName ? `${albumName}/${fileName}` : fileName;
      const tm = meta.tracksMeta[relPath] || {};
      tracks.push({
        relPath,
        name: fileName,
        album: albumName || '',
        ext,
        size: stat.size,
        mtime: stat.mtime.toISOString(),
        title: tm.title || fileName.replace(/\.[^.]+$/, ''),
        artist: tm.artist || '',
        caption: tm.caption || '',
        vinylColor: tm.vinylColor || ''
      });
    }

    for (const e of entries) {
      if (e.name.startsWith('.') || e.name === 'vinyl-library.json') continue;
      const fullPath = path.join(MUSIC_DIR, e.name);
      if (e.isDirectory()) {
        albumSet.add(e.name);
        const subEntries = await fs.readdir(fullPath, { withFileTypes: true });
        for (const sub of subEntries) {
          if (!sub.isFile() || sub.name.startsWith('.')) continue;
          await pushAudio(path.join(fullPath, sub.name), sub.name, e.name);
        }
      } else if (e.isFile()) {
        await pushAudio(fullPath, e.name, '');
      }
    }

    tracks.sort((a, b) => b.mtime.localeCompare(a.mtime));
    return {
      tracks,
      albums: Array.from(albumSet).sort((a, b) => a.localeCompare(b, 'zh-CN')),
      links: meta.links,
      dir: MUSIC_DIR
    };
  }

  // Ensure directory exists on startup (non-blocking)
  ensureMusicDir().catch(() => {});

  return async function handleRequest(req, res, url, subPath) {
    // GET /overview
    if (req.method === 'GET' && subPath === '/overview') {
      const data = await scanMusicLibrary();
      ctx.sendJson(res, 200, data);
      return true;
    }

    // GET /stream?path=<relPath> (HTTP Range 206 streaming)
    if (req.method === 'GET' && subPath === '/stream') {
      const rel = String(url.searchParams.get('path') || '').trim();
      const target = path.join(MUSIC_DIR, rel);
      if (!rel || !ctx.isInsideDir(MUSIC_DIR, target) || !(await ctx.exists(target))) {
        ctx.sendJson(res, 404, { error: '音频文件不存在' });
        return true;
      }
      const stat = await fs.stat(target);
      const ext = path.extname(target).toLowerCase();
      const contentType = AUDIO_MIME[ext] || 'application/octet-stream';
      const rangeHeader = req.headers.range;

      if (rangeHeader) {
        const m = rangeHeader.match(/bytes=(\d+)-(\d*)/);
        if (m) {
          const start = Number(m[1]);
          const end = m[2] ? Math.min(Number(m[2]), stat.size - 1) : stat.size - 1;
          if (start >= stat.size || start > end) {
            res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
            res.end();
            return true;
          }
          res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${stat.size}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': end - start + 1,
            'Content-Type': contentType
          });
          createReadStream(target, { start, end }).pipe(res);
          return true;
        }
      }

      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': stat.size,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-cache'
      });
      createReadStream(target).pipe(res);
      return true;
    }

    // POST /upload?filename=...&album=...
    if (req.method === 'POST' && subPath === '/upload') {
      await ensureMusicDir();
      const rawName = url.searchParams.get('filename') || `track_${Date.now()}.mp3`;
      const rawAlbum = url.searchParams.get('album') || '';
      const album = rawAlbum && rawAlbum !== 'ALL' && rawAlbum !== '__UNCAT__'
        ? ctx.sanitizeFolderPart(rawAlbum)
        : '';
      let filename = ctx.sanitizeFileName(rawName);
      const ext = path.extname(filename).toLowerCase();
      if (!AUDIO_EXTS.has(ext)) {
        ctx.sendJson(res, 400, { error: `不支持的音频格式：${ext || '无扩展名'}` });
        return true;
      }
      const targetDir = album ? path.join(MUSIC_DIR, album) : MUSIC_DIR;
      await fs.mkdir(targetDir, { recursive: true });
      let targetPath = path.join(targetDir, filename);
      if (await ctx.exists(targetPath)) {
        const base = filename.slice(0, -ext.length);
        filename = `${base}_${Date.now().toString().slice(-5)}${ext}`;
        targetPath = path.join(targetDir, filename);
      }
      if (!ctx.isInsideDir(MUSIC_DIR, targetPath)) {
        ctx.sendJson(res, 400, { error: '非法文件路径' });
        return true;
      }
      await new Promise((resolve, reject) => {
        const ws = createWriteStream(targetPath);
        req.pipe(ws);
        ws.on('finish', resolve);
        ws.on('error', reject);
        req.on('error', reject);
      });
      const relPath = album ? `${album}/${filename}` : filename;
      const overview = await scanMusicLibrary();
      ctx.sendJson(res, 201, { ok: true, relPath, ...overview });
      return true;
    }

    // POST /albums
    if (req.method === 'POST' && subPath === '/albums') {
      await ensureMusicDir();
      const body = await ctx.readJsonBody(req);
      const name = ctx.sanitizeFolderPart(body.name || '');
      if (!name) {
        ctx.sendJson(res, 400, { error: '歌单名称不能为空' });
        return true;
      }
      const albumDir = path.join(MUSIC_DIR, name);
      if (!ctx.isInsideDir(MUSIC_DIR, albumDir)) {
        ctx.sendJson(res, 400, { error: '非法歌单名称' });
        return true;
      }
      await fs.mkdir(albumDir, { recursive: true });
      const overview = await scanMusicLibrary();
      ctx.sendJson(res, 201, { ok: true, name, ...overview });
      return true;
    }

    // PATCH /track-meta
    if (req.method === 'PATCH' && subPath === '/track-meta') {
      const body = await ctx.readJsonBody(req);
      const relPath = String(body.relPath || '').trim();
      const target = path.join(MUSIC_DIR, relPath);
      if (!relPath || !ctx.isInsideDir(MUSIC_DIR, target) || !(await ctx.exists(target))) {
        ctx.sendJson(res, 404, { error: '音频文件不存在' });
        return true;
      }
      const meta = await readLibraryMeta();
      meta.tracksMeta[relPath] = {
        title: String(body.title || '').trim(),
        artist: String(body.artist || '').trim(),
        caption: String(body.caption || '').trim(),
        vinylColor: String(body.vinylColor || '').trim()
      };
      await writeLibraryMeta(meta);
      const overview = await scanMusicLibrary();
      ctx.sendJson(res, 200, { ok: true, ...overview });
      return true;
    }

    // DELETE /track?path=<relPath>
    if (req.method === 'DELETE' && subPath === '/track') {
      const relPath = String(url.searchParams.get('path') || '').trim();
      const target = path.join(MUSIC_DIR, relPath);
      if (!relPath || !ctx.isInsideDir(MUSIC_DIR, target) || !(await ctx.exists(target))) {
        ctx.sendJson(res, 404, { error: '音频文件不存在' });
        return true;
      }
      await fs.rm(target, { force: true });
      const meta = await readLibraryMeta();
      if (meta.tracksMeta[relPath]) {
        delete meta.tracksMeta[relPath];
        await writeLibraryMeta(meta);
      }
      const overview = await scanMusicLibrary();
      ctx.sendJson(res, 200, { ok: true, ...overview });
      return true;
    }

    // POST /links
    if (req.method === 'POST' && subPath === '/links') {
      const body = await ctx.readJsonBody(req);
      const title = String(body.title || '').trim();
      let linkUrl = String(body.url || '').trim();
      if (!title) {
        ctx.sendJson(res, 400, { error: '请填写歌名或歌单名称' });
        return true;
      }
      if (linkUrl && !/^https?:\/\//i.test(linkUrl)) {
        linkUrl = 'https://' + linkUrl;
      }
      const meta = await readLibraryMeta();
      const item = {
        id: 'ml_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        title,
        artist: String(body.artist || '').trim(),
        url: linkUrl,
        note: String(body.note || '').trim(),
        createdAt: ctx.nowIso()
      };
      meta.links.unshift(item);
      await writeLibraryMeta(meta);
      const overview = await scanMusicLibrary();
      ctx.sendJson(res, 201, { ok: true, item, ...overview });
      return true;
    }

    // DELETE /links/<id>
    if (req.method === 'DELETE' && subPath.startsWith('/links/')) {
      const id = subPath.slice('/links/'.length);
      const meta = await readLibraryMeta();
      meta.links = meta.links.filter((l) => l.id !== id);
      await writeLibraryMeta(meta);
      const overview = await scanMusicLibrary();
      ctx.sendJson(res, 200, { ok: true, ...overview });
      return true;
    }

    // POST /open-dir
    if (req.method === 'POST' && subPath === '/open-dir') {
      await ensureMusicDir();
      ctx.openInExplorer(MUSIC_DIR);
      ctx.sendJson(res, 200, { ok: true, path: MUSIC_DIR });
      return true;
    }

    return false;
  };
}
