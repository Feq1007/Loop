import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RotateCcw, Upload } from 'lucide-react';
import { api } from '../../api/client';
import {
  Dialog,
  SegmentedControl,
  SelectMenu,
  TimeField,
} from '../../design-system';
import { toLocalDateKey } from '../../design-system/TimeField';
import { errorMessage } from '../../lib/format';
import { useUiStore } from '../../stores/ui-store';
import type { SpokeSlotProps } from './SpokeSlotRegistry';
import { summarizeWealthLedger } from './spoke-slot-utils';

type EntryMode = 'quick' | 'structured';
type Direction = 'expense' | 'income';
type BillProvider = 'alipay' | 'wechat';

const CATEGORY_OPTIONS = [
  '餐饮',
  '交通',
  '日用',
  '数码',
  '订阅',
  '娱乐',
  '学习',
  '医疗',
  '工资',
  '理财收益',
  '其他',
].map((value) => ({ value, label: value }));

function str(data: Record<string, unknown>, key: string): string {
  const val = data[key];
  return typeof val === 'string' ? val : '';
}

export function WealthLedgerSlot({ selectedItem, onRefresh }: SpokeSlotProps) {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [entryMode, setEntryMode] = useState<EntryMode>('quick');
  const [rawText, setRawText] = useState('');
  const [direction, setDirection] = useState<Direction>('expense');
  const [date, setDate] = useState(() => toLocalDateKey(new Date()));
  const [category, setCategory] = useState('餐饮');
  const [amount, setAmount] = useState('');
  const [merchant, setMerchant] = useState('');
  const [note, setNote] = useState('');

  const [importOpen, setImportOpen] = useState(false);
  const [provider, setProvider] = useState<BillProvider>('alipay');
  const [csvFileName, setCsvFileName] = useState('bills.csv');
  const [csvText, setCsvText] = useState('');

  const [reverseTargetId, setReverseTargetId] = useState<string | null>(null);
  const [reverseReason, setReverseReason] = useState('人工核对冲正');

  const recordsQuery = useQuery({
    queryKey: ['plugin-records', 'wealth-ledger'],
    queryFn: () => api.listPluginRecords('wealth-ledger', undefined, 200),
    staleTime: 10_000,
  });

  const records = recordsQuery.data ?? [];
  const summary = useMemo(() => summarizeWealthLedger(records), [records]);

  const invalidate = () => {
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: ['plugin-records', 'wealth-ledger'] }),
      queryClient.invalidateQueries({ queryKey: ['spoke-workspace', 'wealth-ledger'] }),
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
    ]);
    onRefresh();
  };

  const createMutation = useMutation({
    mutationFn: () => {
      if (entryMode === 'quick') {
        if (!rawText.trim()) throw new Error('请输入一笔流水描述，例如：午饭 32 元');
        return api.createWealthLedgerRecord({ rawText: rawText.trim() });
      }
      const numericAmount = Number(amount);
      if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
        throw new Error('请输入大于 0 的有效金额');
      }
      return api.createWealthLedgerRecord({
        date,
        direction,
        category,
        amount: numericAmount,
        merchant: merchant.trim() || undefined,
        note: note.trim() || undefined,
      });
    },
    onSuccess: () => {
      setRawText('');
      setAmount('');
      setMerchant('');
      setNote('');
      invalidate();
      pushToast({ title: '已记录流水并入库', tone: 'ok' });
    },
    onError: (err) => pushToast({ title: '记账失败', body: errorMessage(err), tone: 'err' }),
  });

  const reverseMutation = useMutation({
    mutationFn: () => {
      if (!reverseTargetId) throw new Error('未选择要冲正的记录');
      return api.reverseWealthLedgerRecord(reverseTargetId, reverseReason.trim() || '人工核对冲正');
    },
    onSuccess: () => {
      setReverseTargetId(null);
      setReverseReason('人工核对冲正');
      invalidate();
      pushToast({ title: '已生成反向冲正分录', tone: 'ok' });
    },
    onError: (err) => pushToast({ title: '冲正失败', body: errorMessage(err), tone: 'err' }),
  });

  const importMutation = useMutation({
    mutationFn: () => {
      if (!csvText.trim()) throw new Error('请上传 CSV 文件或粘贴账单内容');
      return api.importWealthBills({
        provider,
        fileName: csvFileName.trim() || `${provider}.csv`,
        rawText: csvText,
        taskId: selectedItem?.task.id,
      });
    },
    onSuccess: (res) => {
      setImportOpen(false);
      setCsvText('');
      invalidate();
      pushToast({
        title: `已导入${res.providerLabel}账单 ${res.parsedCount} 笔`,
        body: `支出 ¥${res.totalExpense.toFixed(2)} · 收入 ¥${res.totalIncome.toFixed(2)}`,
        tone: 'ok',
      });
    },
    onError: (err) => pushToast({ title: '导入账单失败', body: errorMessage(err), tone: 'err' }),
  });

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setCsvFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setCsvText(reader.result);
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleCreateSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    createMutation.mutate();
  };

  return (
    <div className="spoke-slot">
      <header className="spoke-slot__head">
        <div>
          <span className="loop-eyebrow">Wealth Ledger · 本地隐私账本</span>
          <h2>收支汇总、CSV 导入与冲正审计</h2>
          <p>
            {selectedItem
              ? `导入账单将自动绑定到当前项目：${selectedItem.task.displayCode} · ${selectedItem.task.title}`
              : '未选中项目时导入将直接归入 08_财富记录/_bills 台账。'}
          </p>
        </div>
        <button
          type="button"
          className="loop-btn loop-btn--primary sm"
          onClick={() => setImportOpen(true)}
        >
          <Upload size={13} aria-hidden="true" />
          导入支付宝/微信账单
        </button>
      </header>

      <div className="spoke-slot__stats" aria-label="账单汇总">
        <div className="spoke-slot__stat">
          <small>总支出</small>
          <strong>¥{summary.totalExpense.toFixed(2)}</strong>
        </div>
        <div className="spoke-slot__stat">
          <small>总收入</small>
          <strong>¥{summary.totalIncome.toFixed(2)}</strong>
        </div>
        <div className="spoke-slot__stat">
          <small>净结余</small>
          <strong>¥{summary.netBalance.toFixed(2)}</strong>
        </div>
        <div className="spoke-slot__stat">
          <small>有效流水 / 冲正</small>
          <strong>
            {summary.activeCount} / {summary.reversalCount}
          </strong>
        </div>
      </div>

      <div className="spoke-slot__columns">
        <div className="spoke-slot__box">
          <div className="spoke-slot__item-head">
            <h3>快速记账</h3>
            <SegmentedControl<EntryMode>
              ariaLabel="记账方式"
              value={entryMode}
              onChange={setEntryMode}
              options={[
                ['quick', '自然语言'],
                ['structured', '结构化'],
              ]}
            />
          </div>
          <form className="spoke-slot__form" onSubmit={handleCreateSubmit}>
            {entryMode === 'quick' ? (
              <div className="spoke-slot__row">
                <input
                  className="loop-input"
                  value={rawText}
                  onChange={(event) => setRawText(event.target.value)}
                  placeholder="例如：星巴克拿铁 38 元"
                />
                <button
                  type="submit"
                  className="loop-btn loop-btn--primary sm"
                  disabled={createMutation.isPending}
                >
                  <Plus size={13} aria-hidden="true" />
                  记一笔
                </button>
              </div>
            ) : (
              <>
                <div className="spoke-slot__row">
                  <SegmentedControl<Direction>
                    ariaLabel="收支方向"
                    value={direction}
                    onChange={setDirection}
                    options={[
                      ['expense', '支出'],
                      ['income', '收入'],
                    ]}
                  />
                  <TimeField
                    variant="date"
                    label="日期"
                    value={date}
                    onChange={setDate}
                    allowClear={false}
                    compact
                  />
                </div>
                <div className="spoke-slot__row">
                  <SelectMenu
                    ariaLabel="分类"
                    value={category}
                    onChange={setCategory}
                    options={CATEGORY_OPTIONS}
                  />
                  <input
                    className="loop-input"
                    type="number"
                    step="0.01"
                    min="0"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    placeholder="金额（元）"
                  />
                </div>
                <div className="spoke-slot__row">
                  <input
                    className="loop-input"
                    value={merchant}
                    onChange={(event) => setMerchant(event.target.value)}
                    placeholder="商户（可选）"
                  />
                  <input
                    className="loop-input"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="备注（可选）"
                  />
                </div>
                <div>
                  <button
                    type="submit"
                    className="loop-btn loop-btn--primary sm"
                    disabled={createMutation.isPending}
                  >
                    <Plus size={13} aria-hidden="true" />
                    保存流水
                  </button>
                </div>
              </>
            )}
          </form>

          {summary.categories.length > 0 ? (
            <div className="spoke-slot__cat-list" aria-label="支出分类占比">
              {summary.categories.slice(0, 6).map((cat) => (
                <div key={cat.category} className="spoke-slot__cat-row">
                  <span>{cat.category}</span>
                  <span className="spoke-slot__cat-bar" aria-hidden="true">
                    <i style={{ width: `${Math.max(4, cat.pct)}%` }} />
                  </span>
                  <span className="spoke-slot__item-meta">
                    ¥{cat.amount.toFixed(2)} ({cat.pct}%)
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div className="spoke-slot__box">
          <h3>流水与冲正审计 ({records.length})</h3>
          {records.length === 0 ? (
            <div className="loop-empty">暂无账单记录。可使用左侧速记或右上角 CSV 导入。</div>
          ) : (
            <div className="spoke-slot__list">
              {records.slice(0, 20).map((rec) => {
                const data = rec.dataJson;
                const isReversal = rec.recordType === 'ledger_reversal';
                const isReversed = Boolean(data.reversed);
                const amt = Number(data.amount ?? 0);
                const dir = data.direction === 'income' ? '+' : '-';
                return (
                  <article
                    key={rec.id}
                    className={`spoke-slot__item ${isReversed ? 'is-muted' : ''}`}
                  >
                    <div className="spoke-slot__item-head">
                      <span className="spoke-slot__item-meta">
                        {str(data, 'date')} · {str(data, 'category') || '其他'}
                        {isReversal ? ' · 冲正分录' : isReversed ? ' · 已冲正' : ''}
                      </span>
                      <strong>
                        {isReversal ? `¥${amt.toFixed(2)}` : `${dir}¥${Math.abs(amt).toFixed(2)}`}
                      </strong>
                    </div>
                    <div className="spoke-slot__item-meta">
                      {[str(data, 'merchant'), str(data, 'note')].filter(Boolean).join(' · ') || '无摘要'}
                    </div>
                    {!isReversal && !isReversed ? (
                      <div>
                        <button
                          type="button"
                          className="loop-btn loop-btn--ghost sm"
                          onClick={() => setReverseTargetId(rec.id)}
                        >
                          <RotateCcw size={12} aria-hidden="true" />
                          冲正
                        </button>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <Dialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="导入支付宝 / 微信账单 CSV"
        description="上传本地 CSV 文件或直接粘贴文本，自动归类并写入不可篡改台账。"
        size="md"
        dismissible={!importMutation.isPending}
      >
        <div className="loop-form-grid">
          <div className="spoke-slot__row">
            <SegmentedControl<BillProvider>
              ariaLabel="账单渠道"
              value={provider}
              onChange={setProvider}
              options={[
                ['alipay', '支付宝'],
                ['wechat', '微信支付'],
              ]}
            />
            <button
              type="button"
              className="loop-btn loop-btn--ghost sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={13} aria-hidden="true" />
              选择本地 CSV
            </button>
            <input
              ref={fileInputRef}
              className="spoke-slot__hidden-file"
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              onChange={handleFileChange}
            />
          </div>
          <label className="loop-field">
            <span className="loop-field__label">文件名</span>
            <input
              className="loop-input"
              value={csvFileName}
              onChange={(event) => setCsvFileName(event.target.value)}
            />
          </label>
          <label className="loop-field">
            <span className="loop-field__label">CSV 文本内容</span>
            <textarea
              className="loop-textarea"
              rows={6}
              value={csvText}
              onChange={(event) => setCsvText(event.target.value)}
              placeholder="交易时间,交易分类,交易对方,商品说明,收/支,金额"
            />
          </label>
          <div className="loop-actions">
            <button
              type="button"
              className="loop-btn loop-btn--ghost"
              onClick={() => setImportOpen(false)}
              disabled={importMutation.isPending}
            >
              取消
            </button>
            <button
              type="button"
              className="loop-btn loop-btn--primary"
              disabled={importMutation.isPending}
              onClick={() => importMutation.mutate()}
            >
              {importMutation.isPending ? '导入中…' : '解析并入账'}
            </button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(reverseTargetId)}
        onClose={() => setReverseTargetId(null)}
        title="冲正历史流水"
        description="不会物理删除原记录，而是生成一笔等价反向冲正分录并保留审计轨迹。"
        size="sm"
        dismissible={!reverseMutation.isPending}
      >
        <div className="loop-form-grid">
          <label className="loop-field">
            <span className="loop-field__label">冲正原因</span>
            <input
              className="loop-input"
              value={reverseReason}
              onChange={(event) => setReverseReason(event.target.value)}
              data-autofocus
            />
          </label>
          <div className="loop-actions">
            <button
              type="button"
              className="loop-btn loop-btn--ghost"
              onClick={() => setReverseTargetId(null)}
              disabled={reverseMutation.isPending}
            >
              取消
            </button>
            <button
              type="button"
              className="loop-btn loop-btn--primary"
              disabled={reverseMutation.isPending}
              onClick={() => reverseMutation.mutate()}
            >
              {reverseMutation.isPending ? '处理中…' : '确认冲正'}
            </button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
