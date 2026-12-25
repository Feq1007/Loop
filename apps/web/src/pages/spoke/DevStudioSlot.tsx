import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, GitBranch, GitMerge, Play, ShieldAlert, X } from 'lucide-react';
import { api } from '../../api/client';
import { errorMessage } from '../../lib/format';
import { useUiStore } from '../../stores/ui-store';
import type { SpokeSlotProps } from './SpokeSlotRegistry';

function readString(data: Record<string, unknown> | undefined, key: string): string | null {
  const val = data?.[key];
  return typeof val === 'string' && val ? val : null;
}

export function DevStudioSlot({ selectedItem, onRefresh }: SpokeSlotProps) {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const taskId = selectedItem?.task.id ?? null;

  const recordsQuery = useQuery({
    queryKey: ['plugin-records', 'dev-studio', 'sandbox_state'],
    queryFn: () => api.listPluginRecords('dev-studio', 'sandbox_state', 50),
    staleTime: 10_000,
  });

  const proposalsQuery = useQuery({
    queryKey: ['proposals'],
    queryFn: () => api.listPendingProposals(40),
    staleTime: 10_000,
  });

  const sandboxRecord =
    (recordsQuery.data ?? []).find((rec) => rec.taskId === taskId) ?? null;
  const sbData = sandboxRecord?.dataJson;
  const sandboxStatus = readString(sbData, 'sandboxStatus') ?? 'not_prepared';
  const branchName = readString(sbData, 'branchName');
  const baseBranch = readString(sbData, 'baseBranch') ?? 'main';
  const worktreeRelPath = readString(sbData, 'worktreeRelPath');
  const mergeApprovalId = readString(sbData, 'mergeApprovalId');
  const mergeCommit = readString(sbData, 'mergeCommit');
  const isolationBoundary = readString(sbData, 'isolationBoundary') ?? 'git_worktree_process_only';

  const approvalDetailQuery = useQuery({
    queryKey: ['proposal', mergeApprovalId],
    queryFn: () => api.getProposal(mergeApprovalId as string),
    enabled: Boolean(mergeApprovalId),
    staleTime: 5_000,
  });

  const pendingMergeProposal = (proposalsQuery.data ?? []).find(
    (p) =>
      p.targetId === taskId &&
      p.operation === 'approval.request' &&
      p.payloadJson?.capability === 'git.merge_main'
  );
  const proposalStatus = approvalDetailQuery.data?.proposal.status ?? null;
  const canExecuteMerge =
    Boolean(mergeApprovalId) &&
    sandboxStatus !== 'merged' &&
    (proposalStatus === 'approved' || proposalStatus === 'executed');

  const invalidate = () => {
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: ['plugin-records', 'dev-studio'] }),
      queryClient.invalidateQueries({ queryKey: ['proposals'] }),
      queryClient.invalidateQueries({ queryKey: ['proposal', mergeApprovalId] }),
      queryClient.invalidateQueries({ queryKey: ['spoke-workspace', 'dev-studio'] }),
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
    ]);
    onRefresh();
  };

  const prepareMutation = useMutation({
    mutationFn: () => {
      if (!taskId) throw new Error('请先选择一个开发任务');
      return api.prepareDevSandbox(taskId, 'main');
    },
    onSuccess: (res) => {
      invalidate();
      pushToast({ title: '已准备隔离 Worktree', body: res.branchName, tone: 'ok' });
    },
    onError: (err) => pushToast({ title: '准备沙箱失败', body: errorMessage(err), tone: 'err' }),
  });

  const runTestsMutation = useMutation({
    mutationFn: () => {
      if (!taskId) throw new Error('请先选择一个开发任务');
      return api.runDevSandboxTests(taskId);
    },
    onSuccess: (res) => {
      invalidate();
      pushToast({
        title: '单测通过并已生成 R3 审批',
        body: res.diffStat,
        tone: 'ok',
      });
    },
    onError: (err) => pushToast({ title: '沙箱测试未通过', body: errorMessage(err), tone: 'err' }),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => api.approveProposal(id, { decisionNote: '在开发工坊批准 R3 合并' }),
    onSuccess: () => {
      invalidate();
      pushToast({ title: '已批准 R3 合并提案', tone: 'ok' });
    },
    onError: (err) => pushToast({ title: '批准失败', body: errorMessage(err), tone: 'err' }),
  });

  const rejectMutation = useMutation({
    mutationFn: (id: string) => api.rejectProposal(id, { decisionNote: '在开发工坊驳回 R3 合并' }),
    onSuccess: () => {
      invalidate();
      pushToast({ title: '已驳回 R3 合并提案', tone: 'warn' });
    },
    onError: (err) => pushToast({ title: '驳回失败', body: errorMessage(err), tone: 'err' }),
  });

  const mergeMutation = useMutation({
    mutationFn: () => {
      if (!mergeApprovalId) throw new Error('缺少 R3 合并审批 ID');
      return api.executeDevSandboxMerge(mergeApprovalId);
    },
    onSuccess: (res) => {
      invalidate();
      pushToast({
        title: '已完成 R3 合并主干并闭环',
        body: `${res.baseBranch} · ${res.mergeCommit}`,
        tone: 'ok',
      });
    },
    onError: (err) => pushToast({ title: '合并失败', body: errorMessage(err), tone: 'err' }),
  });

  const evidenceArtifacts = (selectedItem?.artifacts ?? []).filter(
    (art) => art.artifactType === 'test_report' || art.artifactType === 'git_diff'
  );

  return (
    <div className="spoke-slot">
      <header className="spoke-slot__head">
        <div>
          <span className="loop-eyebrow">Dev Studio · 隔离与 R3 门控</span>
          <h2>Git Worktree 沙箱与合并审批</h2>
          <p>
            {selectedItem
              ? `当前任务：${selectedItem.task.displayCode} · ${selectedItem.task.title}`
              : '请先在下方选择或新建一个开发任务。'}
          </p>
        </div>
        <span className="loop-pill loop-pill--info">{sandboxStatus}</span>
      </header>

      <div className="spoke-slot__banner" role="note">
        <ShieldAlert size={16} aria-hidden="true" />
        <span>
          安全边界声明：当前为 <strong>{isolationBoundary}</strong>（Git Worktree 目录隔离 + 测试子进程环境变量剥离，不透传任何 API Key、内部密钥或数据库路径）；并非 OS/容器级沙箱。复杂或高风险代码改造请通过顶部「在 VS Code 打开」或「交给外部 Agent」接力执行。
        </span>
      </div>

      {selectedItem ? (
        <>
          <dl className="spoke-slot__kv">
            <div>
              <dt>隔离分支</dt>
              <dd>{branchName ?? '尚未创建'}</dd>
            </div>
            <div>
              <dt>目标基准分支</dt>
              <dd>{baseBranch}</dd>
            </div>
            <div>
              <dt>Worktree 相对路径</dt>
              <dd>{worktreeRelPath ?? '—'}</dd>
            </div>
            <div>
              <dt>合并提交 / R3 状态</dt>
              <dd>{mergeCommit ? `已合并 ${mergeCommit}` : proposalStatus ?? '待提交'}</dd>
            </div>
          </dl>

          <div className="spoke-slot__row">
            <button
              type="button"
              className="loop-btn loop-btn--ghost sm"
              disabled={prepareMutation.isPending || sandboxStatus === 'merged'}
              onClick={() => prepareMutation.mutate()}
            >
              <GitBranch size={13} aria-hidden="true" />
              {prepareMutation.isPending ? '准备中…' : '1. 准备隔离 Worktree'}
            </button>
            <button
              type="button"
              className="loop-btn loop-btn--ghost sm"
              disabled={
                runTestsMutation.isPending ||
                !worktreeRelPath ||
                sandboxStatus === 'merged'
              }
              onClick={() => runTestsMutation.mutate()}
            >
              <Play size={13} aria-hidden="true" />
              {runTestsMutation.isPending ? '测试中…' : '2. 运行单测并生成 R3 审批'}
            </button>
            {canExecuteMerge ? (
              <button
                type="button"
                className="loop-btn loop-btn--primary sm"
                disabled={mergeMutation.isPending}
                onClick={() => mergeMutation.mutate()}
              >
                <GitMerge size={13} aria-hidden="true" />
                {mergeMutation.isPending ? '合并中…' : '3. 执行 R3 合并主干'}
              </button>
            ) : null}
          </div>

          {pendingMergeProposal ? (
            <div className="spoke-slot__box">
              <div className="spoke-slot__item-head">
                <span className="loop-pill loop-pill--warn">R3 门控待确认</span>
                <span className="spoke-slot__item-meta">{pendingMergeProposal.id}</span>
              </div>
              <strong>{pendingMergeProposal.rationale}</strong>
              <div className="spoke-slot__row">
                <button
                  type="button"
                  className="loop-btn loop-btn--primary sm"
                  disabled={approveMutation.isPending}
                  onClick={() => approveMutation.mutate(pendingMergeProposal.id)}
                >
                  <Check size={12} aria-hidden="true" />
                  批准 R3 提案
                </button>
                <button
                  type="button"
                  className="loop-btn loop-btn--ghost sm"
                  disabled={rejectMutation.isPending}
                  onClick={() => rejectMutation.mutate(pendingMergeProposal.id)}
                >
                  <X size={12} aria-hidden="true" />
                  拒绝
                </button>
              </div>
            </div>
          ) : null}

          {evidenceArtifacts.length > 0 ? (
            <div className="spoke-slot__box">
              <h3>测试报告与 Diff 证据</h3>
              <div className="spoke-slot__list">
                {evidenceArtifacts.map((art) => (
                  <div key={art.id} className="spoke-ws__artifact-row">
                    <div>
                      <strong>{art.title}</strong>
                      <small>{art.vaultPath}</small>
                    </div>
                    <span className="loop-tag">{art.artifactType}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <div className="loop-empty">请选择或新建一个开发任务，以启用隔离沙箱与 R3 合并门控。</div>
      )}
    </div>
  );
}
