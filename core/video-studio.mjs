import crypto from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import {
  resolveToolCenterPaths,
  probeMediaDuration,
  runFullBreakdownPipeline,
  runAiAnalysisOnBreakdown,
  renderBreakdownMarkdown,
  buildBreakdownPrompt
} from './video-breakdown.mjs';

export const VIDEO_PLATFORMS = [
  { id: 'bilibili', name: 'B站', icon: '📺', color: '#fb7299', ytdlpSupport: 'full', hint: '支持直链拉取，4K/高画质建议开启浏览器 Cookie' },
  { id: 'douyin', name: '抖音', icon: '🎵', color: '#111827', ytdlpSupport: 'cookie', hint: '支持粘贴分享文案/链接；若遇风控可开启 Cookie 或本地拖入' },
  { id: 'xiaohongshu', name: '小红书', icon: '📕', color: '#ff2442', ytdlpSupport: 'cookie', hint: '支持链接拉取（建议开启浏览器 Cookie）或本地拖入' },
  { id: 'channels', name: '视频号', icon: '💬', color: '#07c160', ytdlpSupport: 'manual', hint: '微信视频号无公开直链，支持登记链接 + 拖入本地视频入库' },
  { id: 'youtube', name: 'YouTube', icon: '▶️', color: '#ff0000', ytdlpSupport: 'full', hint: '支持直链高清拉取与完整元数据提取' },
  { id: 'x', name: 'X', icon: '𝕏', color: '#0f172a', ytdlpSupport: 'full', hint: '支持 X / Twitter 视频推文拉取' },
  { id: 'instagram', name: 'Instagram', icon: '📷', color: '#e1306c', ytdlpSupport: 'cookie', hint: 'Reels / 视频拉取建议开启浏览器 Cookie' },
  { id: 'other', name: '其他', icon: '🌐', color: '#64748b', ytdlpSupport: 'full', hint: '支持 yt-dlp 兼容的 1000+ 站点或本地视频上传' }
];

export const VIDEO_STAGES = [
  { id: 'idea', step: 1, label: '立项', ready: true, desc: '从 Idea 转化或新建视频项目，明确目标与受众' },
  { id: 'references', step: 2, label: '对标拉取', ready: true, desc: '一键拉取 7 大平台对标视频，筛选待拆解样本' },
  { id: 'breakdown', step: 3, label: '拆解拉片', ready: true, desc: '镜头切分 + SenseVoice ASR 逐字稿 + AI 结构化分镜拆解' },
  { id: 'script', step: 4, label: '文案分镜', ready: false, desc: '阶段 3：基于拆解公式生成口播文案与分镜导演表' },
  { id: 'voice', step: 5, label: '声音字幕', ready: false, desc: '阶段 3：AI 配音（CosyVoice/IndexTTS）与字级字幕对齐' },
  { id: 'edit', step: 6, label: '剪辑导出', ready: false, desc: '阶段 3：多轨剪辑、预览与成片/剪映草稿导出' },
  { id: 'publish', step: 7, label: '发布复盘', ready: false, desc: '阶段 4：对接麦田多平台发布与 T+1/3/7 数据跟踪' }
];

const PLATFORM_MAP = new Map(VIDEO_PLATFORMS.map((p) => [p.id, p]));
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm', '.mkv', '.avi', '.m4v', '.flv']);
const MIME_MAP = {
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.m4v': 'video/mp4',
  '.flv': 'video/x-flv',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp'
};

export function extractFirstUrl(rawText = '') {
  const s = String(rawText || '').trim();
  if (!s) return '';
  const m = s.match(/https?:\/\/[^\s\u4e00-\u9fa5"'<>]+/i);
  if (!m) return s;
  return m[0].replace(/[),.;!?]+$/, '');
}

export function detectPlatformFromUrl(urlStr = '') {
  const u = String(urlStr || '').toLowerCase();
  if (u.includes('bilibili.com') || u.includes('b23.tv')) return 'bilibili';
  if (u.includes('douyin.com') || u.includes('iesdouyin.com')) return 'douyin';
  if (u.includes('xiaohongshu.com') || u.includes('xhslink.com')) return 'xiaohongshu';
  if (u.includes('channels.weixin.qq.com') || u.includes('weixin.qq.com')) return 'channels';
  if (u.includes('youtube.com') || u.includes('youtu.be')) return 'youtube';
  if (u.includes('x.com') || u.includes('twitter.com')) return 'x';
  if (u.includes('instagram.com') || u.includes('instagr.am')) return 'instagram';
  return 'other';
}

function runQuickCommand(cmd, args, timeoutMs = 4000) {
  return new Promise((resolve) => {
    let stdout = '';
    let settled = false;
    const child = spawn(cmd, args, { windowsHide: true, shell: process.platform === 'win32' });
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try { child.kill(); } catch {}
        resolve({ ok: false, stdout: '' });
      }
    }, timeoutMs);
    child.stdout?.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
    child.on('error', () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ ok: false, stdout: '' });
      }
    });
    child.on('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ ok: code === 0, stdout: stdout.trim() });
      }
    });
  });
}

async function probeVideoDuration(filePath) {
  const res = await runQuickCommand('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    filePath
  ], 6000);
  if (!res.ok) return 0;
  const num = Number.parseFloat(res.stdout);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : 0;
}

export function createVideoStudioRouter(ctx) {
  const {
    rootDir,
    videoCategoryDir,
    toolsDir,
    sendJson,
    readJsonBody,
    isInsideDir,
    sanitizeFileName,
    nowIso,
    exists,
    findTaskById,
    scanAllTasks,
    createTaskRecord,
    writeTaskFiles,
    openInExplorer,
    generateThumbnail,
    runThumbTask,
    aiBus
  } = ctx;

  const VIDEO_ROOT = path.join(rootDir, videoCategoryDir);
  const COOKIES_FILE = path.join(VIDEO_ROOT, '.cookies.txt');
  const jobs = new Map();
  let cachedTools = null;
  let cachedToolsAt = 0;

  async function detectTools(force = false) {
    if (!force && cachedTools && Date.now() - cachedToolsAt < 60_000) {
      return cachedTools;
    }
    const resolvedPaths = await resolveToolCenterPaths(toolsDir, exists);
    const [ytdlp, ffmpeg, ffprobe, hasCookiesFile, hasTiktokDl, hasDownkyi, aiCfg] = await Promise.all([
      runQuickCommand('yt-dlp', ['--version']),
      runQuickCommand(resolvedPaths.ffmpegBin, ['-version']),
      runQuickCommand(resolvedPaths.ffprobeBin, ['-version']),
      exists(COOKIES_FILE),
      exists(path.join(toolsDir, 'tiktok-downloader')),
      exists(path.join(toolsDir, 'downkyi')),
      aiBus ? aiBus.readConfig().catch(() => null) : Promise.resolve(null)
    ]);
    const aiReady = Boolean(
      aiCfg && (aiCfg.apiKey || aiCfg.capabilities?.llm?.apiKey || aiCfg.capabilities?.vision?.apiKey || aiCfg.provider === 'ollama')
    );
    cachedTools = {
      ytdlp: { ok: ytdlp.ok, version: ytdlp.ok ? ytdlp.stdout.split(/\r?\n/)[0] : '' },
      ffmpeg: { ok: ffmpeg.ok, version: ffmpeg.ok ? ffmpeg.stdout.split(/\r?\n/)[0] : '', bin: resolvedPaths.ffmpegBin },
      ffprobe: { ok: ffprobe.ok, bin: resolvedPaths.ffprobeBin },
      sensevoice: { ok: resolvedPaths.sensevoice.ok, dir: resolvedPaths.sensevoice.dir },
      ai: { ok: aiReady, provider: aiCfg?.provider || '', model: aiCfg?.model || '' },
      hasCookiesFile,
      cookiesFilePath: COOKIES_FILE,
      localHelpers: {
        tiktokDownloader: hasTiktokDl,
        downkyi: hasDownkyi
      }
    };
    cachedToolsAt = Date.now();
    return cachedTools;
  }

  function defaultStudioState(taskId) {
    return {
      schemaVersion: 1,
      taskId,
      currentStage: 'references',
      targetPlatforms: ['bilibili', 'douyin', 'xiaohongshu'],
      cookieSource: 'none',
      references: [],
      updatedAt: nowIso()
    };
  }

  function normalizeReference(r = {}) {
    return {
      ...r,
      url: r.url || r.sourceUrl || '',
      fileRelPath: r.fileRelPath || r.relPath || '',
      note: r.note !== undefined ? r.note : (r.notes || ''),
      sourceMode: r.sourceMode || r.importMode || ''
    };
  }

  async function readStudioState(taskAbsDir, taskId) {
    const studioPath = path.join(taskAbsDir, 'studio.json');
    if (await exists(studioPath)) {
      try {
        const parsed = JSON.parse(await fs.readFile(studioPath, 'utf8'));
        return {
          ...defaultStudioState(taskId),
          ...parsed,
          taskId,
          references: Array.isArray(parsed.references) ? parsed.references.map(normalizeReference) : []
        };
      } catch {
        return defaultStudioState(taskId);
      }
    }
    return defaultStudioState(taskId);
  }

  async function writeStudioState(taskAbsDir, studio) {
    const studioPath = path.join(taskAbsDir, 'studio.json');
    const payload = { ...studio, updatedAt: nowIso() };
    await fs.writeFile(studioPath, JSON.stringify(payload, null, 2), 'utf8');
    return payload;
  }

  async function ensureRefsDir(taskAbsDir) {
    const refsDir = path.join(taskAbsDir, '02_素材', 'references');
    const thumbsDir = path.join(refsDir, '.thumbs');
    await fs.mkdir(thumbsDir, { recursive: true });
    return { refsDir, thumbsDir };
  }

  async function getVideoTask(taskId) {
    const found = await findTaskById(taskId);
    if (!found || found.task.category !== videoCategoryDir) return null;
    return found;
  }

  function trimJobLogs(job, line) {
    const clean = String(line || '').trim();
    if (!clean) return;
    job.logs.push(clean);
    if (job.logs.length > 80) job.logs.splice(0, job.logs.length - 80);
  }

  async function startYtDlpFetchJob({ found, rawUrl, platformHint, cookieSource, note }) {
    const { task, absDir } = found;
    const url = extractFirstUrl(rawUrl);
    if (!/^https?:\/\//i.test(url)) {
      throw new Error('请输入有效的 http/https 视频链接');
    }
    const platform = (platformHint && PLATFORM_MAP.has(platformHint) && platformHint !== 'auto')
      ? platformHint
      : detectPlatformFromUrl(url);

    const { refsDir, thumbsDir } = await ensureRefsDir(absDir);
    const refId = `ref_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
    const jobId = `job_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    const job = {
      id: jobId,
      taskId: task.id,
      refId,
      platform,
      url,
      status: 'running',
      progress: 0,
      phase: '正在解析链接元数据...',
      logs: [],
      error: '',
      reference: null,
      createdAt: nowIso(),
      updatedAt: nowIso()
    };
    jobs.set(jobId, job);

    // Keep job map bounded
    if (jobs.size > 60) {
      const oldest = [...jobs.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
      if (oldest && oldest.status !== 'running') jobs.delete(oldest.id);
    }

    const outTemplate = path.join(refsDir, `${refId}.%(ext)s`);
    const args = [
      '--newline',
      '--no-playlist',
      '--write-info-json',
      '--no-warnings',
      '--merge-output-format', 'mp4',
      '-f', 'bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/bv*[height<=1080]+ba/b',
      '-o', outTemplate
    ];

    if (cookieSource === 'chrome' || cookieSource === 'edge' || cookieSource === 'firefox') {
      args.push('--cookies-from-browser', cookieSource);
    } else if (cookieSource === 'file' && (await exists(COOKIES_FILE))) {
      args.push('--cookies', COOKIES_FILE);
    }

    args.push(url);
    trimJobLogs(job, `启动 yt-dlp 拉取 (${platform}): ${url}`);

    const child = spawn('yt-dlp', args, { windowsHide: true });

    const onOutput = (chunk) => {
      const text = chunk.toString('utf8');
      for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) continue;
        trimJobLogs(job, line);
        const pctMatch = line.match(/\[download\]\s+(\d+(?:\.\d+)?)%/);
        if (pctMatch) {
          job.progress = Math.min(99, Math.round(Number.parseFloat(pctMatch[1])));
          job.phase = `下载中 ${job.progress}%`;
        } else if (line.includes('[Merger]') || line.includes('Merging formats')) {
          job.progress = 96;
          job.phase = '合并音视频中...';
        } else if (line.includes('Writing video metadata')) {
          job.phase = '写入视频元数据...';
        }
        job.updatedAt = nowIso();
      }
    };

    child.stdout?.on('data', onOutput);
    child.stderr?.on('data', onOutput);

    child.on('error', (err) => {
      job.status = 'error';
      job.error = `无法启动 yt-dlp：${err.message}`;
      job.phase = '启动失败';
      job.updatedAt = nowIso();
    });

    child.on('close', async (code) => {
      try {
        if (code !== 0) {
          job.status = 'error';
          const lastLines = job.logs.slice(-4).join(' | ');
          let hint = '';
          if (/cookie|login|sign in|403|401|fresh cookies/i.test(lastLines)) {
            hint = '（建议切换 Cookie 来源为 Edge/Chrome，或直接拖入本地视频文件）';
          }
          job.error = `yt-dlp 下载失败 (exit ${code})${hint}`;
          job.phase = '下载失败';
          job.updatedAt = nowIso();
          return;
        }

        const files = await fs.readdir(refsDir);
        const mediaFile = files.find((f) => f.startsWith(`${refId}.`) && VIDEO_EXTS.has(path.extname(f).toLowerCase()));
        const infoFile = files.find((f) => f === `${refId}.info.json`);

        if (!mediaFile) {
          job.status = 'error';
          job.error = '下载结束但未找到视频文件，请查看日志或改用本地导入';
          job.phase = '未找到视频文件';
          job.updatedAt = nowIso();
          return;
        }

        const mediaAbsPath = path.join(refsDir, mediaFile);
        const stat = await fs.stat(mediaAbsPath);
        let info = {};
        if (infoFile) {
          try {
            info = JSON.parse(await fs.readFile(path.join(refsDir, infoFile), 'utf8'));
          } catch {}
        }

        let duration = Math.round(Number(info.duration || 0));
        if (!duration) {
          duration = await probeVideoDuration(mediaAbsPath);
        }

        job.phase = '生成视频封面缩略图...';
        job.progress = 98;
        const thumbName = `${refId}.jpg`;
        const thumbPath = path.join(thumbsDir, thumbName);
        await runThumbTask(() => generateThumbnail(mediaAbsPath, thumbPath, 480, true));

        const reference = {
          id: refId,
          platform,
          url,
          title: String(info.title || info.fulltitle || mediaFile).trim().slice(0, 140),
          author: String(info.uploader || info.channel || info.creator || '').trim(),
          duration,
          viewCount: Number(info.view_count || 0) || 0,
          likeCount: Number(info.like_count || 0) || 0,
          commentCount: Number(info.comment_count || 0) || 0,
          uploadDate: String(info.upload_date || ''),
          tags: Array.isArray(info.tags) ? info.tags.slice(0, 12).map((t) => String(t)) : [],
          description: String(info.description || '').slice(0, 500),
          fileRelPath: `02_素材/references/${mediaFile}`,
          infoRelPath: infoFile ? `02_素材/references/${infoFile}` : '',
          fileSize: stat.size,
          selectedForBreakdown: false,
          note: String(note || '').trim(),
          sourceMode: 'yt-dlp',
          createdAt: nowIso()
        };

        const studio = await readStudioState(absDir, task.id);
        studio.references.unshift(reference);
        if (studio.currentStage === 'idea') studio.currentStage = 'references';
        await writeStudioState(absDir, studio);

        job.status = 'done';
        job.progress = 100;
        job.phase = '拉取完成';
        job.reference = reference;
        job.updatedAt = nowIso();
      } catch (err) {
        job.status = 'error';
        job.error = err.message || '后处理失败';
        job.phase = '后处理失败';
        job.updatedAt = nowIso();
      }
    });

    return job;
  }

  return async function handleVideoApi(req, res, url, pathname) {
    const sub = pathname.slice('/api/video/'.length);

    // 1. Overview: all video projects + promotable ideas + tool readiness
    if (req.method === 'GET' && sub === 'overview') {
      const forceTools = url.searchParams.get('forceTools') === '1';
      const [allTasks, tools] = await Promise.all([scanAllTasks(), detectTools(forceTools)]);
      const videoTasks = allTasks.filter((t) => t.category === videoCategoryDir);
      const ideas = allTasks
        .filter((t) => t.category === '01_idea记录' && !t.promotedToTaskId && t.status !== 'archived')
        .map((t) => ({
          id: t.id,
          title: t.title,
          goal: t.goal || '',
          status: t.status,
          tags: t.tags || [],
          updatedAt: t.updatedAt
        }));

      const projects = [];
      for (const t of videoTasks) {
        const found = await findTaskById(t.id);
        const studio = found ? await readStudioState(found.absDir, t.id) : defaultStudioState(t.id);
        projects.push({
          id: t.id,
          title: t.title,
          goal: t.goal || '',
          status: t.status,
          progress: t.progress || 0,
          tags: t.tags || [],
          sourceTaskId: t.sourceTaskId || '',
          updatedAt: t.updatedAt,
          createdAt: t.createdAt,
          studio
        });
      }

      sendJson(res, 200, {
        platforms: VIDEO_PLATFORMS,
        stages: VIDEO_STAGES,
        tools,
        projects,
        ideas
      });
      return true;
    }

    // 2. Create project directly or promote from Idea
    if (req.method === 'POST' && sub === 'projects') {
      const body = await readJsonBody(req);
      const targetPlatforms = Array.isArray(body.targetPlatforms) && body.targetPlatforms.length
        ? body.targetPlatforms.filter((p) => PLATFORM_MAP.has(p))
        : ['bilibili', 'douyin', 'xiaohongshu'];

      let newTask;
      if (body.ideaId) {
        const ideaFound = await findTaskById(body.ideaId);
        if (!ideaFound || ideaFound.task.prefix !== 'IDEA') {
          sendJson(res, 404, { error: '未找到对应的 Idea 记录' });
          return true;
        }
        const idea = ideaFound.task;
        newTask = await createTaskRecord({
          categoryDir: videoCategoryDir,
          title: String(body.title || idea.title).trim(),
          goal: body.goal !== undefined ? String(body.goal) : (idea.goal || ''),
          tags: Array.isArray(body.tags) && body.tags.length ? body.tags : (idea.tags || []),
          todos: (idea.todos || []).map((t) => ({ ...t })),
          conclusions: (idea.conclusions || []).map((c) => ({ ...c })),
          references: (idea.references || []).map((r) => ({ ...r })),
          sourceTaskId: idea.id,
          status: 'in_progress'
        });

        // Close original Idea cleanly (matching /api/tasks/:id/promote)
        const updatedIdea = { ...idea };
        delete updatedIdea._folderPath;
        updatedIdea.closure = (updatedIdea.closure || []).map((c) => ({ ...c, done: true }));
        if (updatedIdea.closure.length === 0) {
          updatedIdea.closure = [{ id: `c${Date.now()}`, text: '已转化为视频制作项目', done: true }];
        }
        updatedIdea.closureSummary = `已转化为视频项目：${newTask.id}（${newTask.title}）`;
        updatedIdea.promotedToTaskId = newTask.id;
        updatedIdea.status = 'done';
        updatedIdea.progress = 100;
        updatedIdea.completedAt = nowIso();
        updatedIdea.updatedAt = nowIso();
        await writeTaskFiles(ideaFound.absDir, updatedIdea);
      } else {
        const title = String(body.title || '').trim();
        if (!title) {
          sendJson(res, 400, { error: '视频项目标题不能为空' });
          return true;
        }
        newTask = await createTaskRecord({
          categoryDir: videoCategoryDir,
          title,
          goal: String(body.goal || '').trim(),
          tags: Array.isArray(body.tags) ? body.tags : [],
          status: 'in_progress'
        });
      }

      const foundNew = await findTaskById(newTask.id);
      let studio = defaultStudioState(newTask.id);
      studio.targetPlatforms = targetPlatforms;
      if (foundNew) {
        await ensureRefsDir(foundNew.absDir);
        studio = await writeStudioState(foundNew.absDir, studio);
      }

      sendJson(res, 201, { ok: true, project: { ...newTask, studio } });
      return true;
    }

    // 3. Job status polling
    const jobMatch = sub.match(/^jobs\/([^/]+)$/);
    if (req.method === 'GET' && jobMatch) {
      const job = jobs.get(jobMatch[1]);
      if (!job) {
        sendJson(res, 404, { error: '下载任务不存在或已过期' });
        return true;
      }
      sendJson(res, 200, { job });
      return true;
    }

    // 4. Cached thumbnail for reference video
    if (req.method === 'GET' && sub === 'thumb') {
      const taskId = url.searchParams.get('taskId') || '';
      const rel = url.searchParams.get('path') || '';
      const width = Math.max(120, Math.min(1280, Number(url.searchParams.get('w')) || 480));
      const found = await getVideoTask(taskId);
      if (!found) {
        sendJson(res, 404, { error: '视频项目不存在' });
        return true;
      }
      const target = path.resolve(found.absDir, rel);
      if (!rel || !isInsideDir(found.absDir, target) || !(await exists(target))) {
        sendJson(res, 404, { error: '视频文件不存在' });
        return true;
      }
      const stat = await fs.stat(target);
      const { thumbsDir } = await ensureRefsDir(found.absDir);
      const hash = crypto.createHash('sha1').update(`${rel}|${stat.mtimeMs}|${stat.size}|${width}`).digest('hex');
      const thumbPath = path.join(thumbsDir, `${hash}.jpg`);
      if (!(await exists(thumbPath))) {
        const ok = await runThumbTask(() => generateThumbnail(target, thumbPath, width, true));
        if (!ok) {
          sendJson(res, 404, { error: '无法生成视频封面' });
          return true;
        }
      }
      const tStat = await fs.stat(thumbPath);
      res.writeHead(200, {
        'Content-Type': 'image/jpeg',
        'Content-Length': tStat.size,
        'Cache-Control': 'public, max-age=31536000, immutable'
      });
      createReadStream(thumbPath).pipe(res);
      return true;
    }

    // 5. HTTP Range 206 streaming media endpoint for reference video preview
    if (req.method === 'GET' && sub === 'media') {
      const taskId = url.searchParams.get('taskId') || '';
      const rel = url.searchParams.get('path') || '';
      const found = await getVideoTask(taskId);
      if (!found) {
        sendJson(res, 404, { error: '视频项目不存在' });
        return true;
      }
      const target = path.resolve(found.absDir, rel);
      if (!rel || !isInsideDir(found.absDir, target) || !(await exists(target))) {
        sendJson(res, 404, { error: '视频文件不存在' });
        return true;
      }
      const stat = await fs.stat(target);
      const ext = path.extname(target).toLowerCase();
      const contentType = MIME_MAP[ext] || 'application/octet-stream';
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
        'Cache-Control': 'public, max-age=86400'
      });
      createReadStream(target).pipe(res);
      return true;
    }

    // 5b. Breakdown keyframe image endpoint
    if (req.method === 'GET' && sub === 'frame') {
      const taskId = url.searchParams.get('taskId') || '';
      const refId = url.searchParams.get('refId') || '';
      const file = sanitizeFileName(url.searchParams.get('file') || '');
      const found = await getVideoTask(taskId);
      if (!found || !refId || !file) {
        sendJson(res, 404, { error: '关键帧不存在' });
        return true;
      }
      const target = path.resolve(found.absDir, '03_拆解拉片', sanitizeFileName(refId), 'frames', file);
      if (!isInsideDir(found.absDir, target) || !(await exists(target))) {
        sendJson(res, 404, { error: '关键帧文件不存在' });
        return true;
      }
      const stat = await fs.stat(target);
      res.writeHead(200, {
        'Content-Type': 'image/jpeg',
        'Content-Length': stat.size,
        'Cache-Control': 'public, max-age=86400'
      });
      createReadStream(target).pipe(res);
      return true;
    }

    // 6. Project-scoped routes: /api/video/projects/:id/...
    const projMatch = sub.match(/^projects\/([^/]+)(?:\/(.*))?$/);
    if (!projMatch) return false;

    const taskId = projMatch[1];
    const rest = projMatch[2] || '';
    const found = await getVideoTask(taskId);
    if (!found) {
      sendJson(res, 404, { error: `未找到视频项目：${taskId}` });
      return true;
    }

    // GET /api/video/projects/:id
    if (req.method === 'GET' && !rest) {
      const studio = await readStudioState(found.absDir, taskId);
      const activeJobs = [...jobs.values()].filter((j) => j.taskId === taskId).slice(-10);
      sendJson(res, 200, {
        project: { ...found.task, studio },
        jobs: activeJobs
      });
      return true;
    }

    // PATCH /api/video/projects/:id
    if (req.method === 'PATCH' && !rest) {
      const body = await readJsonBody(req);
      const studio = await readStudioState(found.absDir, taskId);
      if (body.currentStage && VIDEO_STAGES.some((s) => s.id === body.currentStage)) {
        studio.currentStage = body.currentStage;
      }
      if (Array.isArray(body.targetPlatforms)) {
        studio.targetPlatforms = body.targetPlatforms.filter((p) => PLATFORM_MAP.has(p));
      }
      if (typeof body.cookieSource === 'string') {
        studio.cookieSource = body.cookieSource;
      }
      const saved = await writeStudioState(found.absDir, studio);
      sendJson(res, 200, { ok: true, studio: saved });
      return true;
    }

    // POST /api/video/projects/:id/open-refs
    if (req.method === 'POST' && rest === 'open-refs') {
      const { refsDir } = await ensureRefsDir(found.absDir);
      openInExplorer(refsDir);
      sendJson(res, 200, { ok: true });
      return true;
    }

    // POST /api/video/projects/:id/references/fetch
    if (req.method === 'POST' && rest === 'references/fetch') {
      const body = await readJsonBody(req);
      const rawUrl = String(body.url || '').trim();
      const extracted = extractFirstUrl(rawUrl);
      const platform = (body.platform && body.platform !== 'auto' && PLATFORM_MAP.has(body.platform))
        ? body.platform
        : detectPlatformFromUrl(extracted);

      if (!extracted || !/^https?:\/\//i.test(extracted)) {
        sendJson(res, 400, { error: '请粘贴包含有效 http/https 的视频链接或分享文案' });
        return true;
      }

      if (platform === 'channels') {
        sendJson(res, 400, {
          error: '微信视频号不支持公开直链抓取，请使用下方「登记链接 / 本地拖入视频」入库。',
          code: 'CHANNELS_MANUAL_ONLY'
        });
        return true;
      }

      const tools = await detectTools(false);
      if (!tools.ytdlp.ok) {
        sendJson(res, 500, { error: '本机未检测到 yt-dlp，请先安装后再拉取' });
        return true;
      }

      const job = await startYtDlpFetchJob({
        found,
        rawUrl: extracted,
        platformHint: platform,
        cookieSource: body.cookieSource || 'none',
        note: body.note || ''
      });
      sendJson(res, 202, { ok: true, job });
      return true;
    }

    // POST /api/video/projects/:id/references/manual (metadata-only benchmark entry)
    if (req.method === 'POST' && rest === 'references/manual') {
      const body = await readJsonBody(req);
      const rawUrl = extractFirstUrl(body.url || '');
      const title = String(body.title || '').trim() || rawUrl || '未命名对标视频';
      const platform = (body.platform && PLATFORM_MAP.has(body.platform))
        ? body.platform
        : detectPlatformFromUrl(rawUrl);

      const reference = {
        id: `ref_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        platform,
        url: rawUrl,
        title: title.slice(0, 140),
        author: String(body.author || '').trim(),
        duration: Number(body.duration || 0) || 0,
        viewCount: Number(body.viewCount || 0) || 0,
        likeCount: Number(body.likeCount || 0) || 0,
        commentCount: 0,
        uploadDate: '',
        tags: [],
        description: '',
        fileRelPath: '',
        infoRelPath: '',
        fileSize: 0,
        selectedForBreakdown: Boolean(body.selectedForBreakdown),
        note: String(body.note || '').trim(),
        sourceMode: 'manual',
        createdAt: nowIso()
      };

      const studio = await readStudioState(found.absDir, taskId);
      studio.references.unshift(reference);
      await writeStudioState(found.absDir, studio);
      sendJson(res, 201, { ok: true, reference, studio });
      return true;
    }

    // POST /api/video/projects/:id/references/upload-raw (local file upload / WeChat Channels fallback)
    if (req.method === 'POST' && rest === 'references/upload-raw') {
      const { refsDir, thumbsDir } = await ensureRefsDir(found.absDir);
      const rawName = url.searchParams.get('filename') || `video_${Date.now()}.mp4`;
      const safeName = sanitizeFileName(rawName);
      const ext = path.extname(safeName).toLowerCase() || '.mp4';
      if (!VIDEO_EXTS.has(ext)) {
        sendJson(res, 400, { error: `不支持的视频格式：${ext}（支持 mp4/mov/webm/mkv/avi/m4v/flv）` });
        return true;
      }

      const refId = `ref_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const finalFile = `${refId}${ext}`;
      const targetPath = path.join(refsDir, finalFile);
      if (!isInsideDir(found.absDir, targetPath)) {
        sendJson(res, 400, { error: '非法文件路径' });
        return true;
      }

      await new Promise((resolve, reject) => {
        const ws = createWriteStream(targetPath);
        req.pipe(ws);
        ws.on('finish', resolve);
        ws.on('error', reject);
        req.on('error', reject);
      });

      const stat = await fs.stat(targetPath);
      const resolvedPaths = await resolveToolCenterPaths(toolsDir, exists);
      const duration = Math.round(await probeMediaDuration(resolvedPaths.ffprobeBin, targetPath));
      await runThumbTask(() => generateThumbnail(targetPath, path.join(thumbsDir, `${refId}.jpg`), 480, true));

      const rawUrl = extractFirstUrl(url.searchParams.get('url') || '');
      const platformParam = url.searchParams.get('platform') || '';
      const platform = PLATFORM_MAP.has(platformParam) ? platformParam : (rawUrl ? detectPlatformFromUrl(rawUrl) : 'channels');
      const titleParam = String(url.searchParams.get('title') || '').trim();
      const baseTitle = safeName.slice(0, safeName.length - ext.length);

      const reference = {
        id: refId,
        platform,
        url: rawUrl,
        title: (titleParam || baseTitle).slice(0, 140),
        author: String(url.searchParams.get('author') || '').trim(),
        duration,
        viewCount: 0,
        likeCount: 0,
        commentCount: 0,
        uploadDate: '',
        tags: [],
        description: '',
        fileRelPath: `02_素材/references/${finalFile}`,
        infoRelPath: '',
        fileSize: stat.size,
        selectedForBreakdown: false,
        note: String(url.searchParams.get('note') || '').trim(),
        sourceMode: 'upload',
        createdAt: nowIso()
      };

      const studio = await readStudioState(found.absDir, taskId);
      studio.references.unshift(reference);
      await writeStudioState(found.absDir, studio);
      sendJson(res, 201, { ok: true, reference, studio });
      return true;
    }

    // PATCH / DELETE /api/video/projects/:id/references/:refId
    const refMatch = rest.match(/^references\/([^/]+)$/);
    if (refMatch) {
      const refId = refMatch[1];
      const studio = await readStudioState(found.absDir, taskId);
      const idx = studio.references.findIndex((r) => r.id === refId);
      if (idx < 0) {
        sendJson(res, 404, { error: '未找到该对标视频记录' });
        return true;
      }

      if (req.method === 'PATCH') {
        const body = await readJsonBody(req);
        const prev = studio.references[idx];
        studio.references[idx] = {
          ...prev,
          title: body.title !== undefined ? String(body.title).trim().slice(0, 140) : prev.title,
          author: body.author !== undefined ? String(body.author).trim() : prev.author,
          platform: body.platform && PLATFORM_MAP.has(body.platform) ? body.platform : prev.platform,
          url: body.url !== undefined ? extractFirstUrl(body.url) : prev.url,
          note: body.note !== undefined ? String(body.note).trim() : prev.note,
          selectedForBreakdown: body.selectedForBreakdown !== undefined
            ? Boolean(body.selectedForBreakdown)
            : Boolean(prev.selectedForBreakdown)
        };
        const saved = await writeStudioState(found.absDir, studio);
        sendJson(res, 200, { ok: true, reference: saved.references[idx], studio: saved });
        return true;
      }

      if (req.method === 'DELETE') {
        const [removed] = studio.references.splice(idx, 1);
        for (const rel of [removed.fileRelPath, removed.infoRelPath]) {
          if (!rel) continue;
          const abs = path.resolve(found.absDir, rel);
          if (isInsideDir(found.absDir, abs) && (await exists(abs))) {
            await fs.rm(abs, { force: true });
          }
        }
        const bdDir = path.resolve(found.absDir, '03_拆解拉片', sanitizeFileName(refId));
        if (isInsideDir(found.absDir, bdDir) && (await exists(bdDir))) {
          await fs.rm(bdDir, { recursive: true, force: true });
        }
        const saved = await writeStudioState(found.absDir, studio);
        sendJson(res, 200, { ok: true, studio: saved });
        return true;
      }
    }

    // POST /api/video/projects/:id/references/:refId/breakdown (start async breakdown job)
    const bdStartMatch = rest.match(/^references\/([^/]+)\/breakdown$/);
    if (req.method === 'POST' && bdStartMatch) {
      const refId = bdStartMatch[1];
      const studio = await readStudioState(found.absDir, taskId);
      const refItem = studio.references.find((r) => r.id === refId);
      if (!refItem) {
        sendJson(res, 404, { error: '未找到该对标视频' });
        return true;
      }
      if (!refItem.fileRelPath) {
        sendJson(res, 400, { error: '该对标视频仅有链接，暂无本地视频文件，无法拆解' });
        return true;
      }

      const jobId = `job_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const job = {
        id: jobId,
        type: 'breakdown',
        taskId,
        refId,
        platform: refItem.platform,
        url: refItem.title || refItem.url,
        status: 'running',
        progress: 5,
        phase: '准备拆解任务...',
        logs: [],
        error: '',
        breakdown: null,
        createdAt: nowIso(),
        updatedAt: nowIso()
      };
      jobs.set(jobId, job);

      refItem.breakdownStatus = 'running';
      await writeStudioState(found.absDir, studio);

      // Run async pipeline in background
      (async () => {
        try {
          const bd = await runFullBreakdownPipeline({
            toolsDir,
            exists,
            aiBus,
            project: found.task,
            projectAbsDir: found.absDir,
            reference: refItem,
            onProgress: (pct, phase, logLine) => {
              job.progress = pct;
              if (phase) job.phase = phase;
              if (logLine) trimJobLogs(job, logLine);
              job.updatedAt = nowIso();
            }
          });

          const latestStudio = await readStudioState(found.absDir, taskId);
          const latestRef = latestStudio.references.find((r) => r.id === refId);
          if (latestRef) {
            latestRef.breakdownStatus = 'done';
            latestRef.breakdownAt = nowIso();
            latestRef.shotCount = bd.shots.length;
            latestRef.selectedForBreakdown = true;
            await writeStudioState(found.absDir, latestStudio);
          }
          job.status = 'done';
          job.progress = 100;
          job.phase = '拆解拉片完成';
          job.breakdown = bd;
          job.updatedAt = nowIso();
        } catch (err) {
          const latestStudio = await readStudioState(found.absDir, taskId);
          const latestRef = latestStudio.references.find((r) => r.id === refId);
          if (latestRef) {
            latestRef.breakdownStatus = 'error';
            await writeStudioState(found.absDir, latestStudio);
          }
          job.status = 'error';
          job.error = err.message || '拆解失败';
          job.phase = '拆解失败';
          trimJobLogs(job, `ERROR: ${job.error}`);
          job.updatedAt = nowIso();
        }
      })();

      sendJson(res, 202, { ok: true, job });
      return true;
    }

    // Breakdown read / update / ai-analyze / srt / prompt
    const bdMatch = rest.match(/^breakdowns\/([^/]+)(?:\/(ai-analyze|srt|prompt))?$/);
    if (bdMatch) {
      const refId = sanitizeFileName(bdMatch[1]);
      const bdAction = bdMatch[2] || '';
      const bdDir = path.join(found.absDir, '03_拆解拉片', refId);
      const bdJsonPath = path.join(bdDir, 'breakdown.json');
      const studio = await readStudioState(found.absDir, taskId);
      const refItem = studio.references.find((r) => r.id === refId) || { id: refId };

      if (!(await exists(bdJsonPath))) {
        sendJson(res, 404, { error: '尚未生成该视频的拆解报告，请先点击「一键拆解」' });
        return true;
      }

      const breakdown = JSON.parse(await fs.readFile(bdJsonPath, 'utf8'));

      if (req.method === 'GET' && !bdAction) {
        sendJson(res, 200, { breakdown, reference: refItem });
        return true;
      }

      if (req.method === 'GET' && bdAction === 'srt') {
        const srtPath = path.join(bdDir, 'transcript.srt');
        const srtText = (await exists(srtPath)) ? await fs.readFile(srtPath, 'utf8') : '';
        res.writeHead(200, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(refId + '.srt')}`
        });
        res.end(srtText);
        return true;
      }

      if (req.method === 'GET' && bdAction === 'prompt') {
        const prompt = buildBreakdownPrompt({
          project: found.task,
          reference: refItem,
          duration: breakdown.duration,
          shots: breakdown.shots,
          fullText: breakdown.fullText
        });
        sendJson(res, 200, { prompt });
        return true;
      }

      if (req.method === 'PATCH' && !bdAction) {
        const body = await readJsonBody(req);
        if (typeof body.adopted === 'boolean') breakdown.adopted = body.adopted;
        if (body.aiAnalysis && typeof body.aiAnalysis === 'object') {
          breakdown.aiAnalysis = { ...(breakdown.aiAnalysis || {}), ...body.aiAnalysis, updatedAt: nowIso() };
        }
        if (Array.isArray(body.shots)) {
          for (const patch of body.shots) {
            const target = breakdown.shots.find((s) => s.index === Number(patch.index));
            if (target) {
              if (patch.shotType !== undefined) target.shotType = String(patch.shotType);
              if (patch.visualNote !== undefined) target.visualNote = String(patch.visualNote);
              if (patch.transcript !== undefined) target.transcript = String(patch.transcript);
            }
          }
        }
        breakdown.updatedAt = nowIso();
        await fs.writeFile(bdJsonPath, JSON.stringify(breakdown, null, 2), 'utf8');
        await fs.writeFile(path.join(bdDir, 'breakdown.md'), renderBreakdownMarkdown(breakdown, refItem), 'utf8');
        sendJson(res, 200, { ok: true, breakdown });
        return true;
      }

      if (req.method === 'POST' && bdAction === 'ai-analyze') {
        const framesDir = path.join(bdDir, 'frames');
        breakdown.aiAnalysis = await runAiAnalysisOnBreakdown({
          aiBus,
          project: found.task,
          reference: refItem,
          breakdown,
          framesDir
        });
        breakdown.updatedAt = nowIso();
        await fs.writeFile(bdJsonPath, JSON.stringify(breakdown, null, 2), 'utf8');
        await fs.writeFile(path.join(bdDir, 'breakdown.md'), renderBreakdownMarkdown(breakdown, refItem), 'utf8');
        sendJson(res, 200, { ok: true, breakdown });
        return true;
      }
    }

    return false;
  };
}
