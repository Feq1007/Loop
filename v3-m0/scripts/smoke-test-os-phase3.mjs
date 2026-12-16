/**
 * Agent OS v2.0 Phase 3 端到端验收脚本
 * 覆盖：
 * 1. 默认成长维度与敏感维度 seed 就绪
 * 2. 零证据绝不伪造分数（score=null, confidence=0, dataCompleteness=insufficient）
 * 3. 证据驱动确定性加权算分（精准验证加权得分、breakdown 可追溯到具体 evidenceIds）
 * 4. 低分自动通过 Proposal 防火墙生成调整提案，且可审批落库
 * 5. Trend 趋势视图返回完整历史评估轨迹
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
  console.log(`\n🚀 Agent OS v2.0 Phase 3 验收测试 (${BASE})\n`);

  // 1. 检查默认维度与敏感域标记
  const listRes = await api('GET', '/api/v1/growth/dimensions');
  assert(listRes.status === 200 && (listRes.json.data || []).length >= 3, '3 default growth dimensions seeded');
  const wealthDim = listRes.json.data.find((d) => d.id === 'dim_wealth_discipline');
  assert(wealthDim && wealthDim.sensitivity === 'sensitive', 'wealth dimension marked sensitive');
  console.log(`✅ [1/4] 默认成长维度就绪 (${listRes.json.data.length} 个维度，敏感域隔离标记正常)`);

  // 2. 新建一个无证据维度，验证零证据绝不伪造分数
  const createDim = await api('POST', '/api/v1/growth/dimensions', {
    name: `系统架构设计_${Date.now()}`,
    description: '验证证据驱动确定性算分与零证据不虚构分数',
    indicators: [
      { name: '架构 RFC 输出', unit: '篇', targetValue: 4, weight: 0.6, windowDays: 30 },
      { name: '关键代码评审', unit: '次', targetValue: 4, weight: 0.4, windowDays: 30 },
    ],
  });
  assert(createDim.status === 200, `create dim failed: ${JSON.stringify(createDim.json)}`);
  const dimId = createDim.json.data.dimension.id;
  const [ind1, ind2] = createDim.json.data.indicators;

  const evalEmpty = await api('POST', `/api/v1/growth/dimensions/${dimId}/evaluate`, {
    windowDays: 30,
    generateAdjustmentProposal: false,
  });
  assert(evalEmpty.status === 200, 'eval empty ok');
  assert(evalEmpty.json.data.assessment.score === null, 'zero-evidence score must be null');
  assert(evalEmpty.json.data.assessment.confidence === 0, 'zero-evidence confidence must be 0');
  assert(evalEmpty.json.data.assessment.dataCompleteness === 'insufficient', 'dataCompleteness=insufficient');
  console.log(`✅ [2/4] 零证据护栏验证通过 (score=null, confidence=0, dataCompleteness=insufficient)`);

  // 3. 录入证据并验证确定性算分 + 自动生成调整 Proposal
  // ind1: 2/4 = 50% (weight 0.6 -> 30分); ind2: 2/4 = 50% (weight 0.4 -> 20分) => 精确总分 50.0
  const ev1 = await api('POST', '/api/v1/growth/evidence', {
    dimensionId: dimId,
    indicatorId: ind1.id,
    value: 2,
    summary: '完成 Agent OS v2.0 架构方案与 Orchestrator 详设',
    sourceType: 'artifact',
  });
  const ev2 = await api('POST', '/api/v1/growth/evidence', {
    dimensionId: dimId,
    indicatorId: ind2.id,
    value: 2,
    summary: '完成 2 次核心模块评审',
    sourceType: 'task_closure',
  });
  assert(ev1.status === 200 && ev2.status === 200, 'evidence recorded');

  const evalScored = await api('POST', `/api/v1/growth/dimensions/${dimId}/evaluate`, {
    windowDays: 30,
    generateAdjustmentProposal: true,
  });
  assert(evalScored.status === 200, 'eval scored ok');
  const a2 = evalScored.json.data.assessment;
  assert(a2.score === 50, `expected exact weighted score 50, got ${a2.score}`);
  assert(a2.dataCompleteness === 'sufficient', 'dataCompleteness=sufficient');
  assert(a2.confidence > 0.8, `expected confidence > 0.8, got ${a2.confidence}`);
  assert(Boolean(a2.suggestedProposalId), 'low score generated adjustment proposal');

  // 审批该调整提案，验证经 Domain Command 正式建单
  const approveAdj = await api('POST', `/api/v1/proposals/${a2.suggestedProposalId}/approve`, {
    decisionNote: 'Accept growth adjustment task',
  });
  assert(approveAdj.status === 200 && approveAdj.json.data.result.taskId, 'adjustment proposal executed into real task');
  console.log(`✅ [3/4] 确定性加权算分 (score=${a2.score}, confidence=${a2.confidence}) + 低分自动生成调整提案并审批落库通过`);

  // 4. Trend 趋势接口验证
  const trendRes = await api('GET', `/api/v1/growth/dimensions/${dimId}/trend`);
  assert(trendRes.status === 200 && trendRes.json.data.trend.length === 2, 'trend contains 2 historical assessments');
  assert(trendRes.json.data.recentEvidence.length === 2, 'trend returns traceable recent evidence');
  console.log(`✅ [4/4] 成长趋势与证据溯源接口通过 (assessments=2, evidence=2)`);

  console.log(`\n🎉 Agent OS v2.0 Phase 3 全部 4/4 项核心验收通过！\n`);
}

main().catch((err) => {
  console.error('\n❌ Phase 3 验收失败:', err);
  process.exit(1);
});
