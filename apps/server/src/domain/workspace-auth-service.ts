import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { CATEGORY_MAP, REPO_ROOT, config, nowIso } from '../config.js';

export interface WorkspaceUser {
  uid: string;
  username: string;
  workspacePath: string;
  createdAt: string;
  lastLoginAt: string;
}

interface UsersRegistry {
  activeUid: string | null;
  users: WorkspaceUser[];
}

export const WORKSPACES_ROOT = path.join(REPO_ROOT, 'data', 'workspace');
const REGISTRY_PATH = path.join(WORKSPACES_ROOT, 'users.json');

const BASE_WORKSPACE_DIRS = [
  '00_个人看板',
  ...Object.keys(CATEGORY_MAP),
  '10_工具目录',
  '11_素材中心',
];

export function normalizeUid(username: string): string {
  const trimmed = username.trim();
  const ascii = trimmed
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  if (ascii && /^[a-z0-9]/.test(ascii)) {
    return ascii;
  }
  const hash = crypto.createHash('sha1').update(trimmed).digest('hex').slice(0, 10);
  return `u_${hash}`;
}

function readRegistry(): UsersRegistry {
  try {
    if (fs.existsSync(REGISTRY_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf-8')) as Partial<UsersRegistry>;
      return {
        activeUid: typeof parsed.activeUid === 'string' ? parsed.activeUid : null,
        users: Array.isArray(parsed.users) ? parsed.users : [],
      };
    }
  } catch {
    // fallback to empty registry
  }
  return { activeUid: null, users: [] };
}

function writeRegistry(reg: UsersRegistry): void {
  fs.mkdirSync(WORKSPACES_ROOT, { recursive: true });
  fs.writeFileSync(REGISTRY_PATH, JSON.stringify(reg, null, 2), 'utf-8');
}

export function getUserWorkspacePath(uid: string): string {
  const safeUid = normalizeUid(uid);
  return path.join(WORKSPACES_ROOT, safeUid);
}

export function ensureWorkspaceDirs(wsPath: string, username: string, uid: string): void {
  fs.mkdirSync(wsPath, { recursive: true });
  for (const dir of BASE_WORKSPACE_DIRS) {
    fs.mkdirSync(path.join(wsPath, dir), { recursive: true });
  }
  const profilePath = path.join(wsPath, 'profile.json');
  if (!fs.existsSync(profilePath)) {
    fs.writeFileSync(
      profilePath,
      JSON.stringify({ uid, username, createdAt: nowIso() }, null, 2),
      'utf-8',
    );
  }
}

export function loginWorkspaceUser(rawUsername: string): { user: WorkspaceUser; isNew: boolean } {
  const username = rawUsername.trim().slice(0, 40);
  if (!username) {
    throw new Error('USERNAME_REQUIRED');
  }
  const uid = normalizeUid(username);
  const wsPath = getUserWorkspacePath(uid);
  const now = nowIso();
  const reg = readRegistry();

  let existing = reg.users.find((u) => u.uid === uid);
  const isNew = !existing;
  if (existing) {
    existing.username = username;
    existing.lastLoginAt = now;
    existing.workspacePath = wsPath;
  } else {
    existing = {
      uid,
      username,
      workspacePath: wsPath,
      createdAt: now,
      lastLoginAt: now,
    };
    reg.users.unshift(existing);
  }

  ensureWorkspaceDirs(wsPath, username, uid);
  reg.activeUid = uid;
  reg.users.sort((a, b) => (b.lastLoginAt || '').localeCompare(a.lastLoginAt || ''));
  writeRegistry(reg);

  config.vaultRoot = wsPath;
  return { user: existing, isNew };
}

export function activateWorkspaceByUid(uid?: string | null): WorkspaceUser | null {
  if (!uid) return null;
  const safeUid = normalizeUid(uid);
  const reg = readRegistry();
  const found = reg.users.find((u) => u.uid === safeUid);
  if (found) {
    ensureWorkspaceDirs(found.workspacePath, found.username, found.uid);
    config.vaultRoot = found.workspacePath;
    if (reg.activeUid !== found.uid) {
      reg.activeUid = found.uid;
      writeRegistry(reg);
    }
    return found;
  }
  return null;
}

export function getActiveWorkspaceUser(): WorkspaceUser | null {
  const reg = readRegistry();
  if (reg.activeUid) {
    const found = reg.users.find((u) => u.uid === reg.activeUid);
    if (found) return found;
  }
  return reg.users[0] || null;
}

export function listWorkspaceUsers(): { activeUid: string | null; users: WorkspaceUser[] } {
  const reg = readRegistry();
  return {
    activeUid: reg.activeUid,
    users: reg.users,
  };
}

export function initDefaultWorkspaceOnBoot(): void {
  fs.mkdirSync(WORKSPACES_ROOT, { recursive: true });
  const active = getActiveWorkspaceUser();
  if (active) {
    ensureWorkspaceDirs(active.workspacePath, active.username, active.uid);
    config.vaultRoot = active.workspacePath;
  }
}
