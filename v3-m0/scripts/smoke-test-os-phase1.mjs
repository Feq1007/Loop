/**
 * Agent OS v2.0 Phase 1 端到端验收脚本
 * 覆盖：
 * 1. Proposal -> Approval -> Domain Command Gateway 闭环（含 payloadHash 校验、execution_records 审计、幂等防重复审批）
 * 2. Proposal baseVersion 乐观锁防漂移（底层 Task 被修改后，旧 Proposal 审批自动标 stale 拒绝）
 * 3. Workflow Engine: idea-to-goal 完整状态机（discover -> waiting_for_user -> resume -> waiting_for_approval -> approve -> succeeded + 正式落库 Goal）
 * 4. Workflow Engine: goal-to-plan 含独立 Reviewer 节点 + 批量任务 Proposal 审批落库
 * 5. Memory Governance: Candidate 不污染已确认记忆、去重与冲突检测、correctMemory 保留 supersedes 链、deleteMemory 同步清理 FTS5 索引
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
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function main() {
  console.log(`\n🚀 Agent OS v2.0 Phase 1 验收测试 (${BASE})\n`);

  // 1. Proposal -> Approval -> Domain Command Gateway
  const propTitle = `Phase1 防火墙建单测试_${Date.now()}`;
  const createProp = await api('POST', '/api/v1/proposals', {
    operation: 'task.create',
    targetType: 'task',
    riskLevel: 'R2',
    rationale: '验证所有正式业务变更必须经 Proposal -> Approval -> Domain Command 落库',
    payload: {
      categoryDir: '06_个人成长',
      title: propTitle,
      goalNote: '通过 Proposal 审批正式写入',
      estimatedMinutes: 30,
    },
  });
  assert(createProp.status === 200, `create proposal failed: ${JSON.stringify(createProp.json)}`);
  const prop = createProp.json.data.proposal;
  assert(prop.status === 'pending_approval' && prop.payloadHash.length === 64, 'proposal pending with sha256 payloadHash');

  const approveRes = await api('POST', `/api/v1/proposals/${prop.id}/approve`, {
    decisionNote: 'Phase 1 smoke approved',
  });
  assert(approveRes.status === 200, `approve failed: ${JSON.stringify(approveRes.json)}`);
  assert(approveRes.json.data.proposal.status === 'executed', 'proposal executed');
  assert(approveRes.json.data.executionRecord.status === 'succeeded', 'execution_record persisted');
  const createdTaskId = approveRes.json.data.result.taskId;
  assert(Boolean(createdTaskId), 'task created via domain command');

  // 重复审批必须拒绝
  const dupApprove = await api('POST', `/api/v1/proposals/${prop.id}/approve`, {
    decisionNote: 'double approve should fail',
  });
  assert(dupApprove.status === 400 && String(dupApprove.json.error).includes('PROPOSAL_NOT_PENDING'), 'double approve blocked');
  console.log(`✅ [1/5] Proposal -> Approval -> Domain Command Gateway 闭环通过 (proposal=${prop.id}, task=${createdTaskId})`);

  // 2. baseVersion 乐观锁防漂移
  const taskDetail = await api('GET', `/api/v1/tasks/${createdTaskId}`);
  const baseVer = taskDetail.json.data.task.version;
  const driftProp = await api('POST', '/api/v1/proposals', {
    operation: 'task.update_fields',
    targetType: 'task',
    targetId: createdTaskId,
    baseVersion: baseVer,
    riskLevel: 'R2',
    rationale: '更新任务优先级',
    payload: { taskId: createdTaskId, priority: 1 },
  });
  assert(driftProp.status === 200, 'drift proposal created');
  const driftPropId = driftProp.json.data.proposal.id;

  // 模拟审批前外部直接修改了任务（version + 1）
  const directUpd = await api('PATCH', `/api/v1/tasks/${createdTaskId}`, {
    progress: '外部并发修改触发版本推进',
    expectedVersion: baseVer,
  });
  assert(directUpd.status === 200, `direct task update failed: ${JSON.stringify(directUpd.json)}`);

  // 此时审批旧 Proposal 必须报 stale 并拒绝写入
  const staleRes = await api('POST', `/api/v1/proposals/${driftPropId}/approve`, {
    decisionNote: 'try approve stale',
  });
  assert(staleRes.status === 400 && String(staleRes.json.error).includes('PROPOSAL_STALE_VERSION'), 'stale version blocked');
  const staleDetail = await api('GET', `/api/v1/proposals/${driftPropId}`);
  assert(staleDetail.json.data.proposal.status === 'stale', 'proposal marked stale');
  console.log(`✅ [2/5] Proposal baseVersion 乐观锁防漂移通过 (v${baseVer} 漂移后自动标 stale 拦截)`);

  // 3. Workflow Engine: idea-to-goal 全链路（agent -> wait_user -> approval -> goal.create -> succeeded）
  const wfList = await api('GET', '/api/v1/workflows');
  assert(wfList.status === 200 && (wfList.json.data || []).length >= 3, '3 builtin workflows seeded');

  const wfStart = await api('POST', '/api/v1/workflows/idea-to-goal/runs', {
    input: {
      idea: '三个月内提升技术表达与架构演讲能力',
      preferredExecutor: 'external',
    },
  });
  assert(wfStart.status === 200, `start idea-to-goal failed: ${JSON.stringify(wfStart.json)}`);
  const wfRunId = wfStart.json.data.workflowRun.id;
  assert(wfStart.json.data.workflowRun.status === 'waiting_for_user', `expected waiting_for_user, got ${wfStart.json.data.workflowRun.status}`);

  // 用户在 wait_confirm 节点提交确认
  const wfResume = await api('POST', `/api/v1/workflow-runs/${wfRunId}/resume`, {
    input: {
      title: `技术表达跃升计划_${Date.now()}`,
      description: '12 周结构化表达训练与复盘',
      priority: 1,
    },
  });
  assert(wfResume.status === 200, `resume workflow failed: ${JSON.stringify(wfResume.json)}`);
  assert(wfResume.json.data.workflowRun.status === 'waiting_for_approval', `expected waiting_for_approval, got ${wfResume.json.data.workflowRun.status}`);

  const approvalNode = wfResume.json.data.nodeRuns.find((n) => n.nodeId === 'propose_goal');
  assert(approvalNode && approvalNode.proposalId, 'approval node created proposal');

  // 批准 Proposal -> 自动回调推进 Workflow 至 succeeded
  const wfApprove = await api('POST', `/api/v1/proposals/${approvalNode.proposalId}/approve`, {
    decisionNote: 'Approve goal creation from workflow',
  });
  assert(wfApprove.status === 200 && wfApprove.json.data.result.goalId, 'goal created by proposal');
  const createdGoalId = wfApprove.json.data.result.goalId;

  const wfDone = await api('GET', `/api/v1/workflow-runs/${wfRunId}`);
  assert(wfDone.json.data.workflowRun.status === 'succeeded', `expected workflow succeeded, got ${wfDone.json.data.workflowRun.status}`);
  console.log(`✅ [3/5] Workflow [idea-to-goal] 全链路通过 (discover -> wait_confirm -> approval -> succeeded, goal=${createdGoalId})`);

  // 4. Workflow Engine: goal-to-plan（含独立 Reviewer 隔离节点 + 批量任务 Proposal）
  const planStart = await api('POST', '/api/v1/workflows/goal-to-plan/runs', {
    input: {
      goalId: createdGoalId,
      goalTitle: '技术表达跃升计划',
      categoryDir: '06_个人成长',
      preferredExecutor: 'external',
    },
  });
  assert(planStart.status === 200, `start goal-to-plan failed: ${JSON.stringify(planStart.json)}`);
  assert(planStart.json.data.workflowRun.status === 'waiting_for_approval', 'goal-to-plan paused at proposal approval');
  const reviewNode = planStart.json.data.nodeRuns.find((n) => n.nodeId === 'review_plan');
  assert(reviewNode && reviewNode.status === 'succeeded' && reviewNode.outputJson.reviewerIsolated === true, 'independent reviewer node executed with isolation');
  const batchPropNode = planStart.json.data.nodeRuns.find((n) => n.nodeId === 'propose_tasks');
  const batchApprove = await api('POST', `/api/v1/proposals/${batchPropNode.proposalId}/approve`, {
    decisionNote: 'Approve batch tasks',
  });
  assert(batchApprove.status === 200 && batchApprove.json.data.result.createdCount === 2, '2 tasks created in batch');
  const planDone = await api('GET', `/api/v1/workflow-runs/${planStart.json.data.workflowRun.id}`);
  assert(planDone.json.data.workflowRun.status === 'succeeded', 'goal-to-plan succeeded');
  console.log(`✅ [4/5] Workflow [goal-to-plan] 独立 Reviewer + 批量任务 Proposal 审批通过 (createdCount=2)`);

  // 5. Memory Governance: Candidate -> Confirm -> Conflict -> Correct (supersedes) -> Delete (clean FTS)
  const uniqueToken = `MemGovToken${Date.now()}`;
  const candRes = await api('POST', '/api/v1/memories/candidates', {
    scope: 'phase1-test',
    type: 'semantic',
    content: `${uniqueToken} 用户偏好每周六晚 21 点复盘账单与成长计划`,
    sourceType: 'conversation',
    confidence: 0.82,
  });
  assert(candRes.status === 200 && candRes.json.data.memory.confirmationStatus === 'inferred', 'candidate stays inferred');
  const memId1 = candRes.json.data.memory.id;

  // 未确认前，confirmedOnly=true 绝不可查出
  const searchBeforeConfirm = await api('GET', `/api/v1/memories?scope=phase1-test&confirmedOnly=true&query=${uniqueToken}`);
  assert((searchBeforeConfirm.json.data || []).length === 0, 'unconfirmed candidate must not leak into confirmed memories');

  // 确认后可查出
  const confRes = await api('POST', `/api/v1/memories/${memId1}/confirm`, { action: 'confirm' });
  assert(confRes.status === 200 && confRes.json.data.confirmationStatus === 'user_confirmed', 'memory confirmed');

  // 冲突候选检测（同 scope + type 已有确认事实）
  const conflictCand = await api('POST', '/api/v1/memories/candidates', {
    scope: 'phase1-test',
    type: 'semantic',
    content: `${uniqueToken} 用户改为每周日上午复盘账单`,
    sourceType: 'conversation',
  });
  assert(conflictCand.status === 200 && conflictCand.json.data.conflictWithId === memId1, 'conflict detected without overwriting');

  // 用户纠错：创建 supersedes 链并使旧记录失效
  const corrRes = await api('POST', `/api/v1/memories/${memId1}/correct`, {
    newContent: `${uniqueToken} 用户最终确认：每周六晚 20:30 复盘账单`,
  });
  assert(corrRes.status === 200 && corrRes.json.data.supersedesMemoryId === memId1, 'correctMemory created supersedes chain');
  const memId2 = corrRes.json.data.id;

  // 删除纠错后的记忆，必须同步清理 FTS5 索引
  const delRes = await api('DELETE', `/api/v1/memories/${memId2}`);
  assert(delRes.status === 200 && delRes.json.data.deleted === true, 'deleteMemory succeeded');
  const searchAfterDelete = await api('GET', `/api/v1/memories?scope=phase1-test&confirmedOnly=true&query=${uniqueToken}`);
  assert((searchAfterDelete.json.data || []).length === 0, 'deleted memory and superseded old memory no longer searchable in FTS');
  console.log(`✅ [5/5] Memory Governance 闭环通过（Candidate 隔离、冲突不覆盖、supersedes 纠错链、删除同步清 FTS5）`);

  console.log(`\n🎉 Agent OS v2.0 Phase 1 全部 5/5 项核心验收通过！\n`);
}

main().catch((err) => {
  console.error('\n❌ Phase 1 验收失败:', err);
  process.exit(1);
});
