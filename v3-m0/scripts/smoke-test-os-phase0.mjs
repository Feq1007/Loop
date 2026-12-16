/**
 * Agent OS v2.0 Phase 0 端到端验收脚本
 * 覆盖：
 * 1. Executor Registry 能力声明探测（Built-in Python LangGraph + Mock External Harness）
 * 2. 同一 Orchestrator 分别路由 Built-in 与 External 执行器 + 冻结不可变 AgentRunSnapshot + 幂等键去重
 * 3. 持久化 run_events(seq) 游标续传（cursor 精确增量回放，不重不漏）
 * 4. 委派协议 4 不变量：权限单调递减、Reviewer 上下文隔离、预算 Reserve -> Settle 账本、深度熔断
 * 5. 级联取消收敛：父 Run 取消 -> 子 Run 级联 cancelled + CapabilityToken 秒级吊销
 * 6. 外部 Harness 断连对账 (Reconciliation)：executor_lost -> reconciling -> 补齐漏发事件并收口 succeeded
 */

const BASE = (process.env.TS_CORE_URL || 'http://127.0.0.1:3891').trim();

async function api(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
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
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  console.log(`\n🚀 Agent OS v2.0 Phase 0 验收测试 (${BASE})\n`);

  // 1. 执行器注册表与能力声明
  const execRes = await api('GET', '/api/v1/orchestrator/executors?refresh=true');
  assert(execRes.status === 200, `executors status=${execRes.status}`);
  const executors = execRes.json.data || [];
  const builtin = executors.find((e) => e.id === 'builtin-python-langgraph');
  const mockExt = executors.find((e) => e.id === 'mock-external-harness');
  assert(builtin && builtin.kind === 'builtin', 'builtin-python-langgraph registered');
  assert(mockExt && mockExt.kind === 'external' && mockExt.capabilities.isolation === 'container', 'mock-external-harness registered with container isolation');
  console.log(`✅ [1/6] 执行器注册表与能力探测通过 (${executors.length} 个执行器: builtin=${builtin.healthy}, mockExternal=${mockExt.healthy})`);

  // 2. 同一 Orchestrator 路由到 External Harness + Snapshot 冻结 + 幂等键去重
  const idemKey = `idem_phase0_${Date.now()}`;
  const startExt = await api('POST', '/api/v1/orchestrator/runs', {
    prompt: 'Phase 0 Hybrid External Harness validation run',
    agentId: 'general_executor_agent',
    preferredExecutor: 'external',
    requiredIsolation: 'container',
    allowedToolsOverride: ['net.fetch_url', 'vault.read_file'],
    budget: { maxTokens: 20000, maxCost: 0.2, maxSteps: 6 },
    idempotencyKey: idemKey,
    metadata: { mockDelayMs: 320 },
  });
  assert(startExt.status === 200, `start external failed: ${JSON.stringify(startExt.json)}`);
  const extData = startExt.json.data;
  assert(extData.run.executorId === 'mock-external-harness', `expected mock-external-harness, got ${extData.run.executorId}`);
  assert(extData.snapshot && extData.snapshot.promptHash.length === 24, 'snapshot frozen with promptHash');
  assert(extData.capabilityToken && extData.capabilityToken.token, 'capability token issued');

  // 幂等重放
  const dupRes = await api('POST', '/api/v1/orchestrator/runs', {
    prompt: 'duplicate should return same run',
    preferredExecutor: 'external',
    idempotencyKey: idemKey,
  });
  assert(dupRes.status === 200 && dupRes.json.data.deduplicated === true && dupRes.json.data.run.id === extData.run.id, 'idempotencyKey deduplicated');

  // 验证 CapabilityToken 在运行期内有效且校验工具白名单
  const tokOk = await api('POST', '/api/v1/orchestrator/tokens/verify', {
    token: extData.capabilityToken.token,
    requiredTool: 'net.fetch_url',
  });
  assert(tokOk.json.data.valid === true, `expected valid token for net.fetch_url: ${JSON.stringify(tokOk.json)}`);
  const tokDenied = await api('POST', '/api/v1/orchestrator/tokens/verify', {
    token: extData.capabilityToken.token,
    requiredTool: 'code.sandbox_write',
  });
  assert(tokDenied.json.data.valid === false && String(tokDenied.json.data.reason).startsWith('TOOL_NOT_ALLOWED'), 'out-of-scope tool denied');

  await sleep(450);
  const extTree = await api('GET', `/api/v1/orchestrator/runs/${extData.run.id}`);
  assert(extTree.json.data.run.status === 'succeeded', `expected succeeded, got ${extTree.json.data.run.status}`);
  assert(extTree.json.data.snapshot.promptHash === extData.snapshot.promptHash, 'snapshot immutable');
  // 终态后 Token 自动吊销
  const tokAfterDone = await api('POST', '/api/v1/orchestrator/tokens/verify', {
    token: extData.capabilityToken.token,
  });
  assert(tokAfterDone.json.data.valid === false && tokAfterDone.json.data.reason === 'TOKEN_REVOKED', 'token auto-revoked on completion');
  console.log(`✅ [2/6] External Harness 调度、Snapshot 冻结、幂等去重与 CapabilityToken 生命周期通过 (runId=${extData.run.id})`);

  // 3. 持久化 run_events(seq) 游标续传 + Built-in 路由验证
  const evAll = await api('GET', `/api/v1/orchestrator/runs/${extData.run.id}/events?cursor=0`);
  const allList = evAll.json.data || [];
  assert(allList.length >= 4, `expected >=4 persisted events, got ${allList.length}`);
  const midCursor = allList[1].seq;
  const evInc = await api('GET', `/api/v1/orchestrator/runs/${extData.run.id}/events?cursor=${midCursor}`);
  const incList = evInc.json.data || [];
  assert(incList.length === allList.length - 2 && incList[0].seq > midCursor, 'cursor incremental replay exact');

  // 也测试同一 Orchestrator 路由到 Built-in Python Worker（若 8001 健康）
  if (builtin.healthy) {
    const startBuiltin = await api('POST', '/api/v1/orchestrator/runs', {
      prompt: '请用一句话回答：1+1等于几？不需要调用任何工具。',
      agentId: 'general_executor_agent',
      preferredExecutor: 'builtin',
      maxSteps: 2,
    });
    assert(startBuiltin.status === 200 && startBuiltin.json.data.run.executorId === 'builtin-python-langgraph', 'builtin routing succeeded');
    console.log(`✅ [3/6] 游标续传 (total=${allList.length}, after(${midCursor})=${incList.length}) + Built-in Python Adapter 统一调度通过`);
  } else {
    console.log(`✅ [3/6] 游标续传 (total=${allList.length}, after(${midCursor})=${incList.length}) 通过 (Python Worker 未启动，跳过 builtin 启动)`);
  }

  // 4. 委派协议 4 不变量：权限单调递减 + Reviewer 隔离 + 预算 Reserve->Settle + 深度熔断
  const parentRes = await api('POST', '/api/v1/orchestrator/runs', {
    prompt: 'Parent supervisor run holding open for delegation tests',
    agentId: 'general_executor_agent',
    preferredExecutor: 'external',
    allowedToolsOverride: ['net.fetch_url', 'vault.read_file'],
    budget: { maxTokens: 15000, maxCost: 0.2, maxSteps: 8 },
    metadata: { mockHoldOpen: true },
  });
  assert(parentRes.status === 200, 'parent run started');
  const parentId = parentRes.json.data.run.id;

  // 4a. 委派 Reviewer 子 Run：请求超出父权限的 code.sandbox_write 必须被裁剪
  const del1 = await api('POST', `/api/v1/orchestrator/runs/${parentId}/delegate`, {
    idempotencyKey: `del_rev_${Date.now()}`,
    mode: 'reviewer',
    agentId: 'research_subagent',
    objective: 'Independent review of deliverables',
    allowedTools: ['vault.read_file', 'code.sandbox_write'],
    preferredExecutor: 'external',
    budgetReservation: { maxTokens: 5000, maxCost: 0.05, maxSteps: 4 },
    metadata: { mockDelayMs: 80 },
  });
  assert(del1.status === 200, `delegate reviewer failed: ${JSON.stringify(del1.json)}`);
  assert(
    del1.json.data.attenuatedTools.includes('vault.read_file') &&
      !del1.json.data.attenuatedTools.includes('code.sandbox_write'),
    `monotonic attenuation failed: ${JSON.stringify(del1.json.data.attenuatedTools)}`
  );
  assert(del1.json.data.childSnapshot.contextManifest.reviewerIsolated === true, 'reviewer context isolated');

  // 4b. 预算超额拒绝
  const delOverBudget = await api('POST', `/api/v1/orchestrator/runs/${parentId}/delegate`, {
    idempotencyKey: `del_over_${Date.now()}`,
    mode: 'worker',
    agentId: 'research_subagent',
    objective: 'Over-budget task',
    preferredExecutor: 'external',
    budgetReservation: { maxTokens: 50000, maxCost: 0.05 },
  });
  assert(delOverBudget.status === 400 && String(delOverBudget.json.error).includes('BUDGET_INSUFFICIENT'), 'over-budget delegation rejected');

  // 等待子 Run 完成，核验预算 Settle（预留归零、真实消耗计入父 Run）
  await sleep(220);
  const parentTree = await api('GET', `/api/v1/orchestrator/runs/${parentId}`);
  assert(parentTree.json.data.run.budgetReservedJson.tokens === 0, `expected reserved tokens settled to 0, got ${parentTree.json.data.run.budgetReservedJson.tokens}`);
  assert(parentTree.json.data.run.budgetUsedJson.promptTokens > 0, 'child usage settled into parent');

  // 4c. 深度熔断测试：depth 0 -> depth 1 -> depth 2 -> depth 3 (拒绝)
  const d1 = await api('POST', `/api/v1/orchestrator/runs/${parentId}/delegate`, {
    idempotencyKey: `del_d1_${Date.now()}`,
    mode: 'worker',
    agentId: 'research_subagent',
    objective: 'Depth 1 child',
    preferredExecutor: 'external',
    budgetReservation: { maxTokens: 4000, maxCost: 0.05 },
    metadata: { mockHoldOpen: true },
  });
  assert(d1.status === 200, 'depth 1 ok');
  const d1Id = d1.json.data.childRun.id;

  const d2 = await api('POST', `/api/v1/orchestrator/runs/${d1Id}/delegate`, {
    idempotencyKey: `del_d2_${Date.now()}`,
    mode: 'worker',
    agentId: 'research_subagent',
    objective: 'Depth 2 grandchild',
    preferredExecutor: 'external',
    budgetReservation: { maxTokens: 2000, maxCost: 0.02 },
    metadata: { mockHoldOpen: true },
  });
  assert(d2.status === 200, 'depth 2 ok');
  const d2Id = d2.json.data.childRun.id;

  const d3 = await api('POST', `/api/v1/orchestrator/runs/${d2Id}/delegate`, {
    idempotencyKey: `del_d3_${Date.now()}`,
    mode: 'worker',
    agentId: 'research_subagent',
    objective: 'Depth 3 should be blocked',
    preferredExecutor: 'external',
    budgetReservation: { maxTokens: 500, maxCost: 0.01 },
  });
  assert(d3.status === 400 && String(d3.json.error).includes('DELEGATION_DEPTH_EXCEEDED'), 'depth 3 circuit-breaker triggered');
  console.log(`✅ [4/6] 委派协议 4 不变量通过（权限递减、Reviewer 隔离、Reserve→Settle 账本、深度熔断 depth<=2）`);

  // 5. 级联取消收敛：取消父 Run -> d1, d2 全部 cancelled + parent CapabilityToken 秒级吊销
  const cancelRes = await api('POST', `/api/v1/orchestrator/runs/${parentId}/cancel`, {
    reason: 'Phase 0 cascade cancel verification',
  });
  assert(cancelRes.status === 200, `cancel failed: ${JSON.stringify(cancelRes.json)}`);
  assert(cancelRes.json.data.cancelledRunIds.includes(parentId), 'parent cancelled');
  assert(cancelRes.json.data.cancelledRunIds.includes(d1Id), 'depth-1 child cascade cancelled');
  assert(cancelRes.json.data.cancelledRunIds.includes(d2Id), 'depth-2 grandchild cascade cancelled');
  assert(cancelRes.json.data.revokedTokensCount >= 3, `expected >=3 tokens revoked, got ${cancelRes.json.data.revokedTokensCount}`);

  const parentTokAfterCancel = await api('POST', '/api/v1/orchestrator/tokens/verify', {
    token: parentRes.json.data.capabilityToken.token,
  });
  assert(parentTokAfterCancel.json.data.valid === false && parentTokAfterCancel.json.data.reason === 'TOKEN_REVOKED', 'parent token revoked on cancel');
  console.log(`✅ [5/6] 级联取消收敛通过（一次取消 ${cancelRes.json.data.cancelledRunIds.length} 个层级 Run，瞬时吊销 ${cancelRes.json.data.revokedTokensCount} 个 CapabilityToken）`);

  // 6. 外部 Harness 断连对账 (Reconciliation)
  const lostStart = await api('POST', '/api/v1/orchestrator/runs', {
    prompt: 'Simulate external harness disconnect before completion',
    agentId: 'general_executor_agent',
    preferredExecutor: 'external',
    metadata: { mockDelayMs: 60, mockSimulateLost: true },
  });
  assert(lostStart.status === 200, 'lost-sim run started');
  const lostRunId = lostStart.json.data.run.id;
  await sleep(160);
  // 此时远端已完成但因断连未回调，控制面仍处于 running
  const beforeRec = await api('GET', `/api/v1/orchestrator/runs/${lostRunId}`);
  assert(beforeRec.json.data.run.status === 'running', `expected still running before reconcile, got ${beforeRec.json.data.run.status}`);

  const recRes = await api('POST', `/api/v1/orchestrator/runs/${lostRunId}/reconcile`, {
    simulateLostFirst: true,
  });
  assert(recRes.status === 200, `reconcile failed: ${JSON.stringify(recRes.json)}`);
  assert(recRes.json.data.outcome === 'reconcile_found_succeeded', `unexpected outcome: ${recRes.json.data.outcome}`);
  assert(recRes.json.data.replayedEvents >= 2, `expected >=2 replayed events, got ${recRes.json.data.replayedEvents}`);
  assert(recRes.json.data.run.status === 'succeeded', 'reconciled run finalized to succeeded');
  console.log(`✅ [6/6] 外部 Harness 断连对账通过（补齐 ${recRes.json.data.replayedEvents} 条漏发事件并安全收口为 succeeded）`);

  console.log(`\n🎉 Agent OS v2.0 Phase 0 全部 6/6 项核心协议验收通过！\n`);
}

main().catch((err) => {
  console.error('\n❌ Phase 0 验收失败:', err);
  process.exit(1);
});
