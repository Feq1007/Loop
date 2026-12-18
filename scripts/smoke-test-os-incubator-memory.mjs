/**
 * 灵感画布 + 记忆治理接入 Workflow & Proposal 防火墙 端到端验收
 */

const BASE = (process.env.TS_CORE_URL || 'http://127.0.0.1:3891').trim();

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
  console.log(`\n🚀 灵感画布 + 记忆治理接入 Workflow & Proposal 防火墙验收 (${BASE})\n`);

  // 1. 启动 idea-crystallize 工作流 -> 挂起在 waiting_for_approval
  const ideaTitle = `每周六同步支付宝微信账单_${Date.now()}`;
  const wfStart = await api('POST', '/api/v1/workflows/idea-crystallize/runs', {
    input: {
      title: ideaTitle,
      goalNote: '定期复盘收支结构，每周六晚 21 点上传支付宝和微信账单解析入库',
      taskType: 'recurring',
      recurrenceRule: '每周六 21:00',
      plannedStartAt: '2026-12-19',
      recommendedCategoryDir: '08_财富记录',
      priority: 1,
      estimatedMinutes: 20,
      customCriteria: ['上传并解析支付宝账单文件', '上传并解析微信账单文件'],
    },
  });
  assert(wfStart.status === 200, `start idea-crystallize failed: ${JSON.stringify(wfStart.json)}`);
  assert(wfStart.json.data.workflowRun.status === 'waiting_for_approval', 'workflow paused at proposal firewall');
  const wfRunId = wfStart.json.data.workflowRun.id;
  const approveNode = wfStart.json.data.nodeRuns.find((n) => n.nodeId === 'propose_crystallize');
  assert(approveNode && approveNode.proposalId, 'idea.crystallize proposal created');
  console.log(`✅ [1/3] 灵感画布结晶已走 idea-crystallize Workflow 并挂起防火墙 (proposal=${approveNode.proposalId})`);

  // 2. 批准 idea.crystallize Proposal -> 正式落盘总结文件 + 创建 Idea 任务 + Workflow 自动提炼候选记忆
  const approveCrys = await api('POST', `/api/v1/proposals/${approveNode.proposalId}/approve`, {
    decisionNote: 'Approved inline in Idea Incubator',
  });
  assert(approveCrys.status === 200 && approveCrys.json.data.result.taskId, `approve crystallize failed: ${JSON.stringify(approveCrys.json)}`);
  const ideaTask = approveCrys.json.data.result.task;
  assert(ideaTask.taskType === 'recurring' && ideaTask.recurrenceRule === '每周六 21:00', 'recurring metadata preserved');

  const wfDone = await api('GET', `/api/v1/workflow-runs/${wfRunId}`);
  assert(wfDone.json.data.workflowRun.status === 'succeeded', 'idea-crystallize workflow succeeded after approval');
  const memNode = wfDone.json.data.nodeRuns.find((n) => n.nodeId === 'curate_idea_memory');
  const candidateMemId = memNode?.outputJson?.candidateMemoryId;
  assert(Boolean(candidateMemId), 'candidate memory curated automatically by workflow');
  console.log(`✅ [2/3] 防火墙审批落盘 Idea (${ideaTask.displayCode}) + 自动提炼候选记忆 (${candidateMemId})`);

  // 3. 转化正式任务同样走 task.promote Proposal（带 baseVersion），同时验证候选记忆治理闭环
  const promoteProp = await api('POST', '/api/v1/proposals', {
    operation: 'task.promote',
    targetType: 'task',
    targetId: ideaTask.id,
    baseVersion: ideaTask.version,
    riskLevel: 'R2',
    rationale: '将账单同步 Idea 转化为财富记录周期任务',
    payload: {
      ideaTaskId: ideaTask.id,
      targetCategoryDir: '08_财富记录',
      taskType: 'recurring',
      recurrenceRule: '每周六 21:00',
      customCriteria: ['上传并解析支付宝账单文件', '上传并解析微信账单文件'],
    },
  });
  assert(promoteProp.status === 200, 'task.promote proposal created');
  const approvePromote = await api('POST', `/api/v1/proposals/${promoteProp.json.data.proposal.id}/approve`, {
    decisionNote: 'Approve promote to wealth-ledger',
  });
  assert(
    approvePromote.status === 200 &&
      approvePromote.json.data.result.promotedTask.categoryDir === '08_财富记录',
    'promoted to 08_财富记录 via firewall'
  );

  // 对工作流提炼的候选记忆执行确认 -> 纠错 -> 删除
  const conf = await api('POST', `/api/v1/memories/${candidateMemId}/confirm`, { action: 'confirm' });
  assert(conf.status === 200 && conf.json.data.confirmationStatus === 'user_confirmed', 'candidate memory confirmed');
  const corr = await api('POST', `/api/v1/memories/${candidateMemId}/correct`, {
    newContent: `修正后偏好：${ideaTitle} 改为每周六 20:30 同步`,
  });
  assert(corr.status === 200 && corr.json.data.supersedesMemoryId === candidateMemId, 'memory corrected with supersedes');
  const del = await api('DELETE', `/api/v1/memories/${corr.json.data.id}`);
  assert(del.status === 200 && del.json.data.deleted === true, 'corrected memory deleted with FTS cleanup');
  console.log(`✅ [3/3] task.promote 防火墙转化 (${approvePromote.json.data.result.displayCode}) + 候选记忆确认/纠错/删除全闭环通过`);

  console.log(`\n🎉 灵感画布 + 记忆治理接入 Workflow & Proposal 防火墙 3/3 全部通过！\n`);
}

main().catch((err) => {
  console.error('\n❌ 验收失败:', err);
  process.exit(1);
});
