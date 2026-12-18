import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '../../..');

dotenv.config({ path: path.join(REPO_ROOT, '.env') });

function resolveFromRoot(p: string): string {
  return path.isAbsolute(p) ? p : path.resolve(REPO_ROOT, p);
}

export type VaultProjectionMode = 'v3_only' | 'all' | 'disabled';

function parseProjectionMode(val?: string): VaultProjectionMode {
  if (val === 'all' || val === 'disabled') return val;
  return 'v3_only';
}

const defaultOrigins = [
  'http://127.0.0.1:3890',
  'http://127.0.0.1:3891',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:8765',
  'http://127.0.0.1:8766',
  'http://localhost:3890',
  'http://localhost:3891',
  'http://localhost:5173',
  'http://localhost:8765',
  'http://localhost:8766',
];

const parsedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

export const config = {
  host: process.env.SERVER_HOST || '127.0.0.1',
  port: Number(process.env.SERVER_PORT || 3891),
  authToken: process.env.WORKPLATFORM_AUTH_TOKEN || '',
  allowedOrigins: parsedOrigins.length > 0 ? parsedOrigins : defaultOrigins,
  dbPath: resolveFromRoot(process.env.WORKBENCH_DB_PATH || './data/workbench.db'),
  vaultRoot: resolveFromRoot(process.env.VAULT_ROOT || './vault_sandbox'),
  vaultProjectionMode: parseProjectionMode(process.env.VAULT_PROJECTION_MODE),
  pluginsRoot: path.join(REPO_ROOT, 'plugins'),
  runtimeRoot: path.join(REPO_ROOT, 'runtime'),
  webDistDir: path.join(REPO_ROOT, 'apps/web/dist'),
  loopWebDir: path.join(REPO_ROOT, 'apps/web'),
  workerUrl: (process.env.WORKER_URL || 'http://127.0.0.1:8001').replace(/\/$/, ''),
  barkPushUrl: (process.env.BARK_PUSH_URL || '').replace(/\/$/, ''),
};

export const CATEGORY_MAP: Record<string, { prefix: string; label: string; defaultClosure: string[] }> = {
  '01_idea记录': { prefix: 'IDEA', label: 'Idea / 收集箱', defaultClosure: ['明确去向（转化正式任务或归档）'] },
  '02_阅读计划': { prefix: 'READ', label: '阅读计划', defaultClosure: ['完成核心章节笔记', '沉淀至少 1 条可执行收获'] },
  '03_视频制作': { prefix: 'VID', label: '视频制作', defaultClosure: ['确认选题与剧本终稿', '成片或关键产物预览验收通过'] },
  '04_游戏制作': { prefix: 'GAME', label: '游戏制作', defaultClosure: ['核心玩法可运行验证', '关键资产与构建归档'] },
  '05_开发计划': { prefix: 'DEV', label: '开发计划', defaultClosure: ['自动化测试全部通过', 'Diff 审查并确认合入'] },
  '06_个人成长': { prefix: 'GROW', label: '个人成长', defaultClosure: ['记录实践复盘结论'] },
  '07_金融学习': { prefix: 'FIN', label: '金融学习', defaultClosure: ['输出结构化学习笔记'] },
  '08_财富记录': { prefix: 'WLTH', label: '财富记录', defaultClosure: ['账目核对无误'] },
  '09_其他': { prefix: 'MISC', label: '其他', defaultClosure: ['达成任务目标并填写总结'] },
};

export const ASSET_CATEGORIES = [
  'images',
  'videos',
  'audio',
  'documents',
  'models_3d',
  'templates',
  'other',
] as const;

export function isInsideDir(baseDir: string, targetPath: string): boolean {
  const rel = path.relative(path.resolve(baseDir), path.resolve(targetPath));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

export function sanitizeFolderPart(input: string): string {
  return (
    input
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, '_')
      .slice(0, 40)
      .replace(/^_+|_+$/g, '') || 'untitled'
  );
}

export function nowIso(): string {
  return new Date().toISOString();
}
