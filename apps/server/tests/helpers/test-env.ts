import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface IsolatedTestEnv {
  rootDir: string;
  dbPath: string;
  checkpointDbPath: string;
  vaultRoot: string;
  runtimeRoot: string;
  webDistDir: string;
  restore: () => void;
}

const TEST_ENV_KEYS = [
  'NODE_ENV',
  'WORKBENCH_DB_PATH',
  'CHECKPOINT_DB_PATH',
  'VAULT_ROOT',
  'VAULT_PROJECTION_MODE',
  'APP_TIMEZONE',
  'RUNTIME_ROOT',
  'WEB_DIST_DIR',
  'WORKPLATFORM_INTERNAL_SECRET',
  'WORKPLATFORM_CAP_TOKEN_SECRET',
  'WORKPLATFORM_AUTH_TOKEN',
  'ALLOWED_ORIGINS',
  'LLM_MODE',
  'ENABLE_MOCK_EXECUTOR',
] as const;

/**
 * 为每个测试创建独立的临时 SQLite + 临时 Vault。
 * 严禁使用仓库 data/workbench.db 或 vault_sandbox。
 */
export function createIsolatedTestEnv(prefix = 'workplatform-test-'): IsolatedTestEnv {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const env: IsolatedTestEnv = {
    rootDir,
    dbPath: path.join(rootDir, 'workbench.db'),
    checkpointDbPath: path.join(rootDir, 'ai_checkpoints.db'),
    vaultRoot: path.join(rootDir, 'vault'),
    runtimeRoot: path.join(rootDir, 'runtime'),
    webDistDir: path.join(rootDir, 'web-dist'),
    restore: () => {},
  };
  fs.mkdirSync(env.vaultRoot, { recursive: true });
  fs.mkdirSync(path.join(env.webDistDir, 'assets'), { recursive: true });
  fs.writeFileSync(
    path.join(env.webDistDir, 'index.html'),
    '<!doctype html><html lang="zh-CN"><body><div id="root"></div><script type="module" src="/assets/index-test.js"></script></body></html>'
  );
  fs.writeFileSync(path.join(env.webDistDir, 'assets', 'index-test.js'), 'console.log("test");');

  const previous = new Map<string, string | undefined>();
  for (const key of TEST_ENV_KEYS) previous.set(key, process.env[key]);

  process.env.NODE_ENV = 'test';
  process.env.WORKBENCH_DB_PATH = env.dbPath;
  process.env.CHECKPOINT_DB_PATH = env.checkpointDbPath;
  process.env.VAULT_ROOT = env.vaultRoot;
  process.env.VAULT_PROJECTION_MODE = 'v3_only';
  process.env.APP_TIMEZONE = 'Asia/Shanghai';
  process.env.RUNTIME_ROOT = env.runtimeRoot;
  process.env.WEB_DIST_DIR = env.webDistDir;
  process.env.WORKPLATFORM_INTERNAL_SECRET = 'test-internal-secret';
  process.env.WORKPLATFORM_CAP_TOKEN_SECRET = 'test-cap-token-secret';
  process.env.WORKPLATFORM_AUTH_TOKEN = '';
  process.env.ALLOWED_ORIGINS = 'http://127.0.0.1:5173,http://127.0.0.1:8766';
  process.env.LLM_MODE = 'mock';
  delete process.env.ENABLE_MOCK_EXECUTOR;

  env.restore = () => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(rootDir, { recursive: true, force: true });
  };
  return env;
}
