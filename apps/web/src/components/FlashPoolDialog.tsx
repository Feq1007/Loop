import { useMemo, useState, type CSSProperties } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Compass, Plus, Search, X } from 'lucide-react';
import { api } from '../api/client';
import { Dialog } from '../design-system';
import { errorMessage, formatDateTime } from '../lib/format';
import { useUiStore } from '../stores/ui-store';
import { collectFlashTags, extractInboxFlashes, filterFlashes } from './flash-pool-utils';
import './flash-pool.css';

type TaskItem = Awaited<ReturnType<typeof api.listTasks>>[number];

interface FlashPoolDialogProps {
  open: boolean;
  onClose: () => void;
}

export function FlashPoolDialog({ open, onClose }: FlashPoolDialogProps) {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const navigateHub = useUiStore((state) => state.navigateHub);
  const setActiveSessionId = useUiStore((state) => state.setActiveSessionId);
  const setPendingExploreDraft = useUiStore((state) => state.setPendingExploreDraft);
  const setQuickCaptureOpen = useUiStore((state) => state.setQuickCaptureOpen);

  const [keyword, setKeyword] = useState('');
  const [selectedTag, setSelectedTag] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const tasksQuery = useQuery({
    queryKey: ['tasks'],
    queryFn: api.listTasks,
    enabled: open,
    staleTime: 10_000,
  });
  const historyQuery = useQuery({
    queryKey: ['session-history'],
    queryFn: () => api.listSessionHistory(100),
    enabled: open,
    staleTime: 15_000,
  });

  const flashes = useMemo(() => extractInboxFlashes(tasksQuery.data ?? []), [tasksQuery.data]);
  const tagCounts = useMemo(() => collectFlashTags(flashes), [flashes]);
  const filtered = useMemo(
    () => filterFlashes(flashes, keyword, selectedTag),
    [flashes, keyword, selectedTag]
  );

  const sessionByTaskId = useMemo(() => {
    const map = new Map<string, string>();
    for (const session of historyQuery.data ?? []) {
      if (session.taskId && session.status !== 'archived' && !map.has(session.taskId)) {
        map.set(session.taskId, session.id);
      }
    }
    return map;
  }, [historyQuery.data]);

  const handleExplore = async (flash: TaskItem) => {
    if (busyId) return;
    setBusyId(flash.id);
    try {
      const existingSessionId = sessionByTaskId.get(flash.id);
      if (existingSessionId) {
        setActiveSessionId(existingSessionId);
        onClose();
        navigateHub('explore');
        pushToast({
          title: '已打开关联探索课题',
          body: flash.title,
          tone: 'ok',
        });
        return;
      }

      const created = await api.createSession({
        taskId: flash.id,
        title: flash.title,
        agentProfile: 'explore',
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['session-history'] }),
        queryClient.invalidateQueries({ queryKey: ['sessions'] }),
      ]);
      const draft = [flash.title, flash.goalNote].filter(Boolean).join('\n');
      setPendingExploreDraft(draft);
      setActiveSessionId(created.id);
      onClose();
      navigateHub('explore');
      pushToast({
        title: '已载入探索工作台',
        body: '内容已预填到输入框，按 Enter 立即开始对话。',
        tone: 'ok',
      });
    } catch (cause) {
      pushToast({
        title: '一键探索失败',
        body: errorMessage(cause),
        tone: 'err',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDismiss = async (flash: TaskItem) => {
    if (busyId) return;
    setBusyId(flash.id);
    try {
      await api.updateTask(flash.id, { status: 'canceled' });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['tasks'] }),
        queryClient.invalidateQueries({ queryKey: ['global-search'] }),
      ]);
      pushToast({
        title: '已收起闪念',
        body: flash.title,
        tone: 'info',
        actionLabel: '撤销',
        onAction: () => {
          void (async () => {
            try {
              await api.updateTask(flash.id, { status: 'inbox' });
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ['tasks'] }),
                queryClient.invalidateQueries({ queryKey: ['global-search'] }),
              ]);
              pushToast({ title: '已恢复闪念', body: flash.title, tone: 'ok' });
            } catch (error) {
              pushToast({ title: '恢复失败', body: errorMessage(error), tone: 'err' });
            }
          })();
        },
      });
    } catch (cause) {
      pushToast({ title: '收起闪念失败', body: errorMessage(cause), tone: 'err' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="闪念池"
      description="收集箱里尚未转化的真实闪念；支持关键词与标签筛选，一键送入 01 探索与设计。"
      size="lg"
    >
      <div className="flash-pool">
        <div className="flash-pool__toolbar">
          <div className="flash-pool__toolbar-top">
            <div className="flash-pool__search">
              <Search size={15} aria-hidden="true" />
              <input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder="搜索闪念标题、备注、标签或编号…"
                aria-label="搜索闪念"
                autoComplete="off"
                data-autofocus
              />
              {keyword ? (
                <button
                  type="button"
                  className="btn-icon sm"
                  aria-label="清空搜索词"
                  onClick={() => setKeyword('')}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              ) : null}
            </div>
            <span className="flash-pool__meta">
              {filtered.length} / {flashes.length} 条闪念
            </span>
            <button
              type="button"
              className="btn btn-primary sm"
              onClick={() => {
                onClose();
                setQuickCaptureOpen(true);
              }}
            >
              <Plus size={13} aria-hidden="true" /> 记一条闪念
            </button>
          </div>

          {tagCounts.length > 0 ? (
            <div className="flash-pool__tags" role="group" aria-label="按标签筛选闪念">
              <button
                type="button"
                className={`chip static ${selectedTag === '' ? 'is-picked' : ''}`}
                onClick={() => setSelectedTag('')}
              >
                全部 ({flashes.length})
              </button>
              {tagCounts.map(({ tag, count }) => (
                <button
                  key={tag}
                  type="button"
                  className={`chip static ${selectedTag === tag ? 'is-picked' : ''}`}
                  onClick={() => setSelectedTag((curr) => (curr === tag ? '' : tag))}
                >
                  #{tag} ({count})
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {tasksQuery.isError ? (
          <p className="hub-error-line" role="alert">
            闪念读取失败：{errorMessage(tasksQuery.error)}
          </p>
        ) : tasksQuery.isPending ? (
          <div className="flash-pool__empty">
            <b>正在读取闪念池…</b>
            <span>数据来自本地 SQLite 的 01_idea记录 收集箱。</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flash-pool__empty">
            <b>{flashes.length === 0 ? '闪念池还是空的' : '没有匹配的闪念'}</b>
            <span>
              {flashes.length === 0
                ? '点击右上角「快速记录」或按 Alt+N 随时记下灵感。'
                : '试试清空关键词或切换标签筛选。'}
            </span>
          </div>
        ) : (
          <div className="flash-pool__grid">
            {filtered.map((flash) => {
              const hasSession = sessionByTaskId.has(flash.id);
              const isBusy = busyId === flash.id;
              return (
                <article key={flash.id} className="flash-card">
                  <div className="flash-card__top">
                    <span>{flash.displayCode}</span>
                    <span>{formatDateTime(flash.updatedAt)}</span>
                  </div>
                  <h3 className="flash-card__title">{flash.title}</h3>
                  {flash.goalNote ? <p className="flash-card__note">{flash.goalNote}</p> : null}
                  {flash.tagsJson.length > 0 ? (
                    <div className="flash-card__tags">
                      {flash.tagsJson.map((tag, index) => (
                        <span
                          key={`${flash.id}-${tag}`}
                          className="tag-chip"
                          style={{ '--i': index, '--hue': 'var(--c-explore)' } as CSSProperties}
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <div className="flash-card__foot">
                    {hasSession ? <span className="pill ok">已有探索会话</span> : null}
                    <div className="flash-card__acts">
                      <button
                        type="button"
                        className="btn btn-ghost sm"
                        disabled={isBusy}
                        onClick={() => void handleDismiss(flash)}
                      >
                        <Archive size={13} aria-hidden="true" /> 收起
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary sm"
                        disabled={isBusy}
                        onClick={() => void handleExplore(flash)}
                      >
                        <Compass size={13} aria-hidden="true" />
                        {isBusy ? '进入中…' : hasSession ? '继续探索' : '一键探索'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </Dialog>
  );
}
