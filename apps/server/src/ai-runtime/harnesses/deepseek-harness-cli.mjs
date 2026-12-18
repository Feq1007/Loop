#!/usr/bin/env node
/**
 * 独立外部进程 DeepSeek Coding Harness CLI
 * - 运行在完全隔离的沙箱工作目录 (WORKPLATFORM_WORKSPACE_DIR) 中
 * - 不持有数据库路径或主服务密钥，仅通过 WORKPLATFORM_TOOL_GATEWAY_URL + X-Capability-Token 回访 Workbench
 * - 支持真实 DeepSeek OpenAI-Compatible Function Calling 编程 + node --test 闭环验证
 * - 通过 stdout JSONL 协议向 Orchestrator 实时上报事件与最终结果
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const workspaceDir = process.env.WORKPLATFORM_WORKSPACE_DIR || process.cwd();
const capToken = process.env.WORKPLATFORM_CAP_TOKEN || '';
const toolGatewayUrl = process.env.WORKPLATFORM_TOOL_GATEWAY_URL || '';
const apiKey = process.env.DEEPSEEK_API_KEY || '';
const baseUrl = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1').replace(/\/$/, '');
const model = process.env.DEEPSEEK_MODEL || 'deepseek-chat';

const specPath = path.join(workspaceDir, 'task_spec.json');
const spec = fs.existsSync(specPath)
  ? JSON.parse(fs.readFileSync(specPath, 'utf8'))
  : { runId: 'unknown', prompt: 'Hello DeepSeek Harness', mockMode: true };

function emit(type, summary, payload = {}) {
  process.stdout.write(`${JSON.stringify({ type, summary, payload })}\n`);
}

function safeWorkspacePath(relPath) {
  const clean = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const full = path.resolve(workspaceDir, clean);
  if (!full.startsWith(path.resolve(workspaceDir))) {
    throw new Error(`PATH_OUTSIDE_SANDBOX: ${relPath}`);
  }
  return full;
}

async function callWorkbenchGateway(toolName, args = {}) {
  if (!toolGatewayUrl || !capToken) {
    return { ok: false, error: 'TOOL_GATEWAY_NOT_CONFIGURED' };
  }
  const res = await fetch(toolGatewayUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Capability-Token': capToken,
    },
    body: JSON.stringify({ toolName, args }),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, ...json };
}

function runLocalNodeTest(testFile) {
  const full = safeWorkspacePath(testFile);
  try {
    const stdout = execFileSync(process.execPath, ['--test', full], {
      cwd: workspaceDir,
      encoding: 'utf8',
      timeout: 15000,
    });
    return { ok: true, output: stdout.slice(0, 2000) };
  } catch (err) {
    return {
      ok: false,
      output: String(err.stdout || '') + '\n' + String(err.stderr || err.message || ''),
    };
  }
}

const HARNESS_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'write_file',
      description: 'Write or overwrite a source or test file inside the isolated coding sandbox workspace.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Relative file path, e.g. solution.mjs' },
          content: { type: 'string', description: 'Full file content' },
        },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_node_test',
      description: 'Run node --test on a test file in the sandbox workspace and return pass/fail output.',
      parameters: {
        type: 'object',
        properties: {
          testFile: { type: 'string', description: 'Relative test file path, e.g. solution.test.mjs' },
        },
        required: ['testFile'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'workbench_tool_call',
      description: 'Invoke an authorized Workbench tool via the CapabilityToken-protected Tool Gateway.',
      parameters: {
        type: 'object',
        properties: {
          toolName: { type: 'string' },
          args: { type: 'object' },
        },
        required: ['toolName'],
      },
    },
  },
];

async function runDeterministicSandbox() {
  emit('run.progress', 'DeepSeek Coding Harness running in deterministic sandbox mode', {
    hasDbEnv: Boolean(process.env.WORKBENCH_DB_PATH),
    hasCapToken: Boolean(capToken),
    model,
  });

  const codePath = safeWorkspacePath('solution.mjs');
  const testPath = safeWorkspacePath('solution.test.mjs');

  fs.writeFileSync(
    codePath,
    `export function summarizeBudget(items) {\n  return items.reduce((acc, item) => acc + Number(item.amount || 0), 0);\n}\n`,
    'utf8'
  );
  fs.writeFileSync(
    testPath,
    `import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { summarizeBudget } from './solution.mjs';\n\ntest('summarizeBudget sums amounts accurately', () => {\n  assert.equal(summarizeBudget([{ amount: 12.5 }, { amount: 7.5 }]), 20);\n});\n`,
    'utf8'
  );
  emit('artifact.created', 'Generated solution.mjs and solution.test.mjs', {
    files: ['solution.mjs', 'solution.test.mjs'],
  });

  const testRes = runLocalNodeTest('solution.test.mjs');
  emit('tool.completed', `node --test ${testRes.ok ? 'PASSED' : 'FAILED'}`, {
    tool: 'run_node_test',
    ok: testRes.ok,
  });

  // 演示通过 Tool Gateway 调用只读工具与高风险写入工具（高风险自动转 Proposal）
  const proposedChanges = [];
  if (spec.metadata?.requestProposalViaGateway) {
    const gwRes = await callWorkbenchGateway('workbench.tasks.create_idea', {
      categoryDir: '05_开发计划',
      title: `DeepSeek Harness 代码交付审查 (${String(spec.runId).slice(-6)})`,
      goalNote: '由外部 DeepSeek Coding Harness 通过 Tool Gateway 提交的 R2 提案',
    });
    emit('tool.completed', `Tool Gateway intercepted write tool -> ${gwRes.mode || gwRes.error}`, {
      tool: 'workbench.tasks.create_idea',
      gatewayStatus: gwRes.status,
      proposalId: gwRes.proposalId || null,
    });
    if (gwRes.proposalId) {
      proposedChanges.push({ proposalId: gwRes.proposalId, operation: 'task.create' });
    }
  }

  emit('harness.summary', `DeepSeek Harness completed sandbox coding & tests (passed=${testRes.ok})`, {
    passed: testRes.ok,
    artifacts: ['solution.mjs', 'solution.test.mjs'],
    proposedChanges,
    usage: { promptTokens: 320, completionTokens: 180, estimatedCost: 0.00068 },
  });

  if (!testRes.ok) process.exit(1);
}

async function runRealDeepSeekLoop() {
  emit('run.progress', `DeepSeek Coding Harness connected to ${baseUrl} (model=${model})`, {
    hasDbEnv: Boolean(process.env.WORKBENCH_DB_PATH),
    hasCapToken: Boolean(capToken),
    model,
  });

  const messages = [
    {
      role: 'system',
      content:
        'You are DeepSeek Coding Harness running in an isolated Node.js sandbox workspace. ' +
        'Write clean ESM (.mjs) code and a corresponding node:test unit test file using write_file, ' +
        'then run run_node_test to verify all tests pass. Keep files concise and self-contained.',
    },
    { role: 'user', content: spec.prompt },
  ];

  let totalPromptTokens = 0;
  let totalCompletionTokens = 0;
  const writtenFiles = new Set();
  const proposedChanges = [];
  let finalText = '';

  const maxTurns = Math.min(Math.max(Number(spec.maxSteps || 4), 2), 6);

  for (let turn = 1; turn <= maxTurns; turn++) {
    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        tools: HARNESS_TOOLS,
        tool_choice: 'auto',
        temperature: 0.2,
      }),
    });

    if (!resp.ok) {
      const errTxt = await resp.text();
      throw new Error(`DeepSeek API HTTP ${resp.status}: ${errTxt.slice(0, 300)}`);
    }

    const data = await resp.json();
    totalPromptTokens += Number(data.usage?.prompt_tokens || 0);
    totalCompletionTokens += Number(data.usage?.completion_tokens || 0);

    const choice = data.choices?.[0]?.message;
    if (!choice) break;

    messages.push(choice);
    const toolCalls = choice.tool_calls || [];

    if (toolCalls.length === 0) {
      finalText = String(choice.content || '').trim();
      break;
    }

    for (const tc of toolCalls) {
      const fnName = tc.function?.name;
      let fnArgs = {};
      try {
        fnArgs = JSON.parse(tc.function?.arguments || '{}');
      } catch {
        fnArgs = {};
      }
      emit('tool.requested', `DeepSeek invoked ${fnName}`, { tool: fnName, turn });

      let toolOut;
      try {
        if (fnName === 'write_file') {
          const full = safeWorkspacePath(fnArgs.path);
          fs.mkdirSync(path.dirname(full), { recursive: true });
          fs.writeFileSync(full, String(fnArgs.content || ''), 'utf8');
          writtenFiles.add(String(fnArgs.path));
          emit('artifact.created', `Wrote ${fnArgs.path}`, { file: fnArgs.path });
          toolOut = { ok: true, path: fnArgs.path };
        } else if (fnName === 'run_node_test') {
          toolOut = runLocalNodeTest(fnArgs.testFile);
          emit('tool.completed', `node --test ${fnArgs.testFile}: ${toolOut.ok ? 'PASS' : 'FAIL'}`, {
            tool: fnName,
            ok: toolOut.ok,
          });
        } else if (fnName === 'workbench_tool_call') {
          toolOut = await callWorkbenchGateway(fnArgs.toolName, fnArgs.args || {});
          if (toolOut.proposalId) {
            proposedChanges.push({ proposalId: toolOut.proposalId, tool: fnArgs.toolName });
          }
          emit('tool.completed', `Tool Gateway ${fnArgs.toolName} -> ${toolOut.mode || toolOut.status}`, {
            tool: fnArgs.toolName,
            proposalId: toolOut.proposalId || null,
          });
        } else {
          toolOut = { ok: false, error: `Unknown tool: ${fnName}` };
        }
      } catch (err) {
        toolOut = { ok: false, error: err.message };
      }

      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: JSON.stringify(toolOut),
      });
    }
  }

  const estimatedCost = Number(
    ((totalPromptTokens * 0.000001 + totalCompletionTokens * 0.000002)).toFixed(6)
  );
  emit(
    'harness.summary',
    finalText || `DeepSeek Coding Harness finished (${writtenFiles.size} files generated)`,
    {
      artifacts: Array.from(writtenFiles),
      proposedChanges,
      usage: {
        promptTokens: totalPromptTokens,
        completionTokens: totalCompletionTokens,
        estimatedCost,
      },
    }
  );
}

async function main() {
  const useMock = Boolean(spec.metadata?.mockMode) || !apiKey || process.env.LLM_MODE === 'mock';
  if (useMock) {
    await runDeterministicSandbox();
  } else {
    await runRealDeepSeekLoop();
  }
}

main().catch((err) => {
  emit('run.failed', `DeepSeek Harness error: ${err.message}`, { error: err.message });
  process.stderr.write(`${err.stack || err.message}\n`);
  process.exit(1);
});
