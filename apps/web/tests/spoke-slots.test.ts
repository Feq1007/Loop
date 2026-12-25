import { describe, expect, it } from 'vitest';
import { resolveSpokeSlot } from '../src/pages/spoke/SpokeSlotRegistry';
import {
  splitKnowledgeChunks,
  summarizeWealthLedger,
} from '../src/pages/spoke/spoke-slot-utils';

describe('Spoke custom slot registry (all 4 built-ins)', () => {
  it('resolves all four built-in studio slots and returns null for unknown IDs', () => {
    expect(resolveSpokeSlot('video-studio')).toBeTruthy();
    expect(resolveSpokeSlot('dev-studio')).toBeTruthy();
    expect(resolveSpokeSlot('wealth-ledger')).toBeTruthy();
    expect(resolveSpokeSlot('reading')).toBeTruthy();
    expect(resolveSpokeSlot('non-existent-slot')).toBeNull();
    expect(resolveSpokeSlot(undefined)).toBeNull();
  });
});

describe('spoke slot pure helpers', () => {
  it('summarizes wealth ledger entries and nets out reversals accurately', () => {
    const summary = summarizeWealthLedger([
      {
        id: '1',
        recordType: 'ledger_entry',
        dataJson: { direction: 'expense', category: '餐饮', amount: 50, reversed: false },
      },
      {
        id: '2',
        recordType: 'ledger_entry',
        dataJson: { direction: 'expense', category: '交通', amount: 20, reversed: true },
      },
      {
        id: '3',
        recordType: 'ledger_reversal',
        dataJson: { direction: 'expense', category: '交通', amount: -20 },
      },
      {
        id: '4',
        recordType: 'ledger_entry',
        dataJson: { direction: 'income', category: '工资', amount: 1000, reversed: false },
      },
    ]);

    expect(summary.totalExpense).toBe(50);
    expect(summary.totalIncome).toBe(1000);
    expect(summary.netBalance).toBe(950);
    expect(summary.activeCount).toBe(2);
    expect(summary.reversalCount).toBe(1);
    expect(summary.categories).toEqual([{ category: '餐饮', amount: 50, pct: 100 }]);
  });

  it('splits knowledge text by markdown headings or blank lines', () => {
    const byHeading = splitKnowledgeChunks('## 第1章\n内容 A\n\n## 第2章\n内容 B');
    expect(byHeading).toEqual([
      { locator: '第1章', content: '内容 A' },
      { locator: '第2章', content: '内容 B' },
    ]);

    const byParagraph = splitKnowledgeChunks('第一段内容。\n\n第二段内容。');
    expect(byParagraph).toEqual([
      { locator: '段落 #1', content: '第一段内容。' },
      { locator: '段落 #2', content: '第二段内容。' },
    ]);

    expect(splitKnowledgeChunks('   ')).toEqual([]);
  });
});
