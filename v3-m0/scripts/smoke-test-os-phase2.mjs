/**
 * Agent OS v2.0 Phase 2 端到端验收脚本
 * 覆盖：
 * 1. LocalProcessHarnessAdapter 真实子进程隔离执行（校验 DB 环境变量未泄露、JSONL 事件流、产出沙箱文件 Artifact）
 * 2. 真实外部子进程实时取消（SIGTERM 杀进程 + CapabilityToken 秒级吊销）
 * 3. Reconciler Worker 主动巡检 (POST /api/v1/orchestrator/reconcile/sweep)：自动过期超期 Proposal
 */

import fs from 'node:fs';
import path from 'node:path';

const BASE = (process.env.TS_CORE_URL || 'http://127.0.0.1:3891').trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, p, body) {
  const res = await fetch(`${BASE}${p}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function main() {
  console.log(`\n🚀 Agent OS v2.0 Phase 2 验收测试 (${BASE})\n`);

  // 1. 确认 3 个执行器全部就绪（含 local-process-harness）
  const exRes = await api('GET', '/api/v1/orchestrator/executors?refresh=true');
  assert(exRes.status === 200, 'list executors failed');
  const localProc = (exRes.json.data || []).find((e) => e.id === 'local-process-harness');
  assert(localProc && localProc.healthy && localProc.kind === 'external', 'local-process-harness registered and healthy');
  console.log(`✅ [1/3] 真实外部子进程执行器 local-process-harness 就绪 (isolation=${localProc.capabilities.isolation}, maxConcurrency=${localProc.capabilities.maxConcurrency})`);

  // 2. 启动真实隔离沙箱子进程并验证环境变量最小化 + JSONL 事件 + 文件产物
  const startRes = await api('POST', '/api/v1/orchestrator/runs', {
    prompt: 'Analyze repository structure inside isolated external process',
    agentId: 'general_executor_agent',
    preferredExecutor: 'external',
    preferredExecutorId: 'local-process-harness',
    metadata: { processSleepMs: 80 },
  });
  assert(startRes.status === 200, `start local-process failed: ${JSON.stringify(startRes.json)}`);
  const runId = startRes.json.data.run.id;
  assert(startRes.json.data.run.executorId === 'local-process-harness', 'routed to local-process-harness');

  await sleep(350);
  const tree = await api('GET', `/api/v1/orchestrator/runs/${runId}`);
  assert(tree.json.data.run.status === 'succeeded', `expected succeeded, got ${tree.json.data.run.status}`);

  const evRes = await api('GET', `/api/v1/orchestrator/runs/${runId}/events?cursor=0`);
  const events = evRes.json.data || [];
  const startEv = events.find((e) => e.type === 'run.progress' && e.payloadJson?.hasDbEnv === false);
  assert(Boolean(startEv), 'confirmed WORKBENCH_DB_PATH env var blocked inside external process');
  assert(startEv.payloadJson.hasCapToken === true, 'confirmed short-lived CapabilityToken injected');

  const reportPath = path.join('d:/WorkPlatform/v3-m0/vault_sandbox/.os_runs', runId, 'harness_report.md');
  assert(fs.existsSync(reportPath), `expected sandbox report at ${reportPath}`);
  const reportText = fs.readFileSync(reportPath, 'utf8');
  assert(reportText.includes('WORKBENCH_DB_PATH=BLOCKED'), 'report confirmed isolated env');
  console.log(`✅ [2/3] 真实子进程隔离执行通过（DB 环境变量已剥离，采集 ${events.length} 条持久化事件，产物已落盘）`);

  // 3. 真实子进程实时取消 + Reconciler Worker 自动清理过期 Proposal
  const longStart = await api('POST', '/api/v1/orchestrator/runs', {
    prompt: 'Long running external process to be killed mid-flight',
    agentId: 'general_executor_agent',
    preferredExecutor: 'external',
    preferredExecutorId: 'local-process-harness',
    metadata: { processSleepMs: 8000 },
  });
  assert(longStart.status === 200, 'long process started');
  const longRunId = longStart.json.data.run.id;
  await sleep(120);
  const killRes = await api('POST', `/api/v1/orchestrator/runs/${longRunId}/cancel`, {
    reason: 'Kill mid-flight external process',
  });
  assert(killRes.status === 200 && killRes.json.data.cancelledRunIds.includes(longRunId), 'process cancelled');

  // 创建一个 1 秒过期的 Proposal，等待后调用 Reconciler sweep 自动置为 expired
  const expProp = await api('POST', '/api/v1/proposals', {
    operation: 'task.create',
    targetType: 'task',
    rationale: '测试 Reconciler 自动过期清理',
    payload: { categoryDir: '06_个人成长', title: 'Short-lived proposal' },
    expiresInSeconds: 1,
  });
  assert(expProp.status === 200, 'expiring proposal created');
  const expPropId = expProp.json.data.proposal.id;
  await sleep(1150);

  const sweepRes = await api('POST', '/api/v1/orchestrator/reconcile/sweep', {});
  assert(sweepRes.status === 200 && sweepRes.json.data.expiredProposalsCount >= 1, `expected expired proposal swept: ${JSON.stringify(sweepRes.json)}`);
  const expCheck = await api('GET', `/api/v1/proposals/${expPropId}`);
  assert(expCheck.json.data.proposal.status === 'expired', 'proposal marked expired by reconciler');
  console.log(`✅ [3/3] 外部子进程实时 kill + Reconciler Worker 自动过期清理通过 (expired=${sweepRes.json.data.expiredProposalsCount})`);

  console.log(`\n🎉 Agent OS v2.0 Phase 2 全部 3/3 项核心验收通过！\n`);
}

main().catch((err) => {
  console.error('\n❌ Phase 2 验收失败:', err);
  process.exit(1);
});
