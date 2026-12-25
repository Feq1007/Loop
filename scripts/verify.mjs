#!/usr/bin/env node
/**
 * 唯一验证门禁：npm run verify
 * 顺序：共享契约构建（守卫的前置）→ guardrails → Web 类型/构建/测试 → TS Core tsc → Vitest → Python compileall + unittest。
 * 任何一步非零退出，整体失败。
 */
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORKER_DIR = path.join(ROOT, 'apps', 'ai-worker');
const isWindows = process.platform === 'win32';

// Protect the workspace even when a test imports the DB before its own setup.
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'workplatform-verify-'));
process.on('exit', () => fs.rmSync(sandbox, { recursive: true, force: true }));
Object.assign(process.env, {
  WORKBENCH_DB_PATH: path.join(sandbox, 'workbench.db'),
  CHECKPOINT_DB_PATH: path.join(sandbox, 'checkpoints.db'),
  VAULT_ROOT: path.join(sandbox, 'vault'),
});
for (const key of Object.keys(process.env)) {
  if (/_API_KEY$|^WORKPLATFORM_.*(?:TOKEN|SECRET)$/i.test(key)) delete process.env[key];
}

function run(label, command, args, options = {}) {
  console.log(`\n[verify] ${label}`);
  const result = spawnSync(command, args, {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    ...options,
  });
  if (result.error) {
    console.error(`[verify] ${label} 无法执行：${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error(`[verify] ${label} 失败，退出码 ${result.status}`);
    process.exit(result.status ?? 1);
  }
}

function runNpm(label, args) {
  const npmCli = process.env.npm_execpath;
  if (npmCli && /npm-cli\.js$/i.test(npmCli) && fs.existsSync(npmCli)) {
    run(label, process.execPath, [npmCli, ...args]);
    return;
  }
  if (isWindows) {
    run(label, 'npm.cmd', args, { shell: true });
  } else {
    run(label, 'npm', args);
  }
}

function findPython() {
  const candidates = [
    process.env.WORKPLATFORM_PYTHON,
    isWindows ? path.join(WORKER_DIR, '.venv', 'Scripts', 'python.exe') : path.join(WORKER_DIR, '.venv', 'bin', 'python'),
    isWindows ? 'python' : 'python3',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (path.isAbsolute(candidate)) {
      if (fs.existsSync(candidate)) return candidate;
      continue;
    }
    const probe = spawnSync(candidate, ['--version'], { stdio: 'ignore' });
    if (!probe.error && probe.status === 0) return candidate;
  }
  return null;
}

runNpm('构建共享契约 (apps/shared)', ['run', 'build:shared']);
run('守卫扫描 (scripts/guardrails.mjs)', process.execPath, [path.join(ROOT, 'scripts', 'guardrails.mjs')]);
runNpm('Web 类型检查与构建 (apps/web)', ['--prefix', 'apps/web', 'run', 'build']);
runNpm('Web 测试 (apps/web Vitest)', ['--prefix', 'apps/web', 'run', 'test']);
runNpm('TypeScript Core 编译 (apps/server tsc)', ['--prefix', 'apps/server', 'run', 'build']);
runNpm('TypeScript Core 测试 (Vitest, 临时库)', ['--prefix', 'apps/server', 'run', 'test']);

const python = findPython();
if (!python) {
  console.error('[verify] 找不到 Python 解释器（请创建 apps/ai-worker/.venv 或设置 WORKPLATFORM_PYTHON）');
  process.exit(1);
}
run('Python compileall', python, ['-m', 'compileall', '-q', 'app', 'tests'], { cwd: WORKER_DIR });
run('Python unittest', python, ['-m', 'unittest', 'discover', '-s', 'tests', '-v'], { cwd: WORKER_DIR });

const mobileNodeModules = path.join(ROOT, 'apps', 'mobile', 'node_modules');
if (fs.existsSync(mobileNodeModules)) {
  runNpm('移动端类型检查 (apps/mobile tsc)', ['--prefix', 'apps/mobile', 'run', 'typecheck']);
  runNpm('移动端单测 (apps/mobile test)', ['--prefix', 'apps/mobile', 'run', 'test']);
}

console.log('\n[verify] ALL GREEN');
