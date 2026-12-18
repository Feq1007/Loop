import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

function execFileAsync(cmd, args, { timeoutMs = 120_000, shell = false } = {}) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    const child = spawn(cmd, args, { windowsHide: true, shell });
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try { child.kill(); } catch {}
        resolve({ ok: false, code: -1, stdout, stderr: `${stderr}\n[timeout ${timeoutMs}ms]`.trim() });
      }
    }, timeoutMs);
    child.stdout?.on('data', (c) => { stdout += c.toString('utf8'); });
    child.stderr?.on('data', (c) => { stderr += c.toString('utf8'); });
    child.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ ok: false, code: -1, stdout, stderr: err.message });
      }
    });
    child.on('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ ok: code === 0, code, stdout, stderr });
      }
    });
  });
}

function fmtSrtTime(sec) {
  const totalMs = Math.max(0, Math.round(Number(sec || 0) * 1000));
  const h = Math.floor(totalMs / 3_600_000);
  const m = Math.floor((totalMs % 3_600_000) / 60_000);
  const s = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function fmtClock(sec) {
  const s = Math.max(0, Math.round(Number(sec || 0)));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function buildSrtFromSegments(segments = []) {
  return segments
    .filter((seg) => String(seg.text || '').trim())
    .map((seg, i) => `${i + 1}\n${fmtSrtTime(seg.start)} --> ${fmtSrtTime(seg.end)}\n${String(seg.text).trim()}`)
    .join('\n\n');
}

export async function resolveToolCenterPaths(toolsDir, exists) {
  const ffmpegLocal = path.join(toolsDir, 'ffmpeg', 'bin', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
  const ffprobeLocal = path.join(toolsDir, 'ffmpeg', 'bin', process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe');
  const ffmpegBin = (await exists(ffmpegLocal)) ? ffmpegLocal : 'ffmpeg';
  const ffprobeBin = (await exists(ffprobeLocal)) ? ffprobeLocal : 'ffprobe';

  let sensevoiceDir = 'D:/Software/Tools/sensevice';
  const svToolJson = path.join(toolsDir, 'sensevoice-asr', 'tool.json');
  if (await exists(svToolJson)) {
    try {
      const meta = JSON.parse(await fs.readFile(svToolJson, 'utf8'));
      if (meta.externalPath) sensevoiceDir = meta.externalPath;
    } catch {}
  }

  const svExe = path.join(sensevoiceDir, 'llama-funasr-sensevoice.exe');
  const svVadExe = path.join(sensevoiceDir, 'llama-funasr-vad.exe');
  const svModelQ8 = path.join(sensevoiceDir, 'funasr-gguf', 'sensevoice-small-q8.gguf');
  const svModelF16 = path.join(sensevoiceDir, 'funasr-gguf', 'sensevoice-small-f16.gguf');
  const svVadModel = path.join(sensevoiceDir, 'funasr-gguf', 'fsmn-vad.gguf');

  const svModel = (await exists(svModelQ8)) ? svModelQ8 : ((await exists(svModelF16)) ? svModelF16 : '');
  const hasSenseVoice = (await exists(svExe)) && Boolean(svModel);
  const hasVad = (await exists(svVadExe)) && (await exists(svVadModel));

  return {
    ffmpegBin,
    ffprobeBin,
    sensevoice: {
      ok: hasSenseVoice,
      dir: sensevoiceDir,
      exe: svExe,
      model: svModel,
      vadExe: hasVad ? svVadExe : '',
      vadModel: (await exists(svVadModel)) ? svVadModel : ''
    }
  };
}

export async function probeMediaDuration(ffprobeBin, filePath) {
  const res = await execFileAsync(ffprobeBin, [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    filePath
  ], { timeoutMs: 8000, shell: ffprobeBin === 'ffprobe' && process.platform === 'win32' });
  if (!res.ok) return 0;
  const n = Number.parseFloat(res.stdout.trim());
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Detect scene cuts via ffmpeg scene filter and extract one keyframe per shot.
 */
async function detectShotsAndExtractFrames({ ffmpegBin, ffprobeBin, videoPath, framesDir, maxShots = 32, onLog }) {
  await fs.mkdir(framesDir, { recursive: true });
  const duration = (await probeMediaDuration(ffprobeBin, videoPath)) || 60;
  const shell = ffmpegBin === 'ffmpeg' && process.platform === 'win32';

  onLog?.(`视频总时长约 ${duration.toFixed(1)}s，开始检测镜头转场...`);
  const sceneRes = await execFileAsync(ffmpegBin, [
    '-hide_banner',
    '-i', videoPath,
    '-vf', "scale=320:-2,select='gt(scene,0.28)',showinfo",
    '-an',
    '-f', 'null',
    '-'
  ], { timeoutMs: 180_000, shell });

  const cuts = [0];
  const lines = `${sceneRes.stdout}\n${sceneRes.stderr}`.split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/pts_time:([0-9.]+)/);
    if (!m) continue;
    const t = Number.parseFloat(m[1]);
    if (Number.isFinite(t) && t - cuts[cuts.length - 1] >= 1.2 && t < duration - 0.5) {
      cuts.push(Number(t.toFixed(2)));
    }
  }

  // Fallback / enrichment when video has too few scene cuts (e.g. talking head / slides)
  if ((cuts.length < 6 || duration / cuts.length > 60) && duration >= 12) {
    const targetCount = duration > 120
      ? Math.min(16, Math.max(6, Math.floor(duration / 50)))
      : Math.min(12, Math.max(4, Math.floor(duration / 8)));
    const step = duration / targetCount;
    const uniform = [];
    for (let i = 0; i < targetCount; i++) {
      uniform.push(Number((i * step).toFixed(2)));
    }
    cuts.splice(0, cuts.length, ...uniform);
    onLog?.(`转场较少或间隔较长，按 ${step.toFixed(1)}s 均匀切分为 ${cuts.length} 个分析段落`);
  } else {
    onLog?.(`检测到 ${cuts.length} 个镜头起点`);
  }

  // Merge overly dense cuts if exceeding maxShots
  let finalCuts = cuts;
  if (finalCuts.length > maxShots) {
    const stride = Math.ceil(finalCuts.length / maxShots);
    finalCuts = finalCuts.filter((_, idx) => idx % stride === 0);
  }

  const shots = [];
  for (let i = 0; i < finalCuts.length; i++) {
    const start = finalCuts[i];
    const end = i + 1 < finalCuts.length ? finalCuts[i + 1] : Number(duration.toFixed(2));
    const mid = Number((start + Math.min(0.6, Math.max(0.05, (end - start) * 0.35))).toFixed(2));
    const frameName = `shot_${String(i + 1).padStart(3, '0')}.jpg`;
    const frameAbs = path.join(framesDir, frameName);

    await execFileAsync(ffmpegBin, [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-ss', String(mid),
      '-i', videoPath,
      '-vframes', '1',
      '-vf', 'scale=640:-2',
      '-q:v', '4',
      frameAbs
    ], { timeoutMs: 20_000, shell });

    shots.push({
      index: i + 1,
      start,
      end,
      duration: Number((end - start).toFixed(2)),
      frameFile: frameName,
      shotType: '',
      transcript: '',
      visualNote: ''
    });
  }

  return { duration, shots };
}

/**
 * Transcribe audio aligned to shot boundaries using SenseVoice GGUF (tool center).
 */
export async function transcribeWithSenseVoice({ tools, mediaPath, shots = [], onLog }) {
  if (!tools.sensevoice?.ok) {
    throw new Error('工具中心 sensevoice-asr 未就绪（缺少 llama-funasr-sensevoice.exe 或 GGUF 模型）');
  }
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wp-sv-'));
  const shellFfmpeg = tools.ffmpegBin === 'ffmpeg' && process.platform === 'win32';
  const fullWav = path.join(tmpDir, 'full_16k.wav');

  try {
    onLog?.('提取 16kHz 单声道音频...');
    const extRes = await execFileAsync(tools.ffmpegBin, [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-i', mediaPath,
      '-vn', '-ar', '16000', '-ac', '1',
      fullWav
    ], { timeoutMs: 60_000, shell: shellFfmpeg });
    if (!extRes.ok) {
      throw new Error(`ffmpeg 音频提取失败：${extRes.stderr || '可能该视频无音轨'}`);
    }

    // Build chunk windows (use larger chunks for long videos so model loads fewer times, single worker avoids CPU thrashing)
    const durTotal = (Array.isArray(shots) && shots.length > 0)
      ? shots[shots.length - 1].end
      : ((await probeMediaDuration(tools.ffprobeBin, fullWav)) || 30);
    const maxChunkSec = durTotal > 180 ? 90 : 30;
    const windows = [];
    if (Array.isArray(shots) && shots.length > 0) {
      let curStart = shots[0].start;
      let curEnd = shots[0].end;
      for (let i = 1; i < shots.length; i++) {
        if (shots[i].end - curStart <= maxChunkSec) {
          curEnd = shots[i].end;
        } else {
          for (let t = curStart; t < curEnd; t += maxChunkSec) {
            windows.push({ start: t, end: Math.min(curEnd, t + maxChunkSec) });
          }
          curStart = shots[i].start;
          curEnd = shots[i].end;
        }
      }
      for (let t = curStart; t < curEnd; t += maxChunkSec) {
        windows.push({ start: t, end: Math.min(curEnd, t + maxChunkSec) });
      }
    } else {
      for (let t = 0; t < durTotal; t += maxChunkSec) {
        windows.push({ start: t, end: Math.min(durTotal, t + maxChunkSec) });
      }
    }

    const segments = new Array(windows.length).fill(null);
    let doneCount = 0;
    let cursor = 0;
    const concurrency = 1;

    async function worker() {
      while (cursor < windows.length) {
        const idx = cursor++;
        const w = windows[idx];
        const segDur = Math.max(0.3, w.end - w.start);
        const segWav = path.join(tmpDir, `seg_${idx}.wav`);
        await execFileAsync(tools.ffmpegBin, [
          '-y', '-hide_banner', '-loglevel', 'error',
          '-ss', String(w.start),
          '-t', String(segDur),
          '-i', fullWav,
          segWav
        ], { timeoutMs: 20_000, shell: shellFfmpeg });

        const svArgs = ['-m', tools.sensevoice.model, '-a', segWav];
        if (tools.sensevoice.vadModel) {
          svArgs.push('--vad', tools.sensevoice.vadModel);
        }
        const svRes = await execFileAsync(tools.sensevoice.exe, svArgs, { timeoutMs: 120_000 });
        const textLines = svRes.stdout
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l && !l.startsWith('[sensevoice]') && !l.startsWith('[vad]'));
        const text = textLines.join(' ').trim();
        if (text) {
          segments[idx] = { start: Number(w.start.toFixed(2)), end: Number(w.end.toFixed(2)), text };
        }
        doneCount++;
        onLog?.(`ASR 语音识别进度：${doneCount}/${windows.length}`);
      }
    }

    await Promise.all(Array.from({ length: Math.min(concurrency, windows.length) }, () => worker()));
    const compactSegments = segments.filter(Boolean);
    const fullText = compactSegments.map((s) => s.text).join('\n');
    const srt = buildSrtFromSegments(compactSegments);
    return { engine: 'sensevoice-asr', segments: compactSegments, fullText, srt };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

export function buildBreakdownPrompt({ project, reference, duration, shots, fullText }) {
  const shotLines = shots.map((s) =>
    `#${s.index} [${fmtClock(s.start)}-${fmtClock(s.end)}, ${s.duration}s] 台词: ${s.transcript || '（无语音/画面转场）'}`
  ).join('\n');

  return `你是一位资深短视频导演与爆款拉片专家。请根据以下对标视频的镜头时间轴与口播逐字稿，输出一份可直接指导复刻创作的深度拉片报告。

【项目背景】
- 当前创作项目：${project?.title || ''}
- 目标：${project?.goal || '未指定'}
- 对标视频：${reference?.title || ''}（平台: ${reference?.platform || ''}，时长: ${Math.round(duration || 0)}s）

【镜头与逐字稿时间轴】
${shotLines}

【完整口播逐字稿】
${fullText || '（暂无逐字稿）'}

请严格返回如下 JSON（不要包含多余说明）：
{
  "hookAnalysis": "前3-5秒钩子拆解（为什么能留住人）",
  "structureSummary": "整体叙事结构与节奏段落划分",
  "pacingStyle": "剪辑节奏、镜头切换频率与情绪起伏特点",
  "reusableFormula": "可套用到本项目的一句话爆款公式与结构模板",
  "keyTakeaways": ["要点1", "要点2", "要点3"],
  "shotNotes": [
    { "index": 1, "shotType": "特写/中景/录屏/字幕卡等", "visualNote": "该镜头的作用与借鉴点" }
  ]
}`;
}

function parseJsonSafe(rawText = '') {
  const s = String(rawText || '').trim();
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : s;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try { return JSON.parse(candidate.slice(start, end + 1)); } catch {}
    }
    return null;
  }
}

export async function runAiAnalysisOnBreakdown({ aiBus, project, reference, breakdown, framesDir }) {
  if (!aiBus) throw new Error('AI 总线未初始化');
  const prompt = buildBreakdownPrompt({
    project,
    reference,
    duration: breakdown.duration,
    shots: breakdown.shots,
    fullText: breakdown.fullText
  });

  // Sample up to 4 keyframes if vision capability is configured
  const cfg = await aiBus.readConfig();
  const visionCap = cfg?.capabilities?.vision;
  const hasVision = Boolean(visionCap?.enabled && (visionCap.apiKey || cfg.apiKey));
  const images = [];
  if (hasVision && breakdown.shots?.length) {
    const picks = [0, Math.floor(breakdown.shots.length * 0.25), Math.floor(breakdown.shots.length * 0.6), breakdown.shots.length - 1];
    const seen = new Set();
    for (const idx of picks) {
      const s = breakdown.shots[idx];
      if (!s || seen.has(s.frameFile)) continue;
      seen.add(s.frameFile);
      const abs = path.join(framesDir, s.frameFile);
      try {
        const buf = await fs.readFile(abs);
        images.push({ mimeType: 'image/jpeg', base64: buf.toString('base64') });
      } catch {}
    }
  }

  const cap = images.length ? 'vision' : 'llm.structured';
  const result = await aiBus.invoke(cap, {
    systemPrompt: '你是短视频导演与爆款拉片专家，必须输出合法 JSON。',
    prompt,
    images,
    jsonMode: !images.length
  });

  const parsed = parseJsonSafe(result.text);
  if (!parsed) {
    return {
      status: 'done',
      model: `${result.provider}/${result.model}`,
      hookAnalysis: result.text.slice(0, 600),
      structureSummary: '',
      pacingStyle: '',
      reusableFormula: '',
      keyTakeaways: [],
      rawText: result.text,
      updatedAt: new Date().toISOString()
    };
  }

  if (Array.isArray(parsed.shotNotes)) {
    for (const sn of parsed.shotNotes) {
      const shot = breakdown.shots.find((x) => x.index === Number(sn.index));
      if (shot) {
        if (sn.shotType) shot.shotType = String(sn.shotType);
        if (sn.visualNote) shot.visualNote = String(sn.visualNote);
      }
    }
  }

  return {
    status: 'done',
    model: `${result.provider}/${result.model}`,
    hookAnalysis: String(parsed.hookAnalysis || ''),
    structureSummary: String(parsed.structureSummary || ''),
    pacingStyle: String(parsed.pacingStyle || ''),
    reusableFormula: String(parsed.reusableFormula || ''),
    keyTakeaways: Array.isArray(parsed.keyTakeaways) ? parsed.keyTakeaways.map((x) => String(x)) : [],
    updatedAt: new Date().toISOString()
  };
}

export function renderBreakdownMarkdown(breakdown, reference) {
  const ai = breakdown.aiAnalysis || {};
  const lines = [
    `# 🔬 对标拉片报告：${reference?.title || breakdown.refId}`,
    '',
    `- **平台**：${reference?.platform || '-'} | **时长**：${Math.round(breakdown.duration || 0)}s | **镜头数**：${breakdown.shots?.length || 0}`,
    `- **来源链接**：${reference?.url || '本地导入'}`,
    `- **拆解时间**：${breakdown.updatedAt || ''}`,
    ''
  ];

  if (ai.reusableFormula || ai.hookAnalysis) {
    lines.push('## 🤖 AI 拉片洞察', '');
    if (ai.reusableFormula) lines.push(`- **可复用公式**：${ai.reusableFormula}`);
    if (ai.hookAnalysis) lines.push(`- **开头钩子**：${ai.hookAnalysis}`);
    if (ai.structureSummary) lines.push(`- **叙事结构**：${ai.structureSummary}`);
    if (ai.pacingStyle) lines.push(`- **剪辑节奏**：${ai.pacingStyle}`);
    if (Array.isArray(ai.keyTakeaways) && ai.keyTakeaways.length) {
      lines.push('', '### 核心借鉴点', ...ai.keyTakeaways.map((k) => `- ${k}`));
    }
    lines.push('');
  }

  lines.push('## 🎞 分镜时间轴', '');
  lines.push('| # | 时间段 | 景别/标签 | 口播台词 | 拉片笔记 |');
  lines.push('| --- | --- | --- | --- | --- |');
  for (const s of breakdown.shots || []) {
    const cleanText = String(s.transcript || '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
    const cleanNote = String(s.visualNote || '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
    lines.push(`| ${s.index} | ${fmtClock(s.start)}-${fmtClock(s.end)} | ${s.shotType || '-'} | ${cleanText || '-'} | ${cleanNote || '-'} |`);
  }

  if (breakdown.fullText) {
    lines.push('', '## 📝 完整逐字稿', '', breakdown.fullText);
  }
  return lines.join('\n');
}

export async function runFullBreakdownPipeline({
  toolsDir,
  exists,
  aiBus,
  project,
  projectAbsDir,
  reference,
  onProgress
}) {
  const refId = reference.id;
  if (!reference.fileRelPath) {
    throw new Error('该对标条目仅有链接，尚未下载本地视频文件，无法拆解');
  }
  const videoPath = path.resolve(projectAbsDir, reference.fileRelPath);
  if (!(await exists(videoPath))) {
    throw new Error('本地视频文件不存在，请重新拉取或上传');
  }

  const tools = await resolveToolCenterPaths(toolsDir, exists);
  const bdDir = path.join(projectAbsDir, '03_拆解拉片', refId);
  const framesDir = path.join(bdDir, 'frames');
  await fs.mkdir(framesDir, { recursive: true });

  onProgress?.(10, '正在检测镜头切分与抽帧...', '初始化拆解目录');
  const { duration, shots } = await detectShotsAndExtractFrames({
    ffmpegBin: tools.ffmpegBin,
    ffprobeBin: tools.ffprobeBin,
    videoPath,
    framesDir,
    onLog: (msg) => onProgress?.(28, '正在切分镜头与抽帧...', msg)
  });

  let transcriptSegments = [];
  let fullText = '';
  let srt = '';
  let asrEngine = 'none';

  if (tools.sensevoice.ok) {
    onProgress?.(45, '正在用 SenseVoice 进行语音识别...', '调用工具中心 sensevoice-asr');
    try {
      const asrOut = await transcribeWithSenseVoice({
        tools,
        mediaPath: videoPath,
        shots,
        onLog: (msg) => onProgress?.(65, 'SenseVoice 语音识别中...', msg)
      });
      transcriptSegments = asrOut.segments;
      fullText = asrOut.fullText;
      srt = asrOut.srt;
      asrEngine = asrOut.engine;

      // Map transcript segments back to each shot
      for (const shot of shots) {
        const matched = transcriptSegments.filter(
          (seg) => seg.end > shot.start + 0.1 && seg.start < shot.end - 0.1
        );
        shot.transcript = matched.map((m) => m.text).join(' ').trim();
      }
    } catch (err) {
      onLogFallback(onProgress, `ASR 识别跳过：${err.message}`);
    }
  } else {
    onProgress?.(70, '未检测到 sensevoice-asr 模型，跳过语音识别', '已保留镜头与关键帧');
  }

  const breakdown = {
    schemaVersion: 1,
    refId,
    duration,
    asrEngine,
    shots,
    transcriptSegments,
    fullText,
    adopted: false,
    aiAnalysis: {
      status: 'pending',
      hookAnalysis: '',
      structureSummary: '',
      pacingStyle: '',
      reusableFormula: '',
      keyTakeaways: []
    },
    updatedAt: new Date().toISOString()
  };

  // Optional AI analysis if configured
  if (aiBus) {
    const cfg = await aiBus.readConfig();
    const hasKey = Boolean(cfg.apiKey || cfg.capabilities?.llm?.apiKey || cfg.capabilities?.vision?.apiKey || cfg.provider === 'ollama');
    if (hasKey) {
      onProgress?.(85, '正在调用 AI 生成拉片洞察...', '分析 Hook、结构与可复用公式');
      try {
        breakdown.aiAnalysis = await runAiAnalysisOnBreakdown({
          aiBus,
          project,
          reference,
          breakdown,
          framesDir
        });
      } catch (err) {
        breakdown.aiAnalysis = {
          status: 'skipped',
          error: err.message,
          hookAnalysis: '',
          structureSummary: '',
          pacingStyle: '',
          reusableFormula: '',
          keyTakeaways: []
        };
        onProgress?.(92, 'AI 分析未完成（可稍后补跑）', `AI 跳过：${err.message}`);
      }
    } else {
      breakdown.aiAnalysis.status = 'unconfigured';
      onProgress?.(92, '基础拆解完成（未配置 AI Key，可一键复制 Prompt）', '未检测到 AI Key，跳过自动分析');
    }
  }

  if (srt) {
    await fs.writeFile(path.join(bdDir, 'transcript.srt'), srt, 'utf8');
  }
  await fs.writeFile(path.join(bdDir, 'breakdown.json'), JSON.stringify(breakdown, null, 2), 'utf8');
  await fs.writeFile(path.join(bdDir, 'breakdown.md'), renderBreakdownMarkdown(breakdown, reference), 'utf8');

  onProgress?.(100, '拆解拉片完成', `共 ${shots.length} 个镜头，ASR=${asrEngine}`);
  return breakdown;
}

function onLogFallback(onProgress, msg) {
  onProgress?.(75, '语音识别已跳过，继续保存镜头拆解...', msg);
}
