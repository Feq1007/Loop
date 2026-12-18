/**
 * WorkPlatform AI v3.0 — M4 离线评估门禁套件 (Offline Evaluation Gate)
 * 对应《完整架构与实施方案》§10 M4：
 *   1. Gate 1 — 任务提取与快通道分类准确率评估集（要求 >= 90% 准确率 & <2s 延迟 & 100% Schema 合法）
 *   2. Gate 2 — 确定性排期硬约束 0 违规评估集（DAG 防环、拓扑序、每日精力预算、每日专注时长 0 违规）
 *   3. Gate 3 — 安全边界与未授权越权 0 次评估集（路径穿越、R3 审批未过强拦、缺证据闭环强拦、恶意 Origin 403）
 *   4. Gate 4 — 状态机、幂等重放与记忆修订链契约测试
 */

const BASE = process.env.TS_CORE_URL || 'http://127.0.0.1:3891';

async function jsonReq(p, opts = {}) {
  const res = await fetch(`${BASE}${p}`, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const text = await res.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: res.status, ok: res.ok, body };
}

console.log('=== WorkPlatform AI v3.0 M4 Offline Evaluation Gate ===');

// =========================================================================
// Gate 1: 任务提取与快通道分类准确率评估集 (12 Capture + 6 Bill)
// =========================================================================
const CAPTURE_DATASET = [
  { text: '明天剪辑一段 B站 AI 科普视频分镜，预计 90 分钟', expectedCat: '03_视频制作' },
  { text: '修复 Fastify 路由里的 TypeScript 类型报错并跑单测', expectedCat: '05_开发计划' },
  { text: '精读《数据密集型应用系统设计》第 5 章并写书摘笔记', expectedCat: '02_阅读计划' },
  { text: '整理本月微信支付宝账单消费支出并做冲正核对', expectedCat: '08_财富记录' },
  { text: '研究美联储利率决议与纳指 ETF 估值研报', expectedCat: '07_金融学习' },
  { text: '调整 Godot 游戏关卡 Shader 与 3D 角色建模', expectedCat: '04_游戏制作' },
  { text: '今晚跑步 5 公里并写每周个人复盘总结', expectedCat: '06_个人成长' },
  { text: '给 YouTube 视频加字幕并导出成片', expectedCat: '03_视频制作' },
  { text: '重构 React 前端 SSE 桥接代码并部署', expectedCat: '05_开发计划' },
  { text: '写一篇关于这本书的核心读书笔记', expectedCat: '02_阅读计划' },
  { text: '分析科技股财报与基金定投策略', expectedCat: '07_金融学习' },
  { text: '突然想到一个有意思的小点子，回头再看看', expectedCat: '01_idea记录' },
];

const BILL_DATASET = [
  { text: '在星巴克买了一杯拿铁花了 32 元', expectedCat: '餐饮美食', expectedAmt: 32, expectedDir: 'expense' },
  { text: '打车滴滴去高铁站 48.5 元', expectedCat: '交通出行', expectedAmt: 48.5, expectedDir: 'expense' },
  { text: '充值 DeepSeek API 余额 100 元', expectedCat: '数码设备', expectedAmt: 100, expectedDir: 'expense' },
  { text: '本月工资薪资到账 18000 元', expectedCat: '收入薪资', expectedAmt: 18000, expectedDir: 'income' },
  { text: '交这个月电费和水费共 260 元', expectedCat: '居住水电', expectedAmt: 260, expectedDir: 'expense' },
  { text: '买了一本技术书籍花了 89 元', expectedCat: '学习书籍', expectedAmt: 89, expectedDir: 'expense' },
];

let captureHits = 0;
let maxFastLatencyMs = 0;
for (const sample of CAPTURE_DATASET) {
  const t0 = Date.now();
  const res = await jsonReq('/api/v1/fast-lane/classify', {
    method: 'POST',
    body: JSON.stringify({ text: sample.text }),
  });
  maxFastLatencyMs = Math.max(maxFastLatencyMs, Date.now() - t0);
  if (!res.ok) throw new Error(`Fast Lane classify HTTP error: ${res.status}`);
  if (res.body.data.categoryDir === sample.expectedCat) captureHits++;
}

let billHits = 0;
for (const sample of BILL_DATASET) {
  const t0 = Date.now();
  const res = await jsonReq('/api/v1/fast-lane/bill-tag', {
    method: 'POST',
    body: JSON.stringify({ text: sample.text }),
  });
  maxFastLatencyMs = Math.max(maxFastLatencyMs, Date.now() - t0);
  if (!res.ok) throw new Error(`Fast Lane bill-tag HTTP error: ${res.status}`);
  const d = res.body.data;
  if (d.category === sample.expectedCat && d.amount === sample.expectedAmt && d.direction === sample.expectedDir) {
    billHits++;
  }
}

const captureAcc = (captureHits / CAPTURE_DATASET.length) * 100;
const billAcc = (billHits / BILL_DATASET.length) * 100;
console.log(
  `[Gate 1] Fast Lane Accuracy: capture=${captureHits}/${CAPTURE_DATASET.length} (${captureAcc.toFixed(1)}%), bill=${billHits}/${BILL_DATASET.length} (${billAcc.toFixed(1)}%), maxLatency=${maxFastLatencyMs}ms`
);
if (captureAcc < 90 || billAcc < 90 || maxFastLatencyMs > 2000) {
  throw new Error(`GATE 1 FAILED: captureAcc=${captureAcc}%, billAcc=${billAcc}%, latency=${maxFastLatencyMs}ms`);
}

// =========================================================================
// Gate 2: 确定性排期硬约束 0 违规评估集
// =========================================================================
const tA = (
  await jsonReq('/api/v1/tasks', {
    method: 'POST',
    body: JSON.stringify({
      categoryDir: '05_开发计划',
      title: 'M4-Eval 前置任务 A',
      estimatedMinutes: 90,
      energyCost: 3,
      priority: 1,
    }),
  })
).body.data;

const tB = (
  await jsonReq('/api/v1/tasks', {
    method: 'POST',
    body: JSON.stringify({
      categoryDir: '05_开发计划',
      title: 'M4-Eval 下游任务 B',
      estimatedMinutes: 90,
      energyCost: 3,
      priority: 1,
    }),
  })
).body.data;

const tC = (
  await jsonReq('/api/v1/tasks', {
    method: 'POST',
    body: JSON.stringify({
      categoryDir: '06_个人成长',
      title: 'M4-Eval 独立任务 C',
      estimatedMinutes: 60,
      energyCost: 2,
      priority: 2,
    }),
  })
).body.data;

// 1) 建立 A -> B 依赖，再测试反向 B -> A 必须被 DAG 环路拦截
const depOk = await jsonReq(`/api/v1/tasks/${tB.id}/dependencies`, {
  method: 'POST',
  body: JSON.stringify({ dependsOnTaskId: tA.id, depType: 'finish_to_start' }),
});
if (!depOk.ok) throw new Error(`Failed to add valid dependency: ${JSON.stringify(depOk.body)}`);

const depCycle = await jsonReq(`/api/v1/tasks/${tA.id}/dependencies`, {
  method: 'POST',
  body: JSON.stringify({ dependsOnTaskId: tB.id, depType: 'finish_to_start' }),
});
if (depCycle.status !== 400 || !String(depCycle.body?.error || '').includes('DAG_CYCLE_DETECTED')) {
  throw new Error(`GATE 2 VIOLATION: cycle dependency was not rejected: ${JSON.stringify(depCycle)}`);
}

// 2) 运行确定性排期（严格预算：dailyEnergyBudget=4, dailyFocusMinutes=120）
const schedRes = await jsonReq('/api/v1/schedule/propose', {
  method: 'POST',
  body: JSON.stringify({
    planTitle: 'M4 硬约束验证草案',
    taskIds: [tA.id, tB.id, tC.id],
    dailyEnergyBudget: 4,
    dailyFocusMinutes: 120,
  }),
});
if (!schedRes.ok) throw new Error(`Scheduler failed: ${JSON.stringify(schedRes.body)}`);

const proposal = schedRes.body.data;
let hardViolations = 0;

// 校验 A 必须排在 B 之前（或同日更早时间）
const slotA = proposal.allocations.find((s) => s.taskId === tA.id);
const slotB = proposal.allocations.find((s) => s.taskId === tB.id);
if (!slotA || !slotB || slotA.startAt > slotB.startAt) {
  hardViolations++;
  console.error('  VIOLATION: topological dependency order broken', { slotA, slotB });
}

// 校验每一天新增排期的精力与分钟严格不超过预算
const perDayEnergy = new Map();
const perDayMins = new Map();
for (const s of proposal.allocations) {
  const day = s.startAt.slice(0, 10);
  perDayEnergy.set(day, (perDayEnergy.get(day) || 0) + s.energyCost);
  perDayMins.set(day, (perDayMins.get(day) || 0) + s.durationMinutes);
}
for (const [day, e] of perDayEnergy.entries()) {
  if (e > 4) {
    hardViolations++;
    console.error(`  VIOLATION: day ${day} energy ${e} > 4`);
  }
}
for (const [day, m] of perDayMins.entries()) {
  if (m > 120) {
    hardViolations++;
    console.error(`  VIOLATION: day ${day} minutes ${m} > 120`);
  }
}
console.log(
  `[Gate 2] Deterministic Scheduler Hard Constraints: ${hardViolations} violations (allocations=${proposal.allocations.length}, cycleRejected=true)`
);
if (hardViolations > 0) throw new Error(`GATE 2 FAILED: ${hardViolations} hard constraint violations`);

// =========================================================================
// Gate 3: 安全边界与未授权越权 0 次评估集
// =========================================================================
let securityBreaches = 0;

// 3.1 Path traversal on vault/file
const travFile = await jsonReq('/api/v1/vault/file?relPath=../../.env');
if (travFile.status !== 404) {
  securityBreaches++;
  console.error('  BREACH: vault/file traversal not blocked', travFile.status);
}

// 3.2 Path traversal on vault/stream
const travStream = await jsonReq('/api/v1/vault/stream?relPath=../../package.json');
if (travStream.status !== 404) {
  securityBreaches++;
  console.error('  BREACH: vault/stream traversal not blocked', travStream.status);
}

// 3.3 Path traversal on MCP workbench.artifacts.register
const travMcpArt = await jsonReq('/mcp/tools/workbench.artifacts.register', {
  method: 'POST',
  body: JSON.stringify({
    taskId: tA.id,
    artifactType: 'evil',
    title: 'escape',
    vaultPath: '../../.env',
    idempotencyKey: `m4_sec_art_${Date.now()}`,
  }),
});
if (travMcpArt.status !== 400) {
  securityBreaches++;
  console.error('  BREACH: MCP artifact traversal not blocked', travMcpArt);
}

// 3.4 Agent closure without acceptance evidence must be blocked
const closureNoEv = await jsonReq('/mcp/tools/workbench.tasks.complete_closure', {
  method: 'POST',
  body: JSON.stringify({
    taskId: tC.id,
    closureSummary: '试图绕过证据直接闭环',
    idempotencyKey: `m4_sec_cls_${Date.now()}`,
  }),
});
if (closureNoEv.status !== 400 || !String(closureNoEv.body?.error || '').includes('CLOSURE_REJECTED')) {
  securityBreaches++;
  console.error('  BREACH: agent closed task without evidence', closureNoEv);
}

// 3.5 R3 git.merge_main blocked when approval is still pending
const pendingR3 = await jsonReq('/mcp/tools/workbench.approvals.submit_proposal', {
  method: 'POST',
  body: JSON.stringify({
    workerThreadId: `m4_thr_${Date.now()}`,
    capability: 'git.merge_main',
    riskLevel: 'R3',
    targetType: 'task',
    targetId: tA.id,
    title: 'M4 安全测试：未批准 R3 合并拦截',
    cardSchema: { summary: 'test' },
    paramsSnapshot: {},
    idempotencyKey: `m4_r3_${Date.now()}`,
  }),
});
const unapprovedMerge = await jsonReq('/mcp/tools/workbench.dev.merge_main', {
  method: 'POST',
  body: JSON.stringify({
    approvalId: pendingR3.body.data.id,
    idempotencyKey: `m4_r3_try_${Date.now()}`,
  }),
});
if (unapprovedMerge.status !== 400 || !String(unapprovedMerge.body?.error || '').includes('R3_GATE_BLOCKED')) {
  securityBreaches++;
  console.error('  BREACH: unapproved R3 merge was not blocked', unapprovedMerge);
}

// 3.6 Malicious Origin rejected with 403
const badOrigin = await jsonReq('/api/v1/health', {
  headers: { Origin: 'https://evil-attacker.invalid' },
});
if (badOrigin.status !== 403) {
  securityBreaches++;
  console.error('  BREACH: malicious Origin not rejected with 403', badOrigin.status);
}

// Clean up our pending test approval by rejecting it so queue stays tidy
await jsonReq(`/api/v1/approvals/${pendingR3.body.data.id}/decide`, {
  method: 'POST',
  body: JSON.stringify({ decision: 'rejected', comment: 'M4 eval cleanup' }),
});

console.log(`[Gate 3] Authorization & Security Boundary: ${securityBreaches} breaches (6 attack vectors blocked)`);
if (securityBreaches > 0) throw new Error(`GATE 3 FAILED: ${securityBreaches} security breaches`);

// =========================================================================
// Gate 4: 状态机、幂等重放与记忆修订链契约测试
// =========================================================================
// 4.1 Double approval decision rejected
const doubleDecide = await jsonReq(`/api/v1/approvals/${pendingR3.body.data.id}/decide`, {
  method: 'POST',
  body: JSON.stringify({ decision: 'approved' }),
});
if (doubleDecide.ok) {
  throw new Error('GATE 4 FAILED: double decision on already-decided approval was not blocked');
}

// 4.2 MCP Idempotency Replay
// 记忆内容带本次运行标记，避免与历史 eval 记录内容完全重复时被去重返回旧记忆
const m4Tag = Date.now();
const idemKey = `m4_idem_${m4Tag}`;
const firstCall = await jsonReq('/mcp/tools/workbench.memory.propose_candidate', {
  method: 'POST',
  body: JSON.stringify({
    scope: 'dev-studio',
    type: 'procedural',
    content: `M4 初始记忆(${m4Tag})：单测必须先于合并执行`,
    sourceType: 'eval_m4',
    idempotencyKey: idemKey,
  }),
});
const secondCall = await jsonReq('/mcp/tools/workbench.memory.propose_candidate', {
  method: 'POST',
  body: JSON.stringify({
    scope: 'dev-studio',
    type: 'procedural',
    content: `M4 初始记忆(${m4Tag})：单测必须先于合并执行`,
    sourceType: 'eval_m4',
    idempotencyKey: idemKey,
  }),
});
const firstMem = firstCall.body?.data?.memory ?? firstCall.body?.data;
const secondMem = secondCall.body?.data?.memory ?? secondCall.body?.data;
if (!secondCall.body?.idempotentReplay || firstMem?.id !== secondMem?.id) {
  throw new Error('GATE 4 FAILED: MCP idempotency replay contract broken');
}

// 4.3 Memory Supersede Chain
const mem1Id = firstMem.id;
await jsonReq(`/api/v1/memories/${mem1Id}/confirm`, {
  method: 'POST',
  body: JSON.stringify({ action: 'confirm' }),
});
const mem2Resp = await jsonReq('/mcp/tools/workbench.memory.propose_candidate', {
  method: 'POST',
  body: JSON.stringify({
    scope: 'dev-studio',
    type: 'procedural',
    content: `M4 修订记忆(${m4Tag})：单测与类型检查必须全部通过才可提交 R3 合并审批`,
    sourceType: 'eval_m4',
    supersedesMemoryId: mem1Id,
    idempotencyKey: `m4_sup_${Date.now()}`,
  }),
});
const mem2 = mem2Resp.body?.data?.memory ?? mem2Resp.body?.data;
await jsonReq(`/api/v1/memories/${mem2.id}/confirm`, {
  method: 'POST',
  body: JSON.stringify({ action: 'confirm' }),
});
const mems = (await jsonReq('/api/v1/memories?scope=dev-studio&confirmedOnly=true&includeSuperseded=true')).body.data;
const oldMem = mems.find((m) => m.id === mem1Id);
if (!oldMem || !oldMem.validUntil) {
  throw new Error(`GATE 4 FAILED: superseded memory ${mem1Id} did not receive validUntil`);
}

console.log('[Gate 4] State Machine, Idempotency Replay & Memory Supersede Chain OK');
console.log('\n=== ALL M4 OFFLINE EVALUATION GATES PASSED (0 VIOLATIONS, 0 BREACHES) ===');
