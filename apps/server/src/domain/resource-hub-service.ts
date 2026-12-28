import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { ulid } from 'ulid';
import {
  type ArchiveFileToHubAssetsInput,
  type ArchiveFileToHubAssetsResult,
  type CreateHubToolInput,
  type CreateWorkspaceByRuleInput,
  type CreateWorkspaceByRuleResult,
  type HubAssetBrowseResult,
  type HubAssetCategoryMeta,
  type HubAssetItem,
  type HubAssetMediaType,
  type HubAssetTextPreview,
  type HubSkillItem,
  type HubSkillsListResult,
  type HubToolItem,
  type HubToolsListResult,
  type UpdateHubAssetMetaInput,
  type WorkspaceCategoryRule,
} from '@workplatform/shared';
import { config, isInsideDir, nowIso, sanitizeFolderPart } from '../config.js';
import { db } from '../db/index.js';
import { goals, tasks } from '../db/schema.js';
import { registerAsset } from './asset-service.js';
import { createGoal, linkTaskToGoal } from './goal-service.js';
import { createCategoryTask, createIdeaTask } from './task-service.js';
import {
  buildLauncherCommand,
  copyUserExploreMaterials,
  ensureGoalWorkspace,
  getEffectiveResourceHubRoot,
  getEffectiveWorkspaceRoot,
  getWorkspaceLauncherPrefs,
  invokeExternalLauncher,
  sanitizeSlug,
  writeWorkspaceMcpJson,
} from './workspace-launcher-service.js';

export const WORKSPACE_CATEGORY_RULES: readonly WorkspaceCategoryRule[] = [
  {
    id: 'idea',
    dir: '01_idea记录',
    name: 'idea记录',
    prefix: 'IDEA',
    description: '快速记录临时灵感，沉淀草稿与参考资料，可随时转化为正式工作目录',
    subfolders: ['01_灵感草稿', '02_参考资料'],
    defaultClosure: ['明确核心价值与可行性评估', '决定归档或转化为正式执行任务'],
  },
  {
    id: 'read',
    dir: '02_阅读计划',
    name: '阅读计划',
    prefix: 'READ',
    description: '管理书籍、论文或长文阅读任务，沉淀笔记与输出书评',
    subfolders: ['01_电子书与原文', '02_阅读笔记', '03_输出书评'],
    defaultClosure: ['完成全书或目标章节阅读', '整理核心笔记与关键摘录', '输出至少 1 篇读后总结或行动清单'],
  },
  {
    id: 'video',
    dir: '03_视频制作',
    name: '视频制作',
    prefix: 'VID',
    description: '跟踪视频的文案脚本、素材、工程文件与成片产物',
    subfolders: ['01_文案脚本', '02_素材', '03_工程文件', '04_成片产物'],
    defaultClosure: ['完成文案脚本与分镜确认', '完成素材收集、剪辑、配音与字幕', '导出成片产物并完成发布或归档'],
  },
  {
    id: 'game',
    dir: '04_游戏制作',
    name: '游戏制作',
    prefix: 'GAME',
    description: '管理游戏策划、源码、美术音效与构建版本',
    subfolders: ['01_策划设计', '02_源码', '03_美术音效资源', '04_构建产物'],
    defaultClosure: ['完成核心玩法设计与原型验证', '完成可玩版本开发与核心测试', '产出可运行构建包与版本复盘'],
  },
  {
    id: 'dev',
    dir: '05_开发计划',
    name: '开发计划',
    prefix: 'DEV',
    description: '管理软件工程、工具开发与技术实验项目',
    subfolders: ['01_需求与设计', '02_源码', '03_测试与文档', '04_发布产物'],
    defaultClosure: ['完成需求设计与核心功能开发', '通过功能测试与关键边界检查', '完成打包部署与使用文档更新'],
  },
  {
    id: 'growth',
    dir: '06_个人成长',
    name: '个人成长',
    prefix: 'GROW',
    description: '沉淀个人成长素材、习惯养成与阶段复盘',
    subfolders: ['01_成长素材', '02_复盘日记', '03_行动沉淀'],
    defaultClosure: ['完成阶段素材整理或实践打卡', '输出可复用的个人方法论或复盘总结'],
  },
  {
    id: 'finance',
    dir: '07_金融学习',
    name: '金融学习',
    prefix: 'FIN',
    description: '金融知识体系学习、策略研究与回测实验',
    subfolders: ['01_学习资料', '02_实验数据与回测', '03_实验报告'],
    defaultClosure: ['完成理论学习或策略假设梳理', '完成实验/回测并记录真实数据', '输出风险评估与实验结论报告'],
  },
  {
    id: 'wealth',
    dir: '08_财富记录',
    name: '财富记录',
    prefix: 'WLTH',
    description: '管理月度/专项每日账单流水与储蓄规划',
    subfolders: ['01_账单凭证', '02_月度复盘'],
    defaultClosure: ['完成周期内每日收支账单核对', '核对储蓄规划达成率并完成复盘'],
  },
  {
    id: 'other',
    dir: '09_其他',
    name: '其他',
    prefix: 'MISC',
    description: '暂未归类的临时或综合任务，后续可随时拆分迁移',
    subfolders: ['01_资料', '02_产物'],
    defaultClosure: ['达成预设任务目标', '整理产出物并完成归档'],
  },
];

const WORKSPACE_RULE_BY_DIR = new Map(WORKSPACE_CATEGORY_RULES.map((r) => [r.dir, r]));

export const HUB_ASSET_CATEGORIES: readonly HubAssetCategoryMeta[] = [
  { id: 'video', dir: '01_视频素材', name: '视频素材', desc: 'B-roll、转场、绿幕、片头与参考视频' },
  { id: 'audio', dir: '02_音频素材', name: '音频素材', desc: 'BGM、音效 SFX、配音与 TTS 音色样本' },
  { id: 'image', dir: '03_图像与贴图', name: '图像与贴图', desc: '图标、UI 素材、PBR 贴图、封面模板' },
  { id: 'model3d', dir: '04_3D与游戏模型', name: '3D与游戏模型', desc: 'GLB/GLTF/OBJ/FBX/Blender 3D 模型与场景资产' },
  { id: 'llm', dir: '05_大语言与AI模型', name: '大语言与AI模型', desc: '大语言模型 (GGUF/Ollama)、LoRA、视觉/语音权重' },
  { id: 'opensource', dir: '06_开源项目与代码模板', name: '开源项目与代码模板', desc: '开源参考项目、Shader、字体库与脚手架' },
  { id: 'original', dir: '07_自创素材', name: '自创素材', desc: '个人原创沉淀的品牌素材、脚本模板与可复用产出' },
];

const HUB_ASSET_CAT_BY_DIR = new Map(HUB_ASSET_CATEGORIES.map((c) => [c.dir, c]));

const HUB_CAT_TO_DB_CATEGORY: Record<string, string> = {
  '01_视频素材': 'videos',
  '02_音频素材': 'audio',
  '03_图像与贴图': 'images',
  '04_3D与游戏模型': 'models_3d',
  '05_大语言与AI模型': 'other',
  '06_开源项目与代码模板': 'templates',
  '07_自创素材': 'templates',
};

const RESERVED_SUBDIRS = new Set(['.skills', 'skill', '_ledger', '_library', '.thumbs']);
const ASSET_SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '__pycache__',
  '.venv',
  'venv',
  '.thumbs',
  '.skills',
  '.cache',
  '.turbo',
  'dist',
  '.next',
]);

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.svg', '.ico']);
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.m4v', '.ogg', '.mkv', '.avi', '.lrf']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.flac', '.aac', '.m4a', '.opus']);
const MODEL3D_EXTS = new Set(['.glb', '.gltf', '.obj', '.fbx', '.stl', '.blend', '.usdz', '.dae', '.ply']);
const HDR_EXTS = new Set(['.exr', '.hdr']);
const HTML_EXTS = new Set(['.html', '.htm']);
const PDF_EXTS = new Set(['.pdf']);
const ARCHIVE_EXTS = new Set(['.zip', '.tar', '.gz', '.7z', '.rar']);
const MARKDOWN_EXTS = new Set(['.md', '.markdown', '.mdx']);
const LLM_EXTS = new Set(['.gguf', '.safetensors', '.bin', '.pt', '.pth', '.onnx', '.ckpt', '.lora', '.mlmodel']);
const TEXT_EXTS = new Set([
  '.md', '.markdown', '.mdx', '.txt', '.json', '.csv', '.tsv', '.yaml', '.yml',
  '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.py', '.html', '.htm', '.css',
  '.xml', '.ini', '.toml', '.sh', '.ps1', '.bat', '.cmd', '.sql', '.log',
  '.c', '.cpp', '.h', '.java', '.go', '.rs', '.vue', '.svelte',
]);

export const RESOURCE_MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.lrf': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4v': 'video/x-m4v',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.ogg': 'video/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  '.opus': 'audio/opus',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
};

function isSameOrInsideDir(baseDir: string, targetPath: string): boolean {
  const rel = path.relative(path.resolve(baseDir), path.resolve(targetPath));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function toPosixRel(baseDir: string, targetPath: string): string {
  return path.relative(path.resolve(baseDir), path.resolve(targetPath)).replaceAll('\\', '/');
}

function getYearMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function inferAssetMediaType(ext: string, catId: string, isDir: boolean): HubAssetMediaType {
  if (isDir) {
    if (catId === 'llm') return 'llm';
    if (catId === 'opensource') return 'opensource';
    return 'folder';
  }
  if (VIDEO_EXTS.has(ext)) return 'video';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (HDR_EXTS.has(ext)) return 'hdr';
  if (MODEL3D_EXTS.has(ext)) return 'model3d';
  if (HTML_EXTS.has(ext)) return 'html';
  if (PDF_EXTS.has(ext)) return 'pdf';
  if (ARCHIVE_EXTS.has(ext)) return 'archive';
  if (LLM_EXTS.has(ext)) return 'llm';
  if (MARKDOWN_EXTS.has(ext)) return 'markdown';
  if (TEXT_EXTS.has(ext)) return 'text';
  return 'other';
}

function isPreviewableMediaType(mediaType: HubAssetMediaType): boolean {
  return (
    mediaType === 'image' ||
    mediaType === 'video' ||
    mediaType === 'audio' ||
    mediaType === 'pdf' ||
    mediaType === 'markdown' ||
    mediaType === 'text' ||
    mediaType === 'html'
  );
}

// ==================== 1. Rule-based Workspace Creation ====================

export function listWorkspaceCategoryRules(): WorkspaceCategoryRule[] {
  return WORKSPACE_CATEGORY_RULES.map((r) => ({
    ...r,
    subfolders: [...r.subfolders],
    defaultClosure: [...r.defaultClosure],
  }));
}

function computeNextRuleCode(catDirPath: string, prefix: string, ym: string): string {
  const re = new RegExp(`^${prefix}-${ym}-(\\d+)`, 'i');
  let maxSeq = 0;

  const scanDir = (dir: string, depth: number) => {
    if (!fs.existsSync(dir) || depth > 2) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const m = entry.name.match(re);
      if (m) {
        const n = Number(m[1]);
        if (n > maxSeq) maxSeq = n;
      } else if (depth < 2 && !RESERVED_SUBDIRS.has(entry.name)) {
        scanDir(path.join(dir, entry.name), depth + 1);
      }
    }
  };
  scanDir(catDirPath, 0);

  const dbTasks = db.select({ displayCode: tasks.displayCode }).from(tasks).all();
  for (const row of dbTasks) {
    const m = String(row.displayCode || '').match(re);
    if (m) {
      const n = Number(m[1]);
      if (n > maxSeq) maxSeq = n;
    }
  }

  return `${prefix}-${ym}-${String(maxSeq + 1).padStart(2, '0')}`;
}

export function createWorkspaceByRule(
  input: CreateWorkspaceByRuleInput
): CreateWorkspaceByRuleResult {
  const rule = WORKSPACE_RULE_BY_DIR.get(input.categoryDir);
  if (!rule) {
    throw new Error(`INVALID_CATEGORY_DIR: 未知分类目录 ${input.categoryDir}`);
  }
  const title = input.title.trim();
  if (!title) {
    throw new Error('TITLE_REQUIRED: 工作目录标题不能为空');
  }

  const root = getEffectiveWorkspaceRoot();
  const prefs = getWorkspaceLauncherPrefs();
  const launcher = input.launcher ?? prefs.defaultLauncher;

  const categoryRoot = path.join(root, rule.dir);
  fs.mkdirSync(categoryRoot, { recursive: true });

  let targetBase = categoryRoot;
  if (input.parentDir && input.parentDir.trim()) {
    const rawParent = input.parentDir.trim();
    if (rawParent.includes('\0') || rawParent.includes('..') || path.isAbsolute(rawParent)) {
      throw new Error('INVALID_PARENT_DIR: 父目录名非法');
    }
    const cleanParent = sanitizeSlug(rawParent, 48);
    const candidate = path.join(categoryRoot, cleanParent);
    if (!isInsideDir(categoryRoot, candidate)) {
      throw new Error('INVALID_PARENT_DIR: 父目录越界');
    }
    fs.mkdirSync(candidate, { recursive: true });
    targetBase = candidate;
  }

  const ym = getYearMonth();
  const displayCode = computeNextRuleCode(categoryRoot, rule.prefix, ym);
  const folderName = `${displayCode}_${sanitizeSlug(title, 44)}`;
  const dirPath = path.join(targetBase, folderName);
  if (!isInsideDir(root, dirPath)) {
    throw new Error('SECURITY_VIOLATION: 工作目录越界');
  }

  fs.mkdirSync(dirPath, { recursive: true });
  for (const sub of rule.subfolders) {
    fs.mkdirSync(path.join(dirPath, sub), { recursive: true });
  }

  if (rule.prefix === 'IDEA') {
    const draftPath = path.join(dirPath, '01_灵感草稿', '主草稿.md');
    if (!fs.existsSync(draftPath)) {
      fs.writeFileSync(
        draftPath,
        `# ${title} · 灵感草稿\n\n## 核心想法\n${input.goalNote?.trim() || '在这里记录初始想法、参考与待验证问题。'}\n\n## 待验证问题\n- \n`,
        'utf8'
      );
    }
  } else if (rule.prefix === 'WLTH') {
    const ledgerPath = path.join(dirPath, 'ledger.csv');
    if (!fs.existsSync(ledgerPath)) {
      fs.writeFileSync(ledgerPath, 'date,type,category,amount,note\n', 'utf8');
    }
  }

  const relativePath = toPosixRel(root, dirPath);
  const refs = input.referenceUrl?.trim() ? [{ url: input.referenceUrl.trim(), title: '参考链接' }] : [];

  const createdTask =
    rule.dir === '01_idea记录'
      ? createIdeaTask({
          title,
          goalNote: input.goalNote,
          tags: input.tags,
          references: refs,
          actorType: 'user',
          idempotencyKey: `rule_idea_${ulid()}`,
        })
      : createCategoryTask({
          categoryDir: rule.dir,
          title,
          goalNote: input.goalNote,
          tags: input.tags,
          references: refs,
          customCriteria: rule.defaultClosure,
          actorType: 'user',
          idempotencyKey: `rule_task_${ulid()}`,
        });

  let migratedFiles: string[] = [];
  let sourceIdea: typeof tasks.$inferSelect | undefined;
  if (input.ideaTaskId) {
    sourceIdea = db.select().from(tasks).where(eq(tasks.id, input.ideaTaskId)).get();
    const srcExploreDir =
      typeof sourceIdea?.metaJson?.exploreDir === 'string' && sourceIdea.metaJson.exploreDir.trim()
        ? path.resolve(sourceIdea.metaJson.exploreDir.trim())
        : null;
    if (srcExploreDir && fs.existsSync(srcExploreDir)) {
      const destSub = rule.subfolders[0] ? path.join(dirPath, rule.subfolders[0]) : dirPath;
      migratedFiles = copyUserExploreMaterials(srcExploreDir, destSub);
    }
  }

  let goalId: string | null = null;
  const shouldCreateGoal = input.createGoal ?? rule.dir !== '01_idea记录';
  if (shouldCreateGoal) {
    const createdGoal = createGoal({
      title,
      description: input.goalNote?.trim() || `${rule.name} · 规则工作目录 ${relativePath}`,
      priority: 2,
      idempotencyKey: `rule_goal_${ulid()}`,
    });
    goalId = createdGoal.goal.id;
    linkTaskToGoal({ goalId, taskId: createdTask.id, isPrimary: true });
    db.update(goals)
      .set({
        metaJson: {
          ...(createdGoal.goal.metaJson || {}),
          workspacePath: dirPath,
          relativeWorkspacePath: relativePath,
          categoryDir: rule.dir,
          ruleDisplayCode: displayCode,
        },
        updatedAt: nowIso(),
      })
      .where(eq(goals.id, goalId))
      .run();
    ensureGoalWorkspace(goalId);
  }

  db.update(tasks)
    .set({
      displayCode,
      sourceTaskId: sourceIdea?.id ?? createdTask.sourceTaskId,
      metaJson: {
        ...(createdTask.metaJson || {}),
        workspaceDir: dirPath,
        relativeWorkspacePath: relativePath,
        ruleCategoryDir: rule.dir,
        linkedGoalId: goalId,
      },
      updatedAt: nowIso(),
    })
    .where(eq(tasks.id, createdTask.id))
    .run();

  if (sourceIdea && sourceIdea.id !== createdTask.id) {
    const ts = nowIso();
    db.update(tasks)
      .set({
        status: 'done',
        closureStatus: 'accepted',
        promotedToTaskId: createdTask.id,
        closureSummary: `已按规则转化为 ${rule.dir}/${folderName}`,
        completedAt: ts,
        metaJson: {
          ...(sourceIdea.metaJson || {}),
          linkedGoalId: goalId,
          goalWorkspacePath: dirPath,
        },
        updatedAt: ts,
      })
      .where(eq(tasks.id, sourceIdea.id))
      .run();
  }

  const ts = nowIso();
  const readmeContent = [
    `# ${displayCode} · ${title}`,
    '',
    `- **分类**：${rule.name} (\`${rule.dir}\`)`,
    `- **规则目录**：\`${relativePath}\``,
    `- **任务 ID**：\`${createdTask.id}\``,
    ...(goalId ? [`- **关联目标 ID**：\`${goalId}\``] : []),
    `- **标签**：${(input.tags ?? []).map((t) => `\`${t}\``).join(' ') || '无'}`,
    `- **创建时间**：${ts}`,
    '',
    '## 目标说明',
    input.goalNote?.trim() || '（暂未填写说明）',
    '',
    '## 闭环标准',
    ...rule.defaultClosure.map((c) => `- [ ] ${c}`),
    '',
    '## 标准子目录',
    ...rule.subfolders.map((s) => `- \`${s}/\``),
    '',
  ].join('\n');
  fs.writeFileSync(path.join(dirPath, 'README.md'), readmeContent, 'utf8');

  const contextContent = [
    `# WORKSPACE CONTEXT · ${displayCode}`,
    '',
    `task_id: ${createdTask.id}`,
    ...(goalId ? [`goal_id: ${goalId}`] : []),
    `category_dir: ${rule.dir}`,
    `workspace_dir: ${dirPath}`,
    `relative_path: ${relativePath}`,
    '',
    '## 任务说明',
    input.goalNote?.trim() || title,
    '',
    '## 标准子目录',
    ...rule.subfolders.map((s) => `- \`${s}/\``),
    '',
    '## MCP 协作提示',
    '- 可调用 `workbench.tasks.update_progress` / `workbench.tasks.complete_closure` 同步进度与闭环。',
    '- 任务产出需要长期复用时，可调用 `workbench.resources.archive_file` 归档至 `11_素材中心`。',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(dirPath, 'CONTEXT.md'), contextContent, 'utf8');
  writeWorkspaceMcpJson(dirPath);

  const launchPrompt = `请先阅读当前目录的 README.md 与 CONTEXT.md，协助我推进 ${displayCode}《${title}》，完成后通过 WorkPlatform MCP 更新进度，必要时调用 workbench.resources.archive_file 归档可复用产出。`;

  if (input.autoLaunch) {
    const execRes = invokeExternalLauncher(launcher, dirPath, launchPrompt, true);
    return {
      taskId: createdTask.id,
      displayCode,
      goalId,
      categoryDir: rule.dir,
      folderName,
      dirPath,
      relativePath,
      createdSubfolders: [...rule.subfolders],
      migratedFiles,
      launched: execRes.launched,
      launcher,
      commandPreview: execRes.commandPreview,
      message: execRes.message,
    };
  }

  let commandPreview = `explorer.exe "${dirPath}"`;
  try {
    commandPreview = buildLauncherCommand(launcher, dirPath, launchPrompt, true).preview;
  } catch {
    // Launcher might not be installed on CI/test host when autoLaunch=false.
  }

  return {
    taskId: createdTask.id,
    displayCode,
    goalId,
    categoryDir: rule.dir,
    folderName,
    dirPath,
    relativePath,
    createdSubfolders: [...rule.subfolders],
    migratedFiles,
    launched: false,
    launcher,
    commandPreview,
    message: `已按规则创建目录：${relativePath}`,
  };
}

// ==================== 2. Tools Center (10_工具目录) ====================

function getToolsDir(): { hubRoot: string; toolsDir: string } {
  const hubRoot = getEffectiveResourceHubRoot();
  const toolsDir = path.join(hubRoot, '10_工具目录');
  fs.mkdirSync(toolsDir, { recursive: true });
  return { hubRoot, toolsDir };
}

export function listHubTools(): HubToolsListResult {
  const { hubRoot, toolsDir } = getToolsDir();
  const tools: HubToolItem[] = [];
  const entries = fs.readdirSync(toolsDir, { withFileTypes: true });

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || RESERVED_SUBDIRS.has(entry.name)) {
      continue;
    }
    const toolPath = path.join(toolsDir, entry.name);
    const metaPath = path.join(toolPath, 'tool.json');
    let raw: Record<string, unknown> = {};
    if (fs.existsSync(metaPath)) {
      try {
        raw = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as Record<string, unknown>;
      } catch {
        raw = {};
      }
    }
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : entry.name;
    const mcpEntry = typeof raw.mcpEntry === 'string' ? raw.mcpEntry.trim() : '';
    const mcpName = typeof raw.mcpName === 'string' ? raw.mcpName.trim() : '';
    const mcpAbsPath = mcpEntry ? path.join(toolPath, mcpEntry).replaceAll('\\', '/') : '';
    const mcpConfig = mcpAbsPath
      ? {
          mcpServers: {
            [mcpName || id]: {
              command: 'node',
              args: [mcpAbsPath],
            },
          },
        }
      : null;

    tools.push({
      id,
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : entry.name,
      icon: typeof raw.icon === 'string' && raw.icon.trim() ? raw.icon.trim() : 'tool',
      version: typeof raw.version === 'string' && raw.version.trim() ? raw.version.trim() : '1.0.0',
      type: typeof raw.type === 'string' && raw.type.trim() ? raw.type.trim() : 'script',
      installType:
        typeof raw.installType === 'string' && raw.installType.trim()
          ? raw.installType.trim()
          : 'portable-local',
      group: typeof raw.group === 'string' && raw.group.trim() ? raw.group.trim() : 'system',
      categories: Array.isArray(raw.categories) ? raw.categories.map(String) : [],
      tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
      description: typeof raw.description === 'string' ? raw.description : '',
      entry: typeof raw.entry === 'string' ? raw.entry : '',
      externalPath: typeof raw.externalPath === 'string' ? raw.externalPath : '',
      launchCmd: typeof raw.launchCmd === 'string' ? raw.launchCmd : '',
      dependencies: Array.isArray(raw.dependencies) ? raw.dependencies.map(String) : [],
      usedBy: Array.isArray(raw.usedBy) ? raw.usedBy.map(String) : [],
      mcpEntry,
      mcpName,
      capabilities: Array.isArray(raw.capabilities) ? raw.capabilities.map(String) : [],
      dirName: entry.name,
      relPath: `10_工具目录/${entry.name}`,
      absPath: toolPath,
      fromCatalog: false,
      hasReadme: fs.existsSync(path.join(toolPath, 'README.md')),
      mcpConfig,
    });
  }

  const catalogPath = path.join(toolsDir, 'software-catalog.json');
  if (fs.existsSync(catalogPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as {
        items?: Array<Record<string, unknown>>;
      };
      const existingIds = new Set(tools.map((t) => t.id));
      for (const item of Array.isArray(parsed.items) ? parsed.items : []) {
        const id = typeof item.id === 'string' ? item.id.trim() : '';
        if (!id || existingIds.has(id)) continue;
        const externalPath = typeof item.externalPath === 'string' ? item.externalPath : '';
        tools.push({
          id,
          name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : id,
          icon: typeof item.icon === 'string' && item.icon.trim() ? item.icon.trim() : 'app',
          version: typeof item.version === 'string' ? item.version : 'installed',
          type: typeof item.type === 'string' ? item.type : 'installed',
          installType: typeof item.installType === 'string' ? item.installType : 'installed',
          group: typeof item.group === 'string' ? item.group : 'system',
          categories: Array.isArray(item.categories) ? item.categories.map(String) : [],
          tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
          description: typeof item.description === 'string' ? item.description : '',
          entry: typeof item.entry === 'string' ? item.entry : '',
          externalPath,
          launchCmd: typeof item.launchCmd === 'string' ? item.launchCmd : '',
          dependencies: Array.isArray(item.dependencies) ? item.dependencies.map(String) : [],
          usedBy: Array.isArray(item.usedBy) ? item.usedBy.map(String) : [],
          mcpEntry: '',
          mcpName: '',
          capabilities: Array.isArray(item.capabilities) ? item.capabilities.map(String) : [],
          dirName: '',
          relPath: externalPath || 'software-catalog.json',
          absPath: externalPath,
          fromCatalog: true,
          hasReadme: true,
          mcpConfig: null,
        });
      }
    } catch {
      // Ignore malformed catalog.
    }
  }

  const order: Record<string, number> = {
    builtin: 0,
    'cli-mcp': 1,
    'portable-local': 2,
    'portable-linked': 3,
    installed: 4,
  };
  tools.sort((a, b) => {
    const oa = order[a.installType] ?? 5;
    const ob = order[b.installType] ?? 5;
    if (oa !== ob) return oa - ob;
    return a.name.localeCompare(b.name, 'zh-CN');
  });

  return { hubRoot, toolsDir, tools, total: tools.length };
}

export function createHubTool(input: CreateHubToolInput): HubToolItem {
  const { toolsDir } = getToolsDir();
  const id = sanitizeSlug(input.id || input.name, 48).toLowerCase();
  const toolDir = path.join(toolsDir, id);
  if (!isInsideDir(toolsDir, toolDir)) {
    throw new Error('INVALID_TOOL_ID: 非法工具目录名');
  }
  fs.mkdirSync(toolDir, { recursive: true });
  const meta = {
    id,
    name: input.name.trim(),
    icon: input.icon?.trim() || 'tool',
    version: input.version?.trim() || '1.0.0',
    type: input.type?.trim() || 'script',
    installType: input.installType?.trim() || 'portable-local',
    group: input.group?.trim() || 'system',
    categories: input.categories ?? [],
    tags: input.tags ?? [],
    description: input.description?.trim() || '',
    entry: input.entry?.trim() || '',
    launchCmd: input.launchCmd?.trim() || '',
    mcpEntry: input.mcpEntry?.trim() || '',
    mcpName: input.mcpName?.trim() || '',
    capabilities: input.capabilities ?? [],
  };
  fs.writeFileSync(path.join(toolDir, 'tool.json'), JSON.stringify(meta, null, 2), 'utf8');
  const readmePath = path.join(toolDir, 'README.md');
  if (!fs.existsSync(readmePath)) {
    fs.writeFileSync(
      readmePath,
      `# ${meta.name}\n\n${meta.description || '工具说明文档'}\n`,
      'utf8'
    );
  }
  const found = listHubTools().tools.find((t) => t.id === id);
  if (!found) throw new Error(`TOOL_CREATE_FAILED: ${id}`);
  return found;
}

export function getHubToolReadme(toolId: string): { title: string; path: string; content: string } {
  if (!toolId || toolId.includes('..') || toolId.includes('/') || toolId.includes('\\')) {
    throw new Error('INVALID_TOOL_ID');
  }
  const { toolsDir } = getToolsDir();
  const list = listHubTools();
  const tool = list.tools.find((t) => t.id === toolId);
  const toolDir = path.join(toolsDir, toolId);
  const hasLocalDir = isInsideDir(toolsDir, toolDir) && fs.existsSync(toolDir);
  if (!tool && !hasLocalDir) {
    throw new Error(`TOOL_NOT_FOUND: ${toolId}`);
  }
  if (hasLocalDir) {
    const readmePath = path.join(toolDir, 'README.md');
    if (fs.existsSync(readmePath)) {
      return {
        title: tool?.name ?? toolId,
        path: `10_工具目录/${toolId}/README.md`,
        content: fs.readFileSync(readmePath, 'utf8'),
      };
    }
  }
  const content = tool
    ? [
        `# ${tool.name} (\`${tool.id}\`)`,
        '',
        tool.description || '暂无详细说明',
        '',
        '## 基本信息',
        `- **部署形态**：\`${tool.installType || tool.type}\``,
        `- **版本**：\`${tool.version}\``,
        `- **路径**：\`${tool.externalPath || tool.relPath}\``,
        ...(tool.launchCmd ? [`- **快捷命令**：\`${tool.launchCmd}\``] : []),
        `- **关联领域**：${tool.categories.join('、') || '通用'}`,
        `- **标签**：${tool.tags.map((t) => `#${t}`).join(' ') || '无'}`,
        '',
        '## 核心能力',
        ...(tool.capabilities.length ? tool.capabilities.map((c) => `- ${c}`) : ['- 见安装目录']),
      ].join('\n')
    : '（暂无 README.md）';
  return { title: tool?.name ?? toolId, path: tool?.relPath ?? `10_工具目录/${toolId}`, content };
}

export function openHubToolDir(toolId?: string): { opened: boolean; path: string } {
  const { toolsDir } = getToolsDir();
  if (!toolId) {
    invokeExternalLauncher('explorer', toolsDir, '', false);
    return { opened: true, path: toolsDir };
  }
  if (toolId.includes('..') || toolId.includes('/') || toolId.includes('\\')) {
    throw new Error('INVALID_TOOL_ID');
  }
  const tool = listHubTools().tools.find((t) => t.id === toolId);
  const localDir = path.join(toolsDir, toolId);
  let targetDir = isInsideDir(toolsDir, localDir) && fs.existsSync(localDir) ? localDir : '';
  if (!targetDir && tool?.externalPath && fs.existsSync(tool.externalPath)) {
    targetDir = tool.externalPath;
  }
  if (!targetDir) {
    throw new Error(`TOOL_DIR_NOT_FOUND: ${toolId}`);
  }
  invokeExternalLauncher('explorer', targetDir, '', false);
  return { opened: true, path: targetDir };
}

// ==================== 3. Materials Center (11_素材中心) ====================

interface AssetMetaStore {
  items: Record<string, Record<string, unknown>>;
  externalItems: Array<Record<string, unknown>>;
  updatedAt: string;
}

function getAssetsDir(): { hubRoot: string; assetsDir: string; metaPath: string } {
  const hubRoot = getEffectiveResourceHubRoot();
  const assetsDir = path.join(hubRoot, '11_素材中心');
  fs.mkdirSync(assetsDir, { recursive: true });
  for (const cat of HUB_ASSET_CATEGORIES) {
    fs.mkdirSync(path.join(assetsDir, cat.dir), { recursive: true });
  }
  const metaPath = path.join(assetsDir, 'assets-meta.json');
  return { hubRoot, assetsDir, metaPath };
}

function readAssetMetaStore(metaPath: string): AssetMetaStore {
  if (!fs.existsSync(metaPath)) {
    return { items: {}, externalItems: [], updatedAt: '' };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as Partial<AssetMetaStore>;
    return {
      items: raw.items && typeof raw.items === 'object' ? raw.items : {},
      externalItems: Array.isArray(raw.externalItems) ? raw.externalItems : [],
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    };
  } catch {
    return { items: {}, externalItems: [], updatedAt: '' };
  }
}

function writeAssetMetaStore(metaPath: string, store: AssetMetaStore) {
  store.updatedAt = nowIso();
  fs.writeFileSync(metaPath, JSON.stringify(store, null, 2), 'utf8');
}

function resolveAssetRel(assetsDir: string, rawRel: string, allowRoot: boolean): { rel: string; abs: string } {
  const cleaned = String(rawRel || '')
    .replaceAll('\\', '/')
    .replace(/^\/+|\/+$/g, '');
  if (cleaned.includes('\0') || cleaned.split('/').includes('..')) {
    throw new Error('INVALID_ASSET_PATH: 路径包含非法字符');
  }
  if (!cleaned) {
    if (!allowRoot) throw new Error('INVALID_ASSET_PATH: 缺少素材路径');
    return { rel: '', abs: path.resolve(assetsDir) };
  }
  const abs = path.resolve(assetsDir, cleaned);
  if (!isInsideDir(assetsDir, abs)) {
    throw new Error('INVALID_ASSET_PATH: 路径越界');
  }
  return { rel: toPosixRel(assetsDir, abs), abs };
}

function countImmediateChildren(dirPath: string): number {
  try {
    return fs
      .readdirSync(dirPath, { withFileTypes: true })
      .filter((e) => !e.name.startsWith('.') && !ASSET_SKIP_DIRS.has(e.name)).length;
  } catch {
    return 0;
  }
}

function buildAssetItem(
  assetsDir: string,
  absPath: string,
  name: string,
  isDir: boolean,
  stat: fs.Stats,
  metaStore: AssetMetaStore
): HubAssetItem {
  const relPath = toPosixRel(assetsDir, absPath);
  const topDir = relPath.split('/')[0] || '';
  const cat = HUB_ASSET_CAT_BY_DIR.get(topDir);
  const catId = cat?.id ?? 'other';
  const ext = isDir ? '' : path.extname(name).toLowerCase();
  const mediaType = inferAssetMediaType(ext, catId, isDir);
  const meta = metaStore.items[relPath] || {};
  const tags = Array.isArray(meta.tags) ? meta.tags.map((t) => String(t).trim()).filter(Boolean) : [];
  return {
    id: `local:${relPath}`,
    isExternal: false,
    isDir,
    relPath,
    localPath: absPath,
    name,
    category: topDir,
    catId,
    mediaType,
    ext,
    size: isDir ? 0 : stat.size,
    mtime: stat.mtime.toISOString(),
    title:
      typeof meta.title === 'string' && meta.title.trim()
        ? meta.title.trim()
        : isDir
          ? name
          : name.replace(/\.[^.]+$/, ''),
    sourceType:
      typeof meta.sourceType === 'string' && meta.sourceType.trim()
        ? meta.sourceType.trim()
        : catId === 'original'
          ? 'self'
          : 'opensource',
    license: typeof meta.license === 'string' ? meta.license : '',
    sourceUrl: typeof meta.sourceUrl === 'string' ? meta.sourceUrl : '',
    specs: typeof meta.specs === 'string' ? meta.specs : '',
    note: typeof meta.note === 'string' ? meta.note : '',
    favorite: Boolean(meta.favorite),
    tags,
    ...(isDir ? { childCount: countImmediateChildren(absPath) } : {}),
    previewable: !isDir && isPreviewableMediaType(mediaType),
  };
}

export function browseHubAssets(params?: {
  path?: string;
  mode?: 'tree' | 'flat';
  type?: string;
  q?: string;
  favoriteOnly?: boolean;
  limit?: number;
}): HubAssetBrowseResult {
  const { hubRoot, assetsDir, metaPath } = getAssetsDir();
  const resolved = resolveAssetRel(assetsDir, params?.path ?? '', true);
  if (!fs.existsSync(resolved.abs) || !fs.statSync(resolved.abs).isDirectory()) {
    throw new Error(`ASSET_DIR_NOT_FOUND: ${resolved.rel || '/'}`);
  }

  const mode = params?.mode === 'flat' ? 'flat' : 'tree';
  const typeFilter = (params?.type || 'all').toLowerCase();
  const q = (params?.q || '').trim().toLowerCase();
  const favoriteOnly = Boolean(params?.favoriteOnly);
  const limit = Math.max(1, Math.min(1000, params?.limit ?? 300));
  const metaStore = readAssetMetaStore(metaPath);

  const relParts = resolved.rel ? resolved.rel.split('/') : [];
  const parentPath = relParts.length > 1 ? relParts.slice(0, -1).join('/') : '';
  const breadcrumbs = relParts.map((name, idx) => ({
    name,
    path: relParts.slice(0, idx + 1).join('/'),
  }));

  const folders: HubAssetItem[] = [];
  const rawFiles: HubAssetItem[] = [];
  const tagSet = new Set<string>();
  const counts: Record<string, number> = {
    video: 0,
    audio: 0,
    image: 0,
    pdf: 0,
    markdown: 0,
    text: 0,
    html: 0,
    model3d: 0,
    hdr: 0,
    archive: 0,
    llm: 0,
    other: 0,
  };
  let truncated = false;

  const matchesQuery = (item: HubAssetItem) => {
    if (favoriteOnly && !item.favorite) return false;
    if (!q) return true;
    const hay = `${item.title} ${item.name} ${item.relPath} ${item.note} ${item.tags.join(' ')} ${item.ext}`.toLowerCase();
    return hay.includes(q);
  };

  if (mode === 'tree') {
    const entries = fs.readdirSync(resolved.abs, { withFileTypes: true });
    const siblingLower = new Set(
      entries.filter((e) => !e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name.toLowerCase())
    );
    for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      if (e.isDirectory() && ASSET_SKIP_DIRS.has(e.name)) continue;
      const absEntry = path.join(resolved.abs, e.name);
      let st: fs.Stats;
      try {
        st = fs.statSync(absEntry);
      } catch {
        continue;
      }
      if (e.isDirectory()) {
        const folderItem = buildAssetItem(assetsDir, absEntry, e.name, true, st, metaStore);
        folderItem.tags.forEach((t) => tagSet.add(t));
        if (matchesQuery(folderItem)) folders.push(folderItem);
      } else {
        const ext = path.extname(e.name).toLowerCase();
        const stem = path.basename(e.name, path.extname(e.name)).toLowerCase();
        const isPairedLrf =
          ext === '.lrf' &&
          (siblingLower.has(`${stem}.mp4`) || siblingLower.has(`${stem}.mov`) || siblingLower.has(`${stem}.m4v`));
        if (isPairedLrf) continue;
        const fileItem = buildAssetItem(assetsDir, absEntry, e.name, false, st, metaStore);
        fileItem.tags.forEach((t) => tagSet.add(t));
        rawFiles.push(fileItem);
      }
    }
  } else {
    const MAX_SCAN = 2000;
    let scanned = 0;
    const walkFlat = (dir: string) => {
      if (scanned >= MAX_SCAN) {
        truncated = true;
        return;
      }
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      const siblingLower = new Set(
        entries.filter((e) => !e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name.toLowerCase())
      );
      const subdirs: string[] = [];
      for (const e of entries) {
        if (e.name.startsWith('.')) continue;
        const absEntry = path.join(dir, e.name);
        if (e.isDirectory()) {
          if (!ASSET_SKIP_DIRS.has(e.name)) subdirs.push(absEntry);
          continue;
        }
        if (scanned >= MAX_SCAN) {
          truncated = true;
          return;
        }
        const ext = path.extname(e.name).toLowerCase();
        const stem = path.basename(e.name, path.extname(e.name)).toLowerCase();
        const isPairedLrf =
          ext === '.lrf' &&
          (siblingLower.has(`${stem}.mp4`) || siblingLower.has(`${stem}.mov`) || siblingLower.has(`${stem}.m4v`));
        if (isPairedLrf) continue;
        scanned += 1;
        try {
          const st = fs.statSync(absEntry);
          const fileItem = buildAssetItem(assetsDir, absEntry, e.name, false, st, metaStore);
          fileItem.tags.forEach((t) => tagSet.add(t));
          rawFiles.push(fileItem);
        } catch {
          // Skip unreadable file.
        }
      }
      for (const sd of subdirs) {
        if (scanned >= MAX_SCAN) {
          truncated = true;
          return;
        }
        walkFlat(sd);
      }
    };
    walkFlat(resolved.abs);
  }

  const filteredFiles: HubAssetItem[] = [];
  for (const file of rawFiles) {
    if (!matchesQuery(file)) continue;
    const countKey = Object.prototype.hasOwnProperty.call(counts, file.mediaType)
      ? file.mediaType
      : 'other';
    counts[countKey] += 1;
    if (typeFilter !== 'all' && file.mediaType !== typeFilter) continue;
    filteredFiles.push(file);
  }

  folders.sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.name.localeCompare(b.name, 'zh-CN'));
  filteredFiles.sort(
    (a, b) => Number(b.favorite) - Number(a.favorite) || b.mtime.localeCompare(a.mtime)
  );

  const total = filteredFiles.length;
  const sliced = filteredFiles.slice(0, limit);
  if (filteredFiles.length > limit) truncated = true;

  return {
    hubRoot,
    assetsDir,
    path: resolved.rel,
    parentPath,
    breadcrumbs,
    mode,
    categories: [...HUB_ASSET_CATEGORIES],
    folders: typeFilter === 'all' ? folders : [],
    files: sliced,
    tags: Array.from(tagSet).sort((a, b) => a.localeCompare(b, 'zh-CN')),
    counts,
    total,
    truncated,
  };
}

export function updateHubAssetMeta(input: UpdateHubAssetMetaInput): HubAssetItem {
  const { assetsDir, metaPath } = getAssetsDir();
  const resolved = resolveAssetRel(assetsDir, input.relPath, false);
  if (!fs.existsSync(resolved.abs)) {
    throw new Error(`ASSET_NOT_FOUND: ${resolved.rel}`);
  }
  const store = readAssetMetaStore(metaPath);
  const current = store.items[resolved.rel] || {};
  store.items[resolved.rel] = {
    ...current,
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.tags !== undefined ? { tags: input.tags } : {}),
    ...(input.note !== undefined ? { note: input.note } : {}),
    ...(input.specs !== undefined ? { specs: input.specs } : {}),
    ...(input.license !== undefined ? { license: input.license } : {}),
    ...(input.sourceUrl !== undefined ? { sourceUrl: input.sourceUrl } : {}),
    ...(input.sourceType !== undefined ? { sourceType: input.sourceType } : {}),
    ...(input.favorite !== undefined ? { favorite: input.favorite } : {}),
  };
  writeAssetMetaStore(metaPath, store);
  const stat = fs.statSync(resolved.abs);
  return buildAssetItem(assetsDir, resolved.abs, path.basename(resolved.abs), stat.isDirectory(), stat, store);
}

export function resolveHubAssetFile(relPath: string): {
  absPath: string;
  relPath: string;
  mimeType: string;
  size: number;
  ext: string;
  sandboxed: boolean;
} {
  const { assetsDir } = getAssetsDir();
  const resolved = resolveAssetRel(assetsDir, relPath, false);
  if (!fs.existsSync(resolved.abs)) {
    throw new Error(`ASSET_NOT_FOUND: ${resolved.rel}`);
  }
  const stat = fs.statSync(resolved.abs);
  if (!stat.isFile()) {
    throw new Error(`ASSET_NOT_A_FILE: ${resolved.rel}`);
  }
  const ext = path.extname(resolved.abs).toLowerCase();
  return {
    absPath: resolved.abs,
    relPath: resolved.rel,
    mimeType: RESOURCE_MIME_TYPES[ext] || 'application/octet-stream',
    size: stat.size,
    ext,
    sandboxed: ext === '.html' || ext === '.htm' || ext === '.svg',
  };
}

export function readHubAssetTextPreview(relPath: string): HubAssetTextPreview {
  const file = resolveHubAssetFile(relPath);
  const ext = file.ext;
  const mediaType = inferAssetMediaType(ext, 'other', false);
  const MAX_BYTES = 512 * 1024;
  const truncated = file.size > MAX_BYTES;
  const fd = fs.openSync(file.absPath, 'r');
  try {
    const readLen = Math.min(file.size, MAX_BYTES);
    const buf = Buffer.alloc(readLen);
    fs.readSync(fd, buf, 0, readLen, 0);
    return {
      relPath: file.relPath,
      name: path.basename(file.absPath),
      ext,
      mediaType,
      size: file.size,
      truncated,
      content: buf.toString('utf8'),
    };
  } finally {
    fs.closeSync(fd);
  }
}

export function archiveFileToHubAssets(
  input: ArchiveFileToHubAssetsInput
): ArchiveFileToHubAssetsResult {
  const cat = HUB_ASSET_CAT_BY_DIR.get(input.assetCategoryDir);
  if (!cat) {
    throw new Error(`INVALID_ASSET_CATEGORY: 未知素材分类 ${input.assetCategoryDir}`);
  }
  const rawSrc = input.sourcePath.trim();
  if (!rawSrc || rawSrc.includes('\0')) {
    throw new Error('INVALID_SOURCE_PATH: 源文件路径非法');
  }

  const workspaceRoot = getEffectiveWorkspaceRoot();
  const hubRoot = getEffectiveResourceHubRoot();
  const vaultRoot = path.resolve(config.vaultRoot);

  let resolvedSrc: string;
  if (path.isAbsolute(rawSrc)) {
    resolvedSrc = path.resolve(rawSrc);
  } else {
    const candidates = [
      path.resolve(workspaceRoot, rawSrc),
      path.resolve(vaultRoot, rawSrc),
      path.resolve(hubRoot, rawSrc),
    ];
    resolvedSrc = candidates.find((c) => fs.existsSync(c)) ?? candidates[0];
  }

  const allowed =
    isSameOrInsideDir(workspaceRoot, resolvedSrc) ||
    isSameOrInsideDir(vaultRoot, resolvedSrc) ||
    isSameOrInsideDir(hubRoot, resolvedSrc);
  if (!allowed) {
    throw new Error('SECURITY_VIOLATION: 源文件必须位于工作区、Vault 或资源中心目录内');
  }
  if (!fs.existsSync(resolvedSrc) || !fs.statSync(resolvedSrc).isFile()) {
    throw new Error(`SOURCE_FILE_NOT_FOUND: ${rawSrc}`);
  }

  const { assetsDir, metaPath } = getAssetsDir();
  const ext = path.extname(resolvedSrc);
  const baseTitle = input.title?.trim() || path.basename(resolvedSrc, ext);
  const stamp = getYearMonth();
  const destName = `${stamp}_${sanitizeFolderPart(baseTitle)}_${ulid().slice(-6).toLowerCase()}${ext}`;
  const destRel = `${cat.dir}/${destName}`;
  const destAbs = path.join(assetsDir, cat.dir, destName);
  if (!isInsideDir(assetsDir, destAbs)) {
    throw new Error('SECURITY_VIOLATION: 归档目标路径越界');
  }

  fs.mkdirSync(path.dirname(destAbs), { recursive: true });
  fs.copyFileSync(resolvedSrc, destAbs);

  const tags = Array.from(new Set([...(input.tags ?? []), '任务沉淀'].filter(Boolean)));
  const store = readAssetMetaStore(metaPath);
  store.items[destRel] = {
    title: baseTitle,
    tags,
    note: input.note?.trim() || `归档自：${resolvedSrc}`,
    sourceType: cat.id === 'original' ? 'self' : 'archived',
    favorite: false,
  };
  writeAssetMetaStore(metaPath, store);

  const dbAsset = registerAsset({
    assetCategory: HUB_CAT_TO_DB_CATEGORY[cat.dir] || 'other',
    title: baseTitle,
    vaultPath: `11_素材中心/${destRel}`,
    mimeType: RESOURCE_MIME_TYPES[ext.toLowerCase()] || 'application/octet-stream',
    tags,
    sourceTaskId: input.sourceTaskId,
    meta: { hubRelPath: destRel, archivedFromPath: resolvedSrc, note: input.note?.trim() || '' },
  });

  return {
    assetId: dbAsset.id,
    relPath: destRel,
    absPath: destAbs,
    categoryDir: cat.dir,
    title: baseTitle,
    tags,
  };
}

export function openHubAssetDir(relPath?: string): { opened: boolean; path: string } {
  const { assetsDir } = getAssetsDir();
  const resolved = resolveAssetRel(assetsDir, relPath ?? '', true);
  if (!fs.existsSync(resolved.abs)) {
    throw new Error(`ASSET_NOT_FOUND: ${resolved.rel || '/'}`);
  }
  const targetDir = fs.statSync(resolved.abs).isDirectory()
    ? resolved.abs
    : path.dirname(resolved.abs);
  invokeExternalLauncher('explorer', targetDir, '', false);
  return { opened: true, path: targetDir };
}

// ==================== 4. Skills Center (12_技能中心) ====================

function getSkillsDir(): { hubRoot: string; skillsRoot: string; skillsListDir: string; indexPath: string } {
  const hubRoot = getEffectiveResourceHubRoot();
  const skillsRoot = path.join(hubRoot, '12_技能中心');
  const skillsListDir = path.join(skillsRoot, 'skills');
  fs.mkdirSync(skillsListDir, { recursive: true });
  return {
    hubRoot,
    skillsRoot,
    skillsListDir,
    indexPath: path.join(skillsRoot, 'skills-index.json'),
  };
}

function extractSkillDescription(skillDir: string): string {
  const mdPath = path.join(skillDir, 'SKILL.md');
  if (!fs.existsSync(mdPath)) return '';
  try {
    const raw = fs.readFileSync(mdPath, 'utf8').slice(0, 1600);
    const fmMatch = raw.match(/description:\s*["']?([^\r\n"']+)/i);
    if (fmMatch?.[1]) return fmMatch[1].trim().slice(0, 220);
    const line = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('---') && !l.startsWith('#'));
    return line ? line.slice(0, 220) : '';
  } catch {
    return '';
  }
}

export function listHubSkills(): HubSkillsListResult {
  const { hubRoot, skillsListDir, indexPath } = getSkillsDir();
  const skillMap = new Map<string, HubSkillItem>();
  let hubPath = skillsListDir;

  if (fs.existsSync(indexPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as {
        hubPath?: string;
        skills?: Array<Record<string, unknown>>;
      };
      if (typeof parsed.hubPath === 'string' && parsed.hubPath.trim()) {
        hubPath = parsed.hubPath.trim();
      }
      for (const s of Array.isArray(parsed.skills) ? parsed.skills : []) {
        const name = typeof s.name === 'string' ? s.name.trim() : '';
        if (!name || name.startsWith('.')) continue;
        const absPath = path.join(skillsListDir, name);
        skillMap.set(name, {
          name,
          primaryFrom: typeof s.primaryFrom === 'string' ? s.primaryFrom : '12_技能中心',
          allSources: Array.isArray(s.allSources) ? s.allSources.map(String) : ['12_技能中心'],
          hasSkillMd: Boolean(s.hasSkillMd ?? fs.existsSync(path.join(absPath, 'SKILL.md'))),
          description: typeof s.description === 'string' ? s.description : '',
          fromGithub: Boolean(s.fromGithub),
          githubKind: typeof s.githubKind === 'string' ? s.githubKind : s.fromGithub ? 'github-pack' : 'local',
          githubUrl: typeof s.githubUrl === 'string' ? s.githubUrl : '',
          scenes: Array.isArray(s.scenes) && s.scenes.length > 0 ? s.scenes.map(String) : ['通用工具'],
          relPath: `12_技能中心/skills/${name}`,
          absPath,
        });
      }
    } catch {
      // Fall back to directory scan.
    }
  }

  if (fs.existsSync(skillsListDir)) {
    for (const entry of fs.readdirSync(skillsListDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      if (skillMap.has(entry.name)) continue;
      const absPath = path.join(skillsListDir, entry.name);
      const hasSkillMd = fs.existsSync(path.join(absPath, 'SKILL.md'));
      skillMap.set(entry.name, {
        name: entry.name,
        primaryFrom: '12_技能中心',
        allSources: ['12_技能中心'],
        hasSkillMd,
        description: hasSkillMd ? extractSkillDescription(absPath) : '',
        fromGithub: false,
        githubKind: 'local',
        githubUrl: '',
        scenes: ['通用工具'],
        relPath: `12_技能中心/skills/${entry.name}`,
        absPath,
      });
    }
  }

  const skills = Array.from(skillMap.values()).sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  const sceneCounts: Record<string, number> = {};
  const sourceCounts: Record<string, number> = {};
  for (const s of skills) {
    sourceCounts[s.primaryFrom] = (sourceCounts[s.primaryFrom] ?? 0) + 1;
    for (const sc of s.scenes) {
      sceneCounts[sc] = (sceneCounts[sc] ?? 0) + 1;
    }
  }

  return {
    hubRoot,
    hubPath,
    skills,
    total: skills.length,
    sceneCounts,
    sourceCounts,
  };
}

export function getHubSkillReadme(skillName: string): { title: string; path: string; content: string } {
  if (!skillName || skillName.includes('..') || skillName.includes('/') || skillName.includes('\\')) {
    throw new Error('INVALID_SKILL_NAME');
  }
  const { skillsListDir } = getSkillsDir();
  const skillDir = path.join(skillsListDir, skillName);
  if (!isInsideDir(skillsListDir, skillDir) || !fs.existsSync(skillDir)) {
    throw new Error(`SKILL_NOT_FOUND: ${skillName}`);
  }
  const mdPath = path.join(skillDir, 'SKILL.md');
  if (fs.existsSync(mdPath)) {
    return {
      title: skillName,
      path: `12_技能中心/skills/${skillName}/SKILL.md`,
      content: fs.readFileSync(mdPath, 'utf8'),
    };
  }
  const readmePath = path.join(skillDir, 'README.md');
  if (fs.existsSync(readmePath)) {
    return {
      title: skillName,
      path: `12_技能中心/skills/${skillName}/README.md`,
      content: fs.readFileSync(readmePath, 'utf8'),
    };
  }
  return {
    title: skillName,
    path: `12_技能中心/skills/${skillName}`,
    content: '（暂无 SKILL.md 或 README.md）',
  };
}

export function openHubSkillDir(skillName?: string): { opened: boolean; path: string } {
  const { skillsRoot, skillsListDir } = getSkillsDir();
  if (!skillName) {
    invokeExternalLauncher('explorer', skillsRoot, '', false);
    return { opened: true, path: skillsRoot };
  }
  if (skillName.includes('..') || skillName.includes('/') || skillName.includes('\\')) {
    throw new Error('INVALID_SKILL_NAME');
  }
  const skillDir = path.join(skillsListDir, skillName);
  if (!isInsideDir(skillsListDir, skillDir) || !fs.existsSync(skillDir)) {
    throw new Error(`SKILL_NOT_FOUND: ${skillName}`);
  }
  invokeExternalLauncher('explorer', skillDir, '', false);
  return { opened: true, path: skillDir };
}
