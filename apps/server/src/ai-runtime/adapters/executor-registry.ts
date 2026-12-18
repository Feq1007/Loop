import type { ExecutionAdapter, ExecutorCapabilities } from './execution-adapter.js';
import { PythonBuiltinAdapter } from './python-builtin.adapter.js';
import { MockExternalAdapter } from './mock-external.adapter.js';
import { LocalProcessHarnessAdapter } from './local-process.adapter.js';
import { DeepSeekCodingHarnessAdapter } from './deepseek-harness.adapter.js';

export interface ExecutorRuntimeMetrics {
  activeRuns: number;
  recentOutcomes: boolean[]; // 滑动窗口最近 50 次
  lastHealth: { healthy: boolean; latencyMs: number; checkedAt: number; detail?: string };
}

export interface ExecutorDescriptor {
  id: string;
  name: string;
  kind: 'builtin' | 'external';
  capabilities: ExecutorCapabilities;
  healthy: boolean;
  latencyMs: number;
  activeRuns: number;
  reliabilityScore: number;
}

class ExecutorRegistry {
  private adapters = new Map<string, ExecutionAdapter>();
  private metrics = new Map<string, ExecutorRuntimeMetrics>();

  readonly builtinAdapter: PythonBuiltinAdapter;
  readonly mockExternalAdapter: MockExternalAdapter;
  readonly localProcessAdapter: LocalProcessHarnessAdapter;
  readonly deepseekHarnessAdapter: DeepSeekCodingHarnessAdapter;

  constructor() {
    this.builtinAdapter = new PythonBuiltinAdapter();
    this.mockExternalAdapter = new MockExternalAdapter();
    this.localProcessAdapter = new LocalProcessHarnessAdapter();
    this.deepseekHarnessAdapter = new DeepSeekCodingHarnessAdapter();
    this.register(this.builtinAdapter);
    this.register(this.mockExternalAdapter);
    this.register(this.localProcessAdapter);
    this.register(this.deepseekHarnessAdapter);
  }

  register(adapter: ExecutionAdapter) {
    this.adapters.set(adapter.id, adapter);
    if (!this.metrics.has(adapter.id)) {
      this.metrics.set(adapter.id, {
        activeRuns: 0,
        recentOutcomes: [],
        lastHealth: { healthy: true, latencyMs: 0, checkedAt: 0 },
      });
    }
  }

  get(executorId: string): ExecutionAdapter | undefined {
    return this.adapters.get(executorId);
  }

  getAll(): ExecutionAdapter[] {
    return Array.from(this.adapters.values());
  }

  incrementActive(executorId: string) {
    const m = this.metrics.get(executorId);
    if (m) m.activeRuns += 1;
  }

  decrementActive(executorId: string) {
    const m = this.metrics.get(executorId);
    if (m) m.activeRuns = Math.max(0, m.activeRuns - 1);
  }

  recordOutcome(executorId: string, succeeded: boolean) {
    const m = this.metrics.get(executorId);
    if (!m) return;
    m.recentOutcomes.push(succeeded);
    if (m.recentOutcomes.length > 50) {
      m.recentOutcomes.shift();
    }
  }

  getReliabilityScore(executorId: string): number {
    const m = this.metrics.get(executorId);
    if (!m || m.recentOutcomes.length === 0) return 0.95;
    const ok = m.recentOutcomes.filter(Boolean).length;
    return ok / m.recentOutcomes.length;
  }

  getActiveRuns(executorId: string): number {
    return this.metrics.get(executorId)?.activeRuns || 0;
  }

  async inspectAll(forceHealthCheck = false): Promise<ExecutorDescriptor[]> {
    const now = Date.now();
    const out: ExecutorDescriptor[] = [];

    for (const adapter of this.adapters.values()) {
      const m = this.metrics.get(adapter.id)!;
      const caps = await adapter.capabilities();
      if (forceHealthCheck || now - m.lastHealth.checkedAt > 15_000) {
        const h = await adapter.healthCheck();
        m.lastHealth = { ...h, checkedAt: now };
      }
      out.push({
        id: adapter.id,
        name: adapter.name,
        kind: adapter.kind,
        capabilities: caps,
        healthy: m.lastHealth.healthy,
        latencyMs: m.lastHealth.latencyMs,
        activeRuns: m.activeRuns,
        reliabilityScore: Number(this.getReliabilityScore(adapter.id).toFixed(3)),
      });
    }

    return out;
  }
}

export const executorRegistry = new ExecutorRegistry();
