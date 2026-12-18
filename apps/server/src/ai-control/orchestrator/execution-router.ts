import {
  executorRegistry,
  type ExecutorDescriptor,
} from '../../ai-runtime/adapters/executor-registry.js';
import type { ExecutorIsolationLevel } from '../../ai-runtime/adapters/execution-adapter.js';

const ISOLATION_RANK: Record<ExecutorIsolationLevel, number> = {
  none: 0,
  process: 1,
  container: 2,
  remote: 3,
};

export interface RoutingRequirement {
  preferredExecutor?: 'builtin' | 'external' | 'auto';
  preferredExecutorId?: string;
  requiredIsolation?: ExecutorIsolationLevel;
  requireResumable?: boolean;
  requireSteerable?: boolean;
  requireMcp?: boolean;
  heavyTask?: boolean;
  fallbackToBuiltin?: boolean;
}

export interface RoutingDecision {
  selected: ExecutorDescriptor;
  score: number;
  candidates: Array<{ id: string; kind: string; score: number; eligible: boolean; reason?: string }>;
}

/**
 * L2 执行器路由算法：硬约束过滤 + 5 维加权打分 + 0.03 分差内偏向 Built-in 的 Tie-breaking。
 */
export async function selectExecutorForTask(req: RoutingRequirement): Promise<RoutingDecision | null> {
  const descriptors = await executorRegistry.inspectAll();
  const minIsoRank = ISOLATION_RANK[req.requiredIsolation || 'none'];

  const evaluated: Array<{
    desc: ExecutorDescriptor;
    eligible: boolean;
    score: number;
    reason?: string;
  }> = [];

  for (const desc of descriptors) {
    const caps = desc.capabilities;
    if (!desc.healthy) {
      evaluated.push({ desc, eligible: false, score: 0, reason: 'unhealthy' });
      continue;
    }
    if (!caps.automationEligible || !caps.supportsCancel || !caps.supportsEventCursor) {
      evaluated.push({ desc, eligible: false, score: 0, reason: 'not_automation_eligible' });
      continue;
    }
    if (ISOLATION_RANK[caps.isolation] < minIsoRank) {
      evaluated.push({ desc, eligible: false, score: 0, reason: 'isolation_too_low' });
      continue;
    }
    if (req.requireResumable && !caps.resumable) {
      evaluated.push({ desc, eligible: false, score: 0, reason: 'not_resumable' });
      continue;
    }
    if (req.requireSteerable && !caps.steerable) {
      evaluated.push({ desc, eligible: false, score: 0, reason: 'not_steerable' });
      continue;
    }
    if (req.requireMcp && !caps.supportsMcp) {
      evaluated.push({ desc, eligible: false, score: 0, reason: 'no_mcp' });
      continue;
    }
    if (desc.activeRuns >= caps.maxConcurrency) {
      evaluated.push({ desc, eligible: false, score: 0, reason: 'concurrency_full' });
      continue;
    }
    if (req.preferredExecutorId && desc.id !== req.preferredExecutorId) {
      evaluated.push({ desc, eligible: false, score: 0, reason: 'preferred_executor_id_mismatch' });
      continue;
    }
    if (req.preferredExecutor === 'builtin' && desc.kind !== 'builtin') {
      evaluated.push({ desc, eligible: false, score: 0, reason: 'preferred_builtin_only' });
      continue;
    }
    if (
      req.preferredExecutor === 'external' &&
      desc.kind !== 'external' &&
      !req.fallbackToBuiltin
    ) {
      evaluated.push({ desc, eligible: false, score: 0, reason: 'preferred_external_only' });
      continue;
    }

    // 5 维加权打分: w_p=0.30, w_c=0.25, w_l=0.20, w_r=0.15, w_k=0.10
    let sPref = 0.5;
    if (req.preferredExecutor === desc.kind) {
      sPref = 1.0;
    } else if (!req.preferredExecutor || req.preferredExecutor === 'auto') {
      sPref = req.heavyTask
        ? desc.kind === 'external'
          ? 0.9
          : 0.4
        : desc.kind === 'builtin'
          ? 0.9
          : 0.5;
    }

    const capFlags = [
      caps.streaming,
      caps.resumable,
      caps.steerable,
      caps.supportsArtifacts,
      caps.supportsHumanApprovalPause,
    ];
    const sCap = capFlags.filter(Boolean).length / capFlags.length;
    const sLoad = Math.max(0, 1 - desc.activeRuns / Math.max(1, caps.maxConcurrency));
    const sRel = desc.reliabilityScore;
    const rawOverhead = Math.min(1, caps.estimatedStartupLatencyMs / 1000 + caps.unitOverheadCost * 5);
    const sCost = Math.max(0, 1 - rawOverhead);

    const score = Number(
      (0.3 * sPref + 0.25 * sCap + 0.2 * sLoad + 0.15 * sRel + 0.1 * sCost).toFixed(4)
    );
    evaluated.push({ desc, eligible: true, score });
  }

  const eligible = evaluated.filter((item) => item.eligible);
  if (eligible.length === 0) return null;

  eligible.sort((a, b) => {
    const diff = b.score - a.score;
    if (Math.abs(diff) <= 0.03) {
      if (a.desc.kind !== b.desc.kind) {
        return a.desc.kind === 'builtin' ? -1 : 1;
      }
      return a.desc.activeRuns - b.desc.activeRuns;
    }
    return diff;
  });

  const best = eligible[0];
  return {
    selected: best.desc,
    score: best.score,
    candidates: evaluated.map((e) => ({
      id: e.desc.id,
      kind: e.desc.kind,
      score: e.score,
      eligible: e.eligible,
      reason: e.reason,
    })),
  };
}
