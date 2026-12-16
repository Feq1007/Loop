/**
 * Agent OS v2.0 Tool Gateway 强制鉴权 + DeepSeek Coding Harness 端到端验收
 * 覆盖：
 * 1. deepseek-coding-harness 已注册且健康
 * 2. Tool Gateway 强制鉴权（无 Token 401、伪造 Token 403、越权工具 403、R0 只读放行 200、R2 写入自动拦截转 Proposal 202）
 * 3. DeepSeek Coding Harness 外部沙箱子进程：剥离 DB 环境变量、生成代码+单测、执行 node --test、经 Tool Gateway 提交 R2 Proposal 并审批落库
 * 4. 真实 DeepSeek API Function Calling 编程与单测闭环实测（使用 .env 中的 DeepSeek API Key）
 */

import fs from 'node:fs';
import path from 'node:path';

const BASE = (process.env.TS_CORE_URL || 'http://127.0.0.1:3891').trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, p, body, extraHeaders = {}) {
  const res = await fetch(`${BASE}${p}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...extraHeaders,
    },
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

async function waitRunTerminal(runId, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const r = await api('GET', `/api/v1/orchestrator/runs/${runId}`);
    const st = r.json?.data?.run?.status;
    if (['succeeded', 'failed', 'cancelled', 'timed_out'].includes(st)) {
      return r.json.data;
    }
    await sleep(350);
  }
  throw new Error(`TIMEOUT waiting for run ${runId}`);
}

async function main() {
  console.log(`\n🚀 Tool Gateway 强鉴权 + DeepSeek Coding Harness 验收 (${BASE})\n`);

  // 1. 检查执行器注册
  const exRes = await api('GET', '/api/v1/orchestrator/executors?refresh=true');
  const dsExec = (exRes.json.data || []).find((e) => e.id === 'deepseek-coding-harness');
  assert(dsExec && dsExec.healthy && dsExec.kind === 'external', 'deepseek-coding-harness registered & healthy');
  console.log(`✅ [1/4] DeepSeek Coding Harness 注册就绪 (${dsExec.name}, isolation=${dsExec.capabilities.isolation})`);

  // 2. Tool Gateway 强制鉴权与写入拦截验证
  const noTok = await api('POST', '/api/v1/tool-gateway/invoke', { toolName: 'workbench.tasks.list', args: {} });
  assert(noTok.status === 401, `expected 401 without token, got ${noTok.status}`);

  const fakeTok = await api(
    'POST',
    '/api/v1/tool-gateway/invoke',
    { toolName: 'workbench.tasks.list', args: {} },
    { 'X-Capability-Token': 'fake.signature' }
  );
  assert(fakeTok.status === 403, `expected 403 for fake token, got ${fakeTok.status}`);

  // 启动一个持有受限白名单的 Run 来测试合法 Token
  const holdRun = await api('POST', '/api/v1/orchestrator/runs', {
    prompt: 'Hold open for Tool Gateway auth verification',
    agentId: 'general_executor_agent',
    preferredExecutor: 'external',
    preferredExecutorId: 'mock-external-harness',
    allowedToolsOverride: ['workbench.tasks.list', 'workbench.tasks.create_idea'],
    metadata: { mockHoldOpen: true },
  });
  assert(holdRun.status === 200, 'hold run started');
  const capTok = holdRun.json.data.capabilityToken.token;

  // 2a. 越权工具必须被拒 (403)
  const outScope = await api(
    'POST',
    '/api/v1/tool-gateway/invoke',
    { toolName: 'workbench.memories.search', args: {} },
    { 'X-Capability-Token': capTok }
  );
  assert(outScope.status === 403 && String(outScope.json.error).includes('TOOL_NOT_ALLOWED'), 'out-of-scope tool blocked');

  // 2b. R0 只读工具放行 (200)
  const readOk = await api(
    'POST',
    '/api/v1/tool-gateway/invoke',
    { toolName: 'workbench.tasks.list', args: {} },
    { 'X-Capability-Token': capTok }
  );
  assert(readOk.status === 200 && readOk.json.mode === 'executed', `expected R0 executed, got ${JSON.stringify(readOk.json)}`);

  // 2c. R2 写入工具自动拦截转 Proposal (202)，绝不直接写库
  const writeIntercepted = await api(
    'POST',
    '/api/v1/tool-gateway/invoke',
    {
      toolName: 'workbench.tasks.create_idea',
      args: { categoryDir: '05_开发计划', title: 'Tool Gateway 拦截测试任务' },
    },
    { 'X-Capability-Token': capTok }
  );
  assert(
    writeIntercepted.status === 202 &&
      writeIntercepted.json.mode === 'proposal_intercepted' &&
      Boolean(writeIntercepted.json.proposalId),
    `expected R2 intercepted as proposal: ${JSON.stringify(writeIntercepted.json)}`
  );

  // 取消该 Run 后，未决 Proposal 自动标 stale 且 Token 秒级吊销
  await api('POST', `/api/v1/orchestrator/runs/${holdRun.json.data.run.id}/cancel`, { reason: 'cleanup' });
  const afterCancelCall = await api(
    'POST',
    '/api/v1/tool-gateway/invoke',
    { toolName: 'workbench.tasks.list', args: {} },
    { 'X-Capability-Token': capTok }
  );
  assert(afterCancelCall.status === 403 && String(afterCancelCall.json.error).includes('TOKEN_REVOKED'), 'revoked token rejected by Tool Gateway');
  console.log(`✅ [2/4] Tool Gateway 强鉴权与防火墙分流通过（无Token 401 / 伪造 403 / 越权 403 / R0 放行 / R2 转 Proposal / 取消秒吊销）`);

  // 3. DeepSeek Coding Harness 隔离沙箱 + node --test + 经 Tool Gateway 提 Proposal
  const dsSandbox = await api('POST', '/api/v1/orchestrator/runs', {
    prompt: 'Implement summarizeBudget in solution.mjs with unit tests and request review task via Tool Gateway',
    agentId: 'general_executor_agent',
    preferredExecutor: 'external',
    preferredExecutorId: 'deepseek-coding-harness',
    allowedToolsOverride: ['workbench.tasks.list', 'workbench.tasks.create_idea'],
    metadata: { mockMode: true, requestProposalViaGateway: true },
  });
  assert(dsSandbox.status === 200, `start deepseek sandbox failed: ${JSON.stringify(dsSandbox.json)}`);
  const dsRunId = dsSandbox.json.data.run.id;
  const dsTree = await waitRunTerminal(dsRunId, 15000);
  assert(dsTree.run.status === 'succeeded', `deepseek sandbox failed: ${dsTree.run.errorMessage || dsTree.run.summary}`);

  const dsEvRes = await api('GET', `/api/v1/orchestrator/runs/${dsRunId}/events?cursor=0`);
  const dsEvents = dsEvRes.json.data || [];
  const envEv = dsEvents.find((e) => e.payloadJson?.hasDbEnv === false && e.payloadJson?.hasCapToken === true);
  assert(Boolean(envEv), 'DeepSeek Harness process confirmed DB env blocked & CapToken injected');

  const proposalEv = dsEvents.find((e) => e.payloadJson?.proposalId);
  assert(Boolean(proposalEv?.payloadJson?.proposalId), 'DeepSeek Harness submitted R2 Proposal via Tool Gateway');
  const approveDsProp = await api('POST', `/api/v1/proposals/${proposalEv.payloadJson.proposalId}/approve`, {
    decisionNote: 'Approved DeepSeek Harness proposal',
  });
  assert(approveDsProp.status === 200 && approveDsProp.json.data.result.taskId, 'DeepSeek Harness proposal approved into domain task');

  const solPath = path.join('d:/WorkPlatform/v3-m0/vault_sandbox/.os_runs', dsRunId, 'solution.mjs');
  assert(fs.existsSync(solPath), 'solution.mjs artifact exists in isolated workspace');
  console.log(`✅ [3/4] DeepSeek Harness 沙箱编程 + node --test + Tool Gateway 提案审批落库通过 (run=${dsRunId})`);

  // 4. 真实 DeepSeek API Function Calling 编程 + node --test 实测
  const dsReal = await api('POST', '/api/v1/orchestrator/runs', {
    prompt:
      'Write a tiny ESM module math_util.mjs exporting add(a, b) and multiply(a, b), write math_util.test.mjs using node:test to test both functions, run run_node_test to verify it passes, and summarize in 1 sentence.',
    agentId: 'general_executor_agent',
    preferredExecutor: 'external',
    preferredExecutorId: 'deepseek-coding-harness',
    maxSteps: 5,
    metadata: { mockMode: false },
  });
  assert(dsReal.status === 200, `start real deepseek harness failed: ${JSON.stringify(dsReal.json)}`);
  const realRunId = dsReal.json.data.run.id;
  const realTree = await waitRunTerminal(realRunId, 60000);
  assert(realTree.run.status === 'succeeded', `real deepseek harness failed: ${realTree.run.errorMessage || realTree.run.summary}`);
  const realWs = path.join('d:/WorkPlatform/v3-m0/vault_sandbox/.os_runs', realRunId);
  const generatedFiles = fs.readdirSync(realWs).filter((f) => f.endsWith('.mjs'));
  assert(generatedFiles.length >= 2, `expected >=2 .mjs files generated by real DeepSeek, got ${JSON.stringify(generatedFiles)}`);
  console.log(
    `✅ [4/4] 真实 DeepSeek API Coding Harness 实测通过（生成 ${generatedFiles.join(', ')}，tokens=${
      (realTree.run.budgetUsedJson?.promptTokens || 0) + (realTree.run.budgetUsedJson?.completionTokens || 0)
    }，summary=${String(realTree.run.summary || '').slice(0, 70)}）`
  );

  console.log(`\n🎉 Tool Gateway + DeepSeek Coding Harness 全部 4/4 项验收通过！\n`);
}

main().catch((err) => {
  console.error('\n❌ 验收失败:', err);
  process.exit(1);
});
