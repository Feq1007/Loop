import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, XCircle, ShieldAlert, ExternalLink } from 'lucide-react';
import { api } from '../api/client';
import { useUiStore } from '../stores/ui-store';
import type { ApprovalItem } from '../types/api';

function ApprovalCardItem({ item }: { item: ApprovalItem }) {
  const queryClient = useQueryClient();
  const navigateTask = useUiStore((s) => s.navigateTask);
  const pushToast = useUiStore((s) => s.pushToast);

  const options = item.cardSchemaJson?.options || [];
  const [selectedOption, setSelectedOption] = useState<string>(options[0]?.id || '');
  const [comment, setComment] = useState('');

  const decideMut = useMutation({
    mutationFn: (decision: 'approved' | 'rejected') =>
      api.decideApproval(item.id, {
        decision,
        selectedOption: selectedOption || undefined,
        comment: comment.trim() || undefined,
      }),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
      void queryClient.invalidateQueries({ queryKey: ['task', item.targetId] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      pushToast({
        title: updated.status === 'approved' ? '已批准并唤醒恢复执行' : '已驳回该提案',
        body: item.title,
        tone: updated.status === 'approved' ? 'pine' : 'ochre',
      });
    },
    onError: (err) => {
      pushToast({ title: '审批操作失败', body: (err as Error).message, tone: 'terra' });
    },
  });

  const riskBadgeClass =
    item.riskLevel === 'R3'
      ? 'wp-badge-danger'
      : item.riskLevel === 'R2'
        ? 'wp-badge-terra'
        : 'wp-badge-cobalt';

  return (
    <div
      style={{
        border: `1.5px solid ${item.riskLevel === 'R3' ? 'var(--danger-border)' : 'var(--terra-border)'}`,
        background: item.status === 'pending' ? 'var(--surface)' : 'var(--bg)',
        borderRadius: 12,
        padding: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 9,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
        <span className={`wp-badge ${riskBadgeClass}`}>
          <ShieldAlert size={11} />
          {item.riskLevel} · {item.capability}
        </span>
        <span className="wp-badge wp-badge-muted">{item.status}</span>
      </div>

      <div style={{ fontWeight: 700, fontSize: 13.5, lineHeight: 1.4 }}>{item.title}</div>

      {item.cardSchemaJson?.summary ? (
        <div style={{ fontSize: 12.5, color: 'var(--ink-2)', whiteSpace: 'pre-wrap' }}>
          {item.cardSchemaJson.summary}
        </div>
      ) : null}

      {item.cardSchemaJson?.diffStat ? (
        <pre className="wp-code" style={{ fontSize: 11, padding: 8 }}>
          {String(item.cardSchemaJson.diffStat)}
        </pre>
      ) : null}

      {options.length > 0 && item.status === 'pending' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {options.map((opt) => (
            <label
              key={opt.id}
              style={{
                display: 'flex',
                gap: 8,
                alignItems: 'flex-start',
                padding: '7px 9px',
                borderRadius: 8,
                border: `1px solid ${selectedOption === opt.id ? 'var(--terra)' : 'var(--border)'}`,
                background: selectedOption === opt.id ? 'var(--terra-soft)' : 'var(--bg)',
                cursor: 'pointer',
              }}
            >
              <input
                type="radio"
                name={`apr-${item.id}`}
                checked={selectedOption === opt.id}
                onChange={() => setSelectedOption(opt.id)}
                style={{ marginTop: 3 }}
              />
              <div>
                <div style={{ fontWeight: 650, fontSize: 12.5 }}>{opt.title}</div>
                {opt.desc ? <div style={{ fontSize: 11.5, color: 'var(--ink-2)' }}>{opt.desc}</div> : null}
              </div>
            </label>
          ))}
        </div>
      ) : null}

      {item.status === 'pending' ? (
        <>
          <textarea
            rows={2}
            placeholder="补充修改意见或合并备注（可选）..."
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            style={{ width: '100%', resize: 'vertical', fontSize: 12 }}
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className="wp-btn wp-btn-pine wp-btn-sm"
              style={{ flex: 1 }}
              disabled={decideMut.isPending}
              onClick={() => decideMut.mutate('approved')}
            >
              <CheckCircle2 size={14} />
              {item.riskLevel === 'R3' ? '批准执行 (R3)' : '确认并恢复'}
            </button>
            <button
              className="wp-btn wp-btn-sm"
              disabled={decideMut.isPending}
              onClick={() => decideMut.mutate('rejected')}
            >
              <XCircle size={14} />
              驳回
            </button>
          </div>
        </>
      ) : (
        <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
          处理结果：{item.status}
          {item.userDecisionJson?.selectedOption ? ` · 选项 ${String(item.userDecisionJson.selectedOption)}` : ''}
        </div>
      )}

      {item.targetType === 'task' && item.targetId ? (
        <button
          className="wp-btn wp-btn-sm"
          style={{ alignSelf: 'flex-start' }}
          onClick={() => navigateTask(item.targetId)}
        >
          <ExternalLink size={12} /> 查看关联任务
        </button>
      ) : null}
    </div>
  );
}

export function ApprovalDrawer() {
  const [filter, setFilter] = useState<'pending' | 'all'>('pending');
  const { data: approvals = [], isLoading } = useQuery({
    queryKey: ['approvals', filter],
    queryFn: () => api.listApprovals(filter === 'pending' ? 'pending' : undefined),
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <div
        style={{
          padding: '10px 14px',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div className="wp-tabs">
          <button
            className={`wp-tab ${filter === 'pending' ? 'active' : ''}`}
            onClick={() => setFilter('pending')}
          >
            待拍板
          </button>
          <button
            className={`wp-tab ${filter === 'all' ? 'active' : ''}`}
            onClick={() => setFilter('all')}
          >
            全部历史
          </button>
        </div>
        <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{approvals.length} 条</span>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {isLoading ? (
          <div style={{ color: 'var(--ink-muted)', fontSize: 12.5 }}>加载审批队列中...</div>
        ) : approvals.length === 0 ? (
          <div className="wp-card-warm" style={{ textAlign: 'center', padding: 20 }}>
            <div style={{ fontWeight: 650, marginBottom: 4 }}>当前无待拍板审批</div>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
              当 Python Worker 触发 R2 提案或 R3 合入闸门时，卡片会经 SSE 实时推送至此。
            </div>
          </div>
        ) : (
          approvals.map((apr) => <ApprovalCardItem key={apr.id} item={apr} />)
        )}
      </div>
    </div>
  );
}
