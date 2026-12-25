import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import { api } from '../../api/client';
import { errorMessage, formatDateTime } from '../../lib/format';
import { useUiStore } from '../../stores/ui-store';
import type { SpokeSlotProps } from './SpokeSlotRegistry';

function parseJobSourceLabel(paramsJson: Record<string, unknown>): string {
  const source = paramsJson.source;
  if (source && typeof source === 'object' && !Array.isArray(source)) {
    const rec = source as Record<string, unknown>;
    if (typeof rec.url === 'string' && rec.url) return rec.url;
    if (typeof rec.fileName === 'string' && rec.fileName) return rec.fileName;
    if (typeof rec.vaultPath === 'string' && rec.vaultPath) return rec.vaultPath;
  }
  return '参考素材';
}

export function VideoStudioSlot({ selectedItem, onRefresh }: SpokeSlotProps) {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const [sourceUrl, setSourceUrl] = useState('');
  const [instruction, setInstruction] = useState('拆解节奏结构、前 15 秒钩子与分镜要点');

  const taskId = selectedItem?.task.id;
  const parseJobsQuery = useQuery({
    queryKey: ['parse-jobs', taskId ?? 'all'],
    queryFn: () => api.listParseJobs(taskId ? { taskId, limit: 20 } : { limit: 20 }),
    staleTime: 10_000,
  });

  const proposalsQuery = useQuery({
    queryKey: ['proposals'],
    queryFn: () => api.listPendingProposals(40),
    staleTime: 10_000,
  });

  const relatedProposals = useMemo(() => {
    const all = proposalsQuery.data ?? [];
    if (!taskId) return all.filter((p) => p.rationale.includes('视频') || p.rationale.includes('选题'));
    return all.filter(
      (p) => p.targetId === taskId || p.payloadJson?.taskId === taskId
    );
  }, [proposalsQuery.data, taskId]);

  const invalidate = () => {
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: ['parse-jobs'] }),
      queryClient.invalidateQueries({ queryKey: ['proposals'] }),
      queryClient.invalidateQueries({ queryKey: ['spoke-workspace', 'video-studio'] }),
      queryClient.invalidateQueries({ queryKey: ['tasks'] }),
    ]);
    onRefresh();
  };

  const submitParseMutation = useMutation({
    mutationFn: () => {
      if (!taskId) throw new Error('请先选择一个视频项目');
      const trimmedUrl = sourceUrl.trim();
      let valid = false;
      try {
        const parsed = new URL(trimmedUrl);
        valid = parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        valid = false;
      }
      if (!valid) throw new Error('请输入合法的 http:// 或 https:// 参考链接');
      return api.createParseJob({
        taskId,
        source: { type: 'url', url: trimmedUrl },
        instruction: instruction.trim() || undefined,
      });
    },
    onSuccess: () => {
      setSourceUrl('');
      invalidate();
      pushToast({ title: '已提交异步拉片解析任务', tone: 'ok' });
    },
    onError: (err) => {
      pushToast({ title: '提交拉片任务失败', body: errorMessage(err), tone: 'err' });
    },
  });

  const retryMutation = useMutation({
    mutationFn: (jobId: string) => api.retryParseJob(jobId),
    onSuccess: () => {
      invalidate();
      pushToast({ title: '已重新派发解析任务', tone: 'ok' });
    },
    onError: (err) => pushToast({ title: '重试失败', body: errorMessage(err), tone: 'err' }),
  });

  const deleteMutation = useMutation({
    mutationFn: (jobId: string) => api.deleteParseJob(jobId),
    onSuccess: () => {
      invalidate();
      pushToast({ title: '已删除解析任务', tone: 'ok' });
    },
    onError: (err) => pushToast({ title: '删除失败', body: errorMessage(err), tone: 'err' }),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => api.approveProposal(id, { decisionNote: '在视频工坊确认通过' }),
    onSuccess: () => {
      invalidate();
      pushToast({ title: '已批准选题提案', tone: 'ok' });
    },
    onError: (err) => pushToast({ title: '批准失败', body: errorMessage(err), tone: 'err' }),
  });

  const rejectMutation = useMutation({
    mutationFn: (id: string) => api.rejectProposal(id, { decisionNote: '在视频工坊驳回重拟' }),
    onSuccess: () => {
      invalidate();
      pushToast({ title: '已拒绝提案', tone: 'warn' });
    },
    onError: (err) => pushToast({ title: '拒绝失败', body: errorMessage(err), tone: 'err' }),
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitParseMutation.mutate();
  };

  const jobs = parseJobsQuery.data ?? [];

  return (
    <div className="spoke-slot">
      <header className="spoke-slot__head">
        <div>
          <span className="loop-eyebrow">Video Studio · 专属工作区</span>
          <h2>异步拉片队列与选题审批</h2>
          <p>
            {selectedItem
              ? `当前项目：${selectedItem.task.displayCode} · ${selectedItem.task.title}`
              : '未选中项目时展示最近解析任务；请先在下方选择或新建视频项目以发起拉片。'}
          </p>
        </div>
      </header>

      <div className="spoke-slot__columns">
        <div className="spoke-slot__box">
          <h3>参考视频拉片与素材解析</h3>
          <form className="spoke-slot__form" onSubmit={handleSubmit}>
            <div className="spoke-slot__row">
              <input
                className="loop-input"
                value={sourceUrl}
                onChange={(event) => setSourceUrl(event.target.value)}
                placeholder="粘贴 B站 / 抖音 / YouTube / 参考网页链接"
                disabled={!taskId || submitParseMutation.isPending}
              />
              <button
                type="submit"
                className="loop-btn loop-btn--primary sm"
                disabled={!taskId || submitParseMutation.isPending}
              >
                <Sparkles size={13} aria-hidden="true" />
                {submitParseMutation.isPending ? '提交中…' : '提交拉片'}
              </button>
            </div>
            <input
              className="loop-input"
              value={instruction}
              onChange={(event) => setInstruction(event.target.value)}
              placeholder="拆解重点（如节奏、钩子、字幕结构）"
              disabled={!taskId || submitParseMutation.isPending}
            />
          </form>

          {jobs.length === 0 ? (
            <div className="loop-empty">暂无解析任务记录。</div>
          ) : (
            <div className="spoke-slot__list">
              {jobs.map((job) => (
                <article key={job.id} className="spoke-slot__item">
                  <div className="spoke-slot__item-head">
                    <span className="loop-tag">{job.status}</span>
                    <span className="spoke-slot__item-meta">
                      {job.progress}% · {formatDateTime(job.createdAt)}
                    </span>
                  </div>
                  <div className="spoke-slot__item-meta">
                    {parseJobSourceLabel(job.paramsJson)}
                  </div>
                  {job.errorMessage ? (
                    <div className="spoke-slot__item-meta">{job.errorMessage}</div>
                  ) : null}
                  <div className="spoke-slot__row">
                    <button
                      type="button"
                      className="loop-btn loop-btn--ghost sm"
                      disabled={retryMutation.isPending}
                      onClick={() => retryMutation.mutate(job.id)}
                    >
                      <RefreshCw size={12} aria-hidden="true" />
                      重试
                    </button>
                    <button
                      type="button"
                      className="loop-btn loop-btn--ghost sm"
                      disabled={deleteMutation.isPending}
                      onClick={() => deleteMutation.mutate(job.id)}
                    >
                      <Trash2 size={12} aria-hidden="true" />
                      删除
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        <div className="spoke-slot__box">
          <h3>待决选题与审批提案 ({relatedProposals.length})</h3>
          {relatedProposals.length === 0 ? (
            <div className="loop-empty">当前没有待审批的视频提案。触发「AI 筹备」或 Agent 提交决策卡后会出现在这里。</div>
          ) : (
            <div className="spoke-slot__list">
              {relatedProposals.map((proposal) => (
                <article key={proposal.id} className="spoke-slot__item">
                  <div className="spoke-slot__item-head">
                    <span className="loop-pill loop-pill--warn">{proposal.riskLevel}</span>
                    <span className="spoke-slot__item-meta">{formatDateTime(proposal.createdAt)}</span>
                  </div>
                  <strong>{proposal.rationale}</strong>
                  <div className="spoke-slot__row">
                    <button
                      type="button"
                      className="loop-btn loop-btn--primary sm"
                      disabled={approveMutation.isPending}
                      onClick={() => approveMutation.mutate(proposal.id)}
                    >
                      <Check size={12} aria-hidden="true" />
                      批准
                    </button>
                    <button
                      type="button"
                      className="loop-btn loop-btn--ghost sm"
                      disabled={rejectMutation.isPending}
                      onClick={() => rejectMutation.mutate(proposal.id)}
                    >
                      <X size={12} aria-hidden="true" />
                      拒绝
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
