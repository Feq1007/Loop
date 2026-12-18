/**
 * REQ-20261216-01 主流程冒烟测试：
 * 来源消息 -> 创建 content.parse 任务并立即回复 -> Worker 解析 -> 事件通知 -> 会话续写
 * -> 临时会话空间隔离 -> 确认生成 Idea 迁移 -> 失败通知 -> 无来源消息回归
 */
const BASE = process.env.TS_CORE_URL || 'http://127.0.0.1:3891';

async function rawReq(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json, ok: res.ok };
}

async function req(path, opts = {}) {
  const out = await rawReq(path, opts);
  if (!out.ok) {
    throw new Error(`${path} failed (${out.status}): ${JSON.stringify(out.json).slice(0, 600)}`);
  }
  return out.json && typeof out.json === 'object' && 'data' in out.json ? out.json.data : out.json;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, label, timeoutMs = 120000, intervalMs = 800) {
  const start = Date.now();
  let lastErr = null;
  while (Date.now() - start < timeoutMs) {
    try {
      const val = await fn();
      if (val) return val;
    } catch (err) {
      lastErr = err;
    }
    await sleep(intervalMs);
  }
  throw new Error(`Timeout waiting for: ${label}${lastErr ? ` (${lastErr.message})` : ''}`);
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

console.log('=== WorkPlatform content.parse smoke test ===');
console.log('BASE =', BASE);

const health = await req('/api/v1/health');
assert(health.ok && health.workerOnline, 'worker must be online');
console.log('[1/12] Health OK');

const agents = await req('/api/v1/runtime/agents');
assert(agents.some((a) => a.id === 'content_analyst_agent'), 'content_analyst_agent registered');
const skills = await req('/api/v1/runtime/skills');
assert(skills.some((s) => s.id === 'parse-result-analysis'), 'parse-result-analysis skill registered');
console.log('[2/12] Runtime agent/skill registered');

const tasksBefore = await req('/api/v1/tasks?categoryDir=01_idea记录');
const session = await req('/api/v1/sessions', { method: 'POST', body: JSON.stringify({}) });

const sourceMarkdown = [
  '# 让网站更美的 4 个方法',
  '',
  '1. 建立统一的颜色和字体层级，减少视觉噪音。',
  '2. 使用充足留白和清晰栅格，让内容有呼吸感。',
  '3. 用高质量图片、微动效和一致的圆角阴影提升质感。',
  '4. 每次只突出一个核心行动按钮，并保证移动端可读性。',
].join('\n');

const upload = await req(`/api/v1/sessions/${session.id}/attachments`, {
  method: 'POST',
  body: JSON.stringify({
    fileName: 'web_design_tips.md',
    mimeType: 'text/markdown',
    base64Data: Buffer.from(sourceMarkdown, 'utf8').toString('base64'),
  }),
});
assert(upload.vaultPath.startsWith(`.session_space/${session.id}/attachments/`), 'attachment stored in session temp space');
assert(upload.vaultPath.includes('attachments'), 'attachment under attachments dir');
console.log('[3/12] Session attachment uploaded to temp space');

const turn = await req(`/api/v1/sessions/${session.id}/messages`, {
  method: 'POST',
  body: JSON.stringify({
    content: '下载并分析这个附件，整理里面把网站做得更美的方法',
    attachments: [
      {
        vaultPath: upload.vaultPath,
        fileName: upload.fileName,
        mimeType: upload.mimeType,
        sizeBytes: upload.sizeBytes,
      },
    ],
  }),
});
assert(turn.mode === 'parse_task', `expected parse_task, got ${turn.mode}`);
assert(turn.parseJobs?.length === 1, 'one parse job created');
assert(turn.taskId === null, 'no Idea task auto-created for source message');
assert(turn.sessionSpacePath === `.session_space/${session.id}`, 'temp session space path returned');
const jobId = turn.parseJobs[0].id;
assert(turn.assistantMessage?.content?.includes(jobId), 'immediate assistant message references job id');
console.log(`[4/12] Parse job created immediately: ${jobId}`);

const job0 = await req(`/api/v1/parse-jobs/${jobId}`);
assert(job0.paramsJson.source.type === 'attachment', 'job source is attachment');
assert(job0.paramsJson.workspaceKind === 'session_temp', 'job workspaceKind is session_temp');
assert(job0.sessionId === session.id && job0.taskId === null, 'job linked to session, task null');
const detail0 = await req(`/api/v1/sessions/${session.id}`);
assert(detail0.session.taskId === null, 'session not bound to Idea before confirmation');
assert(detail0.parseJobs?.length === 1, 'session detail exposes parseJobs');
console.log('[5/12] Job metadata and temp-space isolation verified');

const finished = await waitFor(async () => {
  const j = await req(`/api/v1/parse-jobs/${jobId}`);
  return j.status === 'completed' || j.status === 'failed' ? j : null;
}, 'parse job terminal state', 90000);
assert(finished.status === 'completed', `parse job should complete, got ${finished.status}: ${finished.errorMessage || ''}`);
const result = finished.resultJson || {};
assert(String(result.parsedDocumentPath || '').startsWith(`.session_space/${session.id}/parse/${jobId}/`), 'result.md in temp session space');
assert(String(result.parsedJsonPath || '').endsWith('/result.json'), 'result.json path persisted');
console.log(`[6/12] Parse job completed: ${result.parsedDocumentPath}`);

const detailFollow = await waitFor(async () => {
  const d = await req(`/api/v1/sessions/${session.id}`);
  const follow = d.messages.find(
    (m) => m.role === 'assistant' && m.metaJson?.agentId === 'content_analyst_agent'
  );
  return follow ? d : null;
}, 'content_analyst_agent follow-up message', 150000);
const followMsg = detailFollow.messages.find(
  (m) => m.role === 'assistant' && m.metaJson?.agentId === 'content_analyst_agent'
);
assert(followMsg?.content?.length > 20, 'follow-up contains analysis');
const space1 = await req(`/api/v1/sessions/${session.id}/space`);
assert(space1.files.some((f) => f.endsWith('/result.md')), 'result.md exists in temp space');
assert(space1.files.some((f) => f.endsWith('/analysis.md')), 'analysis.md written by follow-up agent');
console.log('[7/12] Session follow-up analysis appended and analysis.md created');

const assetsBefore = await req(`/api/v1/assets?query=${encodeURIComponent('web_design_tips')}`);
assert(
  !assetsBefore.some((a) => String(a.vaultPath || '').includes(`.session_space/${session.id}`)),
  'no asset created in material library before confirmation'
);
const tasksAfterTurn = await req('/api/v1/tasks?categoryDir=01_idea记录');
assert(tasksAfterTurn.length === tasksBefore.length, 'no Idea task auto-created for source message');
console.log('[8/12] Temp isolation verified: no assets, no Idea task');

const statusTurn = await req(`/api/v1/sessions/${session.id}/messages`, {
  method: 'POST',
  body: JSON.stringify({ content: '解析进度怎么样了' }),
});
assert(statusTurn.mode === 'parse_task_status', `expected parse_task_status, got ${statusTurn.mode}`);
assert(statusTurn.assistantMessage?.content?.includes(jobId), 'status reply references job id');
console.log('[9/12] Status query answered from job metadata');

const followTurn = await req(`/api/v1/sessions/${session.id}/messages`, {
  method: 'POST',
  body: JSON.stringify({ content: '把里面的方法展开讲讲，给我可执行的步骤' }),
});
assert(followTurn.mode === 'deep_worker' && followTurn.runId, 'follow-up routed to content agent run');
await waitFor(async () => {
  const d = await req(`/api/v1/sessions/${session.id}`);
  const msg = d.messages.find(
    (m) => m.role === 'assistant' && m.metaJson?.runId === followTurn.runId
  );
  if (!msg) return false;
  const runs = await req(`/api/v1/runtime/runs?sessionId=${encodeURIComponent(session.id)}&limit=20`);
  const run = runs.find((r) => r.id === followTurn.runId);
  return run && (run.status === 'completed' || run.status === 'succeeded') ? true : null;
}, 'follow-up conversation run reply', 150000);
console.log('[10/12] Follow-up conversation run completed');

const confirm = await req(`/api/v1/sessions/${session.id}/confirm-idea`, {
  method: 'POST',
  body: JSON.stringify({
    title: `内容解析测试-${Date.now()}`,
    goalNote: '从附件中整理网站美化方法',
  }),
});
assert(confirm.task?.categoryDir === '01_idea记录', 'Idea created in 01_idea记录');
assert(confirm.task?.id, 'Idea task id returned');
assert(confirm.movedFiles?.length > 0, 'temp files moved');
assert(confirm.parseJobs?.every((j) => j.taskId === confirm.task.id), 'parse jobs rebound to Idea task');
const detailAfterConfirm = await req(`/api/v1/sessions/${session.id}`);
assert(detailAfterConfirm.session.taskId === confirm.task.id, 'session bound to Idea task');
const jobAfterConfirm = await req(`/api/v1/parse-jobs/${jobId}`);
assert(jobAfterConfirm.taskId === confirm.task.id, 'job taskId updated after confirmation');
assert(
  String(jobAfterConfirm.resultJson?.workspacePath || '') === confirm.task.vaultPath,
  'job workspacePath rewritten to task vault'
);
const taskDetail = await req(`/api/v1/tasks/${confirm.task.id}`);
const artifactTypes = new Set(taskDetail.artifacts.map((a) => a.artifactType));
assert(taskDetail.artifacts.length >= 4, 'artifacts registered after confirmation');
assert(artifactTypes.has('attachment') || artifactTypes.has('download'), 'attachment artifact registered');
assert(artifactTypes.has('parse_result'), 'parse result artifact registered');
assert(artifactTypes.has('parse_json'), 'parse json artifact registered');
assert(artifactTypes.has('analysis'), 'analysis artifact registered');
const spaceAfter = await req(`/api/v1/sessions/${session.id}/space`);
assert(spaceAfter.exists === false, 'session temp space cleaned after confirmation');
const assetsAfter = await req(`/api/v1/assets?query=${encodeURIComponent('web_design_tips')}`);
assert(
  !assetsAfter.some((a) => String(a.vaultPath || '').includes(confirm.task.vaultPath)),
  'no asset written to material library after confirmation'
);
const confirmAgain = await req(`/api/v1/sessions/${session.id}/confirm-idea`, {
  method: 'POST',
  body: JSON.stringify({}),
});
assert(confirmAgain.alreadyMaterialized === true && confirmAgain.task.id === confirm.task.id, 'confirm-idea idempotent');
console.log(`[11/12] Confirm-Idea migrated content and registered artifacts (${taskDetail.artifacts.length})`);

// failure path
const failedSession = await req('/api/v1/sessions', { method: 'POST', body: JSON.stringify({}) });
const badUpload = await req(`/api/v1/sessions/${failedSession.id}/attachments`, {
  method: 'POST',
  body: JSON.stringify({
    fileName: 'unsupported.xyz',
    mimeType: 'application/octet-stream',
    base64Data: Buffer.from('binary-ish content').toString('base64'),
  }),
});
const badTurn = await req(`/api/v1/sessions/${failedSession.id}/messages`, {
  method: 'POST',
  body: JSON.stringify({
    content: '解析这个文件',
    attachments: [{ vaultPath: badUpload.vaultPath, fileName: 'unsupported.xyz' }],
  }),
});
assert(badTurn.mode === 'parse_task', 'failure test creates parse task');
const badJobId = badTurn.parseJobs[0].id;
const badJob = await waitFor(async () => {
  const j = await req(`/api/v1/parse-jobs/${badJobId}`);
  return j.status === 'failed' || j.status === 'completed' ? j : null;
}, 'unsupported parse job terminal state', 60000);
assert(badJob.status === 'failed', 'unsupported content should fail honestly');
assert(badJob.resultJson?.errorCode === 'UNSUPPORTED_CONTENT_TYPE', `expected UNSUPPORTED_CONTENT_TYPE, got ${badJob.resultJson?.errorCode}`);
const badDetail = await waitFor(async () => {
  const d = await req(`/api/v1/sessions/${failedSession.id}`);
  const m = d.messages.find((x) => x.metaJson?.parseJobId === badJobId && x.metaJson?.parseEvent === 'failed');
  return m ? d : null;
}, 'parse failure session notification', 30000);
assert(badDetail.session.taskId === null, 'failure does not auto-create Idea');

// no-source regression
const plainSession = await req('/api/v1/sessions', { method: 'POST', body: JSON.stringify({}) });
const plainTurn = await req(`/api/v1/sessions/${plainSession.id}/messages`, {
  method: 'POST',
  body: JSON.stringify({ content: '我想做一个关于网站美化的视频' }),
});
assert(plainTurn.mode === 'fast_lane' && plainTurn.taskId, 'no-source message keeps existing fast_lane flow');

// invalid attachment path rejected
const invalidUploadTurn = await rawReq(`/api/v1/sessions/${plainSession.id}/messages`, {
  method: 'POST',
  body: JSON.stringify({
    content: '分析这个附件',
    attachments: [{ vaultPath: '../../outside.txt', fileName: 'outside.txt' }],
  }),
});
assert(invalidUploadTurn.status === 400, 'path traversal attachment rejected');

console.log('[12/12] Failure path, no-source regression, path traversal guard passed');
console.log('=== ALL CONTENT PARSE SMOKE CHECKS PASSED ===');
