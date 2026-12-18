import fs from 'node:fs';
import path from 'node:path';
import { config, isInsideDir } from '../config.js';

export const SESSION_SPACE_ROOT = '.session_space';

/** 会话临时空间只允许单层安全目录名，防止通过 sessionId 目录穿越。 */
export function assertSafeSessionId(sessionId: string): string {
  if (!sessionId || !/^[A-Za-z0-9_-]+$/.test(sessionId)) {
    throw new Error(`INVALID_SESSION_ID: ${sessionId}`);
  }
  return sessionId;
}

export function getSessionSpaceRel(sessionId: string): string {
  return `${SESSION_SPACE_ROOT}/${assertSafeSessionId(sessionId)}`;
}

export function resolveVaultRel(relPath: string): string {
  const normalized = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('\0')) {
    throw new Error('INVALID_VAULT_PATH');
  }
  const full = path.resolve(config.vaultRoot, normalized);
  if (full === path.resolve(config.vaultRoot)) {
    return full;
  }
  if (!isInsideDir(config.vaultRoot, full)) {
    throw new Error(`PATH_TRAVERSAL_BLOCKED: ${relPath}`);
  }
  return full;
}

export function toVaultRel(absPath: string): string {
  return path.relative(config.vaultRoot, absPath).replace(/\\/g, '/');
}

export function ensureSessionSpace(sessionId: string): string {
  const rel = getSessionSpaceRel(sessionId);
  const full = resolveVaultRel(rel);
  fs.mkdirSync(full, { recursive: true });
  return rel;
}

export function getSessionSpaceAbs(sessionId: string): string {
  return resolveVaultRel(getSessionSpaceRel(sessionId));
}

export function isInsideSessionSpace(sessionId: string, relPath: string): boolean {
  try {
    const spaceAbs = getSessionSpaceAbs(sessionId);
    const targetAbs = resolveVaultRel(relPath);
    return isInsideDir(spaceAbs, targetAbs);
  } catch {
    return false;
  }
}

export function isInsideTaskSpace(taskVaultPath: string, relPath: string): boolean {
  try {
    const taskAbs = resolveVaultRel(taskVaultPath);
    const targetAbs = resolveVaultRel(relPath);
    return isInsideDir(taskAbs, targetAbs);
  } catch {
    return false;
  }
}

function copyDirRecursive(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function moveEntryNoConflict(src: string, dest: string, moved: Array<{ from: string; to: string }>): void {
  if (fs.existsSync(dest)) {
    throw new Error(`TARGET_ALREADY_EXISTS: ${dest}`);
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try {
    fs.renameSync(src, dest);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EXDEV') throw err;
    const st = fs.statSync(src);
    if (st.isDirectory()) {
      copyDirRecursive(src, dest);
      fs.rmSync(src, { recursive: true, force: true });
    } else {
      fs.copyFileSync(src, dest);
      fs.unlinkSync(src);
    }
  }
  moved.push({ from: src, to: dest });
}

/**
 * 把会话临时空间中的全部内容迁移到任务 Vault 目录，保留相对结构。
 * 返回可回滚的 moved 列表；任一文件冲突时抛出错误并尽量回滚已移动内容。
 */
export function moveSessionSpaceToTask(
  sessionId: string,
  taskVaultPath: string
): Array<{ from: string; to: string }> {
  const fromDir = getSessionSpaceAbs(sessionId);
  const toDir = resolveVaultRel(taskVaultPath);
  if (!fs.existsSync(fromDir)) return [];
  fs.mkdirSync(toDir, { recursive: true });

  const moved: Array<{ from: string; to: string }> = [];
  try {
    for (const entry of fs.readdirSync(fromDir, { withFileTypes: true })) {
      moveEntryNoConflict(path.join(fromDir, entry.name), path.join(toDir, entry.name), moved);
    }
  } catch (err) {
    rollbackMoves(moved);
    throw err;
  }
  return moved;
}

export function rollbackMoves(moved: Array<{ from: string; to: string }>): void {
  for (const pair of [...moved].reverse()) {
    try {
      if (fs.existsSync(pair.to) && !fs.existsSync(pair.from)) {
        fs.mkdirSync(path.dirname(pair.from), { recursive: true });
        fs.renameSync(pair.to, pair.from);
      }
    } catch {
      // 回滚尽力而为，保留现场供人工处理
    }
  }
}

export function rewritePathInText(content: string, fromPrefix: string, toPrefix: string): string {
  if (!content) return content;
  return content.split(fromPrefix).join(toPrefix);
}

export function rewriteJsonPathPrefix<T>(value: T, fromPrefix: string, toPrefix: string): T {
  if (typeof value === 'string') {
    return value.split(fromPrefix).join(toPrefix) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => rewriteJsonPathPrefix(item, fromPrefix, toPrefix)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      out[key] = rewriteJsonPathPrefix(val, fromPrefix, toPrefix);
    }
    return out as T;
  }
  return value;
}

/** 迁移成功后删除空的会话临时目录；无法删除时保留，避免误删未迁移内容。 */
export function cleanupSessionSpace(sessionId: string): void {
  const dir = getSessionSpaceAbs(sessionId);
  if (!fs.existsSync(dir)) return;
  const remaining = fs.readdirSync(dir);
  if (remaining.length === 0) {
    fs.rmdirSync(dir);
  }
}
