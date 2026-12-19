import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '../../..');

dotenv.config({ path: path.join(REPO_ROOT, '.env') });

/**
 * 读取共享密钥；未配置时生成进程内随机 32B secret 并回填到 env，
 * 让同进程派生的子进程（以及测试）可通过环境变量拿到同一值。
 * 独立启动的 Python Worker 必须通过 .env / 启动环境共享同一个值。
 */
function resolveProcessSecret(envName: string): string {
  const configured = process.env[envName]?.trim();
  if (configured) return configured;
  const generated = crypto.randomBytes(32).toString('hex');
  process.env[envName] = generated;
  return generated;
}

function resolveFromRoot(p: string): string {
  return path.isAbsolute(p) ? p : path.resolve(REPO_ROOT, p);
}

export type VaultProjectionMode = 'v3_only' | 'all' | 'disabled';

function parseProjectionMode(val?: string): VaultProjectionMode {
  if (val === 'all' || val === 'disabled') return val;
  return 'v3_only';
}

function parseTimeZone(val?: string): string {
  const candidate = (val || 'Asia/Shanghai').trim() || 'Asia/Shanghai';
  // 启动即校验 IANA 时区，避免运行期 Intl 静默回退或日期偏移。
  new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(new Date());
  return candidate;
}

const defaultOrigins = [
  'http://127.0.0.1:3891',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:8765',
  'http://127.0.0.1:8766',
  'http://localhost:3891',
  'http://localhost:5173',
  'http://localhost:8765',
  'http://localhost:8766',
];

const parsedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const serverPort = Number(process.env.SERVER_PORT || 3891);

/**
 * 同源 ES module / CSS 请求也会携带 Origin。即使 .env 覆盖了 ALLOWED_ORIGINS，
 * 也必须把本机 Core 自身的显式 origin 加入白名单；不是反射任意 Origin。
 */
const ownOrigins = [
  `http://127.0.0.1:${serverPort}`,
  `http://localhost:${serverPort}`,
  `http://[::1]:${serverPort}`,
];

/**
 * 本机 Vite 开发服务器的显式 origin（与 apps/web/vite.config.ts 的 host/port 对应）。
 * 旧 .env 的 ALLOWED_ORIGINS 可能只含 http://localhost:5173，会漏掉 Vite 实际打印的
 * http://127.0.0.1:5173，导致页面请求被 onRequest 的 Origin 校验 403 ORIGIN_NOT_ALLOWED。
 * 这里只追加固定的回环开发源，不泛化 localhost:*，也不反射任意 Origin。
 */
const localDevOrigins = [
  'http://127.0.0.1:5173',
  'http://localhost:5173',
  'http://[::1]:5173',
];
const allowedOrigins = Array.from(
  new Set([
    ...(parsedOrigins.length > 0 ? parsedOrigins : defaultOrigins),
    ...ownOrigins,
    ...localDevOrigins,
  ])
);

export const config = {
  host: process.env.SERVER_HOST || '127.0.0.1',
  port: serverPort,
  authToken: process.env.WORKPLATFORM_AUTH_TOKEN || '',
  internalSecret: resolveProcessSecret('WORKPLATFORM_INTERNAL_SECRET'),
  capabilityTokenSecret: resolveProcessSecret('WORKPLATFORM_CAP_TOKEN_SECRET'),
  allowedOrigins,
  dbPath: resolveFromRoot(process.env.WORKBENCH_DB_PATH || './data/workbench.db'),
  vaultRoot: resolveFromRoot(process.env.VAULT_ROOT || './vault_sandbox'),
  vaultProjectionMode: parseProjectionMode(process.env.VAULT_PROJECTION_MODE),
  appTimezone: parseTimeZone(process.env.APP_TIMEZONE),
  pluginsRoot: path.join(REPO_ROOT, 'plugins'),
  runtimeRoot: resolveFromRoot(process.env.RUNTIME_ROOT || './runtime'),
  webDistDir: resolveFromRoot(process.env.WEB_DIST_DIR || './apps/web/dist'),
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

/** TS Core 访问 Python Worker 的统一请求头（所有请求都携带内部密钥）。 */
export function workerRequestHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return { 'X-Internal-Secret': config.internalSecret, ...extra };
}

/** 只接受显式白名单 Origin；不再默认信任 *.ts.net 或任意来源。 */
export function isOriginAllowed(origin?: string): boolean {
  if (!origin) return false;
  return config.allowedOrigins.includes(origin);
}

/**
 * 生成集中式 CORS 响应头。只有 isOriginAllowed 校验通过的 Origin 才会被回显；
 * 不启用 Access-Control-Allow-Credentials（本系统使用 Authorization 头而非 Cookie）。
 */
export function corsHeadersForOrigin(origin?: string): Record<string, string> {
  if (!origin || !isOriginAllowed(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    // X-Workspace-Uid 仅为兼容当前 Loop 静态前端；服务端已不再读取它修改 vaultRoot。
    'Access-Control-Allow-Headers':
      'Content-Type,Authorization,Idempotency-Key,X-Capability-Token,X-Internal-Secret,X-Workspace-Uid',
    Vary: 'Origin',
  };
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
