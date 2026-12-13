import fs from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

export const MAITIAN_PLATFORMS = [
  { id: 'bilibili', name: 'B站', icon: '📺', color: '#00a1d6' },
  { id: 'douyin', name: '抖音', icon: '🎵', color: '#111827' },
  { id: 'xiaohongshu', name: '小红书', icon: '📕', color: '#ff2442' },
  { id: 'channels', name: '视频号', icon: '💬', color: '#07c160' },
  { id: 'youtube', name: 'YouTube', icon: '▶️', color: '#dc2626' },
  { id: 'x', name: 'X', icon: '𝕏', color: '#0f172a' },
  { id: 'instagram', name: 'Instagram', icon: '📷', color: '#d946ef' }
];

export const PIPELINE_STAGES = [
  { id: 'brief', step: 1, label: '立项定调', ready: true },
  { id: 'references', step: 2, label: '对标拉取', ready: true },
  { id: 'breakdown', step: 3, label: '拆解拉片', ready: true },
  { id: 'script', step: 4, label: '文案分镜', ready: false },
  { id: 'voice', step: 5, label: '配音字幕', ready: false },
  { id: 'edit', step: 6, label: '剪辑导出', ready: false },
  { id: 'publish', step: 7, label: '发布复盘', ready: false }
];

const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm', '.mkv', '.m4v', '.avi', '.flv']);

function detectPlatformFromUrl(urlStr, fallback = 'other') {
  const s = String(urlStr || '').toLowerCase();
  if (s.includes('bilibili.com') || s.includes('b23.tv')) return 'bilibili';
  if (s.includes('douyin.com') || s.includes('iesdouyin.com') || s.includes('tiktok.com')) return 'douyin';
  if (s.includes('xiaohongshu.com') || s.includes('xhslink.com')) return 'xiaohongshu';
  if (s.includes('channels.weixin.qq.com') || s.includes('weixin.qq.com') || s.includes('finder.video.qq.com')) return 'channels';
  if (s.includes('youtube.com') || s.includes('youtu.be')) return 'youtube';
  if (s.includes('x.com') || s.includes('twitter.com') || s.includes('t.co/')) return 'x';
  if (s.includes('instagram.com') || s.includes('instagr.am')) return 'instagram';
  return fallback;
}

/**
 * Extracts clean URLs from pasted text (handles Douyin/XHS share copy with surrounding Chinese text).
 */
function extractUrls(rawInput) {
  const list = Array.isArray(rawInput) ? rawInput : String(rawInput || '').split(/\r?\n/);
  const urls = [];
  const seen = new Set();
  for (const line of list) {
    const matches = String(line || '').match(/https?:\/\/[^\s"'<>，。；！？、】）]+/gi);
    if (!matches) continue;
    for (let u of matches) {
      u = u.replace(/[.,;!?)\]]+$/, '');
      if (u && !seen.has(u)) {
        seen.add(u);
        urls.push(u);
      }
    }
  }
  return urls;
}

function defaultStudioState(task = {}) {
  return {
    version: 1,
    stage: 'references',
    brief: {
      angle: task.goal || '',
      audience: '',
      targetDurationSec: 60,
      targetPlatforms: ['bilibili', 'douyin', 'xiaohongshu'],
      hookIdeas: '',
      prediction: ''
    },
    references: [],
    breakdown: { status: 'pending', items: [] },
    production: { script: '', shots: [] },
    publish: { records: [] },
    updatedAt: new Date().toISOString()
  };
}

function runQuickCmd(cmd, args, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const useShell = process.platform === 'win32' && (!path.isAbsolute(cmd) || /\.(bat|cmd)$/i.test(cmd));
    const child = spawn(cmd, args, { windowsHide: true, shell: useShell });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch {}
      resolve({ ok: false, code: -1, stdout, stderr: 'timeout' });
    }, timeoutMs);
    child.stdout?.on('data', (d) => { stdout += d.toString('utf-8'); });
    child.stderr?.on('data', (d) => { stderr += d.toString('utf-8'); });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ ok: false, code: -1, stdout, stderr: err.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, code, stdout: stdout.trim(), stderr: stderr.trim() });
    });
  });
}

async function resolveYtDlpCommand() {
  const homeBin = path.join(os.homedir(), '.local', 'bin', process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
  try {
    await fs.access(homeBin);
    const ver = await runQuickCmd(homeBin, ['--version'], 6000);
    if (ver.ok) return { ready: true, cmd: homeBin, prefixArgs: [], version: ver.stdout };
  } catch {
    // ignore
  }
  const direct = await runQuickCmd('yt-dlp', ['--version'], 6000);
  if (direct.ok) return { ready: true, cmd: 'yt-dlp', prefixArgs: [], version: direct.stdout };
  const pyMod = await runQuickCmd('python', ['-m', 'yt_dlp', '--version'], 6000);
  if (pyMod.ok) return { ready: true, cmd: 'python', prefixArgs: ['-m', 'yt_dlp'], version: pyMod.stdout };
  return { ready: false, cmd: '', prefixArgs: [], version: '' };
}

async function resolveMediaBin(rootDir, binName) {
  const exe = process.platform === 'win32' ? `${binName}.exe` : binName;
  const localBin = path.join(rootDir, '10_工具目录', 'ffmpeg', 'bin', exe);
  try {
    await fs.access(localBin);
    const ver = await runQuickCmd(localBin, ['-version'], 5000);
    if (ver.ok) return { ready: true, cmd: localBin, dir: path.dirname(localBin), version: (ver.stdout.split('\n')[0] || '').slice(0, 56) };
  } catch {
    // fallback to PATH
  }
  const sys = await runQuickCmd(binName, ['-version'], 5000);
  return {
    ready: sys.ok,
    cmd: binName,
    dir: '',
    version: (sys.stdout.split('\n')[0] || '').slice(0, 56)
  };
}

async function probeVideoMeta(ffprobeCmd, filePath) {
  const res = await runQuickCmd(
    ffprobeCmd || 'ffprobe',
    ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
    12000
  );
  if (!res.ok || !res.stdout) return { duration: 0, width: 0, height: 0 };
  try {
    const info = JSON.parse(res.stdout);
    const vStream = (info.streams || []).find((s) => s.codec_type === 'video');
    return {
      duration: Math.round(Number(info.format?.duration || vStream?.duration || 0)),
      width: Number(vStream?.width || 0),
      height: Number(vStream?.height || 0)
    };
  } catch {
    return { duration: 0, width: 0, height: 0 };
  }
}

async function makeVideoThumb(ffmpegCmd, videoPath, thumbPath) {
  const bin = ffmpegCmd || 'ffmpeg';
  await fs.mkdir(path.dirname(thumbPath), { recursive: true });
  const r1 = await runQuickCmd(
    bin,
    ['-y', '-ss', '00:00:01', '-i', videoPath, '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '5', thumbPath],
    20000
  );
  if (r1.ok) return true;
  const r2 = await runQuickCmd(
    bin,
    ['-y', '-i', videoPath, '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '5', thumbPath],
    20000
  );
  return r2.ok;
}

export async function register(ctx) {
  const VIDEO_CAT_DIR = '03_视频制作';
  let envCache = { data: null, ts: 0, inflight: null };

  async function runEnvScan() {
    const [ytDlp, ffmpeg, ffprobe, dyCli] = await Promise.all([
      resolveYtDlpCommand(),
      resolveMediaBin(ctx.rootDir, 'ffmpeg'),
      resolveMediaBin(ctx.rootDir, 'ffprobe'),
      runQuickCmd('douyin-open-cli', ['--version'], 5000)
    ]);
    const toolDirs = ['tiktok-downloader', 'downkyi', 'sensevoice-asr', 'cosyvoice-v2', 'opencut', 'hyperframes'];
    const localTools = {};
    await Promise.all(
      toolDirs.map(async (id) => {
        localTools[id] = await ctx.exists(path.join(ctx.rootDir, '10_工具目录', id));
      })
    );
    const data = {
      ytDlp,
      ffmpeg,
      ffprobe,
      douyinOpenCli: { ready: dyCli.ok },
      localTools,
      checking: false
    };
    envCache.data = data;
    envCache.ts = Date.now();
    return data;
  }

  async function detectToolEnv(force = false, allowPending = false) {
    const TTL_MS = 10 * 60 * 1000; // 10 min cache; tool binaries rarely change mid-session
    if (!force && envCache.data && Date.now() - envCache.ts < TTL_MS) {
      return envCache.data;
    }
    if (!force && envCache.data) {
      // SWR: return cached immediately and refresh asynchronously
      if (!envCache.inflight) {
        envCache.inflight = runEnvScan().finally(() => { envCache.inflight = null; });
      }
      return envCache.data;
    }
    if (!envCache.inflight) {
      envCache.inflight = runEnvScan().finally(() => { envCache.inflight = null; });
    }
    if (allowPending && !force) {
      return {
        ytDlp: { ready: true, version: '检测中...' },
        ffmpeg: { ready: true },
        ffprobe: { ready: true },
        douyinOpenCli: { ready: false },
        localTools: {},
        checking: true
      };
    }
    return envCache.inflight;
  }

  // Pre-warm tool probe in background immediately on plugin register (never blocks first /overview!)
  detectToolEnv(true, false).catch(() => {});

  async function readStudio(absDir, task) {
    const studioPath = path.join(absDir, 'studio.json');
    const base = defaultStudioState(task);
    try {
      const raw = JSON.parse(await fs.readFile(studioPath, 'utf-8'));
      return {
        ...base,
        ...raw,
        brief: { ...base.brief, ...(raw.brief || {}) },
        references: Array.isArray(raw.references) ? raw.references : [],
        breakdown: { ...base.breakdown, ...(raw.breakdown || {}) },
        production: { ...base.production, ...(raw.production || {}) },
        publish: { ...base.publish, ...(raw.publish || {}) }
      };
    } catch {
      return base;
    }
  }

  async function writeStudio(absDir, studio) {
    studio.updatedAt = ctx.nowIso();
    await fs.writeFile(path.join(absDir, 'studio.json'), JSON.stringify(studio, null, 2), 'utf-8');
    return studio;
  }

  async function ensureRefsDirs(absDir) {
    const refsDir = path.join(absDir, '02_素材', 'references');
    const thumbsDir = path.join(refsDir, '.thumbs');
    await fs.mkdir(thumbsDir, { recursive: true });
    return { refsDir, thumbsDir };
  }

  async function streamMediaWithRange(req, res, targetPath) {
    let stat;
    try {
      stat = await fs.stat(targetPath);
      if (!stat.isFile()) return ctx.sendJson(res, 404, { error: 'Not Found' });
    } catch {
      return ctx.sendJson(res, 404, { error: 'Not Found' });
    }

    const ext = path.extname(targetPath).toLowerCase();
    const mimeMap = {
      '.mp4': 'video/mp4',
      '.webm': 'video/webm',
      '.mov': 'video/quicktime',
      '.mkv': 'video/x-matroska',
      '.m4v': 'video/mp4',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp'
    };
    const contentType = mimeMap[ext] || 'application/octet-stream';

    if (ext === '.jpg' || ext === '.jpeg' || ext === '.png' || ext === '.webp') {
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': stat.size,
        'Cache-Control': 'public, max-age=31536000, immutable'
      });
      createReadStream(targetPath).pipe(res);
      return;
    }

    const range = req.headers.range;
    if (range) {
      const m = range.match(/bytes=(\d*)-(\d*)/);
      const start = m && m[1] ? Number(m[1]) : 0;
      const end = m && m[2] ? Math.min(Number(m[2]), stat.size - 1) : stat.size - 1;
      if (start >= stat.size || start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
        res.end();
        return;
      }
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        'Content-Type': contentType
      });
      createReadStream(targetPath, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stat.size,
      'Accept-Ranges': 'bytes'
    });
    createReadStream(targetPath).pipe(res);
  }

  return async function handleRequest(req, res, url, subPath) {
    // 1. GET /overview
    if (req.method === 'GET' && subPath === '/overview') {
      const force = url.searchParams.get('force') === '1';
      const [{ tasks }, env] = await Promise.all([
        ctx.store.getTasks(force),
        detectToolEnv(force, !force)
      ]);

      const videoTasks = tasks.filter((t) => t.category === VIDEO_CAT_DIR);
      const projects = await Promise.all(
        videoTasks.map(async (t) => {
          const absDir = path.join(ctx.rootDir, t._folderPath);
          const studio = await readStudio(absDir, t);
          const firstWithThumb = studio.references.find((r) => r.thumbRelPath);
          return {
            id: t.id,
            title: t.title,
            status: t.status,
            progress: t.progress || 0,
            goal: t.goal || '',
            tags: t.tags || [],
            sourceTaskId: t.sourceTaskId || '',
            updatedAt: studio.updatedAt || t.updatedAt,
            stage: studio.stage,
            targetPlatforms: studio.brief?.targetPlatforms || [],
            referencesCount: studio.references.length,
            selectedBreakdownCount: studio.references.filter((r) => r.selectedForBreakdown).length,
            coverThumbUrl: firstWithThumb
              ? `/api/plugins/video-studio/projects/${encodeURIComponent(t.id)}/media?rel=${encodeURIComponent(firstWithThumb.thumbRelPath)}`
              : ''
          };
        })
      );

      const openIdeas = tasks
        .filter((t) => t.prefix === 'IDEA' && t.status !== 'done' && t.status !== 'archived' && !t.promotedToTaskId)
        .map((t) => ({
          id: t.id,
          title: t.title,
          goal: t.goal || '',
          tags: t.tags || [],
          conclusionsCount: (t.conclusions || []).length,
          updatedAt: t.updatedAt
        }));

      const activeJobs = ctx.jobRunner.list({ pluginId: 'video-studio', limit: 15 });

      ctx.sendJson(res, 200, {
        platforms: MAITIAN_PLATFORMS,
        stages: PIPELINE_STAGES,
        projects,
        openIdeas,
        env,
        activeJobs
      });
      return true;
    }

    // 2. POST /projects (create fresh video project OR promote from Idea)
    if (req.method === 'POST' && subPath === '/projects') {
      const body = await ctx.readJsonBody(req);
      let newTask;

      if (body.sourceIdeaId) {
        const srcFound = await ctx.findTaskById(String(body.sourceIdeaId).trim());
        if (!srcFound) {
          ctx.sendJson(res, 404, { error: '源 Idea 不存在' });
          return true;
        }
        const srcTask = srcFound.task;
        newTask = await ctx.createTaskRecord({
          categoryDir: VIDEO_CAT_DIR,
          title: String(body.title || srcTask.title).trim(),
          goal: String(body.goal !== undefined ? body.goal : srcTask.goal || '').trim(),
          tags: Array.isArray(body.tags) ? body.tags : (srcTask.tags || []),
          parentDir: String(body.parentDir || ''),
          status: 'in_progress',
          sourceTaskId: srcTask.id,
          initialTodos: (srcTask.todos || []).map((td) => ({ ...td })),
          initialConclusions: (srcTask.conclusions || []).map((c) => ({ ...c })),
          initialReferences: (srcTask.references || []).map((r) => ({ ...r }))
        });

        // Auto-close source Idea cleanly (matching core promote semantics)
        srcTask.promotedToTaskId = newTask.id;
        srcTask.status = 'done';
        srcTask.progress = 100;
        srcTask.closure = (srcTask.closure || []).map((c) => ({ ...c, done: true }));
        if (!srcTask.closureSummary) {
          srcTask.closureSummary = `已于 ${ctx.nowIso().slice(0, 10)} 转化为视频项目 ${newTask.id}（${newTask.title}）`;
        }
        srcTask.updatedAt = ctx.nowIso();
        await ctx.writeTaskFiles(srcFound.absDir, srcTask, srcFound.cat);
      } else {
        const title = String(body.title || '').trim();
        if (!title) {
          ctx.sendJson(res, 400, { error: '请填写视频项目标题' });
          return true;
        }
        newTask = await ctx.createTaskRecord({
          categoryDir: VIDEO_CAT_DIR,
          title,
          goal: String(body.goal || '').trim(),
          tags: Array.isArray(body.tags)
            ? body.tags
            : String(body.tags || '').split(/[,，]/).map((s) => s.trim()).filter(Boolean),
          parentDir: String(body.parentDir || ''),
          status: 'in_progress'
        });
      }

      const absDir = path.join(ctx.rootDir, newTask._folderPath);
      await ensureRefsDirs(absDir);
      const studio = defaultStudioState(newTask);
      if (Array.isArray(body.targetPlatforms) && body.targetPlatforms.length) {
        studio.brief.targetPlatforms = body.targetPlatforms;
      }
      if (body.angle) studio.brief.angle = String(body.angle).trim();
      await writeStudio(absDir, studio);
      ctx.store.invalidate('tasks');
      ctx.sendJson(res, 201, { ok: true, task: newTask, studio });
      return true;
    }

    // 3. Project-scoped routes: /projects/:taskId/...
    const projMatch = subPath.match(/^\/projects\/([^/]+)(\/.*)?$/);
    if (!projMatch) return false;

    const taskId = decodeURIComponent(projMatch[1]);
    const rest = projMatch[2] || '';
    const found = await ctx.findTaskById(taskId);
    if (!found) {
      ctx.sendJson(res, 404, { error: `视频项目不存在：${taskId}` });
      return true;
    }
    const { task, absDir } = found;

    // GET /projects/:taskId
    if (req.method === 'GET' && !rest) {
      const [studio, env] = await Promise.all([readStudio(absDir, task), detectToolEnv(false)]);
      let sourceIdea = null;
      if (task.sourceTaskId) {
        const src = await ctx.findTaskById(task.sourceTaskId);
        if (src) {
          sourceIdea = {
            id: src.task.id,
            title: src.task.title,
            goal: src.task.goal || '',
            conclusions: src.task.conclusions || []
          };
        }
      }
      const jobs = ctx.jobRunner.list({ pluginId: 'video-studio', taskId, limit: 20 });
      ctx.sendJson(res, 200, {
        task,
        studio,
        sourceIdea,
        platforms: MAITIAN_PLATFORMS,
        stages: PIPELINE_STAGES,
        env,
        jobs
      });
      return true;
    }

    // PATCH /projects/:taskId
    if (req.method === 'PATCH' && !rest) {
      const body = await ctx.readJsonBody(req);
      const studio = await readStudio(absDir, task);
      if (body.stage) studio.stage = String(body.stage);
      if (body.brief && typeof body.brief === 'object') {
        studio.brief = { ...studio.brief, ...body.brief };
      }
      await writeStudio(absDir, studio);
      ctx.sendJson(res, 200, { ok: true, studio });
      return true;
    }

    // GET /projects/:taskId/media?rel=...
    if (req.method === 'GET' && rest === '/media') {
      const rel = String(url.searchParams.get('rel') || '').trim();
      if (!rel) {
        ctx.sendJson(res, 400, { error: '缺少 rel 参数' });
        return true;
      }
      const target = path.resolve(absDir, rel);
      if (!ctx.isInsideDir(absDir, target)) {
        ctx.sendJson(res, 403, { error: '非法路径' });
        return true;
      }
      await streamMediaWithRange(req, res, target);
      return true;
    }

    // POST /projects/:taskId/open-refs
    if (req.method === 'POST' && rest === '/open-refs') {
      const { refsDir } = await ensureRefsDirs(absDir);
      ctx.openInExplorer(refsDir);
      ctx.sendJson(res, 200, { ok: true, path: refsDir });
      return true;
    }

    // POST /projects/:taskId/references/fetch
    if (req.method === 'POST' && rest === '/references/fetch') {
      const body = await ctx.readJsonBody(req);
      const urls = extractUrls(body.urls || body.url || '');
      if (!urls.length) {
        ctx.sendJson(res, 400, { error: '未识别到有效链接（支持直接粘贴抖音/小红书分享口令或多行 URL）' });
        return true;
      }

      const cookieMode = String(body.cookieMode || 'none');
      const cookieFile = String(body.cookieFile || '').trim();
      const platformHint = String(body.platformHint || '').trim();
      const quality = String(body.quality || '1080p');
      const formatExpr =
        quality === '720p'
          ? 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/bv*[height<=720]+ba/b'
          : quality === 'best'
            ? 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b'
            : 'bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/bv*[height<=1080]+ba/b';
      const env = await detectToolEnv(false);
      const { refsDir, thumbsDir } = await ensureRefsDirs(absDir);

      const queuedJobs = [];
      const immediateRefs = [];

      for (const rawUrl of urls) {
        const platform = platformHint && platformHint !== 'auto'
          ? platformHint
          : detectPlatformFromUrl(rawUrl, 'other');

        // WeChat Channels (视频号) has no public direct download URL — register metadata entry for local drop
        if (platform === 'channels') {
          const studio = await readStudio(absDir, task);
          const refId = `ref_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
          const item = {
            id: refId,
            platform: 'channels',
            sourceUrl: rawUrl,
            title: String(body.title || '微信视频号对标（待附本地视频）'),
            author: '',
            duration: 0,
            width: 0,
            height: 0,
            fileSize: 0,
            viewCount: 0,
            likeCount: 0,
            commentCount: 0,
            tags: ['视频号'],
            description: '微信视频号无公开直链，已为您登记来源链接，可直接拖入本地 MP4 附件或补充拆解笔记。',
            relPath: '',
            thumbRelPath: '',
            infoRelPath: '',
            importMode: 'metadata-only',
            selectedForBreakdown: true,
            notes: '',
            createdAt: ctx.nowIso()
          };
          studio.references.unshift(item);
          await writeStudio(absDir, studio);
          immediateRefs.push(item);
          continue;
        }

        if (!env.ytDlp.ready) {
          ctx.sendJson(res, 400, { error: '本机尚未检测到 yt-dlp，请等待安装完成后点击「刷新体检」重试，或直接使用本地视频上传。' });
          return true;
        }

        const refId = `ref_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
        const platMeta = MAITIAN_PLATFORMS.find((p) => p.id === platform);

        const job = ctx.jobRunner.enqueue({
          type: 'video-fetch',
          pluginId: 'video-studio',
          taskId,
          title: `拉取对标 (${platMeta ? platMeta.name : platform})`,
          meta: { refId, platform, sourceUrl: rawUrl },
          run: async (jobCtx) => {
            jobCtx.setProgress(5, `准备通过 yt-dlp 拉取 ${rawUrl}`);
            jobCtx.log(`URL: ${rawUrl}`);
            const outTemplate = path.join(refsDir, `${refId}.%(ext)s`);
            const args = [
              ...env.ytDlp.prefixArgs,
              '--newline',
              '--no-playlist',
              '--write-info-json',
              '--js-runtimes',
              'node',
              '-f',
              formatExpr,
              '--merge-output-format',
              'mp4',
              '-o',
              outTemplate
            ];

            if (env.ffmpeg?.dir) {
              args.push('--ffmpeg-location', env.ffmpeg.dir);
            }
            if (cookieMode === 'edge' || cookieMode === 'chrome' || cookieMode === 'firefox') {
              args.push('--cookies-from-browser', cookieMode);
              jobCtx.log(`使用浏览器 Cookie: ${cookieMode}`);
            } else if (cookieMode === 'file' && cookieFile) {
              args.push('--cookies', cookieFile);
              jobCtx.log(`使用 Cookie 文件: ${cookieFile}`);
            }

            args.push(rawUrl);

            await new Promise((resolve, reject) => {
              const child = spawn(env.ytDlp.cmd, args, { windowsHide: true });
              const onAbort = () => {
                try { child.kill('SIGKILL'); } catch {}
              };
              jobCtx.signal.addEventListener('abort', onAbort, { once: true });

              let lastErr = '';
              let lastProgressEmit = 0;
              const handleChunk = (buf, isErr) => {
                const lines = buf.toString('utf-8').split(/\r?\n/);
                for (const ln of lines) {
                  const trimmed = ln.trim();
                  if (!trimmed) continue;
                  const pctMatch = trimmed.match(/\[download\]\s+(\d+(?:\.\d+)?)%/);
                  if (pctMatch) {
                    const now = Date.now();
                    if (now - lastProgressEmit >= 450 || Number(pctMatch[1]) >= 99.5) {
                      lastProgressEmit = now;
                      const pct = Math.min(85, Math.round(10 + Number(pctMatch[1]) * 0.75));
                      jobCtx.setProgress(pct, trimmed.slice(0, 90));
                    }
                  } else if (trimmed.startsWith('[') || isErr) {
                    jobCtx.log(trimmed.slice(0, 220));
                    if (isErr) lastErr = trimmed;
                  }
                }
              };

              child.stdout?.on('data', (d) => handleChunk(d, false));
              child.stderr?.on('data', (d) => handleChunk(d, true));
              child.on('error', (err) => reject(err));
              child.on('close', (code) => {
                jobCtx.signal.removeEventListener('abort', onAbort);
                if (jobCtx.signal.aborted) return reject(new Error('任务已取消'));
                if (code !== 0) return reject(new Error(lastErr || `yt-dlp 退出码 ${code}（部分平台需勾选 Edge/Chrome Cookie 或改用本地导入）`));
                resolve();
              });
            });

            jobCtx.setProgress(88, '解析视频元数据并生成封面缩略图...');
            const files = await fs.readdir(refsDir);
            const videoFile = files.find((f) => f.startsWith(`${refId}.`) && VIDEO_EXTS.has(path.extname(f).toLowerCase()));
            if (!videoFile) {
              throw new Error('下载完成但未找到视频文件（可能为纯图文或受平台风控限制）');
            }
            const videoAbs = path.join(refsDir, videoFile);
            const infoFile = files.find((f) => f.startsWith(`${refId}.`) && f.endsWith('.info.json')) || '';
            let infoJson = {};
            if (infoFile) {
              try {
                infoJson = JSON.parse(await fs.readFile(path.join(refsDir, infoFile), 'utf-8'));
              } catch {}
            }

            const [stat, probe] = await Promise.all([fs.stat(videoAbs), probeVideoMeta(env.ffprobe?.cmd, videoAbs)]);
            const thumbAbs = path.join(thumbsDir, `${refId}.jpg`);
            const hasThumb = await makeVideoThumb(env.ffmpeg?.cmd, videoAbs, thumbAbs);

            const refItem = {
              id: refId,
              platform,
              sourceUrl: infoJson.webpage_url || rawUrl,
              title: String(infoJson.title || videoFile.replace(/\.[^.]+$/, '')).slice(0, 140),
              author: String(infoJson.uploader || infoJson.channel || infoJson.creator || ''),
              duration: Number(infoJson.duration || probe.duration || 0),
              width: Number(infoJson.width || probe.width || 0),
              height: Number(infoJson.height || probe.height || 0),
              fileSize: stat.size,
              viewCount: Number(infoJson.view_count || 0),
              likeCount: Number(infoJson.like_count || 0),
              commentCount: Number(infoJson.comment_count || 0),
              tags: Array.isArray(infoJson.tags) ? infoJson.tags.slice(0, 12) : [],
              description: String(infoJson.description || '').slice(0, 600),
              relPath: `02_素材/references/${videoFile}`,
              thumbRelPath: hasThumb ? `02_素材/references/.thumbs/${refId}.jpg` : '',
              infoRelPath: infoFile ? `02_素材/references/${infoFile}` : '',
              importMode: 'yt-dlp',
              selectedForBreakdown: true,
              notes: '',
              createdAt: ctx.nowIso()
            };

            const latestStudio = await readStudio(absDir, task);
            latestStudio.references.unshift(refItem);
            await writeStudio(absDir, latestStudio);
            jobCtx.setProgress(100, `已入库：${refItem.title}`);
            return refItem;
          }
        });

        queuedJobs.push(job);
      }

      ctx.sendJson(res, 202, { ok: true, jobs: queuedJobs, immediateRefs });
      return true;
    }

    // POST /projects/:taskId/references/upload-raw (local upload / WeChat Channels fallback)
    if (req.method === 'POST' && rest === '/references/upload-raw') {
      const origName = ctx.sanitizeFileName(url.searchParams.get('filename') || 'reference.mp4');
      const ext = path.extname(origName).toLowerCase() || '.mp4';
      if (!VIDEO_EXTS.has(ext)) {
        ctx.sendJson(res, 400, { error: `不支持的视频格式：${ext}` });
        return true;
      }
      const platform = String(url.searchParams.get('platform') || 'channels');
      const sourceUrl = String(url.searchParams.get('sourceUrl') || '').trim();
      const title = String(url.searchParams.get('title') || origName.replace(/\.[^.]+$/, '')).trim();
      const notes = String(url.searchParams.get('notes') || '').trim();

      const { refsDir, thumbsDir } = await ensureRefsDirs(absDir);
      const refId = `ref_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
      const videoFile = `${refId}${ext}`;
      const videoAbs = path.join(refsDir, videoFile);

      await new Promise((resolve, reject) => {
        const ws = createWriteStream(videoAbs);
        req.pipe(ws);
        ws.on('finish', resolve);
        ws.on('error', reject);
        req.on('error', reject);
      });

      const env = await detectToolEnv(false);
      const [stat, probe] = await Promise.all([fs.stat(videoAbs), probeVideoMeta(env.ffprobe?.cmd, videoAbs)]);
      const thumbAbs = path.join(thumbsDir, `${refId}.jpg`);
      const hasThumb = await makeVideoThumb(env.ffmpeg?.cmd, videoAbs, thumbAbs);

      const refItem = {
        id: refId,
        platform,
        sourceUrl,
        title,
        author: '',
        duration: probe.duration,
        width: probe.width,
        height: probe.height,
        fileSize: stat.size,
        viewCount: 0,
        likeCount: 0,
        commentCount: 0,
        tags: [],
        description: '',
        relPath: `02_素材/references/${videoFile}`,
        thumbRelPath: hasThumb ? `02_素材/references/.thumbs/${refId}.jpg` : '',
        infoRelPath: '',
        importMode: 'upload',
        selectedForBreakdown: true,
        notes,
        createdAt: ctx.nowIso()
      };

      const studio = await readStudio(absDir, task);
      studio.references.unshift(refItem);
      await writeStudio(absDir, studio);
      ctx.sendJson(res, 201, { ok: true, reference: refItem, studio });
      return true;
    }

    // POST /projects/:taskId/references/import-local (import downloaded file from TikTokDownloader / downkyi / local disk)
    if (req.method === 'POST' && rest === '/references/import-local') {
      const body = await ctx.readJsonBody(req);
      const localPath = String(body.localPath || '').trim().replace(/^["']|["']$/g, '');
      if (!localPath) {
        ctx.sendJson(res, 400, { error: '请填写本地视频文件完整路径' });
        return true;
      }
      let stat;
      try {
        stat = await fs.stat(localPath);
        if (!stat.isFile()) throw new Error('目标不是文件');
      } catch {
        ctx.sendJson(res, 404, { error: '本地文件不存在或无法读取' });
        return true;
      }
      const ext = path.extname(localPath).toLowerCase();
      if (!VIDEO_EXTS.has(ext)) {
        ctx.sendJson(res, 400, { error: `不支持的视频格式：${ext}` });
        return true;
      }

      const { refsDir, thumbsDir } = await ensureRefsDirs(absDir);
      const refId = `ref_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
      const videoFile = `${refId}${ext}`;
      const videoAbs = path.join(refsDir, videoFile);
      await fs.copyFile(localPath, videoAbs);

      const env = await detectToolEnv(false);
      const probe = await probeVideoMeta(env.ffprobe?.cmd, videoAbs);
      const thumbAbs = path.join(thumbsDir, `${refId}.jpg`);
      const hasThumb = await makeVideoThumb(env.ffmpeg?.cmd, videoAbs, thumbAbs);

      const refItem = {
        id: refId,
        platform: String(body.platform || detectPlatformFromUrl(body.sourceUrl, 'douyin')),
        sourceUrl: String(body.sourceUrl || '').trim(),
        title: String(body.title || path.basename(localPath, ext)).trim(),
        author: String(body.author || '').trim(),
        duration: probe.duration,
        width: probe.width,
        height: probe.height,
        fileSize: stat.size,
        viewCount: 0,
        likeCount: 0,
        commentCount: 0,
        tags: [],
        description: '',
        relPath: `02_素材/references/${videoFile}`,
        thumbRelPath: hasThumb ? `02_素材/references/.thumbs/${refId}.jpg` : '',
        infoRelPath: '',
        importMode: 'local-path',
        selectedForBreakdown: true,
        notes: String(body.notes || '').trim(),
        createdAt: ctx.nowIso()
      };

      const studio = await readStudio(absDir, task);
      studio.references.unshift(refItem);
      await writeStudio(absDir, studio);
      ctx.sendJson(res, 201, { ok: true, reference: refItem, studio });
      return true;
    }

    // PATCH / DELETE /projects/:taskId/references/:refId
    const refMatch = rest.match(/^\/references\/([^/]+)$/);
    if (refMatch) {
      const refId = decodeURIComponent(refMatch[1]);
      const studio = await readStudio(absDir, task);
      const idx = studio.references.findIndex((r) => r.id === refId);
      if (idx < 0) {
        ctx.sendJson(res, 404, { error: '对标视频条目不存在' });
        return true;
      }

      if (req.method === 'PATCH') {
        const body = await ctx.readJsonBody(req);
        const cur = studio.references[idx];
        const allowed = ['title', 'platform', 'sourceUrl', 'author', 'notes', 'selectedForBreakdown', 'tags'];
        for (const k of allowed) {
          if (body[k] !== undefined) cur[k] = body[k];
        }
        await writeStudio(absDir, studio);
        ctx.sendJson(res, 200, { ok: true, reference: cur, studio });
        return true;
      }

      if (req.method === 'DELETE') {
        const [removed] = studio.references.splice(idx, 1);
        for (const rel of [removed.relPath, removed.thumbRelPath, removed.infoRelPath]) {
          if (!rel) continue;
          const abs = path.resolve(absDir, rel);
          if (ctx.isInsideDir(absDir, abs)) {
            await fs.unlink(abs).catch(() => {});
          }
        }
        await writeStudio(absDir, studio);
        ctx.sendJson(res, 200, { ok: true, studio });
        return true;
      }
    }

    return false;
  };
}
