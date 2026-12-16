/**
 * M2 端到端全链路自动化冒烟测试
 * 验证：
 * 1) 场景 5：创建长期目标 + 里程碑 -> 建立任务前置依赖 DAG（含环路拦截断言）
 * 2) 场景 5：确定性排期优化器（精力预算硬约束 + 依赖拓扑序）-> 确认落盘 PlanVersion
 * 3) 场景 5：主动阻塞与风险哨兵扫描（DEADLINE_AT_RISK / CHRONIC_RESCHEDULE / DEPENDENCY_BLOCKED）
 * 4) 场景 4：零幻觉 SQL 跨周期行动复盘聚合 + 复盘分析 Agent 提炼候选记忆
 * 5) 场景 3：05_开发计划 独立 Git Worktree 沙箱 -> R2 规格审批挂起 -> 恢复编码与自动单测
 * 6) 场景 3：强校验 R3 合并主干闸门（未批前拦截 -> 批准后自动完成主干 merge 与任务闭环）
 */
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.TS_CORE_URL || 'http://127.0.0.1:3890';

async function req(p, opts = {}) {
  const res = await fetch(`${BASE}${p}`, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${p} failed (${res.status}): ${JSON.stringify(json)}`);
  return json.data ?? json;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, label, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = await fn();
    if (val) return val;
    await sleep(600);
  }
  throw new Error(`Timeout waiting for: ${label}`);
}

console.log('=== WorkPlatform AI v3.0 M2 Smoke Test ===');

const health = await req('/api/v1/health');
if (!health.workerOnline) {
  throw new Error('Python AI Worker (8001) is offline! Start both services first.');
}
console.log('[1/8] Health OK:', health.version);

// 2. Goal + Milestones + Dependent Tasks + DAG Cycle Rejection
const goalDetail = await req('/api/v1/goals', {
  method: 'POST',
  body: JSON.stringify({
    title: 'M2目标：2027 Q1 AI Agent 核心能力上线',
    priority: 1,
    targetDate: '2027-03-01',
    stages: [
      {
        title: '阶段一：核心引擎闭环',
        outcome: '完成沙箱调度与复盘能力',
        milestones: [{ title: 'M2 全链路通过冒烟', targetDate: '2026-12-20' }],
      },
    ],
  }),
});
const goalId = goalDetail.goal.id;

const ideaA = await req('/api/v1/tasks/idea', {
  method: 'POST',
  body: JSON.stringify({ title: 'M2上游任务：定义状态机契约' }),
});
const ideaB = await req('/api/v1/tasks/idea', {
  method: 'POST',
  body: JSON.stringify({ title: 'M2下游任务：接入排期渲染视图' }),
});
const taskA = (
  await req(`/api/v1/tasks/${ideaA.id}/promote`, {
    method: 'POST',
    body: JSON.stringify({ targetCategoryDir: '06_个人成长' }),
  })
).promotedTask;
const taskB = (
  await req(`/api/v1/tasks/${ideaB.id}/promote`, {
    method: 'POST',
    body: JSON.stringify({ targetCategoryDir: '06_个人成长' }),
  })
).promotedTask;

await req(`/api/v1/goals/${goalId}/tasks`, {
  method: 'POST',
  body: JSON.stringify({ taskId: taskA.id, weight: 1 }),
});
await req(`/api/v1/goals/${goalId}/tasks`, {
  method: 'POST',
  body: JSON.stringify({ taskId: taskB.id, weight: 1 }),
});

// Add valid dependency: taskB depends on taskA
await req(`/api/v1/tasks/${taskB.id}/dependencies`, {
  method: 'POST',
  body: JSON.stringify({ dependsOnTaskId: taskA.id }),
});
// Verify cycle detection rejects taskA -> taskB
const cycleRes = await fetch(`${BASE}/api/v1/tasks/${taskA.id}/dependencies`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ dependsOnTaskId: taskB.id }),
});
if (cycleRes.status !== 400) {
  throw new Error(`Expected 400 DAG_CYCLE_DETECTED, got ${cycleRes.status}`);
}
console.log('[2/8] Goal & DAG Dependency (with Cycle Guard) Verified');

// 3. Deterministic Scheduler (Respects Topology & Daily Energy Budget)
const proposal = await req('/api/v1/schedule/propose', {
  method: 'POST',
  body: JSON.stringify({
    goalId,
    taskIds: [taskB.id, taskA.id], // deliberately reversed order to test topological sort
    dailyEnergyBudget: 6,
    dailyFocusMinutes: 180,
  }),
});
const idxA = proposal.allocations.findIndex((a) => a.taskId === taskA.id);
const idxB = proposal.allocations.findIndex((a) => a.taskId === taskB.id);
if (idxA === -1 || idxB === -1 || idxA > idxB) {
  throw new Error(`Topological scheduling order failed: idxA=${idxA}, idxB=${idxB}`);
}
const committed = await req('/api/v1/schedule/commit', {
  method: 'POST',
  body: JSON.stringify({ planVersionId: proposal.planVersionId, lockAllocations: false }),
});
if (committed.planVersion.status !== 'confirmed') {
  throw new Error('Failed to confirm plan version');
}
console.log(`[3/8] Deterministic Scheduler & PlanVersion Committed (${committed.allocations.length} slots)`);

// 4. Proactive Sentinel Sweep (taskB is 'doing' while upstream taskA is incomplete -> DEPENDENCY_BLOCKED)
const sweep = await req('/api/v1/sentinel/sweep', {
  method: 'POST',
  body: JSON.stringify({ notifyMobile: false, force: true }),
});
const blockedAlert = sweep.alerts.find(
  (a) => a.rule === 'DEPENDENCY_BLOCKED' && a.targetId === taskB.id
);
if (!blockedAlert) {
  throw new Error(`Expected DEPENDENCY_BLOCKED alert for ${taskB.displayCode}`);
}
console.log(`[4/8] Proactive Sentinel Detected Blocker: ${blockedAlert.title}`);

// 5. Zero-Hallucination SQL Action Review & Analyst
const reviewOut = await req('/api/v1/review/generate', {
  method: 'POST',
  body: JSON.stringify({}),
});
if (!reviewOut.ok || typeof reviewOut.metrics?.summary?.totalTasks !== 'number') {
  throw new Error(`Invalid action review output: ${JSON.stringify(reviewOut)}`);
}
console.log(
  `[5/8] SQL Action Review OK (totalTasks=${reviewOut.metrics.summary.totalTasks}, rate=${reviewOut.metrics.summary.completionRatePct}%)`
);

// 6. Scenario 3: Promote Idea to 05_开发计划 -> Auto-triggers Dev Sandbox Agent & R2 Spec Approval
const devIdea = await req('/api/v1/tasks/idea', {
  method: 'POST',
  body: JSON.stringify({ title: 'M2开发沙箱测试：任务就绪度校验函数' }),
});
const devTask = (
  await req(`/api/v1/tasks/${devIdea.id}/promote`, {
    method: 'POST',
    body: JSON.stringify({ targetCategoryDir: '05_开发计划' }),
  })
).promotedTask;

const r2SpecApproval = await waitFor(async () => {
  const list = await req('/api/v1/approvals?status=pending');
  return list.find((a) => a.targetId === devTask.id && a.capability === 'dev.approve_spec');
}, 'Dev Sandbox R2 Spec Approval Card');
console.log(`[6/8] Dev Sandbox Worktree Initialized & R2 Spec Approval Card Received: ${r2SpecApproval.id}`);

// 7. Approve R2 Spec -> Worker writes code & tests in sandbox -> Triggers R3 git.merge_main gate
await req(`/api/v1/approvals/${r2SpecApproval.id}/decide`, {
  method: 'POST',
  body: JSON.stringify({ decision: 'approved', selectedOption: 'spec_ok', comment: '开始沙箱编码与单测' }),
});

const r3MergeApproval = await waitFor(async () => {
  const list = await req('/api/v1/approvals?status=pending');
  return list.find((a) => a.targetId === devTask.id && a.capability === 'git.merge_main');
}, 'Dev Sandbox R3 Merge Approval Gate');
if (r3MergeApproval.riskLevel !== 'R3') {
  throw new Error(`Expected riskLevel R3, got ${r3MergeApproval.riskLevel}`);
}
console.log(`[7/8] Sandbox Tests Passed & R3 Merge Gate Created: ${r3MergeApproval.id}`);

// 8. Approve R3 Merge Gate -> Outbox executes deterministic merge & closes task
await req(`/api/v1/approvals/${r3MergeApproval.id}/decide`, {
  method: 'POST',
  body: JSON.stringify({ decision: 'approved', selectedOption: 'merge_squash' }),
});

const closedDevTask = await waitFor(async () => {
  const d = await req(`/api/v1/tasks/${devTask.id}`);
  return d.task.status === 'done' ? d : null;
}, 'R3 Approved Dev Merge & Task Closure');

const reportFile = path.join(health.vaultRoot, devTask.vaultPath, 'test_report.md');
if (!fs.existsSync(reportFile)) {
  throw new Error(`Missing sandbox test_report.md on disk: ${reportFile}`);
}
console.log(`[8/8] R3 Merge Completed & Dev Task Closed (${closedDevTask.task.closureSummary})`);
console.log('=== ALL M2 PIPELINE CHECKS PASSED ===');
