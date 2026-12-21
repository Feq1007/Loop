// Optional browser regression. Run after npm run verify, with playwright-core and Chromium.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const loopback = '127.0.0.1';
async function freePort() {
  const server = createServer();
  await new Promise((ok, reject) => server.on('error', reject).listen(0, loopback, ok));
  const { port } = server.address();
  await new Promise(ok => server.close(ok));
  return String(port);
}

const port = await freePort();
const workerPort = await freePort();
const base = 'http://' + loopback + ':' + port;
const worker = 'http://' + loopback + ':' + workerPort;
const dir = mkdtempSync(join(tmpdir(), 'hub-regression-'));
const env = {
  PATH: process.env.PATH, HOME: dir, NODE_ENV: 'test', PYTHON_DOTENV_DISABLED: '1',
  WORKBENCH_DB_PATH: join(dir, 'core.db'), CHECKPOINT_DB_PATH: join(dir, 'worker.db'),
  VAULT_ROOT: join(dir, 'vault'), SERVER_HOST: loopback, SERVER_PORT: port,
  WORKER_URL: worker, TS_CORE_URL: base, WORKPLATFORM_INTERNAL_SECRET: randomUUID(),
  WORKPLATFORM_CAP_TOKEN_SECRET: randomUUID(), WORKPLATFORM_AUTH_TOKEN: '',
  LLM_MODE: 'mock', DEEPSEEK_API_KEY: '', OPENAI_API_KEY: '', WORKPLATFORM_CAP_TOKEN: '',
  APP_TIMEZONE: 'Asia/Shanghai',
};
const children = [];
function start(program, args, cwd) {
  const child = spawn(program, args, { cwd, env, stdio: ['ignore', 'ignore', 'inherit'] });
  child.on('error', err => console.error(err.message));
  children.push(child);
}
async function until(probe, name) {
  for (let i = 0; i < 150; i++) {
    if (children.some(c => c.exitCode !== null)) throw Error('test service exited during ' + name);
    const value = await probe();
    if (value) return value;
    await delay(200);
  }
  throw Error('timeout waiting for ' + name);
}
let browser;
try {
  const python = process.env.WORKPLATFORM_PYTHON || resolve('apps/ai-worker/.venv/bin/python');
  start(python, ['-m', 'uvicorn', 'app.main:app', '--host', loopback, '--port', workerPort], 'apps/ai-worker');
  await until(() => fetch(worker + '/health').then(r => r.ok).catch(() => false), 'worker');
  start(process.execPath, ['apps/server/dist/index.js'], '.');
  await until(() => fetch(base).then(r => r.ok).catch(() => false), 'Core');
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const page = await browser.newPage({ timezoneId: env.APP_TIMEZONE, viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  async function visit(route) {
    await page.goto(base + '/#/hub/' + route);
    await page.reload();
    await page.locator('[data-page="' + (route === 'goals' ? 'plan' : route) + '"]').waitFor();
    console.log('refreshed', route);
  }
  const api = (path, body, method = body ? 'POST' : 'GET') => page.evaluate(async args => {
    const res = await fetch('/api/v1' + args.path, {
      method: args.method, body: JSON.stringify(args.body),
      headers: args.body ? { 'Content-Type': 'application/json' } : {},
    });
    const json = await res.json();
    if (!res.ok) throw Error(args.path + ' ' + res.status + ' ' + JSON.stringify(json).slice(0, 350));
    return json.data;
  }, { path, body, method });

  await visit('explore');
  const session = await api('/sessions', { title: '浏览器闭环测试' });
  const root = '/sessions/' + session.id;
  const file = { fileName: 'brief.txt', mimeType: 'text/plain' };
  const attachment = await api(root + '/attachments', {
    ...file, base64Data: Buffer.from('本周完成个人工作台的回归验证。').toString('base64'),
  });
  const { job } = await api('/parse-jobs', { sessionId: session.id,
    source: { type: 'attachment', vaultPath: attachment.vaultPath, ...file }, instruction: '提取目标' });
  await until(async () => {
    const result = await api('/parse-jobs/' + job.id);
    if (result.status === 'failed') throw Error(result.summary.errorMessage);
    return result.status === 'completed' && result.summary.resultDocumentPath;
  }, 'text parsing');
  console.log('parsed attachment');
  const turn = await api(root + '/messages', { content: '帮我制定工作台回归验证计划', forceDeep: true });
  assert.ok(turn.runId);
  await until(async () => {
    const { run } = await api('/runtime/runs/' + turn.runId);
    if (run.status === 'failed') throw Error(run.errorMessage || 'run failed');
    return !['queued', 'running'].includes(run.status);
  }, 'runtime completion');
  await until(async () => (await api(root)).messages.some(m => m.role === 'assistant' && m.content), 'worker response');
  await api(root + '/explore/synthesize', { mode: 'intent' });
  await visit('explore');
  const button = name => page.getByRole('button', { name, exact: true });
  await button('确认最终意图').first().click();
  await page.locator('article.option').first().click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('目标名称').fill('工作台验证计划');
  await editor.getByLabel('阶段与行动').first().fill('核对工作台交付范围');
  await editor.getByLabel('交付与验收标准').first().fill('列出验证范围并提交记录');
  await button('步骤 1 证明方式').click();
  await page.getByRole('option', { name: '文字说明' }).click();
  await button('预览并转为目标').click();
  await button('确认创建目标及规划').waitFor();
  // Parsing may enqueue another run immediately after the first response.
  let idleSince = Date.now();
  await until(async () => {
    const runs = await api('/runtime/runs?sessionId=' + session.id);
    if (runs.some(run => ['queued', 'running'].includes(run.status))) idleSince = Date.now();
    return Date.now() - idleSince >= 1200;
  }, 'session idle');
  const [adoption] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/explore/adopt')),
    button('确认创建目标及规划').click(),
  ]);
  assert.equal(adoption.status(), 200);
  const { goalId, task } = (await adoption.json()).data;
  await page.waitForURL('**/#/hub/goals');
  await page.getByText('工作台验证计划', { exact: true }).first().waitFor();
  assert.equal((await api('/goals')).length, 1);
  assert.ok(goalId);
  await visit('goals');
  const goal = await api('/goals/' + goalId);
  await page.getByText(goal.goal.title, { exact: true }).first().waitFor();
  assert.equal(task.title, '核对工作台交付范围');
  assert.equal(task.closureType, 'note');
  assert.ok(goal.stages.length > 1);
  assert.equal(goal.tasks.length, goal.stages.length);
  for (const stage of goal.stages) {
    const action = goal.tasks.find(t => t.stageId === stage.id);
    assert.ok(action?.goalNote && stage.milestones.length);
    if (action.id !== task.id) {
      await api('/tasks/' + action.id + '/closure-proof', { closureType: 'check' });
    }
  }
  await page.getByText('列出验证范围并提交记录', { exact: true }).first().waitFor();
  console.log('verified detailed plan', goal.stages.length);
  const taskPath = '/tasks/' + task.id;
  await api(taskPath, { estimatedMinutes: 30, closureType: 'note' }, 'PATCH');
  await visit('schedule');
  await button('下一周').click();
  await button('无冲突排期').click();
  const [committed] = await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/schedule/commit')),
    button('提交排期').click(),
  ]);
  assert.equal(committed.status(), 200);
  const plan = (await committed.json()).data;
  const slot = plan.allocations.find(a => a.taskId === task.id);
  assert.ok(slot);
  const movedStart = new Date().toISOString();
  await api('/schedule/allocations/' + slot.id, {
    startAt: movedStart, endAt: new Date(Date.now() + 1800000).toISOString(),
  }, 'PATCH');
  await page.goto(base + '/#/hub/today');
  await page.reload();
  await page.locator('.timer-btn').first().click();
  await page.locator('.focus-timer-bar').waitFor();
  await delay(1200);
  const [saved] = await Promise.all([
    page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/time-entries')),
    button('暂停并记录时长').click(),
  ]);
  assert.equal(saved.status(), 200);
  const entry = (await saved.json()).data;
  assert.equal(entry.taskId, task.id);
  assert.ok(entry.durSecs >= 1);
  console.log('focus recorded', entry.durSecs);
  await visit('execute');
  assert.equal((await api(taskPath)).task.plannedStartAt, movedStart);
  await api('/time-entries', { taskId: task.id, durationSecs: 1800,
    startedAt: new Date(Date.now() - 1800000).toISOString(), endedAt: new Date().toISOString() });
  await button('提交闭环').click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('textarea').first().fill('已核对计划时间');
  await dialog.locator('button[type=submit]').click();
  await dialog.waitFor({ state: 'hidden' });
  await visit('review');
  assert.equal((await api('/goals')).find(g => g.id === goalId).progressPct, 100);
  assert.equal((await api('/review/metrics')).timeVariance.totalActualMinutes, Math.round((1800 + entry.durSecs) / 60));
  await button('提交候选记忆').first().click();
  await button('待确认 · 查看记忆').first().waitFor();
  await visit('review');
  await button('待确认 · 查看记忆').first().waitFor();
  await button('生成本周期复盘').click();
  await page.getByRole('button', { name: '确认这条记忆' }).click();
  await page.getByRole('button', { name: '已确认 ✓' }).waitFor();
  await visit('memory');
  await page.getByText(/周期复盘沉淀/).first().waitFor();
  assert.equal((await api(taskPath)).task.closureStatus, 'verified');
  assert.deepEqual(errors, []);
  console.log('PASS', browser.version(), 'isolated mock LLM');
} finally {
  await browser?.close();
  for (const child of children.reverse()) {
    if (child.exitCode !== null || !child.pid) continue;
    const exited = new Promise(ok => child.once('exit', ok));
    child.kill();
    const timer = setTimeout(() => child.kill('SIGKILL'), 4000);
    await exited;
    clearTimeout(timer);
  }
  rmSync(dir, { recursive: true, force: true });
}
