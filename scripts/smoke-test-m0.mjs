/**
 * M0 端到端全链路自动化冒烟测试
 * 验证：Idea 创建 -> 转化 VID -> Python Worker 自动唤醒并 interrupt 挂起
 *      -> 用户审批 -> Worker 原地恢复生成剧本产物 -> 强闭环验收 -> 记忆沉淀 + Vault 投影
 */
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.TS_CORE_URL || 'http://127.0.0.1:3891';

async function req(p, opts = {}) {
  const res = await fetch(`${BASE}${p}`, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${p} failed (${res.status}): ${JSON.stringify(json)}`);
  return json.data ?? json;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, label, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = await fn();
    if (val) return val;
    await sleep(600);
  }
  throw new Error(`Timeout waiting for: ${label}`);
}

console.log('=== WorkPlatform AI v3.0 M0 Smoke Test ===');

const health = await req('/api/v1/health');
if (!health.workerOnline) {
  throw new Error('Python AI Worker (8001) is offline! Please start both services first.');
}
console.log('[1/7] Health OK. Vault Root:', health.vaultRoot);

// 标题带时间戳：记忆内容去重会在完全重复时返回旧候选，避免回归测试误判 sourceId
const runTag = Date.now();
const idea = await req('/api/v1/tasks/idea', {
  method: 'POST',
  body: JSON.stringify({
    title: `M0冒烟测试：CPU流水线微缩科普_${runTag}`,
    goalNote: '验证端到端中断审批与记忆沉淀',
    referenceUrl: 'https://example.com/cpu-ref',
    tags: ['smoke-test'],
  }),
});
console.log(`[2/7] Idea Created: ${idea.displayCode} (${idea.id})`);

const promoted = await req(`/api/v1/tasks/${idea.id}/promote`, {
  method: 'POST',
  body: JSON.stringify({ targetCategoryDir: '03_视频制作', expectedVersion: idea.version }),
});
const vidTask = promoted.promotedTask;
console.log(`[3/7] Promoted IDEA -> ${vidTask.displayCode} (${vidTask.id})`);

const approval = await waitFor(async () => {
  const list = await req('/api/v1/approvals?status=pending');
  return list.find((a) => a.targetId === vidTask.id);
}, 'Python Worker pending approval card');
console.log(`[4/7] Approval Card Received (interrupt() verified): ${approval.id}`);

await req(`/api/v1/approvals/${approval.id}/decide`, {
  method: 'POST',
  body: JSON.stringify({
    decision: 'approved',
    selectedOption: 'opt_2',
    comment: '开头 15 秒再紧凑一点',
  }),
});
console.log('[5/7] Approved opt_2 -> Resuming Python Worker from Checkpointer...');

const detailAfterResume = await waitFor(async () => {
  const d = await req(`/api/v1/tasks/${vidTask.id}`);
  return d.artifacts.length > 0 ? d : null;
}, 'Resumed script artifact registration');
console.log(`[6/7] Artifact Registered: ${detailAfterResume.artifacts[0].vaultPath}`);

await req(`/api/v1/tasks/${vidTask.id}/closure`, {
  method: 'POST',
  body: JSON.stringify({
    closureSummary: '冒烟测试分镜剧本验证通过，节奏紧凑',
    autoAcceptPendingCriteria: true,
    expectedVersion: detailAfterResume.task.version,
  }),
});

const memCandidate = await waitFor(async () => {
  const mems = await req('/api/v1/memories?confirmedOnly=false');
  return mems.find((m) => m.sourceId === vidTask.id && m.confirmationStatus === 'inferred');
}, 'Post-mortem inferred memory candidate');
console.log(`[7/7] Closure Done & Inferred Memory Distilled: ${memCandidate.id}`);

const contextPath = path.join(health.vaultRoot, vidTask.vaultPath, 'CONTEXT.md');
const readmePath = path.join(health.vaultRoot, vidTask.vaultPath, 'README.md');
if (!fs.existsSync(contextPath) || !fs.existsSync(readmePath)) {
  throw new Error(`Vault projection missing: ${contextPath}`);
}
console.log('[PASS] Vault README.md & CONTEXT.md verified on disk!');
console.log('=== ALL M0 PIPELINE CHECKS PASSED ===');
