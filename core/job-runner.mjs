import crypto from 'node:crypto';

/**
 * Concurrency-bounded async background job runner with live logs, cancellation,
 * and SSE streaming. Built for media downloads, ffmpeg, ASR/TTS, and AI pipelines.
 */
export function createJobRunner({ maxConcurrency = 3, maxHistory = 100, maxLogsPerJob = 200 } = {}) {
  const jobs = new Map();
  const order = [];
  const queue = [];
  const controllers = new Map();
  const sseGlobalClients = new Set();
  const sseJobClients = new Map();
  let runningCount = 0;

  function serializeJob(job) {
    return {
      id: job.id,
      type: job.type,
      title: job.title,
      pluginId: job.pluginId,
      taskId: job.taskId,
      status: job.status,
      progress: job.progress,
      message: job.message,
      meta: job.meta,
      logs: job.logs,
      result: job.result,
      error: job.error,
      createdAt: job.createdAt,
      startedAt: job.startedAt,
      finishedAt: job.finishedAt
    };
  }

  function emitUpdate(job, eventName = 'job') {
    const payload = `event: ${eventName}\ndata: ${JSON.stringify(serializeJob(job))}\n\n`;
    for (const res of sseGlobalClients) {
      try {
        res.write(payload);
      } catch {
        sseGlobalClients.delete(res);
      }
    }
    const listeners = sseJobClients.get(job.id);
    if (listeners) {
      for (const res of listeners) {
        try {
          res.write(payload);
        } catch {
          listeners.delete(res);
        }
      }
    }
  }

  function pruneHistory() {
    while (order.length > maxHistory) {
      const oldestId = order[0];
      const oldest = jobs.get(oldestId);
      if (oldest && (oldest.status === 'queued' || oldest.status === 'running')) {
        break;
      }
      order.shift();
      jobs.delete(oldestId);
      controllers.delete(oldestId);
      sseJobClients.delete(oldestId);
    }
  }

  function pump() {
    while (runningCount < maxConcurrency && queue.length > 0) {
      const entry = queue.shift();
      const job = jobs.get(entry.id);
      if (!job || job.status !== 'queued') continue;
      runningCount += 1;
      runEntry(entry, job);
    }
  }

  async function runEntry(entry, job) {
    const ac = new AbortController();
    controllers.set(job.id, ac);
    job.status = 'running';
    job.startedAt = new Date().toISOString();
    emitUpdate(job);

    const ctx = {
      id: job.id,
      signal: ac.signal,
      setProgress(pct, message) {
        const clamped = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
        job.progress = clamped;
        if (message !== undefined) job.message = String(message);
        emitUpdate(job);
      },
      log(line) {
        const text = String(line ?? '').trimEnd();
        if (!text) return;
        job.logs.push(`[${new Date().toLocaleTimeString('zh-CN', { hour12: false })}] ${text}`);
        if (job.logs.length > maxLogsPerJob) {
          job.logs.splice(0, job.logs.length - maxLogsPerJob);
        }
        emitUpdate(job);
      },
      setMeta(patch) {
        job.meta = { ...job.meta, ...(patch || {}) };
        emitUpdate(job);
      }
    };

    try {
      const result = await entry.run(ctx);
      if (ac.signal.aborted || job.status === 'cancelled') {
        job.status = 'cancelled';
        job.message = job.message || '已取消';
      } else {
        job.status = 'completed';
        job.progress = 100;
        job.result = result ?? null;
        if (!job.message) job.message = '已完成';
      }
    } catch (err) {
      if (ac.signal.aborted || job.status === 'cancelled') {
        job.status = 'cancelled';
        job.message = '已取消';
      } else {
        job.status = 'failed';
        job.error = err?.message || String(err);
        job.message = `失败：${job.error}`;
      }
    } finally {
      job.finishedAt = new Date().toISOString();
      controllers.delete(job.id);
      runningCount = Math.max(0, runningCount - 1);
      emitUpdate(job);
      pruneHistory();
      pump();
    }
  }

  function enqueue({ type = 'generic', title = '后台任务', pluginId = '', taskId = '', meta = {}, run }) {
    if (typeof run !== 'function') {
      throw new Error('jobRunner.enqueue requires a run(ctx) function');
    }
    const id = `job_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
    const job = {
      id,
      type,
      title,
      pluginId,
      taskId,
      status: 'queued',
      progress: 0,
      message: '排队中...',
      meta: { ...meta },
      logs: [],
      result: null,
      error: null,
      createdAt: new Date().toISOString(),
      startedAt: '',
      finishedAt: ''
    };
    jobs.set(id, job);
    order.push(id);
    queue.push({ id, run });
    emitUpdate(job);
    pump();
    return serializeJob(job);
  }

  function cancel(jobId) {
    const job = jobs.get(jobId);
    if (!job) return null;
    if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
      return serializeJob(job);
    }
    job.status = 'cancelled';
    job.message = '正在取消...';
    const ac = controllers.get(jobId);
    if (ac) ac.abort();
    emitUpdate(job);
    return serializeJob(job);
  }

  function get(jobId) {
    const job = jobs.get(jobId);
    return job ? serializeJob(job) : null;
  }

  function list({ pluginId = '', taskId = '', status = '', limit = 50 } = {}) {
    const items = [];
    for (let i = order.length - 1; i >= 0; i--) {
      const j = jobs.get(order[i]);
      if (!j) continue;
      if (pluginId && j.pluginId !== pluginId) continue;
      if (taskId && j.taskId !== taskId) continue;
      if (status && j.status !== status) continue;
      items.push(serializeJob(j));
      if (items.length >= limit) break;
    }
    return items;
  }

  function attachStream(req, res, jobId = null) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive'
    });
    res.write(': connected\n\n');

    if (jobId) {
      const existing = jobs.get(jobId);
      if (existing) {
        res.write(`event: job\ndata: ${JSON.stringify(serializeJob(existing))}\n\n`);
      }
      if (!sseJobClients.has(jobId)) sseJobClients.set(jobId, new Set());
      sseJobClients.get(jobId).add(res);
    } else {
      sseGlobalClients.add(res);
      res.write(`event: snapshot\ndata: ${JSON.stringify(list({ limit: 30 }))}\n\n`);
    }

    const timer = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(timer);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(timer);
      if (jobId) {
        const set = sseJobClients.get(jobId);
        if (set) {
          set.delete(res);
          if (set.size === 0) sseJobClients.delete(jobId);
        }
      } else {
        sseGlobalClients.delete(res);
      }
    });
  }

  return {
    enqueue,
    cancel,
    get,
    list,
    attachStream
  };
}
