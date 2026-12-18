import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Wallet, Sparkles, Plus, RotateCcw, Repeat, Upload, CheckCircle2, FileSpreadsheet } from 'lucide-react';
import { api } from '../../api/client';
import { useUiStore } from '../../stores/ui-store';
import type { FastLaneBillTagResult } from '../../types/api';

export default function WealthLedgerHub() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);
  const focusedWealthTaskId = useUiStore((s) => s.focusedWealthTaskId);
  const navigateTask = useUiStore((s) => s.navigateTask);

  const [rawText, setRawText] = useState('');
  const [preview, setPreview] = useState<FastLaneBillTagResult | null>(null);
  const [manualAmount, setManualAmount] = useState('');
  const [manualCategory, setManualCategory] = useState('餐饮美食');
  const [manualDirection, setManualDirection] = useState<'expense' | 'income'>('expense');
  const [manualNote, setManualNote] = useState('');

  // 周期账单同步任务状态
  const [recTitle, setRecTitle] = useState('每周六同步支付宝与微信账单');
  const [recRule, setRecRule] = useState('每周六 21:00');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(focusedWealthTaskId);
  const [lastImportReport, setLastImportReport] = useState<string | null>(null);

  const { data: records = [] } = useQuery({
    queryKey: ['plugin-records', 'wealth-ledger'],
    queryFn: () => api.listPluginRecords('wealth-ledger'),
  });

  const { data: wealthTasks = [] } = useQuery({
    queryKey: ['tasks', '08_财富记录'],
    queryFn: () => api.listTasks({ categoryDir: '08_财富记录' }),
  });

  useEffect(() => {
    if (focusedWealthTaskId) {
      setSelectedTaskId(focusedWealthTaskId);
    } else if (!selectedTaskId && wealthTasks.length > 0) {
      const firstRec = wealthTasks.find((t) => t.taskType === 'recurring') || wealthTasks[0];
      setSelectedTaskId(firstRec.id);
    }
  }, [focusedWealthTaskId, selectedTaskId, wealthTasks]);

  const { data: selectedTaskDetail } = useQuery({
    queryKey: ['task', selectedTaskId],
    queryFn: () => api.getTaskDetail(selectedTaskId!),
    enabled: Boolean(selectedTaskId),
  });

  const createRecTaskMut = useMutation({
    mutationFn: () =>
      api.createTask({
        categoryDir: '08_财富记录',
        title: recTitle.trim(),
        goalNote: `按周期（${recRule.trim()}）导出并上传支付宝与微信账单 CSV 文件，自动解析入账并完成对账闭环。`,
        taskType: 'recurring',
        recurrenceRule: recRule.trim(),
        tags: ['周期任务', '支付宝账单', '微信账单'],
        customCriteria: ['上传并解析支付宝账单文件', '上传并解析微信账单文件'],
        estimatedMinutes: 20,
        energyCost: 1,
      }),
    onSuccess: (created) => {
      setSelectedTaskId(created.id);
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      pushToast({
        title: `已创建周期同步任务 ${created.displayCode}`,
        body: `${created.recurrenceRule} · 已同步至首页任务栏`,
        tone: 'pine',
      });
    },
    onError: (err) => pushToast({ title: '创建失败', body: (err as Error).message, tone: 'terra' }),
  });

  const importBillMut = useMutation({
    mutationFn: (payload: { provider: 'alipay' | 'wechat'; fileName: string; base64Data: string }) =>
      api.importWealthBillFile({
        ...payload,
        taskId: selectedTaskId || undefined,
      }),
    onSuccess: (res) => {
      setLastImportReport(
        `✅ ${res.providerLabel}账单「${res.fileName}」解析成功：入账 ${res.parsedCount} 笔（支出 ¥${res.totalExpense.toFixed(2)} / 收入 ¥${res.totalIncome.toFixed(2)}），原文件已归档至 ${res.vaultPath}`
      );
      void queryClient.invalidateQueries({ queryKey: ['plugin-records', 'wealth-ledger'] });
      if (selectedTaskId) {
        void queryClient.invalidateQueries({ queryKey: ['task', selectedTaskId] });
      }
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      pushToast({
        title: `${res.providerLabel}账单解析入账 ${res.parsedCount} 笔`,
        body: '已自动登记为当前周期任务的闭环证据',
        tone: 'pine',
      });
    },
    onError: (err) => pushToast({ title: '账单解析失败', body: (err as Error).message, tone: 'terra' }),
  });

  const closeRecMut = useMutation({
    mutationFn: () =>
      api.completeClosure(selectedTaskDetail!.task.id, {
        closureSummary: `已完成本期（${selectedTaskDetail!.task.recurrenceRule || '周期'}）支付宝与微信账单导入解析与核对。`,
        autoAcceptPendingCriteria: false,
        expectedVersion: selectedTaskDetail!.task.version,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['task', selectedTaskId] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      pushToast({ title: '周期账单任务已通过强闭环验收！', tone: 'pine' });
    },
    onError: (err) => pushToast({ title: '闭环未满足条件', body: (err as Error).message, tone: 'terra' }),
  });

  const handleBillFileSelect = (provider: 'alipay' | 'wechat', file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      importBillMut.mutate({
        provider,
        fileName: file.name,
        base64Data: String(reader.result || ''),
      });
    };
    reader.readAsDataURL(file);
  };

  const tagMut = useMutation({
    mutationFn: (text: string) => api.tagBillFastLane(text),
    onSuccess: (res) => {
      setPreview(res);
      if (res.amount !== null) setManualAmount(String(res.amount));
      setManualCategory(res.category);
      setManualDirection(res.direction);
      setManualNote(res.note);
    },
  });

  const addMut = useMutation({
    mutationFn: () =>
      api.addWealthRecord({
        rawText: rawText.trim() || undefined,
        amount: manualAmount ? Number(manualAmount) : undefined,
        category: manualCategory,
        direction: manualDirection,
        note: manualNote.trim() || rawText.trim(),
        merchant: preview?.merchant || undefined,
      }),
    onSuccess: () => {
      setRawText('');
      setPreview(null);
      setManualAmount('');
      setManualNote('');
      void queryClient.invalidateQueries({ queryKey: ['plugin-records', 'wealth-ledger'] });
      pushToast({ title: '账单分录已入库（不可篡改台账）', tone: 'pine' });
    },
    onError: (err) => pushToast({ title: '记账失败', body: (err as Error).message, tone: 'terra' }),
  });

  const reverseMut = useMutation({
    mutationFn: (recordId: string) => api.reverseWealthRecord(recordId, 'Web 工作台人工核对冲正'),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['plugin-records', 'wealth-ledger'] });
      pushToast({ title: '冲正分录已生成，原记录保留审计痕迹', tone: 'ochre' });
    },
    onError: (err) => pushToast({ title: '冲正失败', body: (err as Error).message, tone: 'terra' }),
  });

  // Compute totals & category distribution
  let totalExpense = 0;
  let totalIncome = 0;
  const byCategory = new Map<string, number>();

  for (const r of records) {
    const d = r.dataJson || {};
    const amt = Number(d.amount || 0);
    if (d.direction === 'income') {
      totalIncome += amt;
    } else {
      totalExpense += amt;
      const cat = String(d.category || '其他');
      byCategory.set(cat, (byCategory.get(cat) || 0) + amt);
    }
  }

  const categoryRows = Array.from(byCategory.entries())
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="wp-grid-4">
        <div className="wp-kpi">
          <div className="wp-kpi-label">净支出累计</div>
          <div className="wp-kpi-val" style={{ color: 'var(--terra)' }}>
            ¥{totalExpense.toFixed(2)}
          </div>
        </div>
        <div className="wp-kpi">
          <div className="wp-kpi-label">净收入累计</div>
          <div className="wp-kpi-val" style={{ color: 'var(--pine)' }}>
            ¥{totalIncome.toFixed(2)}
          </div>
        </div>
        <div className="wp-kpi">
          <div className="wp-kpi-label">结余净额</div>
          <div className="wp-kpi-val">¥{(totalIncome - totalExpense).toFixed(2)}</div>
        </div>
        <div className="wp-kpi">
          <div className="wp-kpi-label">台账分录（含冲正）</div>
          <div className="wp-kpi-val">{records.length}</div>
        </div>
      </div>

      {/* Recurring Bill Sync Tasks & Alipay/WeChat CSV Upload Closure */}
      <div className="wp-grid-2">
        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15 }}>
            <Repeat size={15} color="#10a368" /> 周期账单同步任务（同步显示在首页任务栏）
          </strong>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <input
              style={{ flex: 2, minWidth: 160 }}
              value={recTitle}
              onChange={(e) => setRecTitle(e.target.value)}
              placeholder="周期任务名称"
            />
            <input
              style={{ flex: 1, minWidth: 110 }}
              value={recRule}
              onChange={(e) => setRecRule(e.target.value)}
              placeholder="如：每周六 21:00"
            />
            <button
              className="wp-btn wp-btn-pine wp-btn-sm"
              disabled={!recTitle.trim() || createRecTaskMut.isPending}
              onClick={() => createRecTaskMut.mutate()}
            >
              <Plus size={13} /> 创建周期任务
            </button>
          </div>

          {wealthTasks.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
              暂无财富同步任务。点击上方创建（或从「灵感启迪」将账单 Idea 转为任务）。
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
              {wealthTasks.map((t) => (
                <div
                  key={t.id}
                  className="wp-row wp-row-clickable"
                  style={{
                    borderColor: selectedTaskId === t.id ? '#10a368' : undefined,
                    background: selectedTaskId === t.id ? '#e6f7f0' : undefined,
                  }}
                  onClick={() => setSelectedTaskId(t.id)}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span className="wp-badge wp-badge-muted">{t.displayCode}</span>
                      <strong style={{ fontSize: 13 }}>{t.title}</strong>
                      {t.taskType === 'recurring' ? (
                        <span className="wp-badge wp-badge-pine">
                          🔁 {t.recurrenceRule || '周期'}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <span className={`wp-badge ${t.status === 'done' ? 'wp-badge-pine' : 'wp-badge-cobalt'}`}>
                    {t.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15 }}>
              <FileSpreadsheet size={15} color="var(--cobalt)" /> 支付宝 / 微信账单文件上传解析
            </strong>
            {selectedTaskDetail ? (
              <button
                className="wp-btn wp-btn-sm"
                onClick={() => navigateTask(selectedTaskDetail.task.id)}
              >
                任务详情
              </button>
            ) : null}
          </div>

          {selectedTaskDetail ? (
            <>
              <div style={{ fontSize: 12, color: 'var(--ink-2)' }}>
                当前绑定任务：<strong>{selectedTaskDetail.task.displayCode}</strong> · {selectedTaskDetail.task.title}
                {selectedTaskDetail.task.recurrenceRule ? `（${selectedTaskDetail.task.recurrenceRule}）` : ''}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {selectedTaskDetail.criteria.map((c) => {
                  const ok = c.evidence.some((e) => e.verificationStatus === 'accepted');
                  return (
                    <div
                      key={c.id}
                      className="wp-card-warm"
                      style={{ padding: '8px 11px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
                    >
                      <span style={{ fontSize: 12.5, fontWeight: 600 }}>{c.title}</span>
                      <span className={`wp-badge ${ok ? 'wp-badge-pine' : 'wp-badge-ochre'}`}>
                        {ok ? `已解析闭环 (${c.evidence.length})` : '待上传解析'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
              可直接上传解析入账，或在左侧选中一个周期任务以自动绑定闭环证据。
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <label className="wp-btn wp-btn-cobalt" style={{ cursor: 'pointer' }}>
              <Upload size={14} /> 上传支付宝账单 (.csv)
              <input
                type="file"
                accept=".csv,.txt"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleBillFileSelect('alipay', f);
                  e.target.value = '';
                }}
              />
            </label>
            <label className="wp-btn wp-btn-pine" style={{ cursor: 'pointer' }}>
              <Upload size={14} /> 上传微信账单 (.csv)
              <input
                type="file"
                accept=".csv,.txt"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleBillFileSelect('wechat', f);
                  e.target.value = '';
                }}
              />
            </label>
            {selectedTaskDetail && selectedTaskDetail.task.status !== 'done' ? (
              <button
                className="wp-btn wp-btn-primary"
                disabled={closeRecMut.isPending}
                onClick={() => closeRecMut.mutate()}
              >
                <CheckCircle2 size={14} /> 校验闭环
              </button>
            ) : null}
          </div>

          {lastImportReport ? (
            <div className="wp-card-warm" style={{ fontSize: 12, color: '#0d7a4f', background: '#e6f7f0' }}>
              {lastImportReport}
            </div>
          ) : null}
        </div>
      </div>

      {/* Fast Lane Bill Auto-Tagger */}
      <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14.5 }}>
          <Wallet size={15} color="var(--terra)" /> 一句话速记账单（Fast Lane 自动分类 + 冲正审计）
        </strong>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            style={{ flex: 2, minWidth: 220 }}
            placeholder="例如：今天在瑞幸买咖啡花了 19.9 元 / 充值 DeepSeek API 50 元"
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
          />
          <button
            className="wp-btn"
            disabled={!rawText.trim() || tagMut.isPending}
            onClick={() => tagMut.mutate(rawText.trim())}
          >
            <Sparkles size={14} /> AI 自动打标
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            value={manualDirection}
            onChange={(e) => setManualDirection(e.target.value as 'expense' | 'income')}
          >
            <option value="expense">支出</option>
            <option value="income">收入</option>
          </select>
          <input
            type="number"
            step="0.01"
            placeholder="金额 (¥)"
            value={manualAmount}
            onChange={(e) => setManualAmount(e.target.value)}
            style={{ width: 110 }}
          />
          <select value={manualCategory} onChange={(e) => setManualCategory(e.target.value)}>
            {[
              '餐饮美食',
              '交通出行',
              '数码设备',
              '学习书籍',
              '影音娱乐',
              '居住水电',
              '医疗健康',
              '日用购物',
              '投资理财',
              '收入薪资',
              '其他',
            ].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            style={{ flex: 1, minWidth: 160 }}
            placeholder="备注摘要"
            value={manualNote}
            onChange={(e) => setManualNote(e.target.value)}
          />
          <button
            className="wp-btn wp-btn-primary"
            disabled={addMut.isPending || (!manualAmount && !rawText.trim())}
            onClick={() => addMut.mutate()}
          >
            <Plus size={14} /> 写入账本
          </button>
        </div>
      </div>

      <div className="wp-grid-2">
        {/* Category Stats */}
        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <strong style={{ fontSize: 14.5 }}>支出分类分布</strong>
          {categoryRows.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>暂无支出统计数据</div>
          ) : (
            categoryRows.map(([cat, val]) => {
              const pct = totalExpense > 0 ? Math.min(100, Math.round((val / totalExpense) * 100)) : 0;
              return (
                <div key={cat} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                    <strong>{cat}</strong>
                    <span>
                      ¥{val.toFixed(2)} ({pct}%)
                    </span>
                  </div>
                  <div className="wp-progress-track">
                    <div
                      className="wp-progress-fill"
                      style={{ width: `${pct}%`, background: 'var(--terra)' }}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Ledger Entries with Reversal */}
        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <strong style={{ fontSize: 14.5 }}>近期流水台账（支持不可删冲正）</strong>
          {records.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>暂无账单记录</div>
          ) : (
            records.slice(0, 15).map((r) => {
              const d = r.dataJson || {};
              const isReversal = r.recordType === 'ledger_reversal';
              const isReversed = Boolean(d.reversed);
              return (
                <div key={r.id} className="wp-row" style={{ opacity: isReversed ? 0.6 : 1 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span className={`wp-badge ${isReversal ? 'wp-badge-ochre' : 'wp-badge-muted'}`}>
                        {String(d.category || '其他')}
                      </span>
                      <strong style={{ fontSize: 13 }}>
                        {String(d.note || d.merchant || '流水记录')}
                      </strong>
                      {isReversed ? <span className="wp-badge wp-badge-muted">已冲正</span> : null}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                      {String(d.date || r.createdAt.slice(0, 10))}
                      {d.merchant ? ` · ${String(d.merchant)}` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <strong
                      style={{
                        color: d.direction === 'income' ? 'var(--pine)' : 'var(--terra)',
                        fontSize: 13.5,
                      }}
                    >
                      {d.direction === 'income' ? '+' : '-'}¥{Math.abs(Number(d.amount || 0)).toFixed(2)}
                    </strong>
                    {!isReversal && !isReversed ? (
                      <button
                        className="wp-btn wp-btn-sm"
                        title="生成反向冲正分录（保留原审计记录）"
                        disabled={reverseMut.isPending}
                        onClick={() => reverseMut.mutate(r.id)}
                      >
                        <RotateCcw size={12} /> 冲正
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
