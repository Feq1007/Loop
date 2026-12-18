import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Code2, Plus, ShieldCheck, GitBranch } from 'lucide-react';
import { api } from '../../api/client';
import { useUiStore } from '../../stores/ui-store';

export default function DevStudioHub() {
  const queryClient = useQueryClient();
  const navigateTask = useUiStore((s) => s.navigateTask);
  const pushToast = useUiStore((s) => s.pushToast);

  const [title, setTitle] = useState('');
  const [goalNote, setGoalNote] = useState('');

  const { data: tasks = [] } = useQuery({
    queryKey: ['tasks', '05_开发计划'],
    queryFn: () => api.listTasks({ categoryDir: '05_开发计划' }),
  });

  const createDevMut = useMutation({
    mutationFn: async () => {
      const idea = await api.createIdea({
        title: title.trim(),
        goalNote: goalNote.trim() || '通过自动开发沙箱工作台发起',
      });
      return api.promoteTask(idea.id, {
        targetCategoryDir: '05_开发计划',
        expectedVersion: idea.version,
      });
    },
    onSuccess: (res) => {
      setTitle('');
      setGoalNote('');
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      pushToast({
        title: `已发起沙箱开发 ${res.promotedTask.displayCode}`,
        body: 'Outbox 已自动唤醒 dev_sandbox_agent 创建隔离 Worktree 与 R2 规格审批',
        tone: 'pine',
      });
      navigateTask(res.promotedTask.id);
    },
    onError: (err) => pushToast({ title: '发起失败', body: (err as Error).message, tone: 'terra' }),
  });

  const doingCount = tasks.filter((t) => t.status === 'doing' || t.status === 'todo').length;
  const doneCount = tasks.filter((t) => t.status === 'done').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="wp-grid-3">
        <div className="wp-kpi">
          <div className="wp-kpi-label">开发中沙箱任务</div>
          <div className="wp-kpi-val">{doingCount}</div>
        </div>
        <div className="wp-kpi">
          <div className="wp-kpi-label">已过 R3 合并闭环</div>
          <div className="wp-kpi-val" style={{ color: 'var(--pine)' }}>{doneCount}</div>
        </div>
        <div className="wp-kpi">
          <div className="wp-kpi-label">安全策略</div>
          <div className="wp-kpi-val" style={{ fontSize: 15 }}>Git Worktree + R3 Gate</div>
        </div>
      </div>

      <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14.5 }}>
          <Code2 size={15} color="var(--terra)" /> 发起隔离沙箱开发任务（规格前置 R2 → 自动单测 → 合入 R3）
        </strong>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            style={{ flex: 2, minWidth: 200 }}
            placeholder="开发需求标题（如：新增 CSV 账单解析器与单测）"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <input
            style={{ flex: 2, minWidth: 200 }}
            placeholder="核心规格与验收预期（可选）"
            value={goalNote}
            onChange={(e) => setGoalNote(e.target.value)}
          />
          <button
            className="wp-btn wp-btn-primary"
            disabled={!title.trim() || createDevMut.isPending}
            onClick={() => createDevMut.mutate()}
          >
            <Plus size={14} /> 孵化并建沙箱
          </button>
        </div>
      </div>

      <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <strong style={{ fontSize: 14.5 }}>开发任务与沙箱列表 ({tasks.length})</strong>
        {tasks.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>暂无开发计划任务</div>
        ) : (
          tasks.map((t) => (
            <div
              key={t.id}
              className="wp-row wp-row-clickable"
              onClick={() => navigateTask(t.id)}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span className="wp-badge wp-badge-cobalt">{t.displayCode}</span>
                  <strong>{t.title}</strong>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                  {t.closureSummary || t.progress || t.goalNote || '点击查看沙箱分支、test_report.md 与 patch.diff'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span className={`wp-badge ${t.status === 'done' ? 'wp-badge-pine' : 'wp-badge-ochre'}`}>
                  {t.status === 'done' ? (
                    <>
                      <ShieldCheck size={12} /> 已合入
                    </>
                  ) : (
                    <>
                      <GitBranch size={12} /> {t.status}
                    </>
                  )}
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
