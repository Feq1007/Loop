import http from 'node:http';
import crypto from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { serveStaticFile } from './core/static.mjs';
import { createWorkspaceStore } from './core/store.mjs';
import { createJobRunner } from './core/job-runner.mjs';
import { createAiBus } from './core/ai-bus.mjs';
import { createPluginLoader } from './core/plugin-loader.mjs';
import { createVideoStudioRouter } from './core/video-studio.mjs';
import { resolveToolCenterPaths, transcribeWithSenseVoice } from './core/video-breakdown.mjs';

const __filename = fileURLToPath(import.meta.url);
const ROOT_DIR = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3890);
const AI_CONFIG_PATH = path.join(ROOT_DIR, 'ai-config.json');
const PLUGINS_DIR = path.join(ROOT_DIR, 'plugins');
const PERSONAL_DIR = path.join(ROOT_DIR, '00_个人看板');
const PERSONAL_PROFILE_PATH = path.join(PERSONAL_DIR, 'profile.json');
const PERSONAL_README_PATH = path.join(PERSONAL_DIR, 'README.md');
const PERSONAL_PHOTOS_DIR = path.join(PERSONAL_DIR, 'photos');
const PERSONAL_VIDEOS_DIR = path.join(PERSONAL_DIR, 'videos');
const PERSONAL_FAVORITES_DIR = path.join(PERSONAL_DIR, 'favorites');
const PERSONAL_THUMBS_DIR = path.join(PERSONAL_DIR, '.thumbs');
const TOOLS_DIR = path.join(ROOT_DIR, '10_工具目录');
const ASSETS_DIR = path.join(ROOT_DIR, '11_素材中心');
const ASSETS_META_PATH = path.join(ASSETS_DIR, 'assets-meta.json');
const ASSETS_README_PATH = path.join(ASSETS_DIR, 'README.md');
const ASSETS_THUMBS_DIR = path.join(ASSETS_DIR, '.thumbs');
const WEALTH_LEDGER_DIR = path.join(ROOT_DIR, '08_财富记录', '_ledger');
const READING_LIBRARY_DIR = path.join(ROOT_DIR, '02_阅读计划', '_library');
const FOLIATE_DIR = path.join(TOOLS_DIR, 'foliate-js');
const THREE_R187_DIR = path.join(ASSETS_DIR, '06_开源项目与代码模板', 'video-github-repos', 'github-repos', 'upstream', 'three.js');
const ECHARTS_DIST_PATH = path.join(TOOLS_DIR, 'bill-tools', 'node_modules', 'echarts', 'dist', 'echarts.min.js');

let _billToolsPromise = null;
function getBillTools() {
  if (!_billToolsPromise) {
    _billToolsPromise = import('./10_工具目录/bill-tools/src/index.mjs');
  }
  return _billToolsPromise;
}

let _readingToolsPromise = null;
function getReadingTools() {
  if (!_readingToolsPromise) {
    _readingToolsPromise = import('./10_工具目录/reading-tools/src/index.mjs');
  }
  return _readingToolsPromise;
}

export const CATEGORIES = [
  {
    id: 'idea',
    dir: '01_idea记录',
    name: 'idea记录',
    prefix: 'IDEA',
    icon: '💡',
    color: '#c27803',
    description: '快速记录临时灵感，与 AI 发散探讨，沉淀结论并一键转化为正式任务',
    subfolders: ['01_灵感草稿', '02_参考资料'],
    defaultClosure: [
      '明确核心价值与可行性评估',
      '决定归档或转化为正式执行任务'
    ],
    quickPrompts: [
      '请基于当前灵感帮我从 3 个意想不到的角度做头脑风暴发散',
      '请扮演挑剔的产品评审，指出这个 Idea 最大的 3 个风险和盲点',
      '请帮我把这个 Idea 拆解成最小可行原型（MVP）的 5 个执行步骤',
      '请总结我们目前讨论的核心共识，提炼 3 条关键结论'
    ]
  },
  {
    id: 'read',
    dir: '02_阅读计划',
    name: '阅读计划',
    prefix: 'READ',
    icon: '📚',
    color: '#2563eb',
    description: '管理每一次书籍、论文或长文阅读任务，沉淀笔记与输出',
    subfolders: ['01_电子书与原文', '02_阅读笔记', '03_输出书评'],
    defaultClosure: [
      '完成全书或目标章节阅读',
      '整理核心笔记与关键摘录',
      '输出至少 1 篇读后总结或行动清单'
    ],
    quickPrompts: [
      '请根据目前的阅读笔记，帮我梳理本书的核心逻辑框架',
      '请针对当前阅读内容，提出 3 个值得深入思考的批判性问题',
      '请帮我将这些阅读摘录转化为 3 条可落地的日常行动建议'
    ]
  },
  {
    id: 'video',
    dir: '03_视频制作',
    name: '视频制作',
    prefix: 'VID',
    icon: '🎬',
    color: '#dc2626',
    description: '跟踪每个视频的脚本、素材、工程与成片产物',
    subfolders: ['01_文案脚本', '02_素材', '03_工程文件', '04_成片产物'],
    defaultClosure: [
      '完成文案脚本与分镜确认',
      '完成素材收集、剪辑、配音与字幕',
      '导出成片产物并完成发布或归档'
    ],
    quickPrompts: [
      '请帮我为这个视频构思 3 个前 5 秒强吸引力的开头 Hook',
      '请审阅当前脚本草稿，优化口播节奏与信息密度',
      '请为这个视频设计 5 个高点击率标题和封面视觉建议'
    ]
  },
  {
    id: 'game',
    dir: '04_游戏制作',
    name: '游戏制作',
    prefix: 'GAME',
    icon: '🎮',
    color: '#7c3aed',
    description: '管理游戏策划、源码、美术音效与构建版本',
    subfolders: ['01_策划设计', '02_源码', '03_美术音效资源', '04_构建产物'],
    defaultClosure: [
      '完成核心玩法设计与原型验证',
      '完成可玩版本开发与核心测试',
      '产出可运行构建包与版本复盘'
    ],
    quickPrompts: [
      '请帮我梳理这个游戏的核心循环（Core Loop）与爽点设计',
      '请帮我检查当前机制是否有数值膨胀或策略单调的风险',
      '请为最小可玩 Demo（Vertical Slice）列出资源与开发优先级'
    ]
  },
  {
    id: 'dev',
    dir: '05_开发计划',
    name: '开发计划',
    prefix: 'DEV',
    icon: '💻',
    color: '#0f766e',
    description: '管理软件工程、工具开发与技术实验项目',
    subfolders: ['01_需求与设计', '02_源码', '03_测试与文档', '04_发布产物'],
    defaultClosure: [
      '完成需求设计与核心功能开发',
      '通过功能测试与关键边界检查',
      '完成打包部署与使用文档更新'
    ],
    quickPrompts: [
      '请帮我评审当前需求与技术方案，指出潜在边界条件',
      '请帮我将当前开发目标拆解为清晰的里程碑与测试用例',
      '请帮我起草一份清晰的项目架构与使用文档大纲'
    ]
  },
  {
    id: 'growth',
    dir: '06_个人成长',
    name: '个人成长',
    prefix: 'GROW',
    icon: '🌱',
    color: '#15803d',
    description: '沉淀个人成长素材、习惯养成与阶段复盘',
    subfolders: ['01_成长素材', '02_复盘日记', '03_行动沉淀'],
    defaultClosure: [
      '完成阶段素材整理或实践打卡',
      '输出可复用的个人方法论或复盘总结'
    ],
    quickPrompts: [
      '请帮我基于最近的复盘素材，提炼出 3 个最值得坚持的正向习惯',
      '请用结构化复盘框架（目标-结果-分析-改进）帮我梳理进展'
    ]
  },
  {
    id: 'finance',
    dir: '07_金融学习',
    name: '金融学习',
    prefix: 'FIN',
    icon: '📈',
    color: '#4338ca',
    description: '金融知识体系学习、策略研究与回测实验',
    subfolders: ['01_学习资料', '02_实验数据与回测', '03_实验报告'],
    defaultClosure: [
      '完成理论学习或策略假设梳理',
      '完成实验/回测并记录真实数据',
      '输出风险评估与实验结论报告'
    ],
    quickPrompts: [
      '请帮我检查当前策略假设可能存在的幸存者偏差或过拟合风险',
      '请帮我设计一个严谨的对照组与回测评估指标清单'
    ]
  },
  {
    id: 'wealth',
    dir: '08_财富记录',
    name: '财富记录',
    prefix: 'WLTH',
    icon: '💰',
    color: '#b45309',
    description: '管理月度/专项每日账单流水与储蓄规划',
    subfolders: ['01_账单凭证', '02_月度复盘'],
    defaultClosure: [
      '完成周期内每日收支账单核对',
      '核对储蓄规划达成率并完成复盘'
    ],
    quickPrompts: [
      '请结合我的收支目标，给出本周期的预算分配与储蓄优化建议',
      '请帮我起草本周期的财务复盘模板'
    ]
  },
  {
    id: 'other',
    dir: '09_其他',
    name: '其他',
    prefix: 'MISC',
    icon: '📦',
    color: '#475569',
    description: '暂未归类的临时或综合任务，后续可随时拆分迁移',
    subfolders: ['01_资料', '02_产物'],
    defaultClosure: [
      '达成预设任务目标',
      '整理产出物并完成归档'
    ],
    quickPrompts: [
      '请帮我梳理这个任务的推进步骤与交付验收标准',
      '请判断这个任务是否适合归入更具体的分类或拆分子任务'
    ]
  }
];

const CATEGORY_BY_DIR = new Map(CATEGORIES.map((c) => [c.dir, c]));

const STATUS_LABELS = {
  todo: '待启动',
  in_progress: '进行中',
  done: '已完成',
  archived: '已搁置/放弃'
};

const RESERVED_CATEGORY_SUBDIRS = new Set(['.skills', 'skill', '_ledger', '_library']);
const TEXT_EXTS = new Set([
  '.md', '.txt', '.json', '.csv', '.yaml', '.yml', '.js', '.mjs', '.ts',
  '.py', '.html', '.css', '.xml', '.ini', '.toml', '.sh', '.ps1', '.bat', '.sql', '.log'
]);
const MIME_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4v': 'video/x-m4v',
  '.ogg': 'video/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.zip': 'application/zip',
  '.epub': 'application/epub+zip',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
};

function nowIso() {
  return new Date().toISOString();
}

function getYearMonth() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}${m}`;
}

function sanitizeFolderPart(input) {
  return String(input || '未命名')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 48) || '未命名';
}

function sanitizeFileName(input) {
  return String(input || 'untitled.md')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .slice(0, 120) || 'untitled.md';
}

function isInsideDir(baseDir, targetPath) {
  const rel = path.relative(path.resolve(baseDir), path.resolve(targetPath));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function isInsideRoot(targetPath) {
  return isInsideDir(ROOT_DIR, targetPath);
}

async function exists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function ensureBaseDirectories() {
  for (const cat of CATEGORIES) {
    const catPath = path.join(ROOT_DIR, cat.dir);
    await fs.mkdir(catPath, { recursive: true });
    await fs.mkdir(path.join(catPath, '.skills'), { recursive: true });
  }
  await fs.mkdir(TOOLS_DIR, { recursive: true });
  await fs.mkdir(path.join(TOOLS_DIR, '.skills'), { recursive: true });
  await fs.mkdir(WEALTH_LEDGER_DIR, { recursive: true });
  await ensurePersonalBoard();
  await ensureAssetLibrary();
}

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.svg']);
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.m4v', '.ogg']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.flac', '.aac', '.m4a', '.ogg', '.opus']);
const MODEL3D_EXTS = new Set(['.glb', '.gltf', '.obj', '.fbx', '.stl', '.blend', '.usdz', '.dae', '.ply']);
const LLM_EXTS = new Set(['.gguf', '.safetensors', '.bin', '.pt', '.pth', '.onnx', '.ckpt', '.lora', '.mlmodel']);

export const ASSET_CATEGORIES = [
  { id: 'video', dir: '01_视频素材', name: '视频素材', icon: '🎬', color: '#dc2626', desc: 'B-roll、转场、绿幕、片头与参考视频' },
  { id: 'audio', dir: '02_音频素材', name: '音频素材', icon: '🎵', color: '#7c3aed', desc: 'BGM、音效 SFX、配音与 TTS 音色样本' },
  { id: 'image', dir: '03_图像与贴图', name: '图像与贴图', icon: '🖼️', color: '#2563eb', desc: '图标、UI 素材、PBR 贴图、封面模板' },
  { id: 'model3d', dir: '04_3D与游戏模型', name: '3D与游戏模型', icon: '🧊', color: '#0f766e', desc: 'GLB/GLTF/OBJ/FBX/Blender 3D 模型与场景资产' },
  { id: 'llm', dir: '05_大语言与AI模型', name: '大语言与AI模型', icon: '🧠', color: '#c84b31', desc: '大语言模型 (GGUF/Ollama)、LoRA、视觉/语音开源权重' },
  { id: 'opensource', dir: '06_开源项目与代码模板', name: '开源项目素材', icon: '📦', color: '#b4690e', desc: '开源参考项目、Shader、字体库与脚手架' },
  { id: 'original', dir: '07_自创素材', name: '自创素材', icon: '✨', color: '#1e6b52', desc: '个人原创沉淀的品牌片头、音效、贴图与通用组件' }
];
const ASSET_CAT_BY_DIR = new Map(ASSET_CATEGORIES.map((c) => [c.dir, c]));

function inferAssetMediaType(ext, catId, isDir) {
  if (isDir) return catId === 'llm' ? 'llm' : (catId === 'opensource' ? 'opensource' : 'folder');
  if (VIDEO_EXTS.has(ext)) return 'video';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (MODEL3D_EXTS.has(ext)) return 'model3d';
  if (LLM_EXTS.has(ext)) return 'llm';
  return catId || 'other';
}

function renderAssetLibraryReadme(items, stats) {
  const byCat = ASSET_CATEGORIES.map((c) => {
    const list = items.filter((x) => x.category === c.dir);
    const lines = list.length
      ? list.slice(0, 30).map((x) => `- **${x.title}** (${x.sourceType === 'self' ? '自创' : (x.sourceType === 'opensource' ? '开源' : '商用/外部')}${x.specs ? ` · ${x.specs}` : ''}${x.license ? ` · ${x.license}` : ''})${x.sourceUrl ? ` [来源](${x.sourceUrl})` : ''}${x.note ? ` — ${x.note}` : ''}`).join('\n')
      : '- （暂无素材）';
    return `## ${c.icon} ${c.name} (${list.length})\n${lines}`;
  }).join('\n\n');

  return `# 11_素材中心 · 共享素材与模型库

> 本文件由 WorkPlatform 自动同步，方便 AI Agent 快速检索当前本地可用的视频、音频、3D 模型、大语言模型与开源素材。完整管理与扩展规范请阅读 [素材管理规范.md](素材管理规范.md)。

- **素材总数**：${stats.total}（本地文件/目录 ${stats.localCount} · 外部登记 ${stats.externalCount}）
- **自创素材**：${stats.selfCount} · **开源素材**：${stats.openSourceCount} · **大语言/AI 模型**：${stats.llmCount}

${byCat}
`;
}

async function readAssetMetaFile() {
  const def = { items: {}, externalItems: [], updatedAt: '' };
  if (!(await exists(ASSETS_META_PATH))) return def;
  try {
    const raw = JSON.parse(await fs.readFile(ASSETS_META_PATH, 'utf-8'));
    return {
      items: raw.items && typeof raw.items === 'object' ? raw.items : {},
      externalItems: Array.isArray(raw.externalItems) ? raw.externalItems : [],
      updatedAt: raw.updatedAt || ''
    };
  } catch {
    return def;
  }
}

async function ensureAssetLibrary() {
  await fs.mkdir(ASSETS_DIR, { recursive: true });
  await fs.mkdir(path.join(ASSETS_DIR, '.skills'), { recursive: true });
  await fs.mkdir(ASSETS_THUMBS_DIR, { recursive: true });
  for (const cat of ASSET_CATEGORIES) {
    await fs.mkdir(path.join(ASSETS_DIR, cat.dir), { recursive: true });
  }
  if (!(await exists(ASSETS_META_PATH))) {
    await fs.writeFile(ASSETS_META_PATH, JSON.stringify({ items: {}, externalItems: [], updatedAt: nowIso() }, null, 2), 'utf-8');
  }
}

async function scanAssetLibrary() {
  await ensureAssetLibrary();
  const metaStore = await readAssetMetaFile();
  const items = [];
  const tagSet = new Set();
  let totalBytes = 0;

  for (const cat of ASSET_CATEGORIES) {
    const catPath = path.join(ASSETS_DIR, cat.dir);
    const entries = await fs.readdir(catPath, { withFileTypes: true });
    for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      const fullPath = path.join(catPath, e.name);
      const stat = await fs.stat(fullPath);
      const isDir = e.isDirectory();
      const relPath = `${cat.dir}/${e.name}`;
      const ext = isDir ? '' : path.extname(e.name).toLowerCase();
      const m = metaStore.items[relPath] || {};
      const tags = Array.isArray(m.tags) ? m.tags.map((t) => String(t).trim()).filter(Boolean) : [];
      tags.forEach((t) => tagSet.add(t));
      const size = isDir ? 0 : stat.size;
      totalBytes += size;
      items.push({
        id: `local:${relPath}`,
        isExternal: false,
        isDir,
        relPath,
        localPath: fullPath,
        name: e.name,
        category: cat.dir,
        catId: cat.id,
        mediaType: inferAssetMediaType(ext, cat.id, isDir),
        ext,
        size,
        mtime: stat.mtime.toISOString(),
        title: m.title || (isDir ? e.name : e.name.replace(/\.[^.]+$/, '')),
        sourceType: m.sourceType || (cat.id === 'original' ? 'self' : 'opensource'),
        license: m.license || '',
        sourceUrl: m.sourceUrl || '',
        specs: m.specs || '',
        note: m.note || '',
        favorite: Boolean(m.favorite),
        tags
      });
    }
  }

  for (const extItem of metaStore.externalItems) {
    const cat = ASSET_CAT_BY_DIR.get(extItem.category) || ASSET_CATEGORIES[4];
    const tags = Array.isArray(extItem.tags) ? extItem.tags.map((t) => String(t).trim()).filter(Boolean) : [];
    tags.forEach((t) => tagSet.add(t));
    items.push({
      id: extItem.id,
      isExternal: true,
      isDir: false,
      relPath: '',
      localPath: extItem.localPath || '',
      name: extItem.title || '',
      category: cat.dir,
      catId: cat.id,
      mediaType: extItem.mediaType || cat.id,
      ext: '',
      size: Number(extItem.size) || 0,
      mtime: extItem.updatedAt || extItem.createdAt || nowIso(),
      title: extItem.title || '未命名素材',
      sourceType: extItem.sourceType || 'opensource',
      license: extItem.license || '',
      sourceUrl: extItem.sourceUrl || '',
      specs: extItem.specs || '',
      note: extItem.note || '',
      favorite: Boolean(extItem.favorite),
      tags
    });
  }

  items.sort((a, b) => Number(b.favorite) - Number(a.favorite) || (b.mtime || '').localeCompare(a.mtime || ''));
  const stats = {
    total: items.length,
    localCount: items.filter((x) => !x.isExternal).length,
    externalCount: items.filter((x) => x.isExternal).length,
    selfCount: items.filter((x) => x.sourceType === 'self').length,
    openSourceCount: items.filter((x) => x.sourceType === 'opensource').length,
    llmCount: items.filter((x) => x.catId === 'llm' || x.mediaType === 'llm').length,
    totalBytes
  };

  await fs.writeFile(ASSETS_README_PATH, renderAssetLibraryReadme(items, stats), 'utf-8');
  return {
    categories: ASSET_CATEGORIES,
    items,
    tags: Array.from(tagSet).sort((a, b) => a.localeCompare(b, 'zh-CN')),
    stats,
    dir: ASSETS_DIR
  };
}

function defaultPersonalProfile() {
  return {
    identity: {
      name: '我的个人档案',
      handle: 'Creator · Builder · Lifelong Learner',
      bio: '在这里记录我是谁、我看过的世界、喜欢的书与影像，以及让我进入心流的一切。',
      motto: '保持好奇，持续创造，认真生活。',
      mbti: 'INTJ',
      location: '',
      avatar: '',
      tags: ['终身学习', '长期主义', '独立创造'],
      values: ['真实与长期主义', '以作品表达自我', '保持开放与好奇心'],
      bigFive: {
        openness: 85,
        conscientiousness: 76,
        extraversion: 52,
        agreeableness: 72,
        stability: 78
      }
    },
    personalityAnalysis: {
      drivers: [],
      assumptions: [],
      tensions: [],
      insights: []
    },
    dossier: {
      goals: { shortTerm: [], longTerm: '', constraints: '', timeBlocks: [] },
      capabilities: [],
      cognition: [],
      aiPlaybook: { do: [], dont: [] }
    },
    culture: [],
    aesthetics: [],
    vitality: [],
    connections: [],
    favorites: [],
    mediaMeta: {},
    updatedAt: nowIso()
  };
}

function renderPersonalReadme(profile, photosCount = 0, videosCount = 0, favoriteFilesCount = 0) {
  const id = profile.identity || {};
  const bf = id.bigFive || {};
  const pa = profile.personalityAnalysis || {};
  const ds = profile.dossier || {};
  const goals = ds.goals || {};
  const playbook = ds.aiPlaybook || {};
  const formatPaList = (arr) => (Array.isArray(arr) && arr.length)
    ? arr.map((item) => `- **${item.title}**：${item.detail}`).join('\n')
    : '- （暂未添加）';
  const shortTermLines = (goals.shortTerm || []).length
    ? goals.shortTerm.map((g) => `- **${g.title}**：${g.detail}`).join('\n')
    : '- （暂未添加）';
  const timeBlockLines = (goals.timeBlocks || []).length
    ? goals.timeBlocks.map((t) => `- **${t.label}**：${t.detail}`).join('\n')
    : '- （暂未添加）';
  const capLines = (ds.capabilities || []).length
    ? ds.capabilities.map((c) => `- **${c.label}**：${c.detail}`).join('\n')
    : '- （暂未添加）';
  const cogLines = (ds.cognition || []).length
    ? ds.cognition.map((c) => `- **${c.title}**：${c.detail}`).join('\n')
    : '- （暂未添加）';
  const doLines = (playbook.do || []).length
    ? playbook.do.map((d) => `- **${d.title}**：${d.detail}`).join('\n')
    : '- （暂未添加）';
  const dontLines = (playbook.dont || []).length
    ? playbook.dont.map((d) => `- **${d.title}**：${d.detail}`).join('\n')
    : '- （暂未添加）';
  const cultureLines = (profile.culture || []).length
    ? profile.culture.map((c) => `- [${c.kind || 'book'}] **${c.title}**${c.creator ? ` (${c.creator})` : ''}${c.rating ? ` · ★${c.rating}` : ''}${c.note ? ` — ${c.note}` : ''}`).join('\n')
    : '- （暂未添加）';
  const aesLines = (profile.aesthetics || []).length
    ? profile.aesthetics.map((a) => `- [${a.domain || 'like'}] **${a.title}**${a.subtitle ? ` (${a.subtitle})` : ''}${a.note ? ` — ${a.note}` : ''}`).join('\n')
    : '- （暂未添加）';
  const vitLines = (profile.vitality || []).length
    ? profile.vitality.map((v) => `- [${v.kind || 'flow'}] **${v.title}**${v.frequency ? ` · ${v.frequency}` : ''}${v.note ? ` — ${v.note}` : ''}`).join('\n')
    : '- （暂未添加）';
  const connLines = (profile.connections || []).length
    ? profile.connections.map((c) => `- ${c.year ? `**${c.year}** · ` : ''}[${c.kind || 'milestone'}] **${c.title}**${c.role ? ` (${c.role})` : ''}${c.note ? ` — ${c.note}` : ''}`).join('\n')
    : '- （暂未添加）';
  const favLines = (profile.favorites || []).length
    ? profile.favorites.map((f) => {
        const ref = f.url ? ` (${f.url})` : (f.filePath ? ` (\`${f.filePath}\`)` : '');
        const tags = (f.tags || []).length ? ` [${f.tags.join(', ')}]` : '';
        return `- ${f.pinned ? '⭐ ' : ''}[${f.kind || 'website'}] **${f.title}**${ref}${tags}${f.note ? ` — ${f.note}` : ''}`;
      }).join('\n')
    : '- （暂未添加）';

  return `# 个人说明书（Personal User Manual）· ${id.name || '我'}

> 本文件由 WorkPlatform 个人看板自动同步，整合个人全维度档案、自我认知与 AI 协作指南，可供 AI Agent 快速理解我的背景、目标、思维方式、审美偏好与协作边界。

## 1. 身份与价值观（Identity & Values）
- **称呼 / 定位**：${id.name || ''} · ${id.handle || ''}
- **个人简介**：${id.bio || ''}
- **座右铭**：${id.motto || ''}
- **MBTI / 所在地**：${id.mbti || '未填'} / ${id.location || '未填'}
- **个人标签**：${(id.tags || []).join(' · ') || '无'}
- **核心价值观**：${(id.values || []).join(' / ') || '无'}
- **大五人格画像（0-100）**：开放性 ${bf.openness ?? 50} · 尽责性 ${bf.conscientiousness ?? 50} · 外向性 ${bf.extraversion ?? 50} · 宜人性 ${bf.agreeableness ?? 50} · 情绪稳定性 ${bf.stability ?? 50}

## 2. 核心目标、能力图谱与思维特征（Goals, Capabilities & Cognition）
### 短期目标（3–6 个月）
${shortTermLines}

### 长期愿景（1–3 年）
- ${goals.longTerm || '（暂未添加）'}

### 核心瓶颈与可用时间块
- **核心瓶颈**：${goals.constraints || '（暂未添加）'}
${timeBlockLines}

### 能力图谱与工作流
${capLines}

### 思维与决策特征
${cogLines}

## 3. AI 协作指南（AI Collaboration Playbook）
### 应该怎么做 (Do)
${doLines}

### 绝对不要做 (Don't)
${dontLines}

## 4. 个人性格深度分析（Personality & Self-Cognition）
### 核心驱动力与价值权重
${formatPaList(pa.drivers)}

### 暴露出的隐性假设
${formatPaList(pa.assumptions)}

### 思维盲区与内在张力
${formatPaList(pa.tensions)}

### 可沉淀的深层自我认知（AI 协作上下文）
${formatPaList(pa.insights)}

## 5. 精神食粮（书籍 / 影视 / 播客 / 金句）
${cultureLines}

## 6. 审美与个人喜好（音乐 / 美学 / 美食 / 旅行 / 好物 / 雷区）
${aesLines}

## 7. 时光影像档案（照片与视频）
- 已收录精选照片：${photosCount} 张（\`00_个人看板/photos/\`）
- 已收录个人视频：${videosCount} 段（\`00_个人看板/videos/\`）

## 8. 心流与能量来源（Vitality & Flow）
${vitLines}

## 9. 关系与人生高光（Connections & Milestones）
${connLines}

## 10. 我的收藏（文章 / 网站 / 视频 / 文件，本地收藏文件 ${favoriteFilesCount} 个）
${favLines}
`;
}

const _thumbQueue = [];
let _thumbActive = 0;
const THUMB_CONCURRENCY = 3;

function runThumbTask(fn) {
  return new Promise((resolve, reject) => {
    const run = async () => {
      _thumbActive++;
      try {
        resolve(await fn());
      } catch (err) {
        reject(err);
      } finally {
        _thumbActive--;
        if (_thumbQueue.length > 0) {
          const next = _thumbQueue.shift();
          next();
        }
      }
    };
    if (_thumbActive < THUMB_CONCURRENCY) run();
    else _thumbQueue.push(run);
  });
}

function execProcess(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { windowsHide: true, stdio: 'ignore' });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))));
  });
}

async function generateThumbnail(srcPath, outPath, width, isVideo) {
  await fs.mkdir(PERSONAL_THUMBS_DIR, { recursive: true });
  if (isVideo) {
    try {
      await execProcess('ffmpeg', ['-y', '-ss', '1', '-i', srcPath, '-frames:v', '1', '-vf', `scale=${width}:-2`, '-q:v', '4', outPath]);
      if (await exists(outPath)) return true;
    } catch {
      // retry at 0s for very short videos
    }
    try {
      await execProcess('ffmpeg', ['-y', '-ss', '0', '-i', srcPath, '-frames:v', '1', '-vf', `scale=${width}:-2`, '-q:v', '4', outPath]);
      return await exists(outPath);
    } catch {
      return false;
    }
  }
  const pyCode = [
    'import sys',
    'from PIL import Image, ImageOps',
    'src, dst, w = sys.argv[1], sys.argv[2], int(sys.argv[3])',
    'with Image.open(src) as im:',
    '    im = ImageOps.exif_transpose(im)',
    '    im.thumbnail((w, w))',
    '    if im.mode not in ("RGB", "L"):',
    '        im = im.convert("RGB")',
    '    im.save(dst, "JPEG", quality=80, optimize=True)'
  ].join('\n');
  try {
    await execProcess('python', ['-c', pyCode, srcPath, outPath, String(width)]);
    return await exists(outPath);
  } catch {
    return false;
  }
}

async function ensurePersonalBoard() {
  await fs.mkdir(PERSONAL_PHOTOS_DIR, { recursive: true });
  await fs.mkdir(PERSONAL_VIDEOS_DIR, { recursive: true });
  await fs.mkdir(PERSONAL_FAVORITES_DIR, { recursive: true });
  if (!(await exists(PERSONAL_PROFILE_PATH))) {
    const def = defaultPersonalProfile();
    await fs.writeFile(PERSONAL_PROFILE_PATH, JSON.stringify(def, null, 2), 'utf-8');
    await fs.writeFile(PERSONAL_README_PATH, renderPersonalReadme(def, 0, 0, 0), 'utf-8');
  }
}

async function scanPersonalFavoriteFiles() {
  await fs.mkdir(PERSONAL_FAVORITES_DIR, { recursive: true });
  const entries = await fs.readdir(PERSONAL_FAVORITES_DIR, { withFileTypes: true });
  const items = [];
  for (const e of entries) {
    if (!e.isFile() || e.name.startsWith('.')) continue;
    const fullPath = path.join(PERSONAL_FAVORITES_DIR, e.name);
    const stat = await fs.stat(fullPath);
    const ext = path.extname(e.name).toLowerCase();
    items.push({
      relPath: `favorites/${e.name}`,
      name: e.name,
      ext,
      size: stat.size,
      mtime: stat.mtime.toISOString()
    });
  }
  items.sort((a, b) => b.mtime.localeCompare(a.mtime));
  return items;
}

async function scanPersonalMedia(dir, prefix, allowedExts, mediaMeta = {}) {
  await fs.mkdir(dir, { recursive: true });
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const items = [];
  const albumSet = new Set();
  const tagSet = new Set();

  async function pushFile(fullPath, fileName, albumName) {
    const ext = path.extname(fileName).toLowerCase();
    if (!allowedExts.has(ext)) return;
    const stat = await fs.stat(fullPath);
    const relPath = albumName ? `${prefix}/${albumName}/${fileName}` : `${prefix}/${fileName}`;
    const meta = mediaMeta[relPath] || {};
    const tags = Array.isArray(meta.tags) ? meta.tags.map((t) => String(t).trim()).filter(Boolean) : [];
    tags.forEach((t) => tagSet.add(t));
    items.push({
      relPath,
      name: fileName,
      album: albumName || '',
      ext,
      size: stat.size,
      mtime: stat.mtime.toISOString(),
      title: meta.title || fileName.replace(/\.[^.]+$/, ''),
      date: meta.date || stat.mtime.toISOString().slice(0, 10),
      location: meta.location || '',
      caption: meta.caption || '',
      tags
    });
  }

  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const fullPath = path.join(dir, e.name);
    if (e.isDirectory()) {
      albumSet.add(e.name);
      const subEntries = await fs.readdir(fullPath, { withFileTypes: true });
      for (const sub of subEntries) {
        if (!sub.isFile() || sub.name.startsWith('.')) continue;
        await pushFile(path.join(fullPath, sub.name), sub.name, e.name);
      }
    } else if (e.isFile()) {
      await pushFile(fullPath, e.name, '');
    }
  }
  items.sort((a, b) => (b.date || b.mtime).localeCompare(a.date || a.mtime));
  return {
    items,
    albums: Array.from(albumSet).sort((a, b) => a.localeCompare(b, 'zh-CN')),
    tags: Array.from(tagSet).sort((a, b) => a.localeCompare(b, 'zh-CN'))
  };
}

async function readPersonalState() {
  await ensurePersonalBoard();
  let profile = defaultPersonalProfile();
  try {
    const raw = JSON.parse(await fs.readFile(PERSONAL_PROFILE_PATH, 'utf-8'));
    profile = {
      ...profile,
      ...raw,
      identity: {
        ...profile.identity,
        ...(raw.identity || {}),
        bigFive: { ...profile.identity.bigFive, ...((raw.identity && raw.identity.bigFive) || {}) }
      },
      personalityAnalysis: {
        drivers: Array.isArray(raw.personalityAnalysis?.drivers) ? raw.personalityAnalysis.drivers : [],
        assumptions: Array.isArray(raw.personalityAnalysis?.assumptions) ? raw.personalityAnalysis.assumptions : [],
        tensions: Array.isArray(raw.personalityAnalysis?.tensions) ? raw.personalityAnalysis.tensions : [],
        insights: Array.isArray(raw.personalityAnalysis?.insights) ? raw.personalityAnalysis.insights : []
      },
      dossier: {
        goals: {
          shortTerm: Array.isArray(raw.dossier?.goals?.shortTerm) ? raw.dossier.goals.shortTerm : [],
          longTerm: String(raw.dossier?.goals?.longTerm || ''),
          constraints: String(raw.dossier?.goals?.constraints || ''),
          timeBlocks: Array.isArray(raw.dossier?.goals?.timeBlocks) ? raw.dossier.goals.timeBlocks : []
        },
        capabilities: Array.isArray(raw.dossier?.capabilities) ? raw.dossier.capabilities : [],
        cognition: Array.isArray(raw.dossier?.cognition) ? raw.dossier.cognition : [],
        aiPlaybook: {
          do: Array.isArray(raw.dossier?.aiPlaybook?.do) ? raw.dossier.aiPlaybook.do : [],
          dont: Array.isArray(raw.dossier?.aiPlaybook?.dont) ? raw.dossier.aiPlaybook.dont : []
        }
      },
      culture: Array.isArray(raw.culture) ? raw.culture : [],
      aesthetics: Array.isArray(raw.aesthetics) ? raw.aesthetics : [],
      vitality: Array.isArray(raw.vitality) ? raw.vitality : [],
      connections: Array.isArray(raw.connections) ? raw.connections : [],
      favorites: Array.isArray(raw.favorites) ? raw.favorites : [],
      mediaMeta: raw.mediaMeta && typeof raw.mediaMeta === 'object' ? raw.mediaMeta : {}
    };
  } catch {
    // fallback to default
  }
  const photoScan = await scanPersonalMedia(PERSONAL_PHOTOS_DIR, 'photos', IMAGE_EXTS, profile.mediaMeta);
  const videoScan = await scanPersonalMedia(PERSONAL_VIDEOS_DIR, 'videos', VIDEO_EXTS, profile.mediaMeta);
  const favoriteFiles = await scanPersonalFavoriteFiles();
  const readme = renderPersonalReadme(profile, photoScan.items.length, videoScan.items.length, favoriteFiles.length);
  return {
    profile,
    photos: photoScan.items,
    videos: videoScan.items,
    photoAlbums: photoScan.albums,
    videoAlbums: videoScan.albums,
    photoTags: photoScan.tags,
    videoTags: videoScan.tags,
    favoriteFiles,
    readme,
    dir: PERSONAL_DIR
  };
}

async function writePersonalProfile(profile) {
  await ensurePersonalBoard();
  profile.updatedAt = nowIso();
  await fs.writeFile(PERSONAL_PROFILE_PATH, JSON.stringify(profile, null, 2), 'utf-8');
  const photoScan = await scanPersonalMedia(PERSONAL_PHOTOS_DIR, 'photos', IMAGE_EXTS, profile.mediaMeta || {});
  const videoScan = await scanPersonalMedia(PERSONAL_VIDEOS_DIR, 'videos', VIDEO_EXTS, profile.mediaMeta || {});
  const favoriteFiles = await scanPersonalFavoriteFiles();
  const readme = renderPersonalReadme(profile, photoScan.items.length, videoScan.items.length, favoriteFiles.length);
  await fs.writeFile(PERSONAL_README_PATH, readme, 'utf-8');
  return {
    profile,
    photos: photoScan.items,
    videos: videoScan.items,
    photoAlbums: photoScan.albums,
    videoAlbums: videoScan.albums,
    photoTags: photoScan.tags,
    videoTags: videoScan.tags,
    favoriteFiles,
    readme,
    dir: PERSONAL_DIR
  };
}

async function scanTools() {
  await fs.mkdir(TOOLS_DIR, { recursive: true });
  const entries = await fs.readdir(TOOLS_DIR, { withFileTypes: true });
  const tools = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || RESERVED_CATEGORY_SUBDIRS.has(entry.name)) continue;
    const toolPath = path.join(TOOLS_DIR, entry.name);
    const metaPath = path.join(toolPath, 'tool.json');
    let meta = {
      id: entry.name,
      name: entry.name,
      icon: '🛠️',
      version: '1.0.0',
      type: 'script',
      installType: 'portable-local',
      group: 'system',
      categories: [],
      tags: [],
      description: '',
      entry: '',
      externalPath: '',
      launchCmd: '',
      dependencies: [],
      usedBy: [],
      mcpEntry: '',
      mcpName: '',
      capabilities: []
    };
    if (await exists(metaPath)) {
      try {
        meta = { ...meta, ...JSON.parse(await fs.readFile(metaPath, 'utf-8')) };
      } catch {
        // ignore malformed tool.json
      }
    }
    const mcpAbsPath = meta.mcpEntry ? path.join(toolPath, meta.mcpEntry).replace(/\\/g, '/') : '';
    const mcpConfig = mcpAbsPath ? {
      mcpServers: {
        [meta.mcpName || meta.id]: {
          command: 'node',
          args: [mcpAbsPath]
        }
      }
    } : null;

    tools.push({
      ...meta,
      dirName: entry.name,
      relPath: `10_工具目录/${entry.name}`,
      absPath: toolPath,
      fromCatalog: false,
      hasReadme: await exists(path.join(toolPath, 'README.md')),
      mcpConfig
    });
  }

  // Merge D-drive installed software catalog (10_工具目录/software-catalog.json)
  const catalogPath = path.join(TOOLS_DIR, 'software-catalog.json');
  if (await exists(catalogPath)) {
    try {
      const catalog = JSON.parse(await fs.readFile(catalogPath, 'utf-8'));
      const items = Array.isArray(catalog.items) ? catalog.items : [];
      const existingIds = new Set(tools.map((t) => t.id));
      for (const item of items) {
        if (!item?.id || existingIds.has(item.id)) continue;
        tools.push({
          icon: '🖥️',
          version: 'installed',
          type: 'installed',
          installType: 'installed',
          group: 'system',
          categories: [],
          tags: [],
          description: '',
          entry: '',
          externalPath: '',
          launchCmd: '',
          dependencies: [],
          usedBy: [],
          mcpEntry: '',
          mcpName: '',
          capabilities: [],
          ...item,
          dirName: '',
          relPath: item.externalPath || 'D:/',
          absPath: item.externalPath || '',
          fromCatalog: true,
          hasReadme: true,
          mcpConfig: null
        });
      }
    } catch {
      // ignore malformed catalog
    }
  }

  const order = { builtin: 0, 'cli-mcp': 1, 'portable-local': 2, 'portable-linked': 3, installed: 4 };
  return tools.sort((a, b) => {
    const oa = order[a.installType] ?? 5;
    const ob = order[b.installType] ?? 5;
    if (oa !== ob) return oa - ob;
    return a.name.localeCompare(b.name, 'zh-CN');
  });
}

function renderTaskReadme(task, cat) {
  const statusText = STATUS_LABELS[task.status] || task.status;
  const tagsText = (task.tags || []).length ? task.tags.map((t) => `\`${t}\``).join(' ') : '无';
  const todosLines = (task.todos || []).length
    ? task.todos.map((t) => `- [${t.done ? 'x' : ' '}] ${t.text}`).join('\n')
    : '- 暂无待办事项';
  const conclusionsLines = (task.conclusions || []).length
    ? task.conclusions.map((c, i) => `${i + 1}. ${c.text}`).join('\n')
    : '- 暂无关键结论';
  const refsLines = (task.references || []).length
    ? task.references.map((r) => `- [${r.title || r.url}](${r.url})${r.note ? ` — ${r.note}` : ''}`).join('\n')
    : '- 暂无参考来源';
  const closureLines = (task.closure || []).length
    ? task.closure.map((c) => `- [${c.done ? 'x' : ' '}] ${c.text}`).join('\n')
    : '- 暂无闭环标准';
  const subfoldersText = (cat?.subfolders || []).map((s) => `- \`${s}/\``).join('\n');

  return `# ${task.id} · ${task.title}

- **分类**：${cat ? `${cat.icon} ${cat.name}` : task.category}
- **状态**：${statusText}
- **进度**：${task.progress ?? 0}%
- **父目录/合集**：${task.parentDir ? `\`${task.parentDir}\`` : '根目录'}
- **标签**：${tagsText}
- **创建时间**：${task.createdAt}
- **更新时间**：${task.updatedAt}${task.completedAt ? `\n- **闭环完成时间**：${task.completedAt}` : ''}${task.sourceTaskId ? `\n- **来源 Idea**：\`${task.sourceTaskId}\`` : ''}${task.promotedToTaskId ? `\n- **已转化为任务**：\`${task.promotedToTaskId}\`` : ''}

---

## 🎯 当前目标
${task.goal?.trim() || '（暂未填写目标）'}

## 💎 关键结论
${conclusionsLines}

## 🔗 参考来源
${refsLines}

## 📝 待办事项
${todosLines}

## ✅ 闭环标准（全部完成并填写闭环总结后才可标记完成）
${closureLines}

## 🏁 闭环总结 / 交付物说明
${task.closureSummary?.trim() || '（尚未闭环）'}

## 📁 目录结构说明
${subfoldersText || '- 通用任务目录'}
`;
}

async function listTaskFiles(taskDir, cat) {
  const folders = new Set(cat?.subfolders || []);
  const files = [];

  async function walk(currentDir, relBase) {
    const entries = await fs.readdir(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = path.join(currentDir, entry.name);
      const relPath = relBase ? `${relBase}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        folders.add(relPath);
        await walk(fullPath, relPath);
      } else {
        if (['task.json', 'chat_history.json'].includes(relPath)) continue;
        const stat = await fs.stat(fullPath);
        const ext = path.extname(entry.name).toLowerCase();
        files.push({
          relPath,
          name: entry.name,
          folder: relBase || '',
          size: stat.size,
          ext,
          isText: TEXT_EXTS.has(ext),
          isImage: ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg'].includes(ext),
          updatedAt: stat.mtime.toISOString()
        });
      }
    }
  }

  await walk(taskDir, '');
  files.sort((a, b) => a.relPath.localeCompare(b.relPath, 'zh-CN'));
  return {
    folders: Array.from(folders).sort((a, b) => a.localeCompare(b, 'zh-CN')),
    files
  };
}

async function buildAgentContext(taskDir, task, cat) {
  const { files } = await listTaskFiles(taskDir, cat);
  const draftSnippets = [];
  for (const f of files) {
    if (f.relPath === 'README.md' || f.relPath === 'CONTEXT.md') continue;
    if (f.isText && f.size <= 32000 && draftSnippets.length < 6) {
      try {
        const content = await fs.readFile(path.join(taskDir, f.relPath), 'utf-8');
        if (content.trim()) {
          draftSnippets.push(`### 文件：${f.relPath}\n\`\`\`\n${content.slice(0, 2500)}\n\`\`\``);
        }
      } catch {
        // ignore
      }
    }
  }

  let recentChat = '';
  const chatPath = path.join(taskDir, 'chat_history.json');
  if (await exists(chatPath)) {
    try {
      const history = JSON.parse(await fs.readFile(chatPath, 'utf-8'));
      const last = Array.isArray(history) ? history.slice(-6) : [];
      if (last.length) {
        recentChat = last.map((m) => `**${m.role === 'user' ? '我' : 'AI'}**：${m.content.slice(0, 600)}`).join('\n\n');
      }
    } catch {
      // ignore
    }
  }

  const statusText = STATUS_LABELS[task.status] || task.status;
  return `# Agent 任务接续上下文 · ${task.id}

> 请阅读以下工作台任务进展，并基于当前状态继续与我探讨、发散或推进执行。

## 基本信息
- **任务编码**：\`${task.id}\`
- **任务标题**：${task.title}
- **所属分类**：${cat ? `${cat.icon} ${cat.name}` : task.category}
- **本地目录**：\`${path.resolve(taskDir)}\`
- **当前状态**：${statusText}（进度 ${task.progress ?? 0}%）
- **标签**：${(task.tags || []).join(', ') || '无'}${task.promotedToTaskId ? `\n- **转化状态**：已转化为正式任务 \`${task.promotedToTaskId}\`` : ''}${task.sourceTaskId ? `\n- **来源 Idea**：\`${task.sourceTaskId}\`` : ''}

## 当前目标
${task.goal?.trim() || '（暂未填写）'}

## 关键结论
${(task.conclusions || []).length ? task.conclusions.map((c, i) => `${i + 1}. ${c.text}`).join('\n') : '（暂无）'}

## 参考来源
${(task.references || []).length ? task.references.map((r) => `- ${r.title || r.url} (${r.url})${r.note ? `：${r.note}` : ''}`).join('\n') : '（暂无）'}

## 待办进度
${(task.todos || []).length ? task.todos.map((t) => `- [${t.done ? 'x' : ' '}] ${t.text}`).join('\n') : '（暂无）'}

## 闭环标准
${(task.closure || []).length ? task.closure.map((c) => `- [${c.done ? 'x' : ' '}] ${c.text}`).join('\n') : '（暂无）'}

## 目录内素材文件清单
${files.filter((f) => !['README.md', 'CONTEXT.md'].includes(f.relPath)).map((f) => `- \`${f.relPath}\``).join('\n') || '（暂无素材文件）'}

${draftSnippets.length ? `## 草稿与材料摘录\n${draftSnippets.join('\n\n')}` : ''}
${recentChat ? `\n## 最近 AI 讨论记录\n${recentChat}` : ''}
`;
}

async function writeTaskFiles(taskDir, task) {
  const cat = CATEGORY_BY_DIR.get(task.category);
  if (!Array.isArray(task.conclusions)) task.conclusions = [];
  if (!Array.isArray(task.references)) task.references = [];
  await fs.writeFile(
    path.join(taskDir, 'task.json'),
    JSON.stringify(task, null, 2),
    'utf-8'
  );
  await fs.writeFile(
    path.join(taskDir, 'README.md'),
    renderTaskReadme(task, cat),
    'utf-8'
  );
  const ctx = await buildAgentContext(taskDir, task, cat);
  await fs.writeFile(path.join(taskDir, 'CONTEXT.md'), ctx, 'utf-8');
}

async function scanTasksOnly() {
  await ensureBaseDirectories();
  const tasks = [];
  const parents = [];
  const tagSet = new Set();

  for (const cat of CATEGORIES) {
    const catPath = path.join(ROOT_DIR, cat.dir);
    const entries = await fs.readdir(catPath, { withFileTypes: true });

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.') || RESERVED_CATEGORY_SUBDIRS.has(entry.name)) continue;
      const entryPath = path.join(catPath, entry.name);
      const taskJsonPath = path.join(entryPath, 'task.json');

      if (await exists(taskJsonPath)) {
        try {
          const raw = await fs.readFile(taskJsonPath, 'utf-8');
          const task = JSON.parse(raw);
          task.conclusions = Array.isArray(task.conclusions) ? task.conclusions : [];
          task.references = Array.isArray(task.references) ? task.references : [];
          task._folderPath = path.relative(ROOT_DIR, entryPath).replace(/\\/g, '/');
          task.parentDir = '';
          tasks.push(task);
          (task.tags || []).forEach((t) => tagSet.add(t));
        } catch {
          // ignore malformed task.json
        }
      } else {
        let parentMeta = { name: entry.name, description: '', createdAt: '' };
        const metaPath = path.join(entryPath, '.parent.json');
        if (await exists(metaPath)) {
          try {
            parentMeta = { ...parentMeta, ...JSON.parse(await fs.readFile(metaPath, 'utf-8')) };
          } catch {
            // ignore
          }
        }
        parents.push({
          category: cat.dir,
          dirName: entry.name,
          name: parentMeta.name || entry.name,
          description: parentMeta.description || '',
          createdAt: parentMeta.createdAt || ''
        });

        const subEntries = await fs.readdir(entryPath, { withFileTypes: true });
        for (const sub of subEntries) {
          if (!sub.isDirectory() || sub.name.startsWith('.')) continue;
          const subPath = path.join(entryPath, sub.name);
          const subTaskJson = path.join(subPath, 'task.json');
          if (await exists(subTaskJson)) {
            try {
              const raw = await fs.readFile(subTaskJson, 'utf-8');
              const task = JSON.parse(raw);
              task.conclusions = Array.isArray(task.conclusions) ? task.conclusions : [];
              task.references = Array.isArray(task.references) ? task.references : [];
              task._folderPath = path.relative(ROOT_DIR, subPath).replace(/\\/g, '/');
              task.parentDir = entry.name;
              tasks.push(task);
              (task.tags || []).forEach((t) => tagSet.add(t));
            } catch {
              // ignore
            }
          }
        }
      }
    }
  }

  tasks.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  return {
    parents,
    tasks,
    tags: Array.from(tagSet).sort((a, b) => a.localeCompare(b, 'zh-CN'))
  };
}

async function loadWealthSummary() {
  let wealthSummary = { totalCount: 0, totalExpense: 0, totalIncome: 0, balance: 0, unclassifiedCount: 0 };
  try {
    const bt = await getBillTools();
    const txs = await bt.loadLedger(WEALTH_LEDGER_DIR);
    wealthSummary = bt.getOverview(txs);
  } catch {
    // bill-tools not installed yet or empty
  }
  return wealthSummary;
}

async function countAssetsFast() {
  try {
    await ensureAssetLibrary();
    const metaStore = await readAssetMetaFile();
    let count = Array.isArray(metaStore.externalItems) ? metaStore.externalItems.length : 0;
    for (const cat of ASSET_CATEGORIES) {
      const catPath = path.join(ASSETS_DIR, cat.dir);
      try {
        const entries = await fs.readdir(catPath, { withFileTypes: true });
        for (const e of entries) {
          if (!e.name.startsWith('.')) count += 1;
        }
      } catch {
        // ignore
      }
    }
    return count;
  } catch {
    return 0;
  }
}

async function scanWorkspace(force = false) {
  return workspaceStore.getFullState({ force });
}

async function generateNextTaskId(cat, ym) {
  const { tasks } = await workspaceStore.getTasks(true);
  const pattern = new RegExp(`^${cat.prefix}-${ym}-(\\d+)$`);
  let maxSeq = 0;
  for (const t of tasks) {
    if (t.prefix !== cat.prefix) continue;
    const m = String(t.id || '').match(pattern);
    if (m) {
      const n = Number(m[1]);
      if (n > maxSeq) maxSeq = n;
    }
  }
  const next = String(maxSeq + 1).padStart(2, '0');
  return `${cat.prefix}-${ym}-${next}`;
}

async function findTaskById(taskId) {
  const { tasks } = await workspaceStore.getTasks(false);
  let task = tasks.find((t) => t.id === taskId);
  if (!task) {
    const fresh = await workspaceStore.getTasks(true);
    task = fresh.tasks.find((t) => t.id === taskId);
  }
  if (!task) return null;
  return {
    task,
    cat: CATEGORY_BY_DIR.get(task.category),
    absDir: path.join(ROOT_DIR, task._folderPath)
  };
}

function validateClosure(task) {
  const closure = Array.isArray(task.closure) ? task.closure : [];
  if (closure.length === 0) {
    return '闭环失败：任务至少需要设置 1 条闭环标准。';
  }
  const unfinished = closure.filter((c) => !c.done);
  if (unfinished.length > 0) {
    return `闭环失败：还有 ${unfinished.length} 条闭环标准未勾选完成。`;
  }
  if (!task.closureSummary || !String(task.closureSummary).trim()) {
    return '闭环失败：请填写“闭环总结 / 交付物说明”后再标记为已完成。';
  }
  return null;
}

async function createTaskRecord({
  categoryDir,
  parentDir = '',
  title,
  goal = '',
  tags = [],
  todos = [],
  closure = null,
  conclusions = [],
  references = [],
  sourceTaskId = '',
  status = 'todo'
}) {
  const cat = CATEGORY_BY_DIR.get(categoryDir);
  if (!cat) throw new Error(`未知分类目录: ${categoryDir}`);
  if (!title || !String(title).trim()) throw new Error('任务标题不能为空');

  const ym = getYearMonth();
  const id = await generateNextTaskId(cat, ym);
  const folderName = `${id}_${sanitizeFolderPart(title)}`;

  let targetBase = path.join(ROOT_DIR, cat.dir);
  if (parentDir) {
    const cleanParent = sanitizeFolderPart(parentDir);
    targetBase = path.join(targetBase, parentDir);
    if (!(await exists(targetBase))) {
      targetBase = path.join(ROOT_DIR, cat.dir, cleanParent);
      await fs.mkdir(targetBase, { recursive: true });
    }
  }

  const taskDir = path.join(targetBase, folderName);
  if (!isInsideRoot(taskDir)) throw new Error('非法目录路径');
  await fs.mkdir(taskDir, { recursive: true });

  for (const sub of cat.subfolders) {
    await fs.mkdir(path.join(taskDir, sub), { recursive: true });
  }

  if (cat.prefix === 'IDEA') {
    const draftPath = path.join(taskDir, '01_灵感草稿', '主草稿.md');
    if (!(await exists(draftPath))) {
      await fs.writeFile(
        draftPath,
        `# ${title.trim()} · 灵感草稿\n\n## 核心想法\n${goal?.trim() || '在这里自由记录你的初始想法与发散点...'}\n\n## 待验证问题\n- \n`,
        'utf-8'
      );
    }
  }

  if (cat.prefix === 'WLTH') {
    const ledgerPath = path.join(taskDir, 'ledger.csv');
    if (!(await exists(ledgerPath))) {
      await fs.writeFile(ledgerPath, 'date,type,category,amount,note\n', 'utf-8');
    }
  }

  const closureItems = (Array.isArray(closure) && closure.length ? closure : cat.defaultClosure).map(
    (item, idx) =>
      typeof item === 'string'
        ? { id: `c${Date.now()}_${idx}`, text: item, done: false }
        : { id: item.id || `c${Date.now()}_${idx}`, text: String(item.text || '').trim(), done: Boolean(item.done) }
  ).filter((c) => c.text);

  const todoItems = (Array.isArray(todos) ? todos : []).map((item, idx) =>
    typeof item === 'string'
      ? { id: `t${Date.now()}_${idx}`, text: item, done: false }
      : { id: item.id || `t${Date.now()}_${idx}`, text: String(item.text || '').trim(), done: Boolean(item.done) }
  ).filter((t) => t.text);

  const now = nowIso();
  const task = {
    id,
    category: cat.dir,
    prefix: cat.prefix,
    parentDir: parentDir || '',
    title: String(title).trim(),
    status: STATUS_LABELS[status] ? status : 'todo',
    tags: Array.from(new Set((Array.isArray(tags) ? tags : []).map((t) => String(t).trim()).filter(Boolean))),
    goal: String(goal || '').trim(),
    progress: 0,
    todos: todoItems,
    conclusions: Array.isArray(conclusions) ? conclusions : [],
    references: Array.isArray(references) ? references : [],
    closure: closureItems,
    closureSummary: '',
    sourceTaskId: sourceTaskId || '',
    promotedToTaskId: '',
    createdAt: now,
    updatedAt: now,
    completedAt: ''
  };

  await writeTaskFiles(taskDir, task);
  task._folderPath = path.relative(ROOT_DIR, taskDir).replace(/\\/g, '/');
  return task;
}

const aiBus = createAiBus({
  configPath: AI_CONFIG_PATH,
  envPath: path.join(ROOT_DIR, 'config', '.env')
});
const jobRunner = createJobRunner({ maxConcurrency: 3, maxHistory: 100 });

async function readAiConfig() {
  return aiBus.readConfig();
}

async function callLlm(config, systemContext, history, userMessage) {
  return aiBus.callChat(config, systemContext, history, userMessage);
}

const GLOBAL_CHAT_PATH = path.join(ROOT_DIR, '.workplatform', 'global_chat.json');

function extractUrlsFromText(text) {
  const matches = String(text || '').match(/https?:\/\/[^\s<>"'()\]）]+/gi) || [];
  return Array.from(new Set(matches.map((u) => u.replace(/[.,;!?，。；！？]+$/, '')))).slice(0, 3);
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

async function fetchUrlMetadata(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return { url: rawUrl, ok: false, error: '仅支持 http/https 链接' };
    }

    // GitHub repository fast-path
    const ghMatch = parsed.hostname === 'github.com' && parsed.pathname.match(/^\/([^/]+)\/([^/]+?)(?:\.git)?(?:\/.*)?$/);
    if (ghMatch) {
      const owner = ghMatch[1];
      const repo = ghMatch[2];
      const headers = { 'User-Agent': 'WorkPlatform/2.0', Accept: 'application/vnd.github+json' };
      const [repoRes, readmeRes] = await Promise.allSettled([
        fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers, signal: AbortSignal.timeout(6000) }),
        fetch(`https://raw.githubusercontent.com/${owner}/${repo}/HEAD/README.md`, { headers: { 'User-Agent': 'WorkPlatform/2.0' }, signal: AbortSignal.timeout(6000) })
      ]);
      let title = `${owner}/${repo}`;
      let description = '';
      let extra = '';
      if (repoRes.status === 'fulfilled' && repoRes.value.ok) {
        const info = await repoRes.value.json();
        title = info.full_name || title;
        description = info.description || '';
        const topics = Array.isArray(info.topics) ? info.topics.join(', ') : '';
        extra = `Language: ${info.language || 'Unknown'}, Stars: ${info.stargazers_count ?? 0}${topics ? `, Topics: ${topics}` : ''}`;
      }
      let readme = '';
      if (readmeRes.status === 'fulfilled' && readmeRes.value.ok) {
        readme = (await readmeRes.value.text()).slice(0, 2200);
      }
      if (description || readme) {
        return {
          url: rawUrl,
          ok: true,
          source: 'github',
          title,
          description: [description, extra].filter(Boolean).join(' | '),
          snippet: readme
        };
      }
    }

    const resp = await fetch(rawUrl, {
      redirect: 'follow',
      signal: AbortSignal.timeout(7000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.5',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
      }
    });
    if (!resp.ok) {
      return { url: rawUrl, ok: false, error: `HTTP ${resp.status}` };
    }
    const ct = String(resp.headers.get('content-type') || '').toLowerCase();
    const rawText = await resp.text();
    if (!ct.includes('html')) {
      return {
        url: rawUrl,
        ok: true,
        source: 'text',
        title: parsed.hostname + parsed.pathname,
        description: '',
        snippet: rawText.slice(0, 2200)
      };
    }

    const titleMatch = rawText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const ogTitleMatch = rawText.match(/<meta[^>]+(?:property|name)=["']og:title["'][^>]+content=["']([^"']+)["']/i)
      || rawText.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']og:title["']/i);
    const descMatch = rawText.match(/<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]+content=["']([^"']+)["']/i)
      || rawText.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["'](?:description|og:description)["']/i);

    const title = decodeHtmlEntities((ogTitleMatch?.[1] || titleMatch?.[1] || parsed.hostname).replace(/\s+/g, ' ').trim());
    const description = decodeHtmlEntities((descMatch?.[1] || '').replace(/\s+/g, ' ').trim());
    const cleanedBody = decodeHtmlEntities(
      rawText
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    ).slice(0, 2200);

    return {
      url: rawUrl,
      ok: true,
      source: 'html',
      title,
      description,
      snippet: cleanedBody
    };
  } catch (err) {
    return { url: rawUrl, ok: false, error: err.message || '抓取失败' };
  }
}

async function enrichMessageWithUrls(message, parseUrls = true) {
  const urls = parseUrls ? extractUrlsFromText(message) : [];
  if (!urls.length) return { urls: [], urlMeta: [], enrichedMessage: message };
  const urlMeta = await Promise.all(urls.map((u) => fetchUrlMetadata(u)));
  const blocks = urlMeta.map((m) => {
    if (!m.ok) {
      return `- 链接: ${m.url}\n  抓取状态: 失败（${m.error}，可能是反爬或需登录；请向用户说明无法直接读取页面，并请用户简要补充说明）`;
    }
    return `- 链接: ${m.url}\n  标题: ${m.title}\n  摘要: ${m.description || '无'}\n  正文摘录: ${m.snippet || '无'}`;
  });
  return {
    urls,
    urlMeta,
    enrichedMessage: `${message}\n\n[系统自动解析到的链接信息]\n${blocks.join('\n\n')}`
  };
}

function parseLlmJson(rawText) {
  const str = String(rawText || '').trim();
  const fenced = str.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : str;
  try {
    const obj = JSON.parse(candidate);
    if (obj && typeof obj === 'object') return obj;
  } catch {}
  const braceStart = candidate.indexOf('{');
  const braceEnd = candidate.lastIndexOf('}');
  if (braceStart >= 0 && braceEnd > braceStart) {
    try {
      const obj = JSON.parse(candidate.slice(braceStart, braceEnd + 1));
      if (obj && typeof obj === 'object') return obj;
    } catch {}
  }
  return null;
}

function buildGrillBrainstormPrompt(currentDraft = {}) {
  return `你是个人工作台「01_idea记录」的 /grill-me 灵感挖掘助手。
你的任务是通过高效、犀利但友好的苏格拉底式追问，帮用户把一句话灵感或一个参考链接，快速打磨成清晰可落地的灵感方案。

核心规则：
1. **每次只问 1 个最关键的问题**（沿着设计决策树推进：核心痛点/目标 → 受众或使用场景 → 最小可行形态(MVP) → 下一步验证动作）。不要一次抛出一堆问题。
2. **给出推荐选项**：在 options 数组中提供 2~4 个简短可点击的选项，第 1 个为你的推荐答案，格式如 "推荐：..."，方便用户一键点选。
3. **链接推测**：如果用户输入了链接且系统附带了抓取结果，先用 1~2 句话概括链接内容并推测「你想基于它做什么」，然后追问确认；如果抓取失败，礼貌说明并请用户补充描述。
4. **实时沉淀关键想法**：每轮对话都要提炼/更新 draftPatch（只填本轮新增或需要更新的字段），把用户确认的关键想法放入 keyThoughts（简明短句数组，只列新增或精炼后的关键想法）。

必须严格输出合法 JSON（不要输出多余解释文本），结构如下：
{
  "reply": "你对用户本轮输入的简短回应、洞察或链接推测（2~4句话）",
  "question": "本轮唯一的关键追问",
  "options": ["推荐：选项A", "选项B", "选项C"],
  "draftPatch": {
    "title": "精炼后的灵感标题（可选）",
    "goal": "一句话核心目标或价值（可选）",
    "keyThoughts": ["新提炼的关键想法1"],
    "tags": ["标签1", "标签2"],
    "todos": ["下一步可验证待办1"],
    "references": [{ "title": "链接标题", "url": "https://...", "note": "用途说明" }]
  }
}

当前已沉淀的草稿状态：
${JSON.stringify(currentDraft, null, 2)}`;
}

function parseCsvLine(line) {
  const result = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur);
  return result;
}

function escapeCsvCell(val) {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

function readJsonBody(req, maxBytes = 35 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > maxBytes) {
        reject(new Error('请求体过大（超过 35MB 限制）'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf-8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(data));
}

function openInExplorer(targetPath) {
  const resolved = path.resolve(targetPath);
  if (process.platform === 'win32') {
    // 1. Always open immediately via explorer.exe so it never fails to open
    spawn('explorer.exe', [resolved], {
      detached: true,
      stdio: 'ignore'
    }).unref();

    // 2. Bring the opened Explorer window (CabinetWClass) to the foreground
    const folderName = path.basename(resolved);
    const psScript = `
$targetName = $env:WP_OPEN_NAME
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class ExplorerFocus {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr hWnd, bool fAltTab);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, IntPtr lpdwProcessId);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

  public static IntPtr FindExact(string needle) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd)) return true;
      var cls = new StringBuilder(64);
      GetClassName(hWnd, cls, cls.Capacity);
      if (cls.ToString() != "CabinetWClass") return true;
      var title = new StringBuilder(512);
      GetWindowText(hWnd, title, title.Capacity);
      if (!string.IsNullOrEmpty(needle) && title.ToString().IndexOf(needle, StringComparison.OrdinalIgnoreCase) >= 0) {
        found = hWnd;
        return false;
      }
      return true;
    }, IntPtr.Zero);
    return found;
  }

  public static void PopFront(IntPtr hwnd) {
    if (hwnd == IntPtr.Zero) return;
    ShowWindow(hwnd, 9);
    IntPtr fg = GetForegroundWindow();
    uint fgTid = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, IntPtr.Zero) : 0;
    uint curTid = GetCurrentThreadId();
    if (fgTid != 0 && fgTid != curTid) AttachThreadInput(curTid, fgTid, true);
    SetWindowPos(hwnd, new IntPtr(-1), 0, 0, 0, 0, 0x0043);
    SetWindowPos(hwnd, new IntPtr(-2), 0, 0, 0, 0, 0x0043);
    SwitchToThisWindow(hwnd, true);
    BringWindowToTop(hwnd);
    SetForegroundWindow(hwnd);
    if (fgTid != 0 && fgTid != curTid) AttachThreadInput(curTid, fgTid, false);
  }
}
"@
for ($i = 0; $i -lt 25; $i++) {
  Start-Sleep -Milliseconds 120
  $h = [ExplorerFocus]::FindExact($targetName)
  if ($h -ne [IntPtr]::Zero) {
    [ExplorerFocus]::PopFront($h)
    break
  }
}
`.trim();

    const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
    spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded], {
      env: { ...process.env, WP_OPEN_NAME: folderName },
      windowsHide: true,
      detached: true,
      stdio: 'ignore'
    }).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [resolved], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('xdg-open', [resolved], { detached: true, stdio: 'ignore' }).unref();
  }
}

let pluginLoader;
const workspaceStore = createWorkspaceStore({
  rootDir: ROOT_DIR,
  categories: CATEGORIES,
  scanTasksOnly,
  scanTools,
  loadWealthSummary,
  countAssets: countAssetsFast,
  getPluginManifests: () => (pluginLoader ? pluginLoader.getClientManifests() : []),
  getAiSummary: () => aiBus.getPublicSummary()
});

pluginLoader = createPluginLoader({
  pluginsDir: PLUGINS_DIR,
  createPluginContext: (manifest, pluginDir) => ({
    manifest,
    pluginDir,
    rootDir: ROOT_DIR,
    categories: CATEGORIES,
    store: workspaceStore,
    aiBus,
    jobRunner,
    sendJson,
    readJsonBody,
    serveStaticFile,
    isInsideDir,
    isInsideRoot,
    sanitizeFileName,
    sanitizeFolderPart,
    nowIso,
    exists,
    findTaskById,
    createTaskRecord,
    writeTaskFiles,
    openInExplorer,
    generateThumbnail
  })
});

const handleVideoApi = createVideoStudioRouter({
  rootDir: ROOT_DIR,
  videoCategoryDir: '03_视频制作',
  toolsDir: TOOLS_DIR,
  sendJson,
  readJsonBody,
  isInsideDir,
  sanitizeFileName,
  nowIso,
  exists,
  findTaskById,
  scanAllTasks: async () => (await scanTasksOnly()).tasks,
  createTaskRecord,
  writeTaskFiles,
  openInExplorer,
  generateThumbnail,
  runThumbTask,
  aiBus
});

// Register tool-center sensevoice-asr into AI Bus so any plugin can invoke aiBus.invoke('asr', ...)
aiBus.registerAdapter('asr', 'sensevoice-asr', async (payload = {}) => {
  const mediaPath = String(payload.mediaPath || payload.filePath || '').trim();
  if (!mediaPath || !(await exists(mediaPath))) {
    throw new Error('缺少有效的本地音视频文件路径 mediaPath');
  }
  const tools = await resolveToolCenterPaths(TOOLS_DIR, exists);
  return transcribeWithSenseVoice({ tools, mediaPath, shots: payload.shots || [] });
});

async function handleHttpRequest(req, res) {
  try {
    const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
    const pathname = decodeURIComponent(url.pathname);

    // Automatic write-through cache invalidation after any successful mutation
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.on('finish', () => {
        if (res.statusCode >= 400) return;
        if (pathname.startsWith('/api/tasks') || pathname.startsWith('/api/parents') || pathname.startsWith('/api/plugins/') || pathname.startsWith('/api/reading/') || pathname.startsWith('/api/video/')) {
          workspaceStore.invalidate('tasks');
        }
        if (pathname.startsWith('/api/tools')) workspaceStore.invalidate('tools');
        if (pathname.startsWith('/api/wealth/')) workspaceStore.invalidate('wealth');
        if (pathname.startsWith('/api/assets-lib')) workspaceStore.invalidate('assets');
      });
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && (pathname === '/' || pathname === '/index.html')) {
      const ok = await serveStaticFile(req, res, path.join(ROOT_DIR, 'index.html'));
      if (!ok) sendJson(res, 404, { error: 'Not Found' });
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/assets/echarts.min.js') {
      const ok = await serveStaticFile(req, res, ECHARTS_DIST_PATH, { immutable: true });
      if (!ok) sendJson(res, 404, { error: 'ECharts 尚未安装，请在 10_工具目录/bill-tools 中运行 npm install' });
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname.startsWith('/assets/foliate-js/')) {
      const rel = pathname.slice('/assets/foliate-js/'.length);
      const ok = await serveStaticFile(req, res, path.resolve(FOLIATE_DIR, rel), { baseDir: FOLIATE_DIR, immutable: true });
      if (!ok) sendJson(res, 404, { error: 'Not Found' });
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && (pathname === '/assets/three.module.js' || pathname === '/assets/three.core.js')) {
      const fileName = pathname === '/assets/three.module.js' ? 'three.module.js' : 'three.core.js';
      const ok = await serveStaticFile(req, res, path.join(ROOT_DIR, 'ui', 'vendor', fileName), { baseDir: path.join(ROOT_DIR, 'ui', 'vendor'), immutable: true });
      if (!ok) sendJson(res, 404, { error: 'Not Found' });
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname.startsWith('/assets/three-r187/build/')) {
      const rel = pathname.slice('/assets/three-r187/build/'.length);
      const buildDir = path.join(THREE_R187_DIR, 'build');
      const ok = await serveStaticFile(req, res, path.resolve(buildDir, rel), { baseDir: buildDir, immutable: true });
      if (!ok) sendJson(res, 404, { error: 'Not Found' });
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname.startsWith('/assets/three-r187/jsm/')) {
      const rel = pathname.slice('/assets/three-r187/jsm/'.length);
      const jsmDir = path.join(THREE_R187_DIR, 'examples', 'jsm');
      const ok = await serveStaticFile(req, res, path.resolve(jsmDir, rel), { baseDir: jsmDir, immutable: true });
      if (!ok) sendJson(res, 404, { error: 'Not Found' });
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && (pathname === '/3d-workbench' || pathname === '/3d-workbench/')) {
      const ok = await serveStaticFile(req, res, path.join(PLUGINS_DIR, 'workbench-3d', 'standalone.html'), { baseDir: path.join(PLUGINS_DIR, 'workbench-3d'), noStore: true });
      if (!ok) sendJson(res, 404, { error: 'Not Found' });
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname.startsWith('/assets/')) {
      const rel = pathname.slice('/assets/'.length);
      const uiRoot = path.join(ROOT_DIR, 'ui');
      const ok = await serveStaticFile(req, res, path.resolve(uiRoot, rel), { baseDir: uiRoot });
      if (!ok) sendJson(res, 404, { error: 'Not Found' });
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname.startsWith('/plugins/')) {
      const ok = await pluginLoader.handlePluginAsset(req, res, pathname);
      if (!ok) sendJson(res, 404, { error: 'Not Found' });
      return;
    }

    // ==================== V2 CORE APIs (BOOTSTRAP / PLUGINS / JOBS / AI BUS) ====================
    if (req.method === 'GET' && pathname === '/api/bootstrap') {
      const force = url.searchParams.get('force') === '1';
      const data = await workspaceStore.getBootstrap({ force });
      sendJson(res, 200, data);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/refresh') {
      workspaceStore.invalidate('all');
      await pluginLoader.discoverAndLoad();
      const data = await workspaceStore.getBootstrap({ force: true });
      sendJson(res, 200, { ok: true, bootstrap: data });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/plugins') {
      sendJson(res, 200, { plugins: pluginLoader.getClientManifests() });
      return;
    }

    if (pathname.startsWith('/api/plugins/')) {
      const handled = await pluginLoader.handlePluginApi(req, res, url, pathname);
      if (handled) return;
    }

    if (pathname === '/api/jobs' && req.method === 'GET') {
      const items = jobRunner.list({
        pluginId: url.searchParams.get('pluginId') || '',
        taskId: url.searchParams.get('taskId') || '',
        status: url.searchParams.get('status') || '',
        limit: Number(url.searchParams.get('limit') || 50)
      });
      sendJson(res, 200, { jobs: items });
      return;
    }

    if (pathname === '/api/jobs/stream' && req.method === 'GET') {
      jobRunner.attachStream(req, res, null);
      return;
    }

    const jobMatch = pathname.match(/^\/api\/jobs\/([^/]+)(?:\/(stream|cancel))?$/);
    if (jobMatch) {
      const jobId = decodeURIComponent(jobMatch[1]);
      const action = jobMatch[2] || '';
      if (action === 'stream' && req.method === 'GET') {
        jobRunner.attachStream(req, res, jobId);
        return;
      }
      if (action === 'cancel' && req.method === 'POST') {
        const job = jobRunner.cancel(jobId);
        if (!job) return sendJson(res, 404, { error: '任务不存在' });
        sendJson(res, 200, { ok: true, job });
        return;
      }
      if (!action && req.method === 'GET') {
        const job = jobRunner.get(jobId);
        if (!job) return sendJson(res, 404, { error: '任务不存在' });
        sendJson(res, 200, { job });
        return;
      }
    }

    if (pathname === '/api/ai/capabilities') {
      if (req.method === 'GET') {
        const [summary, cfg] = await Promise.all([aiBus.getPublicSummary(), aiBus.readConfig()]);
        sendJson(res, 200, { summary, capabilities: cfg.capabilities });
        return;
      }
      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        const next = await aiBus.saveConfig({ capabilities: body.capabilities || body });
        const summary = await aiBus.getPublicSummary();
        sendJson(res, 200, { ok: true, capabilities: next.capabilities, summary });
        return;
      }
    }

    if (pathname === '/api/ai/invoke' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const capability = String(body.capability || 'llm').trim();
      const result = await aiBus.invoke(capability, body.payload || body, body.opts || {});
      sendJson(res, 200, { ok: true, capability, result });
      return;
    }

    if (pathname === '/api/ai/logs' && req.method === 'GET') {
      sendJson(res, 200, { logs: aiBus.getRecentLogs() });
      return;
    }

    // ==================== SHARED ASSET & MODEL LIBRARY APIs ====================
    if (req.method === 'GET' && pathname === '/api/assets-lib') {
      const data = await scanAssetLibrary();
      sendJson(res, 200, data);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/assets-lib/upload-raw') {
      await ensureAssetLibrary();
      const catDir = url.searchParams.get('category') || '07_自创素材';
      const cat = ASSET_CAT_BY_DIR.get(catDir) || ASSET_CATEGORIES[6];
      const rawName = url.searchParams.get('filename') || `asset_${Date.now()}`;
      let filename = sanitizeFileName(rawName);
      const targetDir = path.join(ASSETS_DIR, cat.dir);
      await fs.mkdir(targetDir, { recursive: true });
      let targetPath = path.join(targetDir, filename);
      if (await exists(targetPath)) {
        const ext = path.extname(filename);
        const base = ext ? filename.slice(0, -ext.length) : filename;
        filename = `${base}_${Date.now().toString().slice(-4)}${ext}`;
        targetPath = path.join(targetDir, filename);
      }
      if (!isInsideDir(ASSETS_DIR, targetPath)) return sendJson(res, 400, { error: '非法文件路径' });
      await new Promise((resolve, reject) => {
        const ws = createWriteStream(targetPath);
        req.pipe(ws);
        ws.on('finish', resolve);
        ws.on('error', reject);
        req.on('error', reject);
      });
      const data = await scanAssetLibrary();
      sendJson(res, 201, { ok: true, relPath: `${cat.dir}/${filename}`, ...data });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/assets-lib/external') {
      await ensureAssetLibrary();
      const body = await readJsonBody(req);
      const title = String(body.title || '').trim();
      if (!title) return sendJson(res, 400, { error: '素材/模型名称不能为空' });
      const cat = ASSET_CAT_BY_DIR.get(body.category) || ASSET_CATEGORIES[4];
      const store = await readAssetMetaFile();
      const entry = {
        id: `ext_${Date.now()}`,
        category: cat.dir,
        mediaType: body.mediaType || cat.id,
        title,
        sourceType: body.sourceType || 'opensource',
        license: String(body.license || '').trim(),
        sourceUrl: String(body.sourceUrl || '').trim(),
        localPath: String(body.localPath || '').trim(),
        specs: String(body.specs || '').trim(),
        note: String(body.note || '').trim(),
        favorite: Boolean(body.favorite),
        tags: Array.isArray(body.tags) ? body.tags.map((t) => String(t).trim()).filter(Boolean) : [],
        createdAt: nowIso(),
        updatedAt: nowIso()
      };
      store.externalItems.unshift(entry);
      store.updatedAt = nowIso();
      await fs.writeFile(ASSETS_META_PATH, JSON.stringify(store, null, 2), 'utf-8');
      const data = await scanAssetLibrary();
      sendJson(res, 201, { ok: true, item: entry, ...data });
      return;
    }

    if (req.method === 'PATCH' && pathname === '/api/assets-lib/meta') {
      await ensureAssetLibrary();
      const body = await readJsonBody(req);
      const id = String(body.id || '').trim();
      if (!id) return sendJson(res, 400, { error: '缺少素材 ID' });
      const store = await readAssetMetaFile();
      const tags = Array.isArray(body.tags) ? body.tags.map((t) => String(t).trim()).filter(Boolean) : undefined;

      if (id.startsWith('local:')) {
        const relPath = id.slice('local:'.length);
        const prev = store.items[relPath] || {};
        store.items[relPath] = {
          ...prev,
          title: body.title !== undefined ? String(body.title).trim() : prev.title,
          sourceType: body.sourceType !== undefined ? body.sourceType : prev.sourceType,
          license: body.license !== undefined ? String(body.license).trim() : prev.license,
          sourceUrl: body.sourceUrl !== undefined ? String(body.sourceUrl).trim() : prev.sourceUrl,
          specs: body.specs !== undefined ? String(body.specs).trim() : prev.specs,
          note: body.note !== undefined ? String(body.note).trim() : prev.note,
          favorite: body.favorite !== undefined ? Boolean(body.favorite) : Boolean(prev.favorite),
          tags: tags !== undefined ? tags : (prev.tags || [])
        };
      } else {
        const idx = store.externalItems.findIndex((x) => x.id === id);
        if (idx < 0) return sendJson(res, 404, { error: '未找到该素材记录' });
        const prev = store.externalItems[idx];
        store.externalItems[idx] = {
          ...prev,
          category: body.category && ASSET_CAT_BY_DIR.has(body.category) ? body.category : prev.category,
          title: body.title !== undefined ? String(body.title).trim() : prev.title,
          sourceType: body.sourceType !== undefined ? body.sourceType : prev.sourceType,
          license: body.license !== undefined ? String(body.license).trim() : prev.license,
          sourceUrl: body.sourceUrl !== undefined ? String(body.sourceUrl).trim() : prev.sourceUrl,
          localPath: body.localPath !== undefined ? String(body.localPath).trim() : prev.localPath,
          specs: body.specs !== undefined ? String(body.specs).trim() : prev.specs,
          note: body.note !== undefined ? String(body.note).trim() : prev.note,
          favorite: body.favorite !== undefined ? Boolean(body.favorite) : Boolean(prev.favorite),
          tags: tags !== undefined ? tags : (prev.tags || []),
          updatedAt: nowIso()
        };
      }
      store.updatedAt = nowIso();
      await fs.writeFile(ASSETS_META_PATH, JSON.stringify(store, null, 2), 'utf-8');
      const data = await scanAssetLibrary();
      sendJson(res, 200, { ok: true, ...data });
      return;
    }

    if (req.method === 'DELETE' && pathname === '/api/assets-lib/item') {
      await ensureAssetLibrary();
      const id = url.searchParams.get('id') || '';
      const store = await readAssetMetaFile();
      if (id.startsWith('local:')) {
        const relPath = id.slice('local:'.length);
        const abs = path.join(ASSETS_DIR, relPath);
        if (!isInsideDir(ASSETS_DIR, abs)) return sendJson(res, 400, { error: '非法路径' });
        await fs.rm(abs, { recursive: true, force: true });
        delete store.items[relPath];
      } else {
        store.externalItems = store.externalItems.filter((x) => x.id !== id);
      }
      store.updatedAt = nowIso();
      await fs.writeFile(ASSETS_META_PATH, JSON.stringify(store, null, 2), 'utf-8');
      const data = await scanAssetLibrary();
      sendJson(res, 200, { ok: true, ...data });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/assets-lib/thumb') {
      const rel = url.searchParams.get('path') || '';
      const width = Math.max(120, Math.min(960, Number(url.searchParams.get('w')) || 480));
      const target = path.join(ASSETS_DIR, rel);
      if (!rel || !isInsideDir(ASSETS_DIR, target) || !(await exists(target))) {
        return sendJson(res, 404, { error: '素材不存在' });
      }
      const stat = await fs.stat(target);
      const ext = path.extname(target).toLowerCase();
      if (ext === '.svg' || ext === '.gif') {
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream', 'Content-Length': stat.size, 'Cache-Control': 'public, max-age=86400' });
        createReadStream(target).pipe(res);
        return;
      }
      const isVideo = VIDEO_EXTS.has(ext);
      const hash = crypto.createHash('sha1').update(`asset|${rel}|${stat.mtimeMs}|${stat.size}|${width}`).digest('hex');
      await fs.mkdir(ASSETS_THUMBS_DIR, { recursive: true });
      const thumbPath = path.join(ASSETS_THUMBS_DIR, `${hash}.jpg`);
      if (!(await exists(thumbPath))) {
        const ok = await runThumbTask(() => generateThumbnail(target, thumbPath, width, isVideo));
        if (!ok) {
          if (isVideo) return sendJson(res, 404, { error: '无法生成视频封面' });
          res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream', 'Content-Length': stat.size, 'Cache-Control': 'public, max-age=86400' });
          createReadStream(target).pipe(res);
          return;
        }
      }
      const tStat = await fs.stat(thumbPath);
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': tStat.size, 'Cache-Control': 'public, max-age=31536000, immutable' });
      createReadStream(thumbPath).pipe(res);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/assets-lib/file') {
      const rel = url.searchParams.get('path') || '';
      const target = path.join(ASSETS_DIR, rel);
      if (!rel || !isInsideDir(ASSETS_DIR, target) || !(await exists(target))) {
        return sendJson(res, 404, { error: '文件不存在' });
      }
      const stat = await fs.stat(target);
      const ext = path.extname(target).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const rangeHeader = req.headers.range;
      if (rangeHeader) {
        const m = rangeHeader.match(/bytes=(\d+)-(\d*)/);
        if (m) {
          const start = Number(m[1]);
          const end = m[2] ? Math.min(Number(m[2]), stat.size - 1) : stat.size - 1;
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
          createReadStream(target, { start, end }).pipe(res);
          return;
        }
      }
      res.writeHead(200, { 'Content-Type': contentType, 'Content-Length': stat.size, 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=86400' });
      createReadStream(target).pipe(res);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/assets-lib/open') {
      await ensureAssetLibrary();
      const body = await readJsonBody(req);
      const relPath = String(body.relPath || '').trim();
      const localPath = String(body.localPath || '').trim();
      const reveal = Boolean(body.reveal);
      let target = ASSETS_DIR;
      if (relPath) {
        target = path.join(ASSETS_DIR, relPath);
        if (!isInsideDir(ASSETS_DIR, target)) return sendJson(res, 400, { error: '非法路径' });
      } else if (localPath) {
        target = path.resolve(localPath);
      }
      if (!(await exists(target))) return sendJson(res, 404, { error: `路径不存在：${target}` });
      const stat = await fs.stat(target);
      if (stat.isDirectory()) {
        openInExplorer(target);
      } else if (process.platform === 'win32') {
        if (reveal) spawn('explorer.exe', ['/select,', target], { detached: true, stdio: 'ignore' }).unref();
        else spawn('cmd.exe', ['/c', 'start', '', target], { detached: true, stdio: 'ignore' }).unref();
      } else {
        openInExplorer(path.dirname(target));
      }
      sendJson(res, 200, { ok: true, path: target });
      return;
    }

    // ==================== PERSONAL BOARD APIs ====================
    if (pathname === '/api/personal') {
      if (req.method === 'GET') {
        const data = await readPersonalState();
        sendJson(res, 200, data);
        return;
      }
      if (req.method === 'PUT') {
        const body = await readJsonBody(req);
        const cur = await readPersonalState();
        const nextProfile = {
          ...cur.profile,
          ...body,
          identity: body.identity
            ? {
                ...cur.profile.identity,
                ...body.identity,
                bigFive: { ...cur.profile.identity.bigFive, ...(body.identity.bigFive || {}) }
              }
            : cur.profile.identity,
          personalityAnalysis: body.personalityAnalysis
            ? {
                ...(cur.profile.personalityAnalysis || { drivers: [], assumptions: [], tensions: [], insights: [] }),
                ...body.personalityAnalysis
              }
            : cur.profile.personalityAnalysis,
          dossier: body.dossier
            ? {
                ...(cur.profile.dossier || { goals: {}, capabilities: [], cognition: [], aiPlaybook: {} }),
                ...body.dossier
              }
            : cur.profile.dossier
        };
        const saved = await writePersonalProfile(nextProfile);
        sendJson(res, 200, { ok: true, ...saved });
        return;
      }
    }

    if (req.method === 'POST' && pathname === '/api/personal/open') {
      await ensurePersonalBoard();
      openInExplorer(PERSONAL_DIR);
      sendJson(res, 200, { ok: true, path: PERSONAL_DIR });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/personal/favorites/open') {
      await ensurePersonalBoard();
      const body = await readJsonBody(req);
      const relPath = String(body.relPath || '').trim();
      const localPath = String(body.localPath || '').trim();
      const reveal = Boolean(body.reveal);
      let target = '';
      if (relPath === 'favorites') {
        openInExplorer(PERSONAL_FAVORITES_DIR);
        sendJson(res, 200, { ok: true, path: PERSONAL_FAVORITES_DIR });
        return;
      } else if (relPath) {
        target = path.join(PERSONAL_DIR, relPath);
        if (!isInsideDir(PERSONAL_DIR, target)) {
          return sendJson(res, 400, { error: '非法文件路径' });
        }
      } else if (localPath) {
        target = path.resolve(localPath);
      } else {
        return sendJson(res, 400, { error: '缺少文件路径' });
      }
      if (!(await exists(target))) {
        return sendJson(res, 404, { error: `文件不存在：${target}` });
      }
      const stat = await fs.stat(target);
      if (stat.isDirectory()) {
        openInExplorer(target);
      } else if (process.platform === 'win32') {
        if (reveal) {
          spawn('explorer.exe', ['/select,', target], { detached: true, stdio: 'ignore' }).unref();
        } else {
          spawn('cmd.exe', ['/c', 'start', '', target], { detached: true, stdio: 'ignore' }).unref();
        }
      } else if (process.platform === 'darwin') {
        spawn('open', reveal ? ['-R', target] : [target], { detached: true, stdio: 'ignore' }).unref();
      } else {
        spawn('xdg-open', [reveal ? path.dirname(target) : target], { detached: true, stdio: 'ignore' }).unref();
      }
      sendJson(res, 200, { ok: true, path: target });
      return;
    }

    if (pathname === '/api/personal/albums') {
      await ensurePersonalBoard();
      const body = await readJsonBody(req);
      const kind = body.kind === 'videos' ? 'videos' : 'photos';
      const baseDir = kind === 'videos' ? PERSONAL_VIDEOS_DIR : PERSONAL_PHOTOS_DIR;
      const name = sanitizeFolderPart(body.name || '');
      if (!name) return sendJson(res, 400, { error: '分类名称不能为空' });
      const albumDir = path.join(baseDir, name);
      if (!isInsideDir(baseDir, albumDir)) return sendJson(res, 400, { error: '非法分类名称' });

      if (req.method === 'POST') {
        await fs.mkdir(albumDir, { recursive: true });
        const data = await readPersonalState();
        sendJson(res, 201, { ok: true, name, ...data });
        return;
      }
      if (req.method === 'DELETE') {
        if (!(await exists(albumDir))) return sendJson(res, 404, { error: '分类不存在' });
        const inside = await fs.readdir(albumDir);
        if (inside.length > 0) {
          return sendJson(res, 400, { error: `该分类下还有 ${inside.length} 个文件，请先移出或删除文件后再删分类` });
        }
        await fs.rmdir(albumDir);
        const data = await readPersonalState();
        sendJson(res, 200, { ok: true, ...data });
        return;
      }
    }

    if (req.method === 'POST' && pathname === '/api/personal/media/upload-raw') {
      await ensurePersonalBoard();
      const kind = url.searchParams.get('kind') || 'photos';
      const rawName = url.searchParams.get('filename') || `media_${Date.now()}`;
      const rawAlbum = url.searchParams.get('album') || '';
      const album = (kind === 'photos' || kind === 'videos') && rawAlbum && rawAlbum !== 'ALL' && rawAlbum !== '__UNCAT__'
        ? sanitizeFolderPart(rawAlbum)
        : '';
      let filename = sanitizeFileName(rawName);
      const baseDir = kind === 'videos'
        ? PERSONAL_VIDEOS_DIR
        : (kind === 'favorites' ? PERSONAL_FAVORITES_DIR : PERSONAL_PHOTOS_DIR);
      const targetDir = album ? path.join(baseDir, album) : baseDir;
      await fs.mkdir(targetDir, { recursive: true });
      let targetPath = path.join(targetDir, filename);
      if (kind === 'favorites' && (await exists(targetPath))) {
        const ext = path.extname(filename);
        const base = ext ? filename.slice(0, -ext.length) : filename;
        filename = `${base}_${Date.now().toString().slice(-6)}${ext}`;
        targetPath = path.join(targetDir, filename);
      }
      if (!isInsideDir(PERSONAL_DIR, targetPath)) {
        return sendJson(res, 400, { error: '非法文件路径' });
      }
      await new Promise((resolve, reject) => {
        const ws = createWriteStream(targetPath);
        req.pipe(ws);
        ws.on('finish', resolve);
        ws.on('error', reject);
        req.on('error', reject);
      });
      const stat = await fs.stat(targetPath);
      const subDir = kind === 'videos' ? 'videos' : (kind === 'favorites' ? 'favorites' : 'photos');
      const relPath = album ? `${subDir}/${album}/${filename}` : `${subDir}/${filename}`;
      if (kind === 'avatar') {
        const cur = await readPersonalState();
        cur.profile.identity.avatar = relPath;
        await writePersonalProfile(cur.profile);
      }
      sendJson(res, 201, {
        ok: true,
        relPath,
        album,
        name: filename,
        size: stat.size,
        ext: path.extname(filename).toLowerCase()
      });
      return;
    }

    if (req.method === 'PATCH' && pathname === '/api/personal/media/meta') {
      const body = await readJsonBody(req);
      let relPath = String(body.relPath || '').trim();
      if (!relPath) return sendJson(res, 400, { error: '缺少 relPath' });
      const cur = await readPersonalState();
      cur.profile.mediaMeta = cur.profile.mediaMeta || {};

      // Optional physical move to another album folder
      if (body.album !== undefined && (relPath.startsWith('photos/') || relPath.startsWith('videos/'))) {
        const prefix = relPath.startsWith('videos/') ? 'videos' : 'photos';
        const baseDir = prefix === 'videos' ? PERSONAL_VIDEOS_DIR : PERSONAL_PHOTOS_DIR;
        const oldAbs = path.join(PERSONAL_DIR, relPath);
        if (isInsideDir(PERSONAL_DIR, oldAbs) && (await exists(oldAbs))) {
          const targetAlbum = body.album ? sanitizeFolderPart(body.album) : '';
          const destDir = targetAlbum ? path.join(baseDir, targetAlbum) : baseDir;
          await fs.mkdir(destDir, { recursive: true });
          let destName = path.basename(oldAbs);
          let newAbs = path.join(destDir, destName);
          if (path.resolve(newAbs) !== path.resolve(oldAbs)) {
            if (await exists(newAbs)) {
              const ext = path.extname(destName);
              const base = ext ? destName.slice(0, -ext.length) : destName;
              destName = `${base}_${Date.now().toString().slice(-4)}${ext}`;
              newAbs = path.join(destDir, destName);
            }
            if (isInsideDir(PERSONAL_DIR, newAbs)) {
              await fs.rename(oldAbs, newAbs);
              const newRelPath = targetAlbum ? `${prefix}/${targetAlbum}/${destName}` : `${prefix}/${destName}`;
              if (cur.profile.mediaMeta[relPath]) {
                cur.profile.mediaMeta[newRelPath] = cur.profile.mediaMeta[relPath];
                delete cur.profile.mediaMeta[relPath];
              }
              relPath = newRelPath;
            }
          }
        }
      }

      cur.profile.mediaMeta[relPath] = {
        title: String(body.title || '').trim(),
        date: String(body.date || '').trim(),
        location: String(body.location || '').trim(),
        caption: String(body.caption || '').trim(),
        tags: Array.isArray(body.tags) ? body.tags.map((t) => String(t).trim()).filter(Boolean) : []
      };
      const saved = await writePersonalProfile(cur.profile);
      sendJson(res, 200, { ok: true, relPath, ...saved });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/personal/thumb') {
      const rel = url.searchParams.get('path') || '';
      const width = Math.max(120, Math.min(1600, Number(url.searchParams.get('w')) || 480));
      const target = path.join(PERSONAL_DIR, rel);
      if (!rel || !isInsideDir(PERSONAL_DIR, target) || !(await exists(target))) {
        return sendJson(res, 404, { error: '媒体文件不存在' });
      }
      const stat = await fs.stat(target);
      const ext = path.extname(target).toLowerCase();
      if (ext === '.svg' || ext === '.gif') {
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Content-Length': stat.size,
          'Cache-Control': 'public, max-age=86400'
        });
        createReadStream(target).pipe(res);
        return;
      }
      const isVideo = VIDEO_EXTS.has(ext);
      const hash = crypto.createHash('sha1').update(`${rel}|${stat.mtimeMs}|${stat.size}|${width}`).digest('hex');
      const thumbPath = path.join(PERSONAL_THUMBS_DIR, `${hash}.jpg`);
      if (!(await exists(thumbPath))) {
        const ok = await runThumbTask(() => generateThumbnail(target, thumbPath, width, isVideo));
        if (!ok) {
          if (isVideo) {
            return sendJson(res, 404, { error: '无法生成视频封面' });
          }
          res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
            'Content-Length': stat.size,
            'Cache-Control': 'public, max-age=86400'
          });
          createReadStream(target).pipe(res);
          return;
        }
      }
      const tStat = await fs.stat(thumbPath);
      res.writeHead(200, {
        'Content-Type': 'image/jpeg',
        'Content-Length': tStat.size,
        'Cache-Control': 'public, max-age=31536000, immutable'
      });
      createReadStream(thumbPath).pipe(res);
      return;
    }

    if (pathname === '/api/personal/media') {
      const rel = url.searchParams.get('path') || '';
      const target = path.join(PERSONAL_DIR, rel);
      if (!rel || !isInsideDir(PERSONAL_DIR, target) || !(await exists(target))) {
        return sendJson(res, 404, { error: '媒体文件不存在' });
      }
      if (req.method === 'DELETE') {
        await fs.rm(target, { force: true });
        const cur = await readPersonalState();
        if (cur.profile.mediaMeta && cur.profile.mediaMeta[rel]) {
          delete cur.profile.mediaMeta[rel];
          await writePersonalProfile(cur.profile);
        }
        sendJson(res, 200, { ok: true });
        return;
      }
      if (req.method === 'GET') {
        const stat = await fs.stat(target);
        const ext = path.extname(target).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        const rangeHeader = req.headers.range;
        if (rangeHeader) {
          const m = rangeHeader.match(/bytes=(\d+)-(\d*)/);
          if (m) {
            const start = Number(m[1]);
            const end = m[2] ? Math.min(Number(m[2]), stat.size - 1) : stat.size - 1;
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
            createReadStream(target, { start, end }).pipe(res);
            return;
          }
        }
        const headers = {
          'Content-Type': contentType,
          'Content-Length': stat.size,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'public, max-age=86400'
        };
        if (url.searchParams.get('download') === '1') {
          headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(target))}`;
        }
        res.writeHead(200, headers);
        createReadStream(target).pipe(res);
        return;
      }
    }

    // ==================== SHARED TOOL LIBRARY APIs ====================
    if (pathname === '/api/tools') {
      if (req.method === 'GET') {
        const force = url.searchParams.get('force') === '1';
        const tools = await workspaceStore.getTools(force);
        sendJson(res, 200, { tools });
        return;
      }
      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        const rawName = String(body.name || '').trim();
        if (!rawName) return sendJson(res, 400, { error: '工具名称不能为空' });
        const id = sanitizeFolderPart(body.id || rawName).toLowerCase();
        const toolDir = path.join(TOOLS_DIR, id);
        if (!isInsideDir(TOOLS_DIR, toolDir)) return sendJson(res, 400, { error: '非法工具目录名' });
        await fs.mkdir(toolDir, { recursive: true });
        const meta = {
          id,
          name: rawName,
          icon: String(body.icon || '🛠️').trim(),
          version: String(body.version || '1.0.0').trim(),
          type: String(body.type || 'script').trim(),
          categories: Array.isArray(body.categories) ? body.categories : [],
          tags: Array.isArray(body.tags) ? body.tags : [],
          description: String(body.description || '').trim(),
          entry: String(body.entry || '').trim(),
          mcpEntry: String(body.mcpEntry || '').trim(),
          mcpName: String(body.mcpName || '').trim(),
          capabilities: Array.isArray(body.capabilities) ? body.capabilities : []
        };
        await fs.writeFile(path.join(toolDir, 'tool.json'), JSON.stringify(meta, null, 2), 'utf-8');
        const readmePath = path.join(toolDir, 'README.md');
        if (!(await exists(readmePath))) {
          await fs.writeFile(readmePath, `# ${rawName}\n\n${meta.description || '工具说明文档'}\n`, 'utf-8');
        }
        sendJson(res, 201, { ok: true, tool: meta });
        return;
      }
    }

    const toolMatch = pathname.match(/^\/api\/tools\/([^/]+)\/(open|readme)$/);
    if (toolMatch) {
      const toolId = toolMatch[1];
      const toolAction = toolMatch[2];
      const allTools = await scanTools();
      const tool = allTools.find((t) => t.id === toolId);
      const toolDir = path.join(TOOLS_DIR, toolId);
      const hasLocalDir = isInsideDir(TOOLS_DIR, toolDir) && (await exists(toolDir));

      if (!tool && !hasLocalDir) {
        return sendJson(res, 404, { error: '工具不存在' });
      }
      if (toolAction === 'open' && req.method === 'POST') {
        let targetDir = hasLocalDir ? toolDir : '';
        if (tool?.externalPath && (tool.fromCatalog || tool.installType === 'portable-linked')) {
          if (await exists(tool.externalPath)) targetDir = tool.externalPath;
        }
        if (!targetDir || !(await exists(targetDir))) {
          return sendJson(res, 404, { error: '目标目录不存在' });
        }
        openInExplorer(targetDir);
        sendJson(res, 200, { ok: true, path: targetDir });
        return;
      }
      if (toolAction === 'readme' && req.method === 'GET') {
        if (hasLocalDir && (await exists(path.join(toolDir, 'README.md')))) {
          const content = await fs.readFile(path.join(toolDir, 'README.md'), 'utf-8');
          sendJson(res, 200, { content });
          return;
        }
        if (tool) {
          const md = [
            `# ${tool.icon || '🛠️'} ${tool.name} (\`${tool.id}\`)`,
            '',
            tool.description || '暂无详细说明',
            '',
            '## 基本信息',
            `- **部署形态**：\`${tool.installType || tool.type}\``,
            `- **版本**：\`${tool.version || 'installed'}\``,
            `- **安装路径**：\`${tool.externalPath || tool.relPath}\``,
            tool.launchCmd ? `- **快捷命令**：\`${tool.launchCmd}\`` : '',
            (tool.dependencies || []).length ? `- **依赖工具**：${tool.dependencies.map((d) => `\`${d}\``).join('、')}` : '',
            `- **关联领域**：${(tool.categories || []).map((c) => `\`${c}\``).join('、') || '通用'}`,
            `- **标签**：${(tool.tags || []).map((t) => `\`#${t}\``).join(' ') || '无'}`,
            '',
            '## 核心能力',
            ...((tool.capabilities || []).length ? tool.capabilities.map((c) => `- ${c}`) : ['- 见安装目录内程序'])
          ].filter(Boolean).join('\n');
          sendJson(res, 200, { content: md });
          return;
        }
        sendJson(res, 200, { content: '（暂无 README.md）' });
        return;
      }
    }

    if (req.method === 'POST' && pathname === '/api/open-tools') {
      openInExplorer(TOOLS_DIR);
      sendJson(res, 200, { ok: true, path: TOOLS_DIR });
      return;
    }

    // ==================== GLOBAL WEALTH LEDGER APIs ====================
    if (pathname.startsWith('/api/wealth/')) {
      const bt = await getBillTools();
      const sub = pathname.slice('/api/wealth/'.length);

      if (sub === 'overview' && req.method === 'GET') {
        const [txs, mapping, bills] = await Promise.all([
          bt.loadLedger(WEALTH_LEDGER_DIR),
          bt.loadMapping(WEALTH_LEDGER_DIR),
          bt.listArchivedBills(WEALTH_LEDGER_DIR)
        ]);
        sendJson(res, 200, {
          overview: bt.getOverview(txs),
          categories: mapping.categories,
          ruleCount: Object.keys(mapping.rules || {}).length,
          archivedBillsCount: bills.length
        });
        return;
      }

      if (sub === 'yearly' && req.method === 'GET') {
        const txs = await bt.loadLedger(WEALTH_LEDGER_DIR);
        sendJson(res, 200, bt.getYearlyAnalysis(txs, {
          year: url.searchParams.get('year') || undefined,
          source: url.searchParams.get('source') || undefined,
          minAmount: url.searchParams.get('minAmount') || undefined,
          maxAmount: url.searchParams.get('maxAmount') || undefined
        }));
        return;
      }

      if (sub === 'monthly' && req.method === 'GET') {
        const txs = await bt.loadLedger(WEALTH_LEDGER_DIR);
        sendJson(res, 200, bt.getMonthlyAnalysis(txs, {
          year: url.searchParams.get('year') || undefined,
          month: url.searchParams.get('month') || undefined,
          source: url.searchParams.get('source') || undefined,
          minAmount: url.searchParams.get('minAmount') || undefined,
          maxAmount: url.searchParams.get('maxAmount') || undefined
        }));
        return;
      }

      if (sub === 'categories' && req.method === 'GET') {
        const txs = await bt.loadLedger(WEALTH_LEDGER_DIR);
        sendJson(res, 200, bt.getCategoryAnalysis(txs, {
          range: url.searchParams.get('range') || 'year',
          year: url.searchParams.get('year') || undefined,
          month: url.searchParams.get('month') || undefined,
          category: url.searchParams.get('category') || undefined,
          source: url.searchParams.get('source') || undefined
        }));
        return;
      }

      if (sub === 'time' && req.method === 'GET') {
        const txs = await bt.loadLedger(WEALTH_LEDGER_DIR);
        sendJson(res, 200, bt.getTimeAnalysis(txs, {
          year: url.searchParams.get('year') || undefined,
          source: url.searchParams.get('source') || undefined
        }));
        return;
      }

      if (sub === 'insights' && req.method === 'GET') {
        const txs = await bt.loadLedger(WEALTH_LEDGER_DIR);
        sendJson(res, 200, bt.getInsights(txs, {
          year: url.searchParams.get('year') || undefined,
          source: url.searchParams.get('source') || undefined
        }));
        return;
      }

      if (sub === 'transactions' && req.method === 'GET') {
        const txs = await bt.loadLedger(WEALTH_LEDGER_DIR);
        sendJson(res, 200, bt.queryTransactions(txs, {
          year: url.searchParams.get('year') || undefined,
          month: url.searchParams.get('month') || undefined,
          direction: url.searchParams.get('direction') || undefined,
          category: url.searchParams.get('category') || undefined,
          source: url.searchParams.get('source') || undefined,
          keyword: url.searchParams.get('keyword') || undefined,
          minAmount: url.searchParams.get('minAmount') || undefined,
          maxAmount: url.searchParams.get('maxAmount') || undefined,
          unclassifiedOnly: url.searchParams.get('unclassifiedOnly') === '1',
          page: url.searchParams.get('page') || 1,
          pageSize: url.searchParams.get('pageSize') || 50
        }));
        return;
      }

      if (sub === 'transactions' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const created = await bt.addManualTransaction(WEALTH_LEDGER_DIR, body);
        sendJson(res, 201, { ok: true, transaction: created });
        return;
      }

      const txMatch = sub.match(/^transactions\/([^/]+)$/);
      if (txMatch) {
        const txId = txMatch[1];
        if (req.method === 'PATCH') {
          const body = await readJsonBody(req);
          const result = await bt.updateTransaction(WEALTH_LEDGER_DIR, txId, body, {
            rememberRule: body.rememberRule !== false,
            applyToSimilar: body.applyToSimilar !== false
          });
          sendJson(res, 200, { ok: true, ...result });
          return;
        }
        if (req.method === 'DELETE') {
          const result = await bt.deleteTransaction(WEALTH_LEDGER_DIR, txId);
          sendJson(res, 200, { ok: true, ...result });
          return;
        }
      }

      if (sub === 'import' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const filename = sanitizeFileName(body.filename || 'bill.csv');
        const buffer = Buffer.from(String(body.base64 || ''), 'base64');
        if (!buffer.length) return sendJson(res, 400, { error: '文件内容为空' });
        const result = await bt.importBillBuffer(WEALTH_LEDGER_DIR, { filename, buffer });
        sendJson(res, 201, { ok: true, ...result });
        return;
      }

      if (sub === 'bills' && req.method === 'GET') {
        const bills = await bt.listArchivedBills(WEALTH_LEDGER_DIR);
        sendJson(res, 200, { bills });
        return;
      }

      if (sub === 'export' && req.method === 'GET') {
        const txs = await bt.loadLedger(WEALTH_LEDGER_DIR);
        const queried = bt.queryTransactions(txs, {
          year: url.searchParams.get('year') || undefined,
          month: url.searchParams.get('month') || undefined,
          direction: url.searchParams.get('direction') || undefined,
          category: url.searchParams.get('category') || undefined,
          source: url.searchParams.get('source') || undefined,
          keyword: url.searchParams.get('keyword') || undefined,
          page: 1,
          pageSize: 100000
        });
        const csv = bt.exportTransactionsCsv(queried.items);
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="wealth_ledger_export.csv"'
        });
        res.end(csv);
        return;
      }

      if (sub === 'ai-classify' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const cfg = await readAiConfig();
        const result = await bt.aiBatchClassifyLedger(WEALTH_LEDGER_DIR, cfg, { limit: Number(body.limit) || 40 });
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (sub === 'open-ledger' && req.method === 'POST') {
        openInExplorer(WEALTH_LEDGER_DIR);
        sendJson(res, 200, { ok: true, path: WEALTH_LEDGER_DIR });
        return;
      }
    }

    // ==================== VIDEO STUDIO APIs ====================
    if (pathname.startsWith('/api/video/')) {
      const handled = await handleVideoApi(req, res, url, pathname);
      if (handled) return;
    }

    // ==================== READING MANAGEMENT APIs ====================
    if (pathname.startsWith('/api/reading/')) {
      const rt = await getReadingTools();
      const sub = pathname.slice('/api/reading/'.length);

      if (sub === 'overview' && req.method === 'GET') {
        const year = url.searchParams.get('year') || undefined;
        const data = await rt.getOverview(READING_LIBRARY_DIR, year);
        sendJson(res, 200, data);
        return;
      }

      if (sub === 'open-library' && req.method === 'POST') {
        await rt.ensureLibrary(READING_LIBRARY_DIR);
        openInExplorer(READING_LIBRARY_DIR);
        sendJson(res, 200, { ok: true, path: READING_LIBRARY_DIR });
        return;
      }

      if (sub === 'settings' && req.method === 'PATCH') {
        const body = await readJsonBody(req);
        const settings = await rt.updateSettings(READING_LIBRARY_DIR, body);
        sendJson(res, 200, { ok: true, settings });
        return;
      }

      if (sub === 'books/upload-raw' && req.method === 'POST') {
        const paths = await rt.ensureLibrary(READING_LIBRARY_DIR);
        const rawName = url.searchParams.get('filename') || `book_${Date.now()}.epub`;
        let filename = sanitizeFileName(rawName);
        const ext = path.extname(filename).toLowerCase();
        const format = ext ? ext.slice(1) : 'epub';
        const base = ext ? filename.slice(0, -ext.length) : filename;
        const shelfParam = url.searchParams.get('shelf') || '默认书集';
        const colFolder = rt.normalizeCollectionPath(shelfParam) || '默认书集';
        const targetDir = path.join(paths.booksDir, ...colFolder.split('/'));
        await fs.mkdir(targetDir, { recursive: true });
        let targetPath = path.join(targetDir, filename);
        if (await exists(targetPath)) {
          filename = `${base}_${Date.now().toString().slice(-6)}${ext}`;
          targetPath = path.join(targetDir, filename);
        }
        if (!isInsideDir(paths.booksDir, targetPath)) {
          return sendJson(res, 400, { error: '非法文件名' });
        }
        await new Promise((resolve, reject) => {
          const ws = createWriteStream(targetPath);
          req.pipe(ws);
          ws.on('finish', resolve);
          ws.on('error', reject);
          req.on('error', reject);
        });
        const stat = await fs.stat(targetPath);
        const titleParam = url.searchParams.get('title') || base;
        const authorParam = url.searchParams.get('author') || '未知作者';
        const categoryParam = url.searchParams.get('category') || '其他';
        const statusParam = url.searchParams.get('status') || 'to_read';
        const tagsParam = (url.searchParams.get('tags') || '').split(/[,，]/).map((s) => s.trim()).filter(Boolean);

        const book = await rt.addBook(READING_LIBRARY_DIR, {
          title: titleParam,
          author: authorParam,
          format,
          fileName: filename,
          fileRelPath: `${colFolder}/${filename}`,
          fileSize: stat.size,
          shelf: shelfParam,
          category: categoryParam,
          status: statusParam,
          tags: tagsParam
        });
        sendJson(res, 201, { ok: true, book });
        return;
      }

      if (sub === 'books' && req.method === 'POST') {
        const body = await readJsonBody(req);
        if (!body.title) return sendJson(res, 400, { error: '书名不能为空' });
        const book = await rt.addBook(READING_LIBRARY_DIR, body);
        sendJson(res, 201, { ok: true, book });
        return;
      }

      const bookMatch = sub.match(/^books\/([^/]+)(?:\/(file|link-task|export-md))?$/);
      if (bookMatch) {
        const bookId = bookMatch[1];
        const action = bookMatch[2] || '';

        if (action === 'file' && req.method === 'GET') {
          const lib = await rt.loadLibrary(READING_LIBRARY_DIR);
          const book = lib.books.find((b) => b.id === bookId);
          const filePath = rt.resolveBookFilePath(READING_LIBRARY_DIR, book);
          if (!book || !filePath) return sendJson(res, 404, { error: '书籍文件不存在' });
          if (!book.sourcePath && !isInsideDir(READING_LIBRARY_DIR, filePath)) {
            return sendJson(res, 400, { error: '非法文件路径' });
          }
          if (!(await exists(filePath))) {
            return sendJson(res, 404, { error: '书籍文件已丢失' });
          }
          const stat = await fs.stat(filePath);
          const ext = path.extname(filePath).toLowerCase();
          const mimeMap = {
            '.epub': 'application/epub+zip',
            '.pdf': 'application/pdf',
            '.txt': 'text/plain; charset=utf-8',
            '.mobi': 'application/x-mobipocket-ebook',
            '.azw3': 'application/vnd.amazon.ebook',
            '.fb2': 'application/x-fictionbook+xml',
            '.cbz': 'application/vnd.comicbook+zip'
          };
          res.writeHead(200, {
            'Content-Type': mimeMap[ext] || 'application/octet-stream',
            'Content-Length': stat.size,
            'Content-Disposition': 'inline',
            'Cache-Control': 'no-store'
          });
          createReadStream(filePath).pipe(res);
          return;
        }

        if (action === 'export-md' && req.method === 'GET') {
          const md = await rt.buildBookMarkdownNotes(READING_LIBRARY_DIR, bookId);
          if (md === null) return sendJson(res, 404, { error: '书籍不存在' });
          sendJson(res, 200, { ok: true, markdown: md });
          return;
        }

        if (action === 'link-task' && req.method === 'POST') {
          const lib = await rt.loadLibrary(READING_LIBRARY_DIR);
          const book = lib.books.find((b) => b.id === bookId);
          if (!book) return sendJson(res, 404, { error: '书籍不存在' });

          let taskId = book.linkedTaskId;
          let found = taskId ? await findTaskById(taskId) : null;
          if (!found) {
            const created = await createTaskRecord({
              categoryDir: '02_阅读计划',
              title: `阅读《${book.title}》`,
              goal: `精读《${book.title}》（${book.author || '未知作者'}），完成书摘批注与核心输出`,
              tags: ['阅读', ...(book.tags || [])]
            });
            taskId = created.id;
            found = await findTaskById(taskId);
            await rt.updateBook(READING_LIBRARY_DIR, bookId, { linkedTaskId: taskId });
          }
          if (found) {
            const srcBook = rt.resolveBookFilePath(READING_LIBRARY_DIR, book);
            if (srcBook && (await exists(srcBook))) {
              const dstBook = path.join(found.absDir, '01_电子书与原文', book.fileName || path.basename(srcBook));
              await fs.mkdir(path.dirname(dstBook), { recursive: true });
              await fs.copyFile(srcBook, dstBook).catch(() => {});
            }
            const md = await rt.buildBookMarkdownNotes(READING_LIBRARY_DIR, bookId);
            if (md) {
              const notesPath = path.join(found.absDir, '02_阅读笔记', `${sanitizeFileName(book.title)}_阅读笔记.md`);
              await fs.mkdir(path.dirname(notesPath), { recursive: true });
              await fs.writeFile(notesPath, md, 'utf-8');
            }
          }
          sendJson(res, 200, { ok: true, taskId });
          return;
        }

        if (!action && req.method === 'PATCH') {
          const body = await readJsonBody(req);
          const updated = await rt.updateBook(READING_LIBRARY_DIR, bookId, body);
          if (!updated) return sendJson(res, 404, { error: '书籍不存在' });
          sendJson(res, 200, { ok: true, book: updated });
          return;
        }

        if (!action && req.method === 'DELETE') {
          const removed = await rt.deleteBook(READING_LIBRARY_DIR, bookId);
          if (!removed) return sendJson(res, 404, { error: '书籍不存在' });
          sendJson(res, 200, { ok: true });
          return;
        }
      }

      if (sub === 'notes' && req.method === 'POST') {
        const body = await readJsonBody(req);
        if (!body.bookId) return sendJson(res, 400, { error: '缺少 bookId' });
        const note = await rt.addNote(READING_LIBRARY_DIR, body);
        sendJson(res, 201, { ok: true, note });
        return;
      }

      const noteMatch = sub.match(/^notes\/([^/]+)$/);
      if (noteMatch) {
        const noteId = noteMatch[1];
        if (req.method === 'PATCH') {
          const body = await readJsonBody(req);
          const note = await rt.updateNote(READING_LIBRARY_DIR, noteId, body);
          if (!note) return sendJson(res, 404, { error: '笔记不存在' });
          sendJson(res, 200, { ok: true, note });
          return;
        }
        if (req.method === 'DELETE') {
          const ok = await rt.deleteNote(READING_LIBRARY_DIR, noteId);
          if (!ok) return sendJson(res, 404, { error: '笔记不存在' });
          sendJson(res, 200, { ok: true });
          return;
        }
      }

      if (sub === 'sessions' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const session = await rt.addSession(READING_LIBRARY_DIR, body);
        sendJson(res, 201, { ok: true, session });
        return;
      }

      const sessionMatch = sub.match(/^sessions\/([^/]+)$/);
      if (sessionMatch && req.method === 'DELETE') {
        const ok = await rt.deleteSession(READING_LIBRARY_DIR, sessionMatch[1]);
        if (!ok) return sendJson(res, 404, { error: '阅读记录不存在' });
        sendJson(res, 200, { ok: true });
        return;
      }

      if (sub === 'collections' && req.method === 'POST') {
        const body = await readJsonBody(req);
        try {
          const collection = await rt.addCollection(READING_LIBRARY_DIR, body);
          sendJson(res, 201, { ok: true, collection });
        } catch (err) {
          sendJson(res, 400, { error: err.message });
        }
        return;
      }

      const colMatch = sub.match(/^collections\/([^/]+)$/);
      if (colMatch) {
        const colId = colMatch[1];
        if (req.method === 'PATCH') {
          const body = await readJsonBody(req);
          const collection = await rt.updateCollection(READING_LIBRARY_DIR, colId, body);
          if (!collection) return sendJson(res, 404, { error: '书集不存在' });
          sendJson(res, 200, { ok: true, collection });
          return;
        }
        if (req.method === 'DELETE') {
          const ok = await rt.deleteCollection(READING_LIBRARY_DIR, colId);
          if (!ok) return sendJson(res, 400, { error: '默认书集不可删除或书集不存在' });
          sendJson(res, 200, { ok: true });
          return;
        }
      }
    }

    if (req.method === 'GET' && pathname === '/api/state') {
      const force = url.searchParams.get('force') === '1';
      const state = await workspaceStore.getFullState({ force });
      sendJson(res, 200, state);
      return;
    }

    if (pathname === '/api/ai/config') {
      if (req.method === 'GET') {
        const cfg = await aiBus.readConfig();
        sendJson(res, 200, aiBus.redactConfig(cfg));
        return;
      }
      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        const next = await aiBus.saveConfig(body);
        sendJson(res, 200, { ok: true, config: aiBus.redactConfig(next) });
        return;
      }
    }

    if (pathname === '/api/ai/models' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const models = await aiBus.listModels({
        profileId: body.profileId,
        provider: body.provider,
        baseUrl: body.baseUrl,
        apiKey: body.apiKey
      });
      sendJson(res, 200, { ok: true, models });
      return;
    }

    // ==================== IDEA BRAINSTORM & GLOBAL CHAT APIs ====================
    if (pathname === '/api/idea/brainstorm' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const message = String(body.message || '').trim();
      if (!message) return sendJson(res, 400, { error: '请输入一句话灵感或链接' });
      const history = Array.isArray(body.history) ? body.history : [];
      const currentDraft = body.draft && typeof body.draft === 'object' ? body.draft : {};
      const { urlMeta, enrichedMessage } = await enrichMessageWithUrls(message, body.parseUrls !== false);

      const systemPrompt = buildGrillBrainstormPrompt(currentDraft);
      const result = await aiBus.invoke('llm.structured', {
        systemPrompt,
        history: history.map((m) => ({ role: m.role, content: m.content })),
        prompt: enrichedMessage,
        jsonMode: true
      });
      const parsedObj = parseLlmJson(result.text);
      const parsed = parsedObj ? {
        reply: String(parsedObj.reply || '').trim() || result.text,
        question: String(parsedObj.question || '').trim(),
        options: Array.isArray(parsedObj.options) ? parsedObj.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 4) : [],
        draftPatch: parsedObj.draftPatch && typeof parsedObj.draftPatch === 'object' ? parsedObj.draftPatch : {}
      } : {
        reply: result.text,
        question: '',
        options: [],
        draftPatch: {}
      };
      sendJson(res, 200, { ok: true, parsed, urlMeta, rawText: result.text });
      return;
    }

    if (pathname === '/api/idea/create-from-brainstorm' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const title = String(body.title || '').trim();
      if (!title) return sendJson(res, 400, { error: '灵感标题不能为空' });

      const keyThoughts = Array.isArray(body.keyThoughts)
        ? body.keyThoughts.map((k) => String(k).trim()).filter(Boolean)
        : [];
      const references = Array.isArray(body.references)
        ? body.references.filter((r) => r && r.url).map((r) => ({
            title: String(r.title || r.url).trim(),
            url: String(r.url).trim(),
            note: String(r.note || '').trim()
          }))
        : [];
      const history = Array.isArray(body.history) ? body.history : [];

      const task = await createTaskRecord({
        categoryDir: '01_idea记录',
        parentDir: String(body.parentDir || ''),
        title,
        goal: String(body.goal || '').trim(),
        tags: Array.isArray(body.tags) ? body.tags : [],
        todos: Array.isArray(body.todos) ? body.todos : [],
        conclusions: keyThoughts.map((text, idx) => ({ id: `k_${Date.now()}_${idx}`, text })),
        references
      });

      const taskDir = path.join(ROOT_DIR, task._folderPath);
      if (history.length > 0) {
        await fs.writeFile(path.join(taskDir, 'chat_history.json'), JSON.stringify(history, null, 2), 'utf-8');
      }
      if (keyThoughts.length > 0 || references.length > 0) {
        const draftLines = [
          `# ${task.id} · ${task.title} 头脑风暴纪要`,
          '',
          `## 核心目标`,
          task.goal || '（待补充）',
          '',
          `## 关键想法`,
          ...(keyThoughts.length ? keyThoughts.map((k) => `- ${k}`) : ['- 暂无']),
          '',
          `## 参考链接`,
          ...(references.length ? references.map((r) => `- [${r.title}](${r.url})${r.note ? `：${r.note}` : ''}`) : ['- 暂无']),
          ''
        ];
        await fs.writeFile(path.join(taskDir, '01_灵感草稿', '头脑风暴纪要.md'), draftLines.join('\n'), 'utf-8');
      }
      const cat = CATEGORY_BY_DIR.get('01_idea记录');
      const ctx = await buildAgentContext(taskDir, task, cat);
      await fs.writeFile(path.join(taskDir, 'CONTEXT.md'), ctx, 'utf-8');
      workspaceStore.invalidate('tasks');
      sendJson(res, 201, { ok: true, task });
      return;
    }

    if (pathname === '/api/global-chat') {
      await fs.mkdir(path.dirname(GLOBAL_CHAT_PATH), { recursive: true });
      if (req.method === 'GET') {
        let history = [];
        if (await exists(GLOBAL_CHAT_PATH)) {
          try { history = JSON.parse(await fs.readFile(GLOBAL_CHAT_PATH, 'utf-8')); } catch {}
        }
        sendJson(res, 200, { history: Array.isArray(history) ? history : [] });
        return;
      }
      if (req.method === 'DELETE') {
        await fs.writeFile(GLOBAL_CHAT_PATH, '[]', 'utf-8');
        sendJson(res, 200, { ok: true });
        return;
      }
      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        const message = String(body.message || '').trim();
        if (!message) return sendJson(res, 400, { error: '消息不能为空' });
        let history = [];
        if (await exists(GLOBAL_CHAT_PATH)) {
          try { history = JSON.parse(await fs.readFile(GLOBAL_CHAT_PATH, 'utf-8')); } catch {}
        }
        if (!Array.isArray(history)) history = [];
        const cfg = await readAiConfig();
        const state = await workspaceStore.getFullState();
        const activeCount = (state.tasks || []).filter((t) => t.status !== 'done' && t.status !== 'archived').length;
        const recentTitles = (state.tasks || []).slice(0, 12).map((t) => `- [${t.id}] ${t.title} (${t.status})`).join('\n');
        const { enrichedMessage } = await enrichMessageWithUrls(message, true);
        const systemContext = `这是个人工作台「全局自由对话」模式。\n当前未完成任务数：${activeCount} / 总任务数：${(state.tasks || []).length}\n最近任务概览：\n${recentTitles || '暂无任务'}\n\n请作为用户的个人工作台总控助手，结合以上上下文回答问题、梳理思路或帮助拆解灵感。`;
        const reply = await callLlm(cfg, systemContext, history, enrichedMessage);
        const now = nowIso();
        history.push({ id: `gm_${Date.now()}_u`, role: 'user', content: message, createdAt: now });
        history.push({ id: `gm_${Date.now()}_a`, role: 'assistant', content: reply, createdAt: nowIso() });
        await fs.writeFile(GLOBAL_CHAT_PATH, JSON.stringify(history, null, 2), 'utf-8');
        sendJson(res, 200, { ok: true, reply, history });
        return;
      }
    }

    if (req.method === 'POST' && pathname === '/api/parents') {
      const body = await readJsonBody(req);
      const cat = CATEGORY_BY_DIR.get(body.category);
      if (!cat) return sendJson(res, 400, { error: '无效的分类目录' });
      const dirName = sanitizeFolderPart(body.name);
      if (!dirName || RESERVED_CATEGORY_SUBDIRS.has(dirName.toLowerCase())) {
        return sendJson(res, 400, { error: '父目录名称无效或为系统保留名称（.skills）' });
      }
      const parentPath = path.join(ROOT_DIR, cat.dir, dirName);
      if (!isInsideRoot(parentPath)) return sendJson(res, 400, { error: '非法路径' });
      await fs.mkdir(parentPath, { recursive: true });
      await fs.writeFile(
        path.join(parentPath, '.parent.json'),
        JSON.stringify({
          name: String(body.name).trim(),
          description: String(body.description || '').trim(),
          createdAt: nowIso()
        }, null, 2),
        'utf-8'
      );
      sendJson(res, 201, { ok: true, dirName, category: cat.dir });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/tasks') {
      const body = await readJsonBody(req);
      const task = await createTaskRecord({
        categoryDir: body.category,
        parentDir: body.parentDir || '',
        title: body.title,
        goal: body.goal || '',
        tags: body.tags || [],
        todos: body.todos || [],
        closure: body.closure || null
      });
      sendJson(res, 201, { ok: true, task });
      return;
    }

    const taskMatch = pathname.match(/^\/api\/tasks\/([^/]+)(?:\/(promote|ledger|open|files|file|upload|open-file|context|chat))?$/);
    if (taskMatch) {
      const taskId = taskMatch[1];
      const action = taskMatch[2] || '';
      const found = await findTaskById(taskId);
      if (!found) return sendJson(res, 404, { error: `未找到任务: ${taskId}` });
      const { task, cat, absDir } = found;

      if (!action && req.method === 'PATCH') {
        const body = await readJsonBody(req);
        const updated = { ...task };
        delete updated._folderPath;

        if (body.title !== undefined) updated.title = String(body.title).trim() || updated.title;
        if (body.goal !== undefined) updated.goal = String(body.goal);
        if (body.progress !== undefined) {
          updated.progress = Math.max(0, Math.min(100, Number(body.progress) || 0));
        }
        if (Array.isArray(body.tags)) {
          updated.tags = Array.from(new Set(body.tags.map((t) => String(t).trim()).filter(Boolean)));
        }
        if (Array.isArray(body.todos)) {
          updated.todos = body.todos.map((t, i) => ({
            id: t.id || `t${Date.now()}_${i}`,
            text: String(t.text || '').trim(),
            done: Boolean(t.done)
          })).filter((t) => t.text);
        }
        if (Array.isArray(body.conclusions)) {
          updated.conclusions = body.conclusions.map((c, i) => ({
            id: c.id || `k${Date.now()}_${i}`,
            text: String(c.text || '').trim(),
            createdAt: c.createdAt || nowIso()
          })).filter((c) => c.text);
        }
        if (Array.isArray(body.references)) {
          updated.references = body.references.map((r, i) => ({
            id: r.id || `r${Date.now()}_${i}`,
            title: String(r.title || '').trim(),
            url: String(r.url || '').trim(),
            note: String(r.note || '').trim(),
            createdAt: r.createdAt || nowIso()
          })).filter((r) => r.url || r.title);
        }
        if (Array.isArray(body.closure)) {
          updated.closure = body.closure.map((c, i) => ({
            id: c.id || `c${Date.now()}_${i}`,
            text: String(c.text || '').trim(),
            done: Boolean(c.done)
          })).filter((c) => c.text);
        }
        if (body.closureSummary !== undefined) {
          updated.closureSummary = String(body.closureSummary);
        }
        if (body.status !== undefined) {
          if (!STATUS_LABELS[body.status]) {
            return sendJson(res, 400, { error: '无效的任务状态' });
          }
          if (body.status === 'done') {
            const err = validateClosure(updated);
            if (err) return sendJson(res, 400, { error: err });
            updated.progress = 100;
            updated.completedAt = updated.completedAt || nowIso();
          } else {
            updated.completedAt = '';
          }
          updated.status = body.status;
        }

        let targetDir = absDir;
        if (body.parentDir !== undefined && body.parentDir !== task.parentDir) {
          const catPath = path.join(ROOT_DIR, task.category);
          const folderName = path.basename(absDir);
          const destBase = body.parentDir ? path.join(catPath, body.parentDir) : catPath;
          await fs.mkdir(destBase, { recursive: true });
          const newDir = path.join(destBase, folderName);
          if (!isInsideRoot(newDir)) return sendJson(res, 400, { error: '非法目标路径' });
          if (newDir !== absDir) {
            await fs.rename(absDir, newDir);
            targetDir = newDir;
          }
          updated.parentDir = body.parentDir;
        }

        updated.updatedAt = nowIso();
        await writeTaskFiles(targetDir, updated);
        updated._folderPath = path.relative(ROOT_DIR, targetDir).replace(/\\/g, '/');
        sendJson(res, 200, { ok: true, task: updated });
        return;
      }

      if (!action && req.method === 'DELETE') {
        if (!isInsideRoot(absDir)) return sendJson(res, 400, { error: '非法路径' });
        await fs.rm(absDir, { recursive: true, force: true });
        sendJson(res, 200, { ok: true });
        return;
      }

      if (action === 'promote' && req.method === 'POST') {
        if (task.prefix !== 'IDEA') {
          return sendJson(res, 400, { error: '仅 idea记录 支持转化为正式任务' });
        }
        const body = await readJsonBody(req);
        const targetCategory = body.targetCategory;
        if (!CATEGORY_BY_DIR.has(targetCategory) || targetCategory === '01_idea记录') {
          return sendJson(res, 400, { error: '请选择有效的目标执行分类' });
        }
        const newTask = await createTaskRecord({
          categoryDir: targetCategory,
          parentDir: body.parentDir || '',
          title: body.title || task.title,
          goal: body.goal !== undefined ? body.goal : task.goal,
          tags: task.tags || [],
          todos: (task.todos || []).map((t) => ({ ...t })),
          conclusions: (task.conclusions || []).map((c) => ({ ...c })),
          references: (task.references || []).map((r) => ({ ...r })),
          sourceTaskId: task.id,
          status: 'in_progress'
        });

        const updatedIdea = { ...task };
        delete updatedIdea._folderPath;
        updatedIdea.closure = (updatedIdea.closure || []).map((c) => ({ ...c, done: true }));
        if (updatedIdea.closure.length === 0) {
          updatedIdea.closure = [{ id: `c${Date.now()}`, text: '已转化为正式任务', done: true }];
        }
        updatedIdea.closureSummary = `已转化为正式任务：${newTask.id}（${newTask.title}）`;
        updatedIdea.promotedToTaskId = newTask.id;
        updatedIdea.status = 'done';
        updatedIdea.progress = 100;
        updatedIdea.completedAt = nowIso();
        updatedIdea.updatedAt = nowIso();
        await writeTaskFiles(absDir, updatedIdea);

        sendJson(res, 201, { ok: true, newTask, ideaTask: updatedIdea });
        return;
      }

      if (action === 'files' && req.method === 'GET') {
        const listing = await listTaskFiles(absDir, cat);
        sendJson(res, 200, listing);
        return;
      }

      if (action === 'file') {
        if (req.method === 'GET') {
          const rel = url.searchParams.get('path') || '';
          const target = path.join(absDir, rel);
          if (!rel || !isInsideDir(absDir, target) || !(await exists(target))) {
            return sendJson(res, 404, { error: '文件不存在' });
          }
          const ext = path.extname(target).toLowerCase();
          if (url.searchParams.get('raw') === '1') {
            const buf = await fs.readFile(target);
            res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
            res.end(buf);
            return;
          }
          const content = await fs.readFile(target, 'utf-8');
          sendJson(res, 200, { path: rel, content });
          return;
        }
        if (req.method === 'PUT') {
          const body = await readJsonBody(req);
          const rel = String(body.path || '').replace(/^[/\\]+/, '');
          const target = path.join(absDir, rel);
          if (!rel || !isInsideDir(absDir, target)) {
            return sendJson(res, 400, { error: '非法文件路径' });
          }
          await fs.mkdir(path.dirname(target), { recursive: true });
          await fs.writeFile(target, String(body.content ?? ''), 'utf-8');
          const ctx = await buildAgentContext(absDir, task, cat);
          await fs.writeFile(path.join(absDir, 'CONTEXT.md'), ctx, 'utf-8');
          sendJson(res, 200, { ok: true, path: rel });
          return;
        }
        if (req.method === 'DELETE') {
          const rel = url.searchParams.get('path') || '';
          const target = path.join(absDir, rel);
          if (!rel || !isInsideDir(absDir, target)) {
            return sendJson(res, 400, { error: '非法文件路径' });
          }
          await fs.rm(target, { force: true });
          sendJson(res, 200, { ok: true });
          return;
        }
      }

      if (action === 'upload' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const folder = String(body.folder || '').replace(/^[/\\]+/, '');
        const filename = sanitizeFileName(body.filename || 'file.bin');
        const target = folder ? path.join(absDir, folder, filename) : path.join(absDir, filename);
        if (!isInsideDir(absDir, target)) return sendJson(res, 400, { error: '非法上传路径' });
        await fs.mkdir(path.dirname(target), { recursive: true });
        const buf = Buffer.from(String(body.base64 || ''), 'base64');
        await fs.writeFile(target, buf);
        sendJson(res, 201, { ok: true, relPath: path.relative(absDir, target).replace(/\\/g, '/') });
        return;
      }

      if (action === 'open-file' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const target = path.join(absDir, String(body.path || ''));
        if (!isInsideDir(absDir, target) || !(await exists(target))) {
          return sendJson(res, 404, { error: '文件不存在' });
        }
        openInExplorer(target);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (action === 'context' && req.method === 'GET') {
        const ctx = await buildAgentContext(absDir, task, cat);
        await fs.writeFile(path.join(absDir, 'CONTEXT.md'), ctx, 'utf-8');
        sendJson(res, 200, { context: ctx, path: path.join(absDir, 'CONTEXT.md') });
        return;
      }

      if (action === 'chat') {
        const chatPath = path.join(absDir, 'chat_history.json');
        if (req.method === 'GET') {
          let history = [];
          if (await exists(chatPath)) {
            try { history = JSON.parse(await fs.readFile(chatPath, 'utf-8')); } catch {}
          }
          sendJson(res, 200, { history: Array.isArray(history) ? history : [] });
          return;
        }
        if (req.method === 'DELETE') {
          await fs.writeFile(chatPath, '[]', 'utf-8');
          sendJson(res, 200, { ok: true });
          return;
        }
        if (req.method === 'POST') {
          const body = await readJsonBody(req);
          const message = String(body.message || '').trim();
          if (!message) return sendJson(res, 400, { error: '消息不能为空' });
          let history = [];
          if (await exists(chatPath)) {
            try { history = JSON.parse(await fs.readFile(chatPath, 'utf-8')); } catch {}
          }
          if (!Array.isArray(history)) history = [];
          const cfg = await readAiConfig();
          const systemContext = await buildAgentContext(absDir, task, cat);
          const { urlMeta, enrichedMessage } = await enrichMessageWithUrls(message, body.parseUrls !== false);
          const useGrill = Boolean(body.grillMode);
          const now = nowIso();

          if (useGrill) {
            const grillPrompt = `${systemContext}\n\n---\n${buildGrillBrainstormPrompt({
              title: task.title,
              goal: task.goal,
              keyThoughts: (task.conclusions || []).map((c) => c.text),
              tags: task.tags || [],
              todos: (task.todos || []).map((t) => t.text)
            })}`;
            const result = await aiBus.invoke('llm.structured', {
              systemPrompt: grillPrompt,
              history: history.map((m) => ({ role: m.role, content: m.content })),
              prompt: enrichedMessage,
              jsonMode: true
            });
            const parsedObj = parseLlmJson(result.text);
            const parsed = parsedObj ? {
              reply: String(parsedObj.reply || '').trim() || result.text,
              question: String(parsedObj.question || '').trim(),
              options: Array.isArray(parsedObj.options) ? parsedObj.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 4) : [],
              draftPatch: parsedObj.draftPatch && typeof parsedObj.draftPatch === 'object' ? parsedObj.draftPatch : {}
            } : { reply: result.text, question: '', options: [], draftPatch: {} };

            const displayReply = parsed.question
              ? `${parsed.reply}\n\n❓ **${parsed.question}**`
              : parsed.reply;
            history.push({ id: `m_${Date.now()}_u`, role: 'user', content: message, createdAt: now });
            history.push({
              id: `m_${Date.now()}_a`,
              role: 'assistant',
              content: displayReply,
              options: parsed.options,
              draftPatch: parsed.draftPatch,
              createdAt: nowIso()
            });
            await fs.writeFile(chatPath, JSON.stringify(history, null, 2), 'utf-8');
            const ctx = await buildAgentContext(absDir, task, cat);
            await fs.writeFile(path.join(absDir, 'CONTEXT.md'), ctx, 'utf-8');
            sendJson(res, 200, { ok: true, reply: displayReply, history, grill: parsed, urlMeta });
            return;
          }

          const reply = await callLlm(cfg, systemContext, history, enrichedMessage);
          history.push({ id: `m_${Date.now()}_u`, role: 'user', content: message, createdAt: now });
          history.push({ id: `m_${Date.now()}_a`, role: 'assistant', content: reply, createdAt: nowIso() });
          await fs.writeFile(chatPath, JSON.stringify(history, null, 2), 'utf-8');
          const ctx = await buildAgentContext(absDir, task, cat);
          await fs.writeFile(path.join(absDir, 'CONTEXT.md'), ctx, 'utf-8');
          sendJson(res, 200, { ok: true, reply, history, urlMeta });
          return;
        }
      }

      if (action === 'ledger') {
        const ledgerPath = path.join(absDir, 'ledger.csv');
        if (req.method === 'GET') {
          let raw = '';
          if (await exists(ledgerPath)) {
            raw = await fs.readFile(ledgerPath, 'utf-8');
          } else {
            raw = 'date,type,category,amount,note\n';
            await fs.writeFile(ledgerPath, raw, 'utf-8');
          }
          const lines = raw.split(/\r?\n/).filter((l) => l.trim());
          const entries = [];
          let totalIncome = 0;
          let totalExpense = 0;
          for (let i = 1; i < lines.length; i++) {
            const [date, type, category, amountStr, note] = parseCsvLine(lines[i]);
            const amount = Number(amountStr) || 0;
            if (type === 'income') totalIncome += amount;
            else totalExpense += amount;
            entries.push({ date, type, category, amount, note: note || '' });
          }
          entries.reverse();
          sendJson(res, 200, {
            entries,
            summary: { totalIncome, totalExpense, balance: totalIncome - totalExpense }
          });
          return;
        }
        if (req.method === 'POST') {
          const body = await readJsonBody(req);
          const date = String(body.date || new Date().toISOString().slice(0, 10));
          const type = body.type === 'income' ? 'income' : 'expense';
          const category = String(body.category || '日常消费').trim();
          const amount = Number(body.amount);
          const note = String(body.note || '').trim();
          if (!Number.isFinite(amount) || amount <= 0) {
            return sendJson(res, 400, { error: '金额必须为大于 0 的数字' });
          }
          if (!(await exists(ledgerPath))) {
            await fs.writeFile(ledgerPath, 'date,type,category,amount,note\n', 'utf-8');
          }
          const row = [date, type, category, amount, note].map(escapeCsvCell).join(',') + '\n';
          await fs.appendFile(ledgerPath, row, 'utf-8');
          sendJson(res, 201, { ok: true });
          return;
        }
      }

      if (action === 'open' && req.method === 'POST') {
        openInExplorer(absDir);
        sendJson(res, 200, { ok: true, path: absDir });
        return;
      }
    }

    if (req.method === 'POST' && pathname === '/api/open-root') {
      openInExplorer(ROOT_DIR);
      sendJson(res, 200, { ok: true, path: ROOT_DIR });
      return;
    }

    sendJson(res, 404, { error: 'Not Found' });
  } catch (err) {
    sendJson(res, 500, { error: err?.message || 'Internal Server Error' });
  }
}

const server = http.createServer(handleHttpRequest);
const serverV6 = http.createServer(handleHttpRequest);

Promise.all([ensureBaseDirectories(), pluginLoader.discoverAndLoad()]).then(async ([, loadedPlugins]) => {
  server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      console.log(`WorkPlatform 服务已在 http://127.0.0.1:${PORT} 运行中，无需重复启动。`);
      process.exit(0);
    }
    console.error('WorkPlatform server error:', err);
    process.exit(1);
  });

  server.listen(PORT, '127.0.0.1', () => {
    console.log(`WorkPlatform server running at http://127.0.0.1:${PORT} (plugins: ${loadedPlugins.length})`);
    console.log(`Workspace root: ${ROOT_DIR}`);
  });

  // Also bind IPv6 ::1 so http://localhost:PORT avoids the ~2s Windows IPv6 fallback stall
  serverV6.on('error', () => {
    // Ignore if IPv6 loopback is unavailable on host
  });
  serverV6.listen(PORT, '::1', () => {
    console.log(`WorkPlatform IPv6 loopback ready at http://[::1]:${PORT}`);
  });

  // Pre-warm in-memory index asynchronously after sockets are open
  workspaceStore.warm().catch(() => {});
});
