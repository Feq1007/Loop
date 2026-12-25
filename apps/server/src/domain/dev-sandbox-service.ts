import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ulid } from 'ulid';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { tasks, acceptanceCriteria, acceptanceEvidence } from '../db/schema.js';
import { config, isInsideDir, nowIso, sanitizeFolderPart } from '../config.js';
import { registerArtifact, addAcceptanceEvidence, completeTaskClosure } from './task-service.js';
import { createPendingApproval, getApprovalById } from './approval-service.js';
import { patchPluginRecord, getPluginRecord } from './plugin-record-service.js';
import { broadcastSse } from './events.js';

const ALLOWED_TEST_ENV_KEYS = [
  'PATH',
  'Path',
  'SYSTEMROOT',
  'COMSPEC',
  'WINDIR',
  'TEMP',
  'TMP',
  'HOME',
  'USERPROFILE',
] as const;

/**
 * 为沙箱测试子进程构造最小化环境变量白名单，剥离 API Key、内部密钥、
 * Capability Token 与宿主机数据库/Vault 路径。
 */
export function buildSanitizedTestEnv(
  sourceEnv: NodeJS.ProcessEnv = process.env
): NodeJS.ProcessEnv {
  const clean: NodeJS.ProcessEnv = { NODE_ENV: 'test' };
  for (const key of ALLOWED_TEST_ENV_KEYS) {
    const val = sourceEnv[key];
    if (val !== undefined) clean[key] = val;
  }
  return clean;
}

function runGit(args: string[], cwd: string): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

/**
 * 严格校验用户/系统传入的分支名，禁止以 '-' 开头和 git 非法字符，
 * 防止 baseBranch/branchName 被当作 git 选项注入。
 */
function assertSafeBranchName(value: unknown, field: string): string {
  const name = String(value ?? '').trim();
  if (
    !name ||
    name.length > 120 ||
    name.startsWith('-') ||
    name.startsWith('.') ||
    name.includes('..') ||
    name.includes('//') ||
    name.endsWith('/') ||
    name.endsWith('.') ||
    /[\s~^:?*\\\[\]]/.test(name) ||
    !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(name)
  ) {
    throw new Error(`INVALID_${field}: ${name || '(empty)'}`);
  }
  return name;
}

/**
 * 场景 3 · 第一步：为 05_开发计划 任务准备独立隔离沙箱（Git Worktree / 独立沙箱仓库）
 * 严格隔离红线：绝不直接在主干分支写代码，所有实验均在 VAULT_ROOT/<task.vaultPath>/sandbox_worktree 内进行。
 */
export function prepareDevSandbox(input: {
  taskId: string;
  baseBranch?: string;
}) {
  const task = db.select().from(tasks).where(eq(tasks.id, input.taskId)).get();
  if (!task) throw new Error(`Task not found: ${input.taskId}`);
  if (task.categoryDir !== '05_开发计划') {
    throw new Error(`DEV_SANDBOX_INVALID_CATEGORY: expected 05_开发计划, got ${task.categoryDir}`);
  }

  const taskDir = path.resolve(config.vaultRoot, task.vaultPath);
  if (!isInsideDir(config.vaultRoot, taskDir)) {
    throw new Error('Security violation: task vaultPath escapes VAULT_ROOT');
  }

  const originRepoDir = path.join(taskDir, 'sandbox_origin');
  const worktreeDir = path.join(taskDir, 'sandbox_worktree');
  const branchName = assertSafeBranchName(
    `feat/${sanitizeFolderPart(task.displayCode).toLowerCase()}`,
    'BRANCH_NAME'
  );
  const baseBranch = assertSafeBranchName(input.baseBranch || 'main', 'BASE_BRANCH');

  fs.mkdirSync(originRepoDir, { recursive: true });

  // 初始化隔离的基准仓库与 worktree（确保零风险可测试，且不触碰宿主工程主工作树）
  if (!fs.existsSync(path.join(originRepoDir, '.git'))) {
    runGit(['init', '-b', baseBranch], originRepoDir);
    runGit(['config', 'user.email', 'bot@workplatform.local'], originRepoDir);
    runGit(['config', 'user.name', 'WorkPlatform Dev Bot'], originRepoDir);
    fs.writeFileSync(
      path.join(originRepoDir, 'README.md'),
      `# ${task.displayCode} Sandbox Origin\n`,
      'utf-8'
    );
    fs.writeFileSync(
      path.join(originRepoDir, 'package.json'),
      JSON.stringify(
        {
          name: `sandbox-${task.displayCode.toLowerCase()}`,
          private: true,
          type: 'module',
          scripts: { test: 'node --test' },
        },
        null,
        2
      ),
      'utf-8'
    );
    runGit(['add', '.'], originRepoDir);
    runGit(['commit', '-m', 'chore: init sandbox base'], originRepoDir);
  }

  if (!fs.existsSync(worktreeDir)) {
    runGit(['worktree', 'add', '-b', branchName, '--', worktreeDir, baseBranch], originRepoDir);
    runGit(['config', 'user.email', 'bot@workplatform.local'], worktreeDir);
    runGit(['config', 'user.name', 'WorkPlatform Dev Bot'], worktreeDir);
  }

  const relWorktree = path.relative(config.vaultRoot, worktreeDir).replace(/\\/g, '/');
  const rec = patchPluginRecord({
    pluginId: 'dev-studio',
    taskId: task.id,
    recordType: 'sandbox_state',
    patchJson: {
      originRepoDir: path.relative(config.vaultRoot, originRepoDir).replace(/\\/g, '/'),
      worktreeRelPath: relWorktree,
      branchName,
      baseBranch,
      sandboxStatus: 'ready',
      isolationBoundary: 'git_worktree_process_only',
    },
  });

  broadcastSse('dev.sandbox_ready', {
    taskId: task.id,
    branchName,
    worktreeRelPath: relWorktree,
  });

  return {
    taskId: task.id,
    displayCode: task.displayCode,
    branchName,
    baseBranch,
    worktreeRelPath: relWorktree,
    state: rec.dataJson,
  };
}

/**
 * 场景 3 · 第三步：在沙箱内执行自动化测试、提取 Git Diff、登记双重验收证据，
 * 并自动提交【强制 R3 合并主干审批闸门】（git.merge_main）。
 */
export function runDevSandboxTestsAndSubmitMergeGate(input: {
  taskId: string;
  workerThreadId?: string;
  testCommand?: string;
  idempotencyKey?: string;
}) {
  const task = db.select().from(tasks).where(eq(tasks.id, input.taskId)).get();
  if (!task) throw new Error(`Task not found: ${input.taskId}`);

  const sb = getPluginRecord('dev-studio', 'sandbox_state', task.id);
  if (!sb || !sb.dataJson?.worktreeRelPath) {
    throw new Error('DEV_SANDBOX_NOT_PREPARED: call prepareDevSandbox first');
  }

  const worktreeDir = path.resolve(config.vaultRoot, String(sb.dataJson.worktreeRelPath));
  if (!isInsideDir(config.vaultRoot, worktreeDir) || !fs.existsSync(worktreeDir)) {
    throw new Error('Security violation or missing worktree directory');
  }

  // 提交沙箱内未提交的实验代码变更
  const statusOut = runGit(['status', '--porcelain'], worktreeDir);
  if (statusOut) {
    runGit(['add', '.'], worktreeDir);
    runGit(['commit', '-m', `feat(${task.displayCode}): implement sandbox changes`], worktreeDir);
  }

  const baseBranch = assertSafeBranchName(sb.dataJson.baseBranch || 'main', 'BASE_BRANCH');
  const branchName = assertSafeBranchName(sb.dataJson.branchName || 'feat/sandbox', 'BRANCH_NAME');
  const diffStat = runGit(['diff', '--stat', `${baseBranch}..HEAD`, '--'], worktreeDir) || '1 file changed';
  const fullDiff = runGit(['diff', `${baseBranch}..HEAD`, '--'], worktreeDir) || '# No diff';

  // 运行确定性单测命令（默认 node --test）
  let testPassed = false;
  let testOutput = '';
  try {
    testOutput = execFileSync('node', ['--test'], {
      cwd: worktreeDir,
      env: buildSanitizedTestEnv(),
      encoding: 'utf-8',
      timeout: 60000,
    });
    testPassed = true;
  } catch (err: any) {
    testPassed = false;
    testOutput = `${err.stdout || ''}\n${err.stderr || err.message || ''}`;
  }

  const reportRelPath = `${task.vaultPath}/test_report.md`;
  const diffRelPath = `${task.vaultPath}/patch.diff`;
  const reportContent = [
    `# 沙箱自动化测试与 Diff 审查报告 · ${task.displayCode}`,
    '',
    `- **隔离分支**：\`${branchName}\` → 目标主干 \`${baseBranch}\``,
    `- **测试结果**：${testPassed ? '✅ PASSED' : '❌ FAILED'}`,
    `- **Diff 统计**：\`${diffStat}\``,
    `- **执行时间**：${nowIso()}`,
    '',
    '## 测试输出日志',
    '```text',
    testOutput.trim(),
    '```',
  ].join('\n');

  fs.writeFileSync(path.resolve(config.vaultRoot, reportRelPath), reportContent, 'utf-8');
  fs.writeFileSync(path.resolve(config.vaultRoot, diffRelPath), fullDiff, 'utf-8');

  const reportArt = registerArtifact({
    taskId: task.id,
    artifactType: 'test_report',
    title: `自动化测试报告 (${testPassed ? 'PASS' : 'FAIL'})`,
    vaultPath: reportRelPath,
    mimeType: 'text/markdown',
    meta: { testPassed, diffStat },
    createdBy: 'dev-sandbox-runner',
    idempotencyKey: `art_rpt_${task.id}_${ulid()}`,
  });

  const diffArt = registerArtifact({
    taskId: task.id,
    artifactType: 'git_diff',
    title: `沙箱变更补丁 (${diffStat})`,
    vaultPath: diffRelPath,
    mimeType: 'text/plain',
    meta: { branchName, baseBranch },
    createdBy: 'dev-sandbox-runner',
    idempotencyKey: `art_dif_${task.id}_${ulid()}`,
  });

  if (!testPassed) {
    patchPluginRecord({
      pluginId: 'dev-studio',
      taskId: task.id,
      recordType: 'sandbox_state',
      patchJson: { sandboxStatus: 'tests_failed', lastTestPassed: false },
    });
    throw new Error(`DEV_SANDBOX_TESTS_FAILED: ${testOutput.slice(0, 300)}`);
  }

  // 为任务的两条默认验收标准绑定结构化证据
  const criteriaList = db
    .select()
    .from(acceptanceCriteria)
    .where(eq(acceptanceCriteria.taskId, task.id))
    .all();

  if (criteriaList[0]) {
    addAcceptanceEvidence({
      taskId: task.id,
      criteriaId: criteriaList[0].id,
      evidenceType: 'test_report',
      evidenceRef: reportArt.id,
      summary: `自动化测试全部通过 (${reportRelPath})`,
      source: 'plugin',
      idempotencyKey: `evd_test_${task.id}_${ulid()}`,
    });
  }
  if (criteriaList[1]) {
    addAcceptanceEvidence({
      taskId: task.id,
      criteriaId: criteriaList[1].id,
      evidenceType: 'git_diff',
      evidenceRef: diffArt.id,
      summary: `独立分支 Diff 已生成 (${diffStat})`,
      source: 'plugin',
      idempotencyKey: `evd_diff_${task.id}_${ulid()}`,
    });
  }

  // 强制提交 R3 合并主干审批卡片（永不自动放行）
  const mergeApproval = createPendingApproval({
    workerThreadId: input.workerThreadId,
    capability: 'git.merge_main',
    riskLevel: 'R3',
    targetType: 'task',
    targetId: task.id,
    expectedVersion: task.version,
    title: `[R3 合并主干审批] ${task.displayCode} · ${branchName} → ${baseBranch}`,
    cardSchema: {
      summary: `沙箱测试全部通过（${diffStat}）。合并主干属于 R3 高风险操作，必须由你最终拍板确认：`,
      options: [
        {
          id: 'merge_squash',
          title: `确认合并 ${branchName} 至 ${baseBranch} 并完成任务闭环`,
          desc: `Diff 摘要：${diffStat}；测试报告：${reportRelPath}`,
        },
      ],
    },
    paramsSnapshot: {
      taskId: task.id,
      branchName,
      baseBranch,
      diffStat,
      reportArtifactId: reportArt.id,
      diffArtifactId: diffArt.id,
    },
    idempotencyKey: input.idempotencyKey || `r3_merge_${task.id}`,
  });

  patchPluginRecord({
    pluginId: 'dev-studio',
    taskId: task.id,
    recordType: 'sandbox_state',
    patchJson: {
      sandboxStatus: 'waiting_r3_merge_approval',
      lastTestPassed: true,
      mergeApprovalId: mergeApproval.id,
    },
  });

  return {
    testPassed: true,
    diffStat,
    reportArtifact: reportArt,
    diffArtifact: diffArt,
    mergeApproval,
  };
}

/**
 * 场景 3 · 第四步：仅当 R3 审批状态为 approved 且所有必填验收证据齐全时，执行主干合入并关闭任务
 */
export function executeApprovedDevMerge(input: { approvalId: string }) {
  const apr = getApprovalById(input.approvalId);
  if (!apr) throw new Error(`Approval not found: ${input.approvalId}`);
  if (apr.capability !== 'git.merge_main' || apr.riskLevel !== 'R3') {
    throw new Error('INVALID_MERGE_APPROVAL: expected R3 git.merge_main approval');
  }
  if (!['approved', 'executed'].includes(apr.status)) {
    throw new Error(`R3_GATE_BLOCKED: approval status is ${apr.status}, must be approved`);
  }

  const taskId = apr.targetId;
  const sb = getPluginRecord('dev-studio', 'sandbox_state', taskId);
  if (!sb || !sb.dataJson?.originRepoDir) {
    throw new Error('Sandbox state missing for merge');
  }

  const branchName = assertSafeBranchName(sb.dataJson.branchName, 'BRANCH_NAME');
  const baseBranch = assertSafeBranchName(sb.dataJson.baseBranch || 'main', 'BASE_BRANCH');
  if (sb.dataJson.sandboxStatus === 'merged') {
    const existingTask = db.select().from(tasks).where(eq(tasks.id, taskId)).get();
    if (!existingTask) throw new Error(`Task not found: ${taskId}`);
    return {
      merged: true as const,
      baseBranch,
      mergeCommit: String(sb.dataJson.mergeCommit || ''),
      task: existingTask,
    };
  }

  const originRepoDir = path.resolve(config.vaultRoot, String(sb.dataJson.originRepoDir));
  if (!isInsideDir(config.vaultRoot, originRepoDir)) {
    throw new Error('Security violation: originRepoDir escapes VAULT_ROOT');
  }

  runGit(['checkout', baseBranch], originRepoDir);
  runGit(
    ['merge', '--no-ff', '-m', `merge: ${branchName} approved via R3 gate`, '--', branchName],
    originRepoDir
  );

  const mergeCommit = runGit(['rev-parse', '--short', 'HEAD'], originRepoDir);

  patchPluginRecord({
    pluginId: 'dev-studio',
    taskId,
    recordType: 'sandbox_state',
    patchJson: {
      sandboxStatus: 'merged',
      mergeCommit,
      mergedAt: nowIso(),
    },
  });

  const closedTask = completeTaskClosure({
    taskId,
    closureSummary: `沙箱单测全过，经 R3 审批确认合入 ${baseBranch} (commit ${mergeCommit})`,
    actorType: 'system',
    idempotencyKey: `close_merge_${apr.id}`,
  });

  broadcastSse('dev.merged', { taskId, baseBranch, mergeCommit });
  return { merged: true, baseBranch, mergeCommit, task: closedTask };
}
