import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { GitBranch, Play, ShieldAlert, Bot, FileDiff, FileCheck2 } from 'lucide-react';
import { api } from '../../api/client';
import { useUiStore } from '../../stores/ui-store';
import type { TaskDetailPayload } from '../../types/api';
import { MarkdownBlock } from '../../components/MarkdownBlock';

function DiffHighlighter({ diff }: { diff: string }) {
  const lines = (diff || '').split('\n');
  return (
    <div className="wp-code" style={{ maxHeight: 420, overflowY: 'auto', padding: 10 }}>
      {lines.map((line, idx) => {
        const cls = line.startsWith('+') && !line.startsWith('+++')
          ? 'wp-diff-line wp-diff-add'
          : line.startsWith('-') && !line.startsWith('---')
            ? 'wp-diff-line wp-diff-del'
            : line.startsWith('@@')
              ? 'wp-diff-line wp-diff-hunk'
              : 'wp-diff-line';
        return (
          <span key={idx} className={cls}>
            {line || ' '}
          </span>
        );
      })}
    </div>
  );
}

export default function DevStudioWorkspace({ detail }: { detail: TaskDetailPayload }) {
  const queryClient = useQueryClient();
  const openDrawerTab = useUiStore((s) => s.openDrawerTab);
  const pushToast = useUiStore((s) => s.pushToast);

  const sb = detail.devSandboxState || {};
  const reportArt = detail.artifacts.find(
    (a) => a.artifactType === 'test_report' || a.vaultPath.includes('test_report')
  );
  const diffArt = detail.artifacts.find(
    (a) => a.artifactType === 'git_diff' || a.vaultPath.endsWith('.diff')
  );

  const { data: reportFile } = useQuery({
    queryKey: ['vault-file', reportArt?.vaultPath],
    queryFn: () => api.readVaultFile(reportArt!.vaultPath),
    enabled: Boolean(reportArt?.vaultPath),
  });

  const { data: diffFile } = useQuery({
    queryKey: ['vault-file', diffArt?.vaultPath],
    queryFn: () => api.readVaultFile(diffArt!.vaultPath),
    enabled: Boolean(diffArt?.vaultPath),
  });

  const prepareMut = useMutation({
    mutationFn: () => api.prepareDevSandbox(detail.task.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['task', detail.task.id] });
      pushToast({ title: '独立 Git Worktree 沙箱初始化就绪', tone: 'pine' });
    },
    onError: (err) => pushToast({ title: '初始化沙箱失败', body: (err as Error).message, tone: 'terra' }),
  });

  const runTestsMut = useMutation({
    mutationFn: () => api.runDevSandboxTests(detail.task.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['task', detail.task.id] });
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
      pushToast({
        title: '沙箱自动化单测通过，已提交 R3 合并主干审批闸门',
        body: '请在右侧审批抽屉检视 Diff 并拍板合并',
        tone: 'pine',
      });
      openDrawerTab('approvals');
    },
    onError: (err) => pushToast({ title: '沙箱测试未通过', body: (err as Error).message, tone: 'terra' }),
  });

  const triggerAgentMut = useMutation({
    mutationFn: () => api.triggerDevAgent(detail.task.id),
    onSuccess: () => {
      pushToast({ title: '已唤醒 dev_sandbox_agent（规格前置 R2）', tone: 'ochre' });
    },
    onError: (err) => pushToast({ title: '唤醒失败', body: (err as Error).message, tone: 'terra' }),
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Sandbox Status & Controls */}
      <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15 }}>
              <GitBranch size={16} color="var(--cobalt)" /> 隔离 Git Worktree 沙箱状态
            </strong>
            <div style={{ fontSize: 12, color: 'var(--ink-2)', marginTop: 3 }}>
              分支：<code>{sb.branchName || '未初始化'}</code> → 基线：<code>{sb.baseBranch || 'main'}</code> · 状态：
              <span className="wp-badge wp-badge-pine" style={{ marginLeft: 6 }}>
                {sb.sandboxStatus || 'not_initialized'}
              </span>
              {sb.mergeCommit ? (
                <span className="wp-badge wp-badge-cobalt" style={{ marginLeft: 6 }}>
                  Merge Commit: {sb.mergeCommit}
                </span>
              ) : null}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              className="wp-btn wp-btn-sm"
              disabled={prepareMut.isPending}
              onClick={() => prepareMut.mutate()}
            >
              初始化 Worktree
            </button>
            <button
              className="wp-btn wp-btn-cobalt wp-btn-sm"
              disabled={triggerAgentMut.isPending}
              onClick={() => triggerAgentMut.mutate()}
            >
              <Bot size={13} /> 唤醒 Dev Agent
            </button>
            <button
              className="wp-btn wp-btn-primary wp-btn-sm"
              disabled={runTestsMut.isPending || detail.task.status === 'done'}
              onClick={() => runTestsMut.mutate()}
            >
              <Play size={13} /> 运行单测 & 提交 R3 合入闸门
            </button>
            <button
              className="wp-btn wp-btn-sm"
              onClick={() => openDrawerTab('approvals')}
            >
              <ShieldAlert size={13} /> 打开 R3 审批抽屉
            </button>
          </div>
        </div>

        {sb.worktreeRelPath ? (
          <div className="wp-card-warm" style={{ fontSize: 12 }}>
            沙箱工作树路径（零污染宿主仓库）：<code>{sb.worktreeRelPath}</code>
          </div>
        ) : null}
      </div>

      {/* Test Report + Diff Viewer */}
      <div className="wp-grid-2">
        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14 }}>
            <FileCheck2 size={15} color="var(--pine)" /> 自动化测试报告 (test_report.md)
          </strong>
          {reportFile ? (
            <div className="wp-card-warm">
              <MarkdownBlock content={reportFile.content} compact />
            </div>
          ) : (
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
              尚未生成 test_report.md。请先初始化 Worktree 并运行单测。
            </div>
          )}
        </div>

        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14 }}>
            <FileDiff size={15} color="var(--terra)" /> 沙箱补丁审查 (patch.diff)
          </strong>
          {diffFile ? (
            <DiffHighlighter diff={diffFile.content} />
          ) : (
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
              尚未生成 patch.diff。单测通过后会自动提取相对基线分支的完整 Git Diff。
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
