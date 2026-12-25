export interface WealthLedgerRecordLike {
  id: string;
  recordType: string;
  dataJson: Record<string, unknown>;
}

export interface WealthCategorySummary {
  category: string;
  amount: number;
  pct: number;
}

export interface WealthLedgerSummary {
  totalExpense: number;
  totalIncome: number;
  netBalance: number;
  activeCount: number;
  reversalCount: number;
  categories: WealthCategorySummary[];
}

export function summarizeWealthLedger(records: WealthLedgerRecordLike[]): WealthLedgerSummary {
  let totalExpense = 0;
  let totalIncome = 0;
  let activeCount = 0;
  let reversalCount = 0;
  const byCategory = new Map<string, number>();

  for (const rec of records) {
    if (rec.recordType !== 'ledger_entry' && rec.recordType !== 'ledger_reversal') continue;
    const data = rec.dataJson ?? {};
    const amount = Number(data.amount ?? 0);
    if (!Number.isFinite(amount)) continue;
    const direction = data.direction === 'income' ? 'income' : 'expense';
    const category = typeof data.category === 'string' && data.category.trim() ? data.category.trim() : '其他';

    if (rec.recordType === 'ledger_reversal') {
      reversalCount += 1;
    } else if (!data.reversed) {
      activeCount += 1;
    }

    if (direction === 'income') {
      totalIncome += amount;
    } else {
      totalExpense += amount;
      byCategory.set(category, (byCategory.get(category) ?? 0) + amount);
    }
  }

  const roundedExpense = Number(Math.max(0, totalExpense).toFixed(2));
  const roundedIncome = Number(Math.max(0, totalIncome).toFixed(2));
  const categories = Array.from(byCategory.entries())
    .map(([category, raw]) => ({ category, amount: Number(raw.toFixed(2)) }))
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .map((item) => ({
      ...item,
      pct: roundedExpense > 0 ? Math.round((item.amount / roundedExpense) * 100) : 0,
    }));

  return {
    totalExpense: roundedExpense,
    totalIncome: roundedIncome,
    netBalance: Number((roundedIncome - roundedExpense).toFixed(2)),
    activeCount,
    reversalCount,
    categories,
  };
}

export interface KnowledgeChunkDraft {
  locator: string;
  content: string;
}

/**
 * 将长篇读书摘录/笔记按二级标题或空行切分为可定位切片。
 */
export function splitKnowledgeChunks(rawText: string): KnowledgeChunkDraft[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const headingSections = normalized.split(/(?=^##\s+)/m).map((s) => s.trim()).filter(Boolean);
  if (headingSections.length > 1) {
    return headingSections.map((section, index) => {
      const lines = section.split('\n');
      const headingMatch = lines[0]?.match(/^##\s+(.+)$/);
      if (headingMatch) {
        const body = lines.slice(1).join('\n').trim() || headingMatch[1].trim();
        return { locator: headingMatch[1].trim(), content: body };
      }
      return { locator: `片段 #${index + 1}`, content: section };
    });
  }

  const paragraphs = normalized
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
  return paragraphs.map((content, index) => ({
    locator: `段落 #${index + 1}`,
    content,
  }));
}
