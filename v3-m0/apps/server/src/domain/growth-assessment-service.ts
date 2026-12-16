import { ulid } from 'ulid';
import { and, asc, desc, eq, gte, lte } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  growthAssessments,
  growthDimensions,
  growthEvidence,
  growthIndicators,
} from '../db/schema.js';
import { nowIso } from '../config.js';
import { broadcastSse } from './events.js';
import { createProposal } from '../ai-control/proposals/proposal-service.js';

let seededGrowth = false;

export function ensureGrowthDimensionsSeeded() {
  if (seededGrowth) return;
  seededGrowth = true;

  const existing = db.select().from(growthDimensions).limit(1).all();
  if (existing.length > 0) return;

  const ts = nowIso();
  const defaults = [
    {
      id: 'dim_tech_expression',
      name: '技术表达与架构输出',
      description: '衡量结构化技术写作、演讲分享与方案评审输出能力，严禁凭主观印象打分。',
      sensitivity: 'normal',
      indicators: [
        { id: 'ind_expr_articles', name: '高质量技术文稿/演讲稿', unit: '篇', targetValue: 4, weight: 0.6, windowDays: 30 },
        { id: 'ind_expr_reviews', name: '公开复盘/架构评审输出', unit: '次', targetValue: 4, weight: 0.4, windowDays: 30 },
      ],
    },
    {
      id: 'dim_execution_rhythm',
      name: '执行节奏与履约力',
      description: '衡量计划任务按期闭环率与周期性习惯的稳定履约情况。',
      sensitivity: 'normal',
      indicators: [
        { id: 'ind_exec_closures', name: '任务证据闭环完成数', unit: '项', targetValue: 8, weight: 0.7, windowDays: 30 },
        { id: 'ind_exec_recurring', name: '周期任务按期打卡数', unit: '次', targetValue: 4, weight: 0.3, windowDays: 30 },
      ],
    },
    {
      id: 'dim_wealth_discipline',
      name: '财富复盘纪律',
      description: '敏感个人财务维度：衡量支付宝/微信账单周期同步与预算核对习惯。',
      sensitivity: 'sensitive',
      indicators: [
        { id: 'ind_wealth_sync', name: '账单解析闭环次数', unit: '次', targetValue: 4, weight: 1.0, windowDays: 30 },
      ],
    },
  ];

  db.transaction((tx) => {
    for (const d of defaults) {
      tx.insert(growthDimensions)
        .values({
          id: d.id,
          ownerId: 'default',
          name: d.name,
          description: d.description,
          sensitivity: d.sensitivity,
          status: 'active',
          createdAt: ts,
          updatedAt: ts,
        })
        .run();

      for (const ind of d.indicators) {
        tx.insert(growthIndicators)
          .values({
            id: ind.id,
            dimensionId: d.id,
            name: ind.name,
            unit: ind.unit,
            targetValue: ind.targetValue,
            weight: ind.weight,
            scoringRuleJson: { type: 'ratio', windowDays: ind.windowDays },
            createdAt: ts,
          })
          .run();
      }
    }
  });
}

export function listGrowthDimensions() {
  ensureGrowthDimensionsSeeded();
  const dims = db.select().from(growthDimensions).orderBy(asc(growthDimensions.createdAt)).all();
  return dims.map((d) => {
    const indicators = db
      .select()
      .from(growthIndicators)
      .where(eq(growthIndicators.dimensionId, d.id))
      .orderBy(asc(growthIndicators.createdAt))
      .all();
    const latestAssessment =
      db
        .select()
        .from(growthAssessments)
        .where(eq(growthAssessments.dimensionId, d.id))
        .orderBy(desc(growthAssessments.createdAt))
        .limit(1)
        .get() || null;
    const recentEvidenceCount = db
      .select()
      .from(growthEvidence)
      .where(eq(growthEvidence.dimensionId, d.id))
      .all().length;

    return {
      ...d,
      indicators,
      latestAssessment,
      recentEvidenceCount,
    };
  });
}

export function createGrowthDimension(input: {
  name: string;
  description: string;
  sensitivity?: 'normal' | 'sensitive';
  indicators: Array<{
    name: string;
    unit?: string;
    targetValue: number;
    weight: number;
    windowDays?: number;
  }>;
}) {
  ensureGrowthDimensionsSeeded();
  if (!input.name.trim()) throw new Error('DIMENSION_NAME_REQUIRED');
  if (!Array.isArray(input.indicators) || input.indicators.length === 0) {
    throw new Error('AT_LEAST_ONE_INDICATOR_REQUIRED');
  }

  const dimId = `dim_${ulid()}`;
  const ts = nowIso();

  db.transaction((tx) => {
    tx.insert(growthDimensions)
      .values({
        id: dimId,
        ownerId: 'default',
        name: input.name.trim(),
        description: input.description.trim() || input.name.trim(),
        sensitivity: input.sensitivity || 'normal',
        status: 'active',
        createdAt: ts,
        updatedAt: ts,
      })
      .run();

    for (const ind of input.indicators) {
      tx.insert(growthIndicators)
        .values({
          id: `ind_${ulid()}`,
          dimensionId: dimId,
          name: ind.name.trim(),
          unit: ind.unit || '次',
          targetValue: Math.max(0.01, Number(ind.targetValue || 1)),
          weight: Math.max(0.01, Number(ind.weight || 1)),
          scoringRuleJson: { type: 'ratio', windowDays: Math.max(1, Number(ind.windowDays || 30)) },
          createdAt: ts,
        })
        .run();
    }
  });

  const dim = db.select().from(growthDimensions).where(eq(growthDimensions.id, dimId)).get()!;
  const indicators = db
    .select()
    .from(growthIndicators)
    .where(eq(growthIndicators.dimensionId, dimId))
    .all();
  return { dimension: dim, indicators };
}

export function recordGrowthEvidence(input: {
  dimensionId: string;
  indicatorId: string;
  sourceType?: 'task_closure' | 'artifact' | 'manual' | 'workflow' | 'bill_sync';
  sourceRefId?: string;
  value?: number;
  summary: string;
  observedAt?: string;
}) {
  ensureGrowthDimensionsSeeded();
  const ind = db
    .select()
    .from(growthIndicators)
    .where(
      and(
        eq(growthIndicators.id, input.indicatorId),
        eq(growthIndicators.dimensionId, input.dimensionId)
      )
    )
    .get();
  if (!ind) throw new Error('INDICATOR_NOT_FOUND_IN_DIMENSION');

  const id = `gev_${ulid()}`;
  const ts = nowIso();
  db.insert(growthEvidence)
    .values({
      id,
      dimensionId: input.dimensionId,
      indicatorId: input.indicatorId,
      sourceType: input.sourceType || 'manual',
      sourceRefId: input.sourceRefId || null,
      value: Number(input.value ?? 1),
      summary: input.summary.trim(),
      observedAt: input.observedAt || ts,
      createdAt: ts,
    })
    .run();

  const created = db.select().from(growthEvidence).where(eq(growthEvidence.id, id)).get()!;
  broadcastSse('growth.evidence_recorded', { evidence: created });
  return created;
}

/**
 * 严格证据驱动的确定性能力评估：
 * Dimension -> Indicator -> Evidence -> Assessment -> Trend
 * - 零证据时 score 必须为 null（严禁模型凭印象伪造能力评分）
 * - 每个指标的权重、目标值、证据 ID 全部透明可追溯
 * - 可选在低分/缺失证据时通过 Proposal 防火墙提出计划调整建议
 */
export function evaluateGrowthDimension(input: {
  dimensionId: string;
  windowDays?: number;
  generateAdjustmentProposal?: boolean;
}) {
  ensureGrowthDimensionsSeeded();
  const dim = db
    .select()
    .from(growthDimensions)
    .where(eq(growthDimensions.id, input.dimensionId))
    .get();
  if (!dim) throw new Error(`DIMENSION_NOT_FOUND: ${input.dimensionId}`);

  const indicators = db
    .select()
    .from(growthIndicators)
    .where(eq(growthIndicators.dimensionId, dim.id))
    .all();
  if (indicators.length === 0) throw new Error('DIMENSION_HAS_NO_INDICATORS');

  const windowDays = Math.max(1, Number(input.windowDays || 30));
  const nowMs = Date.now();
  const windowEnd = new Date(nowMs).toISOString();
  const windowStart = new Date(nowMs - windowDays * 86_400_000).toISOString();

  let totalWeight = 0;
  let weightedScoreSum = 0;
  let coveredIndicators = 0;
  let totalEvidenceCount = 0;

  const breakdown: Array<Record<string, unknown>> = [];

  for (const ind of indicators) {
    totalWeight += ind.weight;
    const evs = db
      .select()
      .from(growthEvidence)
      .where(
        and(
          eq(growthEvidence.indicatorId, ind.id),
          gte(growthEvidence.observedAt, windowStart),
          lte(growthEvidence.observedAt, windowEnd)
        )
      )
      .orderBy(desc(growthEvidence.observedAt))
      .all();

    const actualValue = evs.reduce((acc, e) => acc + Number(e.value || 0), 0);
    const hasEvidence = evs.length > 0;
    if (hasEvidence) coveredIndicators += 1;
    totalEvidenceCount += evs.length;

    const ratio = Math.min(1, actualValue / Math.max(0.01, ind.targetValue));
    const indicatorScore = Number((ratio * 100).toFixed(1));
    weightedScoreSum += indicatorScore * ind.weight;

    breakdown.push({
      indicatorId: ind.id,
      indicatorName: ind.name,
      unit: ind.unit,
      weight: ind.weight,
      targetValue: ind.targetValue,
      actualValue: Number(actualValue.toFixed(2)),
      indicatorScore,
      evidenceCount: evs.length,
      evidenceIds: evs.map((e) => e.id),
      missingData: !hasEvidence,
    });
  }

  const coverageRatio = coveredIndicators / indicators.length;
  const dataCompleteness: 'sufficient' | 'partial' | 'insufficient' =
    totalEvidenceCount === 0
      ? 'insufficient'
      : coverageRatio >= 1
        ? 'sufficient'
        : 'partial';

  // 零证据时 score 置 null，置信度 0，绝不虚构分数
  const score =
    totalEvidenceCount === 0
      ? null
      : Number((weightedScoreSum / Math.max(0.01, totalWeight)).toFixed(1));

  const confidence =
    totalEvidenceCount === 0
      ? 0
      : Number(Math.min(1, 0.35 + coverageRatio * 0.45 + Math.min(totalEvidenceCount, 5) * 0.04).toFixed(2));

  const missingNames = breakdown
    .filter((b) => b.missingData)
    .map((b) => String(b.indicatorName));

  const narrative =
    score === null
      ? `近 ${windowDays} 天维度「${dim.name}」暂无任何可追溯证据，系统不输出主观评分（dataCompleteness=insufficient）。请先补充实践记录或完成关联任务。`
      : `近 ${windowDays} 天维度「${dim.name}」基于 ${totalEvidenceCount} 条证据计算得分为 ${score}/100（置信度 ${Math.round(confidence * 100)}%，完备度 ${dataCompleteness}）。` +
        (missingNames.length > 0 ? ` 缺失证据指标：${missingNames.join('、')}。` : ' 所有指标均有证据覆盖。');

  let suggestedProposalId: string | null = null;
  if (input.generateAdjustmentProposal && (score === null || score < 70 || missingNames.length > 0)) {
    const targetCategory = dim.id === 'dim_wealth_discipline' ? '08_财富记录' : '06_个人成长';
    const { proposal } = createProposal({
      operation: 'task.create',
      targetType: 'task',
      riskLevel: 'R2',
      rationale: `基于成长维度「${dim.name}」评估结果（得分=${score ?? '缺失'}），建议新增针对性补强练习任务。`,
      evidenceRefs: breakdown.flatMap((b) => (b.evidenceIds as string[]) || []).slice(0, 10),
      payload: {
        categoryDir: targetCategory,
        title: `成长补强：提升「${dim.name}」${missingNames[0] ? `（补齐 ${missingNames[0]}）` : ''}`,
        goalNote: narrative,
        estimatedMinutes: 45,
        customCriteria: [`提交至少 1 条可验证的「${dim.name}」实践证据并重新评估`],
      },
    });
    suggestedProposalId = proposal.id;
  }

  const assessId = `gas_${ulid()}`;
  const ts = nowIso();
  db.insert(growthAssessments)
    .values({
      id: assessId,
      dimensionId: dim.id,
      windowStart,
      windowEnd,
      score,
      confidence,
      dataCompleteness,
      breakdownJson: breakdown,
      narrative,
      suggestedProposalId,
      createdAt: ts,
    })
    .run();

  const assessment = db
    .select()
    .from(growthAssessments)
    .where(eq(growthAssessments.id, assessId))
    .get()!;

  broadcastSse('growth.assessed', { assessment });
  return { assessment, dimension: dim };
}

export function getGrowthDimensionTrend(dimensionId: string, limit = 12) {
  ensureGrowthDimensionsSeeded();
  const dim = db
    .select()
    .from(growthDimensions)
    .where(eq(growthDimensions.id, dimensionId))
    .get();
  if (!dim) return null;

  const indicators = db
    .select()
    .from(growthIndicators)
    .where(eq(growthIndicators.dimensionId, dimensionId))
    .all();

  const assessments = db
    .select()
    .from(growthAssessments)
    .where(eq(growthAssessments.dimensionId, dimensionId))
    .orderBy(desc(growthAssessments.createdAt))
    .limit(limit)
    .all()
    .reverse();

  const recentEvidence = db
    .select()
    .from(growthEvidence)
    .where(eq(growthEvidence.dimensionId, dimensionId))
    .orderBy(desc(growthEvidence.observedAt))
    .limit(20)
    .all();

  return { dimension: dim, indicators, trend: assessments, recentEvidence };
}
