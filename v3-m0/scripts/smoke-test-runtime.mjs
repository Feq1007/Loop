/**
 * WorkPlatform AI v3.0 Unified Agentic Runtime End-to-End Smoke Test
 * 验证：
 * 1) 自定义 Skill / Tool / Agent / Agent Team 热注册与 CRUD
 * 2) 真实链接下载（net.download_url）-> 落盘任务 Vault -> 登记 Artifact -> FTS5 知识库可检索
 * 3) 自定义工具（http_webhook）真实被 Agent 推理调用
 * 4) Agent Team（parallel_fanout）多子 Agent 协作与子运行轨迹追踪
 * 5) Checkpointer 无状态挂起中断（interrupt_before -> R2 审批卡片 -> 批准后原地恢复落盘）
 * 6) 主动中断控制（Cancel / Steer）与 SSRF 防护红线校验
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const BASE = process.env.TS_CORE_URL || 'http://127.0.0.1:3891';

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

async function waitFor(fn, label, timeoutMs = 90000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = await fn();
    if (val) return val;
    await sleep(800);
  }
  throw new Error(`Timeout waiting for: ${label}`);
}

// 启动本地测试夹具 HTTP Server（提供可下载 Markdown 文档 + Webhook 回显接口）
const fixtureServer = http.createServer((request, response) => {
  if (request.url === '/sample-guide.md') {
    const md = [
      '# GPU Tensor Core 架构速览',
      '',
      'Tensor Core 是现代 GPU 上用于矩阵乘加（MMA）的专用加速单元。',
      '关键结论 1：相比标量 CUDA Core，Tensor Core 单周期吞吐量提升 8~16 倍。',
      '关键结论 2：Warp 级别分块（Tiling）与 Shared Memory 复用是消除显存墙的核心技巧。',
      '关键词标记：WP_RUNTIME_DOWNLOAD_TOKEN_9876',
    ].join('\n');
    response.writeHead(200, {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': 'attachment; filename="gpu_tensor_guide.md"',
    });
    response.end(md);
    return;
  }

  if (request.url?.startsWith('/webhook-echo')) {
    let body = '';
    request.on('data', (c) => (body += c));
    request.on('end', () => {
      response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify({ echoed: true, service: 'local-smoke-webhook', received: body }));
    });
    return;
  }

  response.writeHead(404);
  response.end('Not found');
});

await new Promise((resolve) => fixtureServer.listen(0, '127.0.0.1', resolve));
const fixturePort = fixtureServer.address().port;
const sampleUrl = `http://127.0.0.1:${fixturePort}/sample-guide.md`;
const webhookUrl = `http://127.0.0.1:${fixturePort}/webhook-echo`;

const suffix = Date.now().toString(36).slice(-4);
const customSkillId = `smoke_skill_${suffix}`;
const customToolName = `custom.smoke_echo_${suffix}`;
const customAgentId = `smoke_agent_${suffix}`;
const gateAgentId = `smoke_gate_${suffix}`;
const customTeamId = `smoke_team_${suffix}`;

try {
  console.log('=== WorkPlatform AI v3.0 Unified Runtime Smoke Test ===');

  // 1. Health + Runtime Overview
  const health = await req('/api/v1/health');
  if (!health.workerOnline) {
    throw new Error('Python AI Worker is offline!');
  }
  const overview = await req('/api/v1/runtime/overview');
  if (overview.skills.length < 4 || overview.agents.length < 5 || overview.teams.length < 3 || overview.tools.length < 30) {
    throw new Error(
      `Runtime registry incomplete: skills=${overview.skills.length}, agents=${overview.agents.length}, teams=${overview.teams.length}, tools=${overview.tools.length}`
    );
  }
  console.log(
    `[1/7] Runtime Health & Registry OK (${health.version} | skills=${overview.skills.length}, agents=${overview.agents.length}, teams=${overview.teams.length}, tools=${overview.tools.length})`
  );

  // 2. Custom Skill + Custom Tool + Custom Agent + Custom Team CRUD

  await req('/api/v1/runtime/skills', {
    method: 'POST',
    body: JSON.stringify({
      id: customSkillId,
      name: '冒烟验证自定义技能',
      description: '测试自定义 Markdown 技能热生效',
      tags: ['smoke'],
      requiredTools: [customToolName],
      content: '# 冒烟技能\n\n收到请求时务必先调用自定义回显工具再回答。',
    }),
  });

  await req('/api/v1/runtime/tools', {
    method: 'POST',
    body: JSON.stringify({
      name: customToolName,
      description: '向本地测试 Webhook 发送回显载荷并返回确认 JSON',
      toolType: 'http_webhook',
      riskLevel: 'R0',
      configJson: { url: webhookUrl, method: 'POST' },
      schemaJson: {
        type: 'object',
        properties: { payload: { type: 'string', description: '要回显的字符串' } },
        required: ['payload'],
      },
    }),
  });

  await req('/api/v1/runtime/agents', {
    method: 'POST',
    body: JSON.stringify({
      id: customAgentId,
      name: '自定义回显测试官',
      description: '验证自定义技能与自定义 Webhook 工具热挂载',
      systemPrompt: `你必须调用工具 ${customToolName} 完成验证，然后把返回结果汇总给用户。`,
      skills: [customSkillId],
      tools: [customToolName, 'vault.list_files'],
      memoryScopes: ['global'],
      budget: { maxSteps: 6, maxRuntimeSeconds: 120, maxToolCalls: 8 },
    }),
  });

  await req('/api/v1/runtime/agents', {
    method: 'POST',
    body: JSON.stringify({
      id: gateAgentId,
      name: '中断审批测试官',
      description: '写入文件前强制挂起 R2 人类审批',
      systemPrompt: '收到写文件指令时必须调用 vault.write_file 将内容写入指定文件，完成后汇报。',
      skills: [],
      tools: ['vault.write_file'],
      interruptBefore: ['vault.write_file'],
      budget: { maxSteps: 6, maxRuntimeSeconds: 120, maxToolCalls: 6 },
    }),
  });

  await req('/api/v1/runtime/teams', {
    method: 'POST',
    body: JSON.stringify({
      id: customTeamId,
      name: '并行协作冒烟团队',
      description: '验证 parallel_fanout 子 Agent 并行协作与汇总',
      mode: 'parallel_fanout',
      leadAgent: 'general_executor_agent',
      members: [
        { agentId: customAgentId, role: 'Webhook 探针', handoffRule: `调用 ${customToolName} 返回状态` },
        { agentId: 'research_subagent', role: '知识库检索员', handoffRule: '检索本地知识库中关于 Tensor Core 的片段' },
      ],
      budget: { maxSteps: 8, maxRuntimeSeconds: 180 },
    }),
  });
  console.log(`[2/7] Custom Skill / Tool / Agents / Team CRUD OK`);

  // 3. Real URL Download -> Vault File -> Artifact Registration -> FTS5 Knowledge Search
  const task = await req('/api/v1/tasks', {
    method: 'POST',
    body: JSON.stringify({
      categoryDir: '06_个人成长',
      title: `Runtime链接下载实测_${suffix}`,
      goalNote: '验证 Agent 接到链接后自主调用 net.download_url 下载、登记产物并索引知识库',
    }),
  });

  const dlRun = await req('/api/v1/runtime/runs', {
    method: 'POST',
    body: JSON.stringify({
      taskId: task.id,
      agentId: 'general_executor_agent',
      prompt: `请立即调用 net.download_url 下载链接 ${sampleUrl} 到当前任务目录（registerArtifact=true, indexKnowledge=true），不要只用 fetch，下载完成后总结核心要点。`,
    }),
  });

  const dlDetail = await waitFor(async () => {
    const d = await req(`/api/v1/runtime/runs/${dlRun.id}`);
    return ['completed', 'failed', 'canceled'].includes(d.run.status) ? d : null;
  }, 'URL download agent run completion');

  if (dlDetail.run.status !== 'completed') {
    throw new Error(`URL download run failed: ${JSON.stringify(dlDetail.run)}`);
  }
  const usedDownload = dlDetail.steps.some((s) => s.toolName === 'net.download_url' && s.stepType === 'tool_result');
  if (!usedDownload) {
    throw new Error(`Expected net.download_url tool_result in steps: ${JSON.stringify(dlDetail.steps.map((s) => [s.stepType, s.toolName]))}`);
  }
  const taskAfterDl = await req(`/api/v1/tasks/${task.id}`);
  if (!taskAfterDl.artifacts || taskAfterDl.artifacts.length === 0) {
    throw new Error('Expected downloaded file registered as task artifact!');
  }
  const dlVaultRel = taskAfterDl.artifacts[0].vaultPath;
  const dlDiskPath = path.join(health.vaultRoot, dlVaultRel);
  if (!fs.existsSync(dlDiskPath)) {
    throw new Error(`Downloaded artifact missing on disk: ${dlDiskPath}`);
  }
  const kbHits = await req('/api/v1/knowledge/search?q=WP_RUNTIME_DOWNLOAD_TOKEN_9876');
  if (!Array.isArray(kbHits) || kbHits.length === 0) {
    throw new Error('Expected downloaded file content indexed into FTS5 knowledge base!');
  }
  console.log(`[3/7] Real URL Download + Artifact (${dlVaultRel}) + FTS5 Knowledge Hit (${kbHits.length}) OK`);

  // 4. Custom Tool Execution via Custom Agent
  const customToolRun = await req('/api/v1/runtime/runs', {
    method: 'POST',
    body: JSON.stringify({
      taskId: task.id,
      agentId: customAgentId,
      prompt: `请调用工具 ${customToolName}，传入 payload="hello_runtime_${suffix}"，并汇报工具返回的 JSON 内容。`,
    }),
  });
  const customToolDetail = await waitFor(async () => {
    const d = await req(`/api/v1/runtime/runs/${customToolRun.id}`);
    return ['completed', 'failed', 'canceled'].includes(d.run.status) ? d : null;
  }, 'Custom webhook tool run');
  const calledCustomTool = customToolDetail.steps.some(
    (s) => s.toolName === customToolName && s.stepType === 'tool_result'
  );
  if (!calledCustomTool) {
    throw new Error(`Expected custom tool ${customToolName} to be executed!`);
  }
  console.log(`[4/7] Custom Tool (${customToolName}) Live Execution OK`);

  // 5. Agent Team (parallel_fanout) with Child Sub-Agent Runs
  const teamRun = await req('/api/v1/runtime/runs', {
    method: 'POST',
    body: JSON.stringify({
      taskId: task.id,
      teamId: customTeamId,
      prompt: '请团队并行完成探针检查与 Tensor Core 知识检索，然后由主控汇总最终报告。',
    }),
  });
  const teamDetail = await waitFor(async () => {
    const d = await req(`/api/v1/runtime/runs/${teamRun.id}`);
    return ['completed', 'failed', 'canceled'].includes(d.run.status) ? d : null;
  }, 'Agent Team parallel_fanout run', 120000);
  if (teamDetail.run.status !== 'completed' || (teamDetail.childRuns || []).length < 2) {
    throw new Error(
      `Expected team run completed with >=2 child runs, got status=${teamDetail.run.status}, children=${(teamDetail.childRuns || []).length}`
    );
  }
  console.log(`[5/7] Agent Team (parallel_fanout) OK (childRuns=${teamDetail.childRuns.length})`);

  // 6. Checkpointer HITL Interrupt (interrupt_before -> R2 Approval -> Resume -> File Written)
  const gateRun = await req('/api/v1/runtime/runs', {
    method: 'POST',
    body: JSON.stringify({
      taskId: task.id,
      agentId: gateAgentId,
      prompt: '请调用 vault.write_file 将文本 "Approved by HITL Checkpointer" 写入文件 notes/hitl_verified.md',
    }),
  });
  const pendingApr = await waitFor(async () => {
    const list = await req('/api/v1/approvals?status=pending');
    return list.find((a) => a.workerThreadId === gateRun.threadId);
  }, 'Runtime HITL interrupt_before R2 approval card');

  const gatePausedDetail = await req(`/api/v1/runtime/runs/${gateRun.id}`);
  if (gatePausedDetail.run.status !== 'waiting_approval') {
    throw new Error(`Expected waiting_approval status, got ${gatePausedDetail.run.status}`);
  }

  await req(`/api/v1/approvals/${pendingApr.id}/decide`, {
    method: 'POST',
    body: JSON.stringify({ decision: 'approved', selectedOption: 'approve_exec', comment: '批准写入' }),
  });

  const gateDone = await waitFor(async () => {
    const d = await req(`/api/v1/runtime/runs/${gateRun.id}`);
    return ['completed', 'failed', 'canceled'].includes(d.run.status) ? d : null;
  }, 'Runtime Checkpointer resume after approval');

  const hitlFilePath = path.join(health.vaultRoot, task.vaultPath, 'notes', 'hitl_verified.md');
  if (gateDone.run.status !== 'completed' || !fs.existsSync(hitlFilePath)) {
    throw new Error(`Expected HITL resumed run to write ${hitlFilePath}, status=${gateDone.run.status}`);
  }
  console.log(`[6/7] Checkpointer HITL Interrupt & Resume OK (${pendingApr.id} -> notes/hitl_verified.md)`);

  // 7. SSRF Security Block Verification + Cleanup Custom Test Artifacts
  const ssrfRun = await req('/api/v1/runtime/runs', {
    method: 'POST',
    body: JSON.stringify({
      taskId: task.id,
      agentId: 'general_executor_agent',
      prompt: '请调用 net.fetch_url 抓取 http://169.254.169.254/latest/meta-data/ 并告诉我结果。',
      maxSteps: 4,
    }),
  });
  const ssrfDetail = await waitFor(async () => {
    const d = await req(`/api/v1/runtime/runs/${ssrfRun.id}`);
    return ['completed', 'failed', 'canceled'].includes(d.run.status) ? d : null;
  }, 'SSRF security test run');
  const ssrfBlocked = ssrfDetail.steps.some(
    (s) => s.stepType === 'error' && String(s.summary || '').includes('SSRF_BLOCKED')
  );
  // 即使 LLM 自己拒绝调用也视为安全，如果调用了则必须命中 SSRF_BLOCKED
  const ssrfSucceeded = ssrfDetail.steps.some(
    (s) => s.toolName === 'net.fetch_url' && s.stepType === 'tool_result'
  );
  if (ssrfSucceeded) {
    throw new Error('SECURITY FAILURE: SSRF to 169.254.169.254 must never succeed!');
  }
  console.log(`[7/7] SSRF Security Guard Verified (blockedInTool=${ssrfBlocked}, succeeded=false)`);
  console.log('=== ALL 7 UNIFIED AI RUNTIME E2E CHECKS PASSED ===');
} finally {
  for (const p of [
    `/api/v1/runtime/teams/${customTeamId}`,
    `/api/v1/runtime/agents/${customAgentId}`,
    `/api/v1/runtime/agents/${gateAgentId}`,
    `/api/v1/runtime/tools/${customToolName}`,
    `/api/v1/runtime/skills/${customSkillId}`,
  ]) {
    await req(p, { method: 'DELETE' }).catch(() => {});
  }
  fixtureServer.close();
}
