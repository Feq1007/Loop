/**
 * M1-A 端到端全链路自动化冒烟测试（已放宽真实 LLM 剧本生成超时窗口至 90s）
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

async function waitFor(fn, label, timeoutMs = 90000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = await fn();
    if (val) return val;
    await sleep(600);
  }
  throw new Error(`Timeout waiting for: ${label}`);
}

console.log('=== WorkPlatform AI v3.0 M1-A Smoke Test ===');

const health = await req('/api/v1/health');
if (!health.workerOnline) {
  throw new Error('Python AI Worker is offline! Start both services first.');
}
console.log('[1/8] Health OK:', health.version);

// 含 URL 的消息按 REQ-20261216-01 会进入解析任务流程；这里先预建带参考链接的 Idea，
// 再验证“会话轻量消息 -> 深度 Agent -> 转任务 -> 拉片审批”的 M1-A 链路。
// 标题带时间戳，避免多次运行触发记忆内容去重后引用旧任务 sourceId。
const runTag = Date.now();
const preIdea = await req('/api/v1/tasks/idea', {
  method: 'POST',
  body: JSON.stringify({
    title: `M1A测试：显卡光追渲染微缩之旅_${runTag}`,
    goalNote: '验证弹性对话与视频拉片筹备闭环',
    referenceUrl: 'https://example.com/raytracing-ref',
  }),
});
const session = await req('/api/v1/sessions', {
  method: 'POST',
  body: JSON.stringify({ taskId: preIdea.id }),
});
console.log(`[2/8] Idea With Reference Ready: ${preIdea.id}`);

const turn2 = await req(`/api/v1/sessions/${session.id}/messages`, {
  method: 'POST',
  body: JSON.stringify({
    content: '帮我调研一下这个系列怎么切入更有反差感',
  }),
});
if (turn2.mode !== 'deep_worker') {
  throw new Error('Expected elastic escalation to deep_worker on turn 1');
}
const sesAfterDeep = await waitFor(async () => {
  const d = await req(`/api/v1/sessions/${session.id}`);
  const deepMsg = d.messages.find((m) => m.role === 'assistant' && m.metaJson?.channel === 'deep_worker');
  return deepMsg ? d : null;
}, 'Deep Worker brainstorm reply', 240000);
console.log(`[3/8] Elastic Escalation OK (messages=${sesAfterDeep.messages.length})`);

const promoted = await req(`/api/v1/sessions/${session.id}/promote`, {
  method: 'POST',
  body: JSON.stringify({ targetCategoryDir: '03_视频制作' }),
});
const vidTask = promoted.promotedTask;
console.log(`[4/8] Promoted Session -> ${vidTask.displayCode} (${vidTask.id})`);

const completedJob = await waitFor(async () => {
  const list = await req(`/api/v1/jobs?taskId=${vidTask.id}`);
  return list.find((j) => j.jobType === 'video.download_breakdown' && j.status === 'completed');
}, 'Async video.download_breakdown job completion');
console.log(`[5/8] Async Media Breakdown Job Completed: ${completedJob.id} (${completedJob.progress}%)`);

const approval = await waitFor(async () => {
  const list = await req('/api/v1/approvals?status=pending');
  return list.find((a) => a.targetId === vidTask.id);
}, 'Stage 2 R2 topic approval card after breakdown callback');
console.log(`[6/8] Callback R2 Approval Card Received: ${approval.id}`);

await req(`/api/v1/approvals/${approval.id}/decide`, {
  method: 'POST',
  body: JSON.stringify({
    decision: 'approved',
    selectedOption: 'opt_1',
    comment: '保留微缩视角，强化前 12 秒钩子',
  }),
});
const detailAfterResume = await waitFor(async () => {
  const d = await req(`/api/v1/tasks/${vidTask.id}`);
  return d.artifacts.length > 0 ? d : null;
}, 'Resumed script artifact');
console.log(`[7/8] Resumed & Script Registered: ${detailAfterResume.artifacts[0].vaultPath}`);

await req(`/api/v1/tasks/${vidTask.id}/closure`, {
  method: 'POST',
  body: JSON.stringify({
    closureSummary: 'M1-A 拉片与分镜全链路验证通过',
    autoAcceptPendingCriteria: true,
    expectedVersion: detailAfterResume.task.version,
  }),
});
const memCandidate = await waitFor(async () => {
  const mems = await req('/api/v1/memories?confirmedOnly=false');
  return mems.find((m) => m.sourceId === vidTask.id && m.confirmationStatus === 'inferred');
}, 'Inferred memory candidate');

const bdJsonPath = path.join(health.vaultRoot, vidTask.vaultPath, 'breakdown.json');
if (!fs.existsSync(bdJsonPath)) {
  throw new Error(`breakdown.json missing on disk: ${bdJsonPath}`);
}
console.log(`[8/8] Closure Done, Memory Distilled (${memCandidate.id}), breakdown.json Verified!`);
console.log('=== ALL M1-A PIPELINE CHECKS PASSED ===');
