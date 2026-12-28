import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { eq } from 'drizzle-orm';
import { ulid } from 'ulid';
import {
  dateKeyInTimeZone,
  isInboxFlash,
  WorkspaceLauncherPrefsSchema,
  type CrystallizeGoalFromExploreInput,
  type CrystallizeGoalResult,
  type DetectedLauncher,
  type ExploreWorkspaceItem,
  type LauncherAppId,
  type LaunchWorkspaceInput,
  type LaunchWorkspaceResult,
  type PrepareExploreWorkspaceInput,
  type UpdateWorkspaceLauncherPrefsInput,
  type WorkspaceLauncherPrefs,
} from '@workplatform/shared';
import { db } from '../db/index.js';
import { goals, goalTasks, memories, tasks } from '../db/schema.js';
import { config, nowIso, REPO_ROOT } from '../config.js';
import { addTaskDependency, createGoal, getGoalDetail, linkTaskToGoal } from './goal-service.js';
import { proposeCandidateMemory } from './memory-service.js';
import {
  commitPlanVersion,
  getCalendarWindow,
  getPersonalSchedulePrefs,
  proposeDeterministicSchedule,
} from './scheduler-service.js';
import { createCategoryTask, createIdeaTask, listTasks } from './task-service.js';
import { buildUserLiveBrief } from './user-brief-service.js';
import { projectTaskToVault } from './vault-projector.js';

const LAUNCHER_PREFS_ID = 'pref_workspace_launcher';

const SCRUBBED_ENV_KEYS = [
  'WORKBENCH_DB_PATH',
  'CHECKPOINT_DB_PATH',
  'WORKPLATFORM_AUTH_TOKEN',
  'WORKPLATFORM_INTERNAL_SECRET',
  'WORKPLATFORM_CAP_TOKEN',
  'WORKPLATFORM_CAP_TOKEN_SECRET',
  'DEEPSEEK_API_KEY',
  'OPENAI_API_KEY',
];

const SCAFFOLD_SKIP_NAMES = new Set([
  '.agents',
  '.mcp.json',
  'AGENTS.md',
  'EXPLORE_LINK.json',
  'BRIEF.md',
  '.git',
  'node_modules',
]);

export const DEFAULT_WORKSPACE_LAUNCHER_PREFS: WorkspaceLauncherPrefs = {
  workspaceRoot: null,
  resourceHubRoot: null,
  defaultLauncher: 'agy_terminal',
  mcpWriteMode: 'interactive_direct',
};

export interface LauncherExecutionCall {
  launcher: LauncherAppId;
  executable: string;
  args: string[];
  cwd: string;
  env: Record<string, string | undefined>;
}

type LauncherExecutorFn = (call: LauncherExecutionCall) => { launched: boolean; message?: string };
let testLauncherExecutor: LauncherExecutorFn | null = null;

export function setLauncherExecutorForTest(fn: LauncherExecutorFn | null) {
  testLauncherExecutor = fn;
}

export function getWorkspaceLauncherPrefs(): WorkspaceLauncherPrefs {
  const row = db.select().from(memories).where(eq(memories.id, LAUNCHER_PREFS_ID)).get();
  if (!row) return DEFAULT_WORKSPACE_LAUNCHER_PREFS;
  try {
    const parsed = WorkspaceLauncherPrefsSchema.safeParse(JSON.parse(row.content));
    if (parsed.success) return parsed.data;
  } catch {
    // Fallback to defaults if stored preference JSON is malformed.
  }
  return DEFAULT_WORKSPACE_LAUNCHER_PREFS;
}

export function updateWorkspaceLauncherPrefs(
  input: UpdateWorkspaceLauncherPrefsInput
): WorkspaceLauncherPrefs & { effectiveWorkspaceRoot: string; effectiveResourceHubRoot: string } {
  const current = getWorkspaceLauncherPrefs();
  const rawRoot =
    input.workspaceRoot === undefined
      ? current.workspaceRoot
      : input.workspaceRoot && input.workspaceRoot.trim()
        ? input.workspaceRoot.trim()
        : null;
  const rawHubRoot =
    input.resourceHubRoot === undefined
      ? (current.resourceHubRoot ?? null)
      : input.resourceHubRoot && input.resourceHubRoot.trim()
        ? input.resourceHubRoot.trim()
        : null;

  if (rawRoot) {
    if (rawRoot.includes('\0') || !path.isAbsolute(rawRoot)) {
      throw new Error('INVALID_WORKSPACE_ROOT: 必须是有效的绝对路径');
    }
    fs.mkdirSync(path.resolve(rawRoot), { recursive: true });
  }
  if (rawHubRoot) {
    if (rawHubRoot.includes('\0') || !path.isAbsolute(rawHubRoot)) {
      throw new Error('INVALID_RESOURCE_HUB_ROOT: 必须是有效的绝对路径');
    }
    fs.mkdirSync(path.resolve(rawHubRoot), { recursive: true });
  }

  const next = WorkspaceLauncherPrefsSchema.parse({
    ...current,
    ...input,
    workspaceRoot: rawRoot ? path.resolve(rawRoot) : null,
    resourceHubRoot: rawHubRoot ? path.resolve(rawHubRoot) : null,
  });

  const ts = nowIso();
  const content = JSON.stringify(next);
  const existing = db.select().from(memories).where(eq(memories.id, LAUNCHER_PREFS_ID)).get();
  if (existing) {
    db.update(memories)
      .set({ content, confirmationStatus: 'system_pref', updatedAt: ts })
      .where(eq(memories.id, LAUNCHER_PREFS_ID))
      .run();
  } else {
    db.insert(memories)
      .values({
        id: LAUNCHER_PREFS_ID,
        workspaceId: 'default',
        scope: 'system_prefs',
        type: 'procedural',
        content,
        sourceType: 'user_launcher_prefs',
        sourceId: null,
        confidence: 1.0,
        confirmationStatus: 'system_pref',
        supersedesMemoryId: null,
        sensitivity: 'normal',
        validFrom: ts,
        validUntil: null,
        createdAt: ts,
        updatedAt: ts,
      })
      .run();
  }
  return {
    ...next,
    effectiveWorkspaceRoot: getEffectiveWorkspaceRoot(),
    effectiveResourceHubRoot: getEffectiveResourceHubRoot(),
  };
}

export function getEffectiveWorkspaceRoot(): string {
  const prefs = getWorkspaceLauncherPrefs();
  const root = prefs.workspaceRoot ? path.resolve(prefs.workspaceRoot) : path.resolve(config.vaultRoot);
  fs.mkdirSync(root, { recursive: true });
  return root;
}

export function getEffectiveResourceHubRoot(): string {
  const prefs = getWorkspaceLauncherPrefs();
  const root = prefs.resourceHubRoot
    ? path.resolve(prefs.resourceHubRoot)
    : getEffectiveWorkspaceRoot();
  fs.mkdirSync(root, { recursive: true });
  return root;
}

export function sanitizeSlug(raw: string, maxLen = 40): string {
  const cleaned = raw
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_\.]+|[_\.]+$/g, '');
  if (!cleaned) return 'untitled';
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen).replace(/[_\.]+$/g, '') || 'untitled' : cleaned;
}

function findInPath(candidates: string[]): string | null {
  const envPath = process.env.PATH || process.env.Path || '';
  const dirs = envPath.split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    for (const name of candidates) {
      const full = path.join(dir, name);
      if (fs.existsSync(full)) return full;
    }
  }
  return null;
}

function findCodexExecutable(): string | null {
  const inPath = findInPath(['codex.exe', 'codex.cmd', 'codex']);
  if (inPath) return inPath;
  const localAppData = process.env.LOCALAPPDATA || '';
  if (localAppData) {
    const binRoot = path.join(localAppData, 'OpenAI', 'Codex', 'bin');
    if (fs.existsSync(binRoot)) {
      for (const entry of fs.readdirSync(binRoot, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const candidate = path.join(binRoot, entry.name, 'codex.exe');
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }
  return null;
}

function findAgyExecutable(): string | null {
  const inPath = findInPath(['agy.exe', 'agy']);
  if (inPath) return inPath;
  const localAppData = process.env.LOCALAPPDATA || '';
  if (localAppData) {
    const candidate = path.join(localAppData, 'agy', 'bin', 'agy.exe');
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function findAntigravityDesktopExecutable(): string | null {
  const localAppData = process.env.LOCALAPPDATA || '';
  if (!localAppData) return null;
  const candidate = path.join(localAppData, 'Programs', 'antigravity', 'Antigravity.exe');
  return fs.existsSync(candidate) ? candidate : null;
}

function findVsCodeExecutable(): string | null {
  const exeInPath = findInPath(['Code.exe', 'code.exe']);
  if (exeInPath) return exeInPath;
  const cmdInPath = findInPath(['code.cmd', 'code']);
  if (cmdInPath) {
    const siblingExe = path.resolve(path.dirname(cmdInPath), '..', 'Code.exe');
    if (fs.existsSync(siblingExe)) return siblingExe;
    return cmdInPath;
  }
  return null;
}

function findOrcaExecutable(): string | null {
  const inPath = findInPath(['orca.exe', 'orca']);
  if (inPath) return inPath;
  const localAppData = process.env.LOCALAPPDATA || '';
  if (localAppData) {
    const candidate = path.join(localAppData, 'Programs', 'orca', 'resources', 'bin', 'orca.exe');
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function findClaudeExecutable(): string | null {
  return findInPath(['claude.exe', 'claude.cmd', 'claude.ps1', 'claude']);
}

function findWtExecutable(): string | null {
  return findInPath(['wt.exe']);
}

export function detectInstalledLaunchers(): DetectedLauncher[] {
  const agy = findAgyExecutable();
  const agyDesktop = findAntigravityDesktopExecutable();
  const codex = findCodexExecutable();
  const vscode = findVsCodeExecutable();
  const orca = findOrcaExecutable();
  const claude = findClaudeExecutable();

  return [
    {
      id: 'agy_terminal',
      name: 'Antigravity CLI (agy)',
      description: '在终端中直开目录并加载 Skill，支持新开与 --continue 继续会话',
      available: Boolean(agy),
      executablePath: agy,
      supportsContinue: true,
    },
    {
      id: 'antigravity_desktop',
      name: 'Antigravity 桌面端',
      description: '打开 Antigravity 桌面窗口（自动带上目录与 AGENTS.md / SKILL.md）',
      available: Boolean(agyDesktop),
      executablePath: agyDesktop,
      supportsContinue: false,
    },
    {
      id: 'codex_terminal',
      name: 'Codex CLI',
      description: '在终端中直开目录启动 Codex，支持 resume --last 继续会话',
      available: Boolean(codex),
      executablePath: codex,
      supportsContinue: true,
    },
    {
      id: 'vscode',
      name: 'VS Code',
      description: '用 VS Code 打开对应目录工作区',
      available: Boolean(vscode),
      executablePath: vscode,
      supportsContinue: false,
    },
    {
      id: 'orca',
      name: 'Orca',
      description: '在 Orca 新窗口中打开该目录工作区',
      available: Boolean(orca),
      executablePath: orca,
      supportsContinue: false,
    },
    {
      id: 'claude_terminal',
      name: 'Claude Code CLI',
      description: '在终端中直开目录启动 Claude Code',
      available: Boolean(claude),
      executablePath: claude,
      supportsContinue: true,
    },
    {
      id: 'explorer',
      name: '文件管理器',
      description: '直接打开对应目录文件夹查看资料与产物',
      available: true,
      executablePath: process.platform === 'win32' ? 'explorer.exe' : 'xdg-open',
      supportsContinue: false,
    },
  ];
}

function buildScrubbedLauncherEnv(): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = { ...process.env };
  for (const key of SCRUBBED_ENV_KEYS) {
    delete env[key];
  }
  return env;
}

function sanitizePromptForTerminal(prompt: string): string {
  return prompt.replace(/;/g, '，').replace(/\r?\n/g, ' ').trim();
}

export function buildLauncherCommand(
  launcher: LauncherAppId,
  dirPath: string,
  prompt: string,
  newSession: boolean
): { executable: string; args: string[]; preview: string } {
  const wt = findWtExecutable();
  const safePrompt = sanitizePromptForTerminal(prompt);

  if (launcher === 'agy_terminal') {
    const agy = findAgyExecutable();
    if (!agy) throw new Error('LAUNCHER_NOT_AVAILABLE: 未在本机检测到 agy.exe');
    const agyArgs = newSession ? ['-i', safePrompt] : ['--continue'];
    if (wt) {
      const args = ['-d', dirPath, agy, ...agyArgs];
      return { executable: wt, args, preview: `wt -d "${dirPath}" "${agy}" ${agyArgs.join(' ')}` };
    }
    return { executable: agy, args: agyArgs, preview: `"${agy}" ${agyArgs.join(' ')}` };
  }

  if (launcher === 'antigravity_desktop') {
    const exe = findAntigravityDesktopExecutable();
    if (!exe) throw new Error('LAUNCHER_NOT_AVAILABLE: 未在本机检测到 Antigravity.exe');
    return { executable: exe, args: [dirPath], preview: `"${exe}" "${dirPath}"` };
  }

  if (launcher === 'codex_terminal') {
    const codex = findCodexExecutable();
    if (!codex) throw new Error('LAUNCHER_NOT_AVAILABLE: 未在本机检测到 codex.exe');
    const codexArgs = newSession ? [safePrompt] : ['resume', '--last'];
    if (wt) {
      const args = ['-d', dirPath, codex, ...codexArgs];
      return { executable: wt, args, preview: `wt -d "${dirPath}" "${codex}" ${codexArgs.join(' ')}` };
    }
    return { executable: codex, args: codexArgs, preview: `"${codex}" ${codexArgs.join(' ')}` };
  }

  if (launcher === 'vscode') {
    const exe = findVsCodeExecutable();
    if (!exe) throw new Error('LAUNCHER_NOT_AVAILABLE: 未在本机检测到 VS Code');
    return { executable: exe, args: [dirPath], preview: `"${exe}" "${dirPath}"` };
  }

  if (launcher === 'orca') {
    const exe = findOrcaExecutable();
    if (!exe) throw new Error('LAUNCHER_NOT_AVAILABLE: 未在本机检测到 Orca');
    const args = ['open', '--new-window', '--worktree', `path:${dirPath}`];
    return { executable: exe, args, preview: `"${exe}" ${args.join(' ')}` };
  }

  if (launcher === 'claude_terminal') {
    const claude = findClaudeExecutable();
    if (!claude) throw new Error('LAUNCHER_NOT_AVAILABLE: 未在本机检测到 Claude Code');
    const claudeArgs = newSession ? [safePrompt] : ['--continue'];
    if (wt) {
      if (claude.toLowerCase().endsWith('.ps1')) {
        const args = ['-d', dirPath, 'pwsh', '-NoExit', '-File', claude, ...claudeArgs];
        return { executable: wt, args, preview: `wt -d "${dirPath}" claude ${claudeArgs.join(' ')}` };
      }
      const args = ['-d', dirPath, claude, ...claudeArgs];
      return { executable: wt, args, preview: `wt -d "${dirPath}" "${claude}" ${claudeArgs.join(' ')}` };
    }
    return { executable: claude, args: claudeArgs, preview: `"${claude}" ${claudeArgs.join(' ')}` };
  }

  const explorerExe = process.platform === 'win32' ? 'explorer.exe' : 'xdg-open';
  return { executable: explorerExe, args: [dirPath], preview: `${explorerExe} "${dirPath}"` };
}

export function invokeExternalLauncher(
  launcher: LauncherAppId,
  dirPath: string,
  prompt: string,
  newSession: boolean
): { launched: boolean; commandPreview: string; message: string } {
  const cmd = buildLauncherCommand(launcher, dirPath, prompt, newSession);
  const env = buildScrubbedLauncherEnv();

  if (testLauncherExecutor) {
    const res = testLauncherExecutor({
      launcher,
      executable: cmd.executable,
      args: cmd.args,
      cwd: dirPath,
      env,
    });
    return {
      launched: res.launched,
      commandPreview: cmd.preview,
      message: res.message || `已通过测试钩子启动 ${launcher}`,
    };
  }

  const child = spawn(cmd.executable, cmd.args, {
    cwd: dirPath,
    detached: true,
    stdio: 'ignore',
    shell: false,
    env,
  });
  child.unref();

  return {
    launched: true,
    commandPreview: cmd.preview,
    message: `已拉起 ${launcher} 并进入目录：${dirPath}`,
  };
}

function readSkillMarkdown(skillId: 'workplatform-explore-to-goal' | 'workplatform-goal-execution'): string {
  const skillFile = path.join(config.runtimeRoot, 'skills', `${skillId}.md`);
  if (fs.existsSync(skillFile)) {
    return fs.readFileSync(skillFile, 'utf8');
  }
  const fallbackFile = path.join(REPO_ROOT, 'runtime', 'skills', `${skillId}.md`);
  if (fs.existsSync(fallbackFile)) {
    return fs.readFileSync(fallbackFile, 'utf8');
  }
  return `# ${skillId}\n\n请先读取当前目录上下文文档并调用 WorkPlatform MCP 接口保持同步。`;
}

export function writeWorkspaceMcpJson(dirPath: string) {
  const bridgePath = path.join(REPO_ROOT, 'apps', 'server', 'src', 'mcp', 'stdio-bridge.mjs');
  const mcpConfig = {
    mcpServers: {
      workplatform: {
        command: 'node',
        args: [bridgePath],
        env: {
          WORKPLATFORM_MCP_URL: `http://127.0.0.1:${config.port}/mcp`,
        },
      },
    },
  };
  fs.writeFileSync(path.join(dirPath, '.mcp.json'), JSON.stringify(mcpConfig, null, 2), 'utf8');
}

function listFilesRecursive(dirPath: string, baseDir = dirPath, limit = 60): string[] {
  if (!fs.existsSync(dirPath)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (out.length >= limit) break;
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      out.push(...listFilesRecursive(full, baseDir, limit - out.length));
    } else if (entry.isFile()) {
      out.push(path.relative(baseDir, full).replaceAll('\\', '/'));
    }
  }
  return out;
}

export function copyUserExploreMaterials(srcDir: string, destMaterialsDir: string): string[] {
  const migrated: string[] = [];
  if (!fs.existsSync(srcDir)) return migrated;
  fs.mkdirSync(destMaterialsDir, { recursive: true });

  const walkCopy = (currentSrc: string, currentDest: string, isRoot: boolean) => {
    for (const entry of fs.readdirSync(currentSrc, { withFileTypes: true })) {
      if (isRoot && SCAFFOLD_SKIP_NAMES.has(entry.name)) continue;
      const srcPath = path.join(currentSrc, entry.name);
      if (entry.isDirectory()) {
        // Flatten top-level materials/ directly into goalDir/materials/ to avoid materials/materials/.
        const destPath = isRoot && entry.name === 'materials' ? currentDest : path.join(currentDest, entry.name);
        fs.mkdirSync(destPath, { recursive: true });
        walkCopy(srcPath, destPath, false);
      } else if (entry.isFile()) {
        const destPath = path.join(currentDest, entry.name);
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        fs.copyFileSync(srcPath, destPath);
        migrated.push(path.relative(destMaterialsDir, destPath).replaceAll('\\', '/'));
      }
    }
  };

  walkCopy(srcDir, destMaterialsDir, true);

  const briefSrc = path.join(srcDir, 'BRIEF.md');
  if (fs.existsSync(briefSrc)) {
    const briefDest = path.join(destMaterialsDir, 'EXPLORE_BRIEF.md');
    fs.copyFileSync(briefSrc, briefDest);
    migrated.push('EXPLORE_BRIEF.md');
  }
  return migrated;
}

function relativeToRoot(targetPath: string, root: string): string {
  const rel = path.relative(root, targetPath).replaceAll('\\', '/');
  return rel.startsWith('..') ? targetPath.replaceAll('\\', '/') : rel;
}

function resolveIdeaExploreDir(task: typeof tasks.$inferSelect, root: string): string {
  const existing = task.metaJson?.exploreDir;
  if (typeof existing === 'string' && existing.trim()) {
    return path.resolve(existing.trim());
  }
  const slug = sanitizeSlug(task.title, 36);
  return path.join(root, '_explore_tmp', `${task.displayCode}_${slug}`);
}

export function listExploreWorkspaces(): ExploreWorkspaceItem[] {
  const root = getEffectiveWorkspaceRoot();
  const ideas = listTasks({ categoryDir: '01_idea记录' }).filter((t) => isInboxFlash(t));
  return ideas.map((task) => {
    const exploreDirRaw =
      typeof task.metaJson?.exploreDir === 'string' && task.metaJson.exploreDir.trim()
        ? path.resolve(task.metaJson.exploreDir.trim())
        : null;
    const exists = Boolean(exploreDirRaw && fs.existsSync(exploreDirRaw));
    const files = exists && exploreDirRaw ? listFilesRecursive(exploreDirRaw, exploreDirRaw, 40) : [];
    const linkedGoalId =
      typeof task.metaJson?.linkedGoalId === 'string' && task.metaJson.linkedGoalId.trim()
        ? task.metaJson.linkedGoalId.trim()
        : null;
    return {
      ideaTaskId: task.id,
      displayCode: task.displayCode,
      title: task.title,
      goalNote: task.goalNote ?? null,
      tags: Array.isArray(task.tagsJson) ? task.tagsJson : [],
      referenceUrls: (Array.isArray(task.referencesJson) ? task.referencesJson : [])
        .map((r) => r.url)
        .filter(Boolean),
      exploreDir: exists ? exploreDirRaw : exploreDirRaw,
      relativeExploreDir: exploreDirRaw ? relativeToRoot(exploreDirRaw, root) : null,
      fileCount: files.length,
      files,
      linkedGoalId,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
    };
  });
}

export function prepareExploreWorkspace(input: PrepareExploreWorkspaceInput): LaunchWorkspaceResult {
  const root = getEffectiveWorkspaceRoot();
  const prefs = getWorkspaceLauncherPrefs();
  const launcher = input.launcher ?? prefs.defaultLauncher;

  let ideaTask: typeof tasks.$inferSelect | undefined;
  if (input.ideaTaskId) {
    ideaTask = db.select().from(tasks).where(eq(tasks.id, input.ideaTaskId)).get();
    if (!ideaTask) throw new Error(`IDEA_NOT_FOUND: ${input.ideaTaskId}`);
  } else {
    if (!input.title || !input.title.trim()) {
      throw new Error('IDEA_TITLE_REQUIRED');
    }
    ideaTask = createIdeaTask({
      title: input.title.trim(),
      goalNote: input.note,
      tags: input.tags,
      references: input.referenceUrl?.trim() ? [{ url: input.referenceUrl.trim() }] : undefined,
    });
  }

  const dirPath = resolveIdeaExploreDir(ideaTask, root);
  const relativePath = relativeToRoot(dirPath, root);
  fs.mkdirSync(path.join(dirPath, 'materials'), { recursive: true });
  fs.mkdirSync(path.join(dirPath, 'notes'), { recursive: true });

  const skillDir = path.join(dirPath, '.agents', 'skills', 'workplatform-explore-to-goal');
  fs.mkdirSync(skillDir, { recursive: true });
  const skillPath = path.join(skillDir, 'SKILL.md');
  const skillMd = readSkillMarkdown('workplatform-explore-to-goal');
  fs.writeFileSync(skillPath, skillMd, 'utf8');

  let briefMarkdown = '';
  try {
    briefMarkdown = buildUserLiveBrief().briefMarkdown;
  } catch {
    briefMarkdown = '（暂无个人画像摘要）';
  }

  const refs = Array.isArray(ideaTask.referencesJson) ? ideaTask.referencesJson : [];
  const briefContent = [
    `# 闪念探索任务：${ideaTask.displayCode}《${ideaTask.title}》`,
    '',
    `- ideaTaskId: \`${ideaTask.id}\``,
    `- 临时探索目录: \`${dirPath}\``,
    `- 标签: ${(ideaTask.tagsJson ?? []).join(', ') || '无'}`,
    ...(ideaTask.goalNote ? ['', '## 初始补充说明', ideaTask.goalNote] : []),
    ...(refs.length > 0
      ? ['', '## 参考链接', ...refs.map((r) => `- ${r.title ? `${r.title}: ` : ''}${r.url}`)]
      : []),
    '',
    '## 目录约定',
    '- `./materials/`：下载的视频/网页/仓库/参考文件放这里',
    '- `./notes/`：调研笔记、对比方案与草稿放这里',
    '- 立项确认后调用 MCP `workbench.goals.crystallize_from_explore`，以上目录会自动迁入目标专属目录。',
    '',
    '---',
    '',
    briefMarkdown,
  ].join('\n');
  const promptFilePath = path.join(dirPath, 'BRIEF.md');
  fs.writeFileSync(promptFilePath, briefContent, 'utf8');

  const agentsMd = [
    '# WorkPlatform 临时探索工作空间',
    '',
    '你正在协助用户把一条闪念探索收敛为清晰的目标与可执行计划。',
    '请严格遵循 `.agents/skills/workplatform-explore-to-goal/SKILL.md` 的 4 步流程：',
    '1. 先阅读 `BRIEF.md` 并调用 MCP `workbench.profile.get_brief`、`workbench.schedule.check`。',
    '2. 使用你自己的工具完成链接解析/下载/调研，资料放 `./materials/`，笔记放 `./notes/`。',
    '3. 通过对话收敛最终目的、验收标准、阶段任务与排期可行性。',
    '4. 仅在用户明确确认后调用 MCP `workbench.goals.crystallize_from_explore` 落盘目标并建立专属目录。',
  ].join('\n');
  fs.writeFileSync(path.join(dirPath, 'AGENTS.md'), agentsMd, 'utf8');

  fs.writeFileSync(
    path.join(dirPath, 'EXPLORE_LINK.json'),
    JSON.stringify(
      {
        ideaTaskId: ideaTask.id,
        displayCode: ideaTask.displayCode,
        title: ideaTask.title,
        exploreDir: dirPath,
        relativeExploreDir: relativePath,
        linkedGoalId: ideaTask.metaJson?.linkedGoalId ?? null,
        updatedAt: nowIso(),
      },
      null,
      2
    ),
    'utf8'
  );

  writeWorkspaceMcpJson(dirPath);

  db.update(tasks)
    .set({
      metaJson: {
        ...(ideaTask.metaJson || {}),
        exploreDir: dirPath,
      },
      updatedAt: nowIso(),
    })
    .where(eq(tasks.id, ideaTask.id))
    .run();

  const launchPrompt = `请加载并遵循 .agents/skills/workplatform-explore-to-goal/SKILL.md，先阅读 BRIEF.md，和我一起把闪念《${ideaTask.title}》澄清成可执行目标与计划（确认后再调用 workbench.goals.crystallize_from_explore）。`;

  if (input.autoLaunch === false) {
    const cmd = buildLauncherCommand(launcher, dirPath, launchPrompt, true);
    return {
      launched: false,
      launcher,
      dirPath,
      relativePath,
      commandPreview: cmd.preview,
      promptFilePath,
      skillPath,
      launchPrompt,
      ideaTaskId: ideaTask.id,
      goalId: null,
      message: `已准备临时探索目录：${relativePath}`,
    };
  }

  const execRes = invokeExternalLauncher(launcher, dirPath, launchPrompt, true);
  return {
    launched: execRes.launched,
    launcher,
    dirPath,
    relativePath,
    commandPreview: execRes.commandPreview,
    promptFilePath,
    skillPath,
    launchPrompt,
    ideaTaskId: ideaTask.id,
    goalId: null,
    message: execRes.message,
  };
}

export function ensureGoalWorkspace(goalId: string): {
  dirPath: string;
  relativePath: string;
  skillPath: string;
  goalMdPath: string;
} {
  const detail = getGoalDetail(goalId);
  if (!detail) throw new Error(`GOAL_NOT_FOUND: ${goalId}`);
  const goalRow = db.select().from(goals).where(eq(goals.id, goalId)).get()!;
  const root = getEffectiveWorkspaceRoot();

  const existingPath =
    typeof goalRow.metaJson?.workspacePath === 'string' && goalRow.metaJson.workspacePath.trim()
      ? path.resolve(goalRow.metaJson.workspacePath.trim())
      : null;

  const yearMonth = (goalRow.createdAt || nowIso()).slice(0, 7).replace('-', '');
  const code = `G_${goalRow.id.slice(-6).toUpperCase()}`;
  const dirPath = existingPath || path.join(root, 'goals', `${yearMonth}_${code}_${sanitizeSlug(goalRow.title, 36)}`);
  const relativePath = relativeToRoot(dirPath, root);

  fs.mkdirSync(path.join(dirPath, 'materials'), { recursive: true });
  fs.mkdirSync(path.join(dirPath, 'artifacts'), { recursive: true });

  const skillDir = path.join(dirPath, '.agents', 'skills', 'workplatform-goal-execution');
  fs.mkdirSync(skillDir, { recursive: true });
  const skillPath = path.join(skillDir, 'SKILL.md');
  fs.writeFileSync(skillPath, readSkillMarkdown('workplatform-goal-execution'), 'utf8');

  const stageLines = detail.stages.flatMap((st) => [
    `### 阶段 ${st.sortOrder}：${st.title}`,
    `- 预期产出：${st.outcome}`,
    ...(st.targetDate ? [`- 目标日期：${st.targetDate}`] : []),
    ...st.milestones.map((ms) => `  - [${ms.status === 'achieved' ? 'x' : ' '}] 里程碑：${ms.title}`),
  ]);

  const taskLines = detail.tasks.map(
    (t) =>
      `- [${t.status === 'done' ? 'x' : ' '}] ${t.displayCode}《${t.title}》 (P${t.priority}, ${t.status}, ${t.estimatedMinutes ?? '未估时'}m, closure=${t.closureType})`
  );

  const materials = listFilesRecursive(path.join(dirPath, 'materials'), dirPath, 40);
  const artifacts = listFilesRecursive(path.join(dirPath, 'artifacts'), dirPath, 40);

  const goalMdPath = path.join(dirPath, 'GOAL.md');
  const goalMd = [
    `# 目标：${detail.goal.title}`,
    '',
    `- goalId: \`${detail.goal.id}\``,
    `- 状态: \`${detail.goal.status}\` | 优先级: P${detail.goal.priority}`,
    `- 目标周期: ${detail.goal.startDate ?? '未设'} ~ ${detail.goal.targetDate ?? '未设'}`,
    `- 专属目录: \`${dirPath}\``,
    ...(detail.goal.description ? ['', '## 目标说明', detail.goal.description] : []),
    '',
    '## 阶段与里程碑',
    ...(stageLines.length > 0 ? stageLines : ['- 暂无阶段拆解']),
    '',
    '## 关联任务清单',
    ...(taskLines.length > 0 ? taskLines : ['- 暂无关联任务']),
    '',
    '## 资料与产物索引',
    ...(materials.length > 0 ? ['### materials/', ...materials.map((f) => `- \`${f}\``)] : ['- materials/ 暂无文件']),
    ...(artifacts.length > 0 ? ['### artifacts/', ...artifacts.map((f) => `- \`${f}\``)] : ['- artifacts/ 暂无文件']),
  ].join('\n');
  fs.writeFileSync(goalMdPath, goalMd, 'utf8');

  const agentsMd = [
    '# WorkPlatform 目标专属工作空间',
    '',
    `你当前位于目标《${detail.goal.title}》的专属目录。`,
    '请遵循 `.agents/skills/workplatform-goal-execution/SKILL.md`：',
    '1. 先阅读 `GOAL.md`（若存在 `CURRENT_FOCUS.md`，优先聚焦该任务）。',
    '2. 产物放 `./artifacts/`，参考资料放 `./materials/`。',
    '3. 进度/闭环/排期检查通过 WorkPlatform MCP 工具同步。',
  ].join('\n');
  fs.writeFileSync(path.join(dirPath, 'AGENTS.md'), agentsMd, 'utf8');

  fs.writeFileSync(
    path.join(dirPath, 'WORKPLATFORM_LINK.json'),
    JSON.stringify(
      {
        goalId: detail.goal.id,
        title: detail.goal.title,
        workspacePath: dirPath,
        relativeWorkspacePath: relativePath,
        updatedAt: nowIso(),
      },
      null,
      2
    ),
    'utf8'
  );

  writeWorkspaceMcpJson(dirPath);

  if (existingPath !== dirPath || goalRow.metaJson?.workspacePath !== dirPath) {
    db.update(goals)
      .set({
        metaJson: {
          ...(goalRow.metaJson || {}),
          workspacePath: dirPath,
          relativeWorkspacePath: relativePath,
        },
        updatedAt: nowIso(),
      })
      .where(eq(goals.id, goalId))
      .run();
  }

  return { dirPath, relativePath, skillPath, goalMdPath };
}

export function getGoalWorkspaceInfo(goalId: string) {
  const detail = getGoalDetail(goalId);
  if (!detail) return null;
  const ws = ensureGoalWorkspace(goalId);
  const files = listFilesRecursive(ws.dirPath, ws.dirPath, 80);
  return {
    ...detail,
    workspacePath: ws.dirPath,
    relativeWorkspacePath: ws.relativePath,
    files,
  };
}

export function crystallizeGoalFromExplore(
  input: CrystallizeGoalFromExploreInput
): CrystallizeGoalResult {
  const warnings: string[] = [];

  const created = createGoal({
    title: input.title,
    description: input.description,
    priority: input.priority ?? 2,
    startDate: input.startDate,
    targetDate: input.targetDate,
    stages: input.stages,
    idempotencyKey: `cryst_${ulid()}`,
  });
  const goalId = created.goal.id;
  const stageIds = created.stages.map((st) => st.id);

  const createdTaskIds: string[] = [];
  const taskDefs = input.tasks ?? [];
  for (let i = 0; i < taskDefs.length; i += 1) {
    const td = taskDefs[i];
    const cat = td.categoryDir && td.categoryDir.trim() ? td.categoryDir.trim() : '06_个人成长';
    const task = createCategoryTask({
      categoryDir: cat,
      title: td.title,
      goalNote: td.goalNote,
      tags: td.tags,
      priority: td.priority ?? input.priority ?? 2,
      estimatedMinutes: td.estimatedMinutes,
      energyCost: td.energyCost,
      dueAt: td.dueAt,
      closureType: td.closureType ?? 'check',
      actorType: 'agent',
    });
    createdTaskIds.push(task.id);
    const stageId =
      td.stageIndex !== undefined && stageIds[td.stageIndex] ? stageIds[td.stageIndex] : undefined;
    linkTaskToGoal({ goalId, taskId: task.id, stageId, isPrimary: true });
  }

  for (let i = 0; i < taskDefs.length; i += 1) {
    const deps = taskDefs[i].dependsOnIndices ?? [];
    for (const depIdx of deps) {
      const targetTaskId = createdTaskIds[i];
      const dependsOnTaskId = createdTaskIds[depIdx];
      if (!targetTaskId || !dependsOnTaskId || targetTaskId === dependsOnTaskId) continue;
      try {
        addTaskDependency({ taskId: targetTaskId, dependsOnTaskId });
      } catch (err) {
        warnings.push(`依赖建立失败 (${i} -> ${depIdx}): ${(err as Error).message}`);
      }
    }
  }

  const ws = ensureGoalWorkspace(goalId);
  const materialsDir = path.join(ws.dirPath, 'materials');
  let migratedFiles: string[] = [];

  let ideaTask: typeof tasks.$inferSelect | undefined;
  if (input.ideaTaskId) {
    ideaTask = db.select().from(tasks).where(eq(tasks.id, input.ideaTaskId)).get();
  }

  const srcExploreDir =
    input.exploreDir && input.exploreDir.trim()
      ? path.resolve(input.exploreDir.trim())
      : typeof ideaTask?.metaJson?.exploreDir === 'string' && ideaTask.metaJson.exploreDir.trim()
        ? path.resolve(ideaTask.metaJson.exploreDir.trim())
        : null;

  if (srcExploreDir && fs.existsSync(srcExploreDir)) {
    migratedFiles = copyUserExploreMaterials(srcExploreDir, materialsDir);
    const exploreLinkPath = path.join(srcExploreDir, 'EXPLORE_LINK.json');
    if (fs.existsSync(exploreLinkPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(exploreLinkPath, 'utf8')) as Record<string, unknown>;
        parsed.linkedGoalId = goalId;
        parsed.goalWorkspacePath = ws.dirPath;
        parsed.crystallizedAt = nowIso();
        fs.writeFileSync(exploreLinkPath, JSON.stringify(parsed, null, 2), 'utf8');
      } catch {
        // Non-fatal metadata update.
      }
    }
  }

  if (ideaTask) {
    const ts = nowIso();
    db.update(tasks)
      .set({
        status: 'done',
        closureStatus: 'accepted',
        closureSummary: `已立项至目标：${input.title}（${ws.relativePath}）`,
        completedAt: ts,
        metaJson: {
          ...(ideaTask.metaJson || {}),
          linkedGoalId: goalId,
          goalWorkspacePath: ws.dirPath,
        },
        updatedAt: ts,
      })
      .where(eq(tasks.id, ideaTask.id))
      .run();
  }

  let planVersionId: string | null = null;
  let scheduledSlotCount = 0;
  if (input.autoSchedule !== false && createdTaskIds.length > 0) {
    try {
      const plan = proposeDeterministicSchedule({
        goalId,
        taskIds: createdTaskIds,
        planTitle: `目标立项排期：${input.title}`,
      });
      planVersionId = plan.planVersionId;
      scheduledSlotCount = plan.allocations.length;
      if (input.lockSchedule === true && plan.allocations.length > 0) {
        commitPlanVersion({
          planVersionId: plan.planVersionId,
          lockAllocations: true,
          idempotencyKey: `cryst_lock_${goalId}`,
        });
      }
    } catch (err) {
      warnings.push(`自动排期未完成: ${(err as Error).message}`);
    }
  }

  for (const mem of input.memoriesToPropose ?? []) {
    try {
      proposeCandidateMemory({
        scope: mem.scope?.trim() || 'global',
        type: mem.type ?? 'semantic',
        content: mem.content,
        sourceType: 'explore_crystallize',
        sourceId: goalId,
      });
    } catch (err) {
      warnings.push(`记忆候选写入失败: ${(err as Error).message}`);
    }
  }

  // Refresh GOAL.md so migrated files & tasks appear immediately.
  ensureGoalWorkspace(goalId);

  return {
    goalId,
    title: input.title,
    workspacePath: ws.dirPath,
    relativeWorkspacePath: ws.relativePath,
    migratedFiles,
    createdTaskIds,
    scheduledSlotCount,
    planVersionId,
    warnings,
  };
}

export function launchWorkspace(input: LaunchWorkspaceInput): LaunchWorkspaceResult {
  const prefs = getWorkspaceLauncherPrefs();
  const launcher = input.launcher ?? prefs.defaultLauncher;

  if (input.targetType === 'explore') {
    return prepareExploreWorkspace({
      ideaTaskId: input.targetId,
      launcher,
      autoLaunch: true,
    });
  }

  if (input.targetType === 'goal') {
    const ws = ensureGoalWorkspace(input.targetId);
    let focusNote = '';
    if (input.focusTaskId) {
      const task = db.select().from(tasks).where(eq(tasks.id, input.focusTaskId)).get();
      if (task) {
        fs.writeFileSync(
          path.join(ws.dirPath, 'CURRENT_FOCUS.md'),
          [
            `# 当前焦点任务：${task.displayCode}《${task.title}》`,
            `- taskId: \`${task.id}\``,
            `- 状态: \`${task.status}\` | 优先级: P${task.priority}`,
            ...(task.goalNote ? ['', task.goalNote] : []),
          ].join('\n'),
          'utf8'
        );
        focusNote = `，优先聚焦任务 ${task.displayCode}《${task.title}》`;
      }
    }
    const launchPrompt = `请加载并遵循 .agents/skills/workplatform-goal-execution/SKILL.md，阅读 GOAL.md${focusNote}，和我继续推进该目标。`;
    const execRes = invokeExternalLauncher(launcher, ws.dirPath, launchPrompt, input.newSession ?? false);
    return {
      launched: execRes.launched,
      launcher,
      dirPath: ws.dirPath,
      relativePath: ws.relativePath,
      commandPreview: execRes.commandPreview,
      promptFilePath: ws.goalMdPath,
      skillPath: ws.skillPath,
      launchPrompt,
      goalId: input.targetId,
      ideaTaskId: null,
      message: execRes.message,
    };
  }

  // targetType === 'task'
  const link = db
    .select()
    .from(goalTasks)
    .where(eq(goalTasks.taskId, input.targetId))
    .get();
  if (link) {
    return launchWorkspace({
      targetType: 'goal',
      targetId: link.goalId,
      launcher,
      focusTaskId: input.targetId,
      newSession: input.newSession ?? true,
    });
  }

  const task = db.select().from(tasks).where(eq(tasks.id, input.targetId)).get();
  if (!task) throw new Error(`TASK_NOT_FOUND: ${input.targetId}`);
  const customTaskDir =
    typeof task.metaJson?.workspaceDir === 'string' && task.metaJson.workspaceDir.trim()
      ? path.resolve(task.metaJson.workspaceDir.trim())
      : null;
  const taskDir = customTaskDir && fs.existsSync(customTaskDir)
    ? customTaskDir
    : path.resolve(config.vaultRoot, task.vaultPath);
  if (!customTaskDir) {
    projectTaskToVault(task.id);
  }
  const root = getEffectiveWorkspaceRoot();
  const launchPrompt = `请阅读当前目录下的 CONTEXT.md，协助我完成任务 ${task.displayCode}《${task.title}》，并通过 WorkPlatform MCP 上报进展或闭环。`;
  const execRes = invokeExternalLauncher(launcher, taskDir, launchPrompt, input.newSession ?? true);
  return {
    launched: execRes.launched,
    launcher,
    dirPath: taskDir,
    relativePath: relativeToRoot(taskDir, root),
    commandPreview: execRes.commandPreview,
    promptFilePath: path.join(taskDir, 'CONTEXT.md'),
    skillPath: path.join(REPO_ROOT, 'runtime', 'skills', 'workplatform-goal-execution.md'),
    launchPrompt,
    goalId: null,
    ideaTaskId: null,
    message: execRes.message,
  };
}

export function checkScheduleFeasibility(input?: {
  windowStart?: string;
  windowEnd?: string;
  candidateSlots?: Array<{ startAt: string; endAt: string; title?: string }>;
}) {
  const prefs = getPersonalSchedulePrefs();
  const now = Date.now();
  const startIso = input?.windowStart || new Date(now).toISOString();
  const endIso = input?.windowEnd || new Date(now + 7 * 86_400_000).toISOString();
  const allocations = getCalendarWindow(startIso, endIso);

  const dailyMinutes: Record<string, number> = {};
  for (const a of allocations) {
    const s = Date.parse(a.startAt);
    const e = Date.parse(a.endAt);
    if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) continue;
    const day = dateKeyInTimeZone(new Date(s), config.appTimezone);
    dailyMinutes[day] = (dailyMinutes[day] ?? 0) + Math.round((e - s) / 60_000);
  }

  const conflicts: Array<{
    candidateIndex: number;
    candidateTitle: string | null;
    conflictsWithAllocationId: string;
    startAt: string;
    endAt: string;
  }> = [];

  for (let i = 0; i < (input?.candidateSlots ?? []).length; i += 1) {
    const cand = input!.candidateSlots![i];
    const cs = Date.parse(cand.startAt);
    const ce = Date.parse(cand.endAt);
    if (!Number.isFinite(cs) || !Number.isFinite(ce) || ce <= cs) continue;
    for (const a of allocations) {
      const as = Date.parse(a.startAt);
      const ae = Date.parse(a.endAt);
      if (cs < ae && as < ce) {
        conflicts.push({
          candidateIndex: i,
          candidateTitle: cand.title ?? null,
          conflictsWithAllocationId: a.id,
          startAt: a.startAt,
          endAt: a.endAt,
        });
      }
    }
  }

  return {
    prefs,
    windowStart: startIso,
    windowEnd: endIso,
    allocationCount: allocations.length,
    dailyMinutes,
    allocations: allocations.slice(0, 40),
    conflicts,
  };
}
