import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Pencil, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { api } from '../api/client';
import { errorMessage, formatDateTime } from '../lib/format';
import { useUiStore } from '../stores/ui-store';
import './review-memory.css';

type Memory = Awaited<ReturnType<typeof api.listMemories>>[number];
export type MemoryTypeFilter = 'all' | 'working' | 'episodic' | 'semantic' | 'procedural';
export type MemorySort = 'newest' | 'oldest' | 'conf';

export const MEMORY_KIND: Record<string, { label: string; cls: string }> = {
  working: { label: '工作', cls: 'pref' },
  episodic: { label: '情景', cls: 'decision' },
  semantic: { label: '语义', cls: 'lesson' },
  procedural: { label: '程序', cls: 'fact' },
};

export function filterMemories(
  memories: Memory[],
  type: MemoryTypeFilter,
  query: string,
  sort: MemorySort
): Memory[] {
  const needle = query.trim().toLowerCase();
  return memories
    .filter((memory) => (type === 'all' ? true : memory.type === type))
    .filter((memory) =>
      needle
        ? `${memory.content} ${memory.sourceType} ${memory.sourceId ?? ''} ${memory.scope}`
            .toLowerCase()
            .includes(needle)
        : true
    )
    .sort((a, b) => {
      if (sort === 'conf') return b.confidence - a.confidence;
      if (sort === 'oldest') return a.createdAt.localeCompare(b.createdAt);
      return b.createdAt.localeCompare(a.createdAt);
    });
}

function sourceLabel(memory: Memory): string {
  const source = memory.sourceId ? `${memory.sourceType} · ${memory.sourceId}` : memory.sourceType;
  return source;
}

export function MemoryPage() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);
  const [type, setType] = useState<MemoryTypeFilter>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<MemorySort>('newest');
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAll, setBusyAll] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const memoriesQuery = useQuery({
    queryKey: ['memories', 'all'],
    queryFn: () => api.listMemories(''),
    refetchInterval: 30_000,
  });

  const memories = useMemo(() => memoriesQuery.data ?? [], [memoriesQuery.data]);
  const pending = useMemo(
    () => memories.filter((memory) => memory.confirmationStatus === 'inferred'),
    [memories]
  );
  const confirmed = useMemo(
    () => memories.filter((memory) => memory.confirmationStatus === 'user_confirmed'),
    [memories]
  );
  const filtered = useMemo(
    () => filterMemories(confirmed, type, query, sort),
    [confirmed, query, sort, type]
  );

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['memories'] }),
      queryClient.invalidateQueries({ queryKey: ['review-metrics'] }),
      queryClient.invalidateQueries({ queryKey: ['global-search'] }),
    ]);
  };

  const decide = async (memory: Memory, action: 'confirm' | 'reject') => {
    if (busyId) return;
    setBusyId(memory.id);
    setError(null);
    try {
      await api.confirmMemory(memory.id, { action });
      await invalidate();
      pushToast({
        title: action === 'confirm' ? '已确认记住' : '已忽略候选',
        body: memory.content.slice(0, 60),
        tone: action === 'confirm' ? 'ok' : 'warn',
      });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusyId(null);
    }
  };

  const confirmAll = async () => {
    if (busyAll || pending.length === 0) return;
    setBusyAll(true);
    setError(null);
    try {
      for (const memory of pending) {
        await api.confirmMemory(memory.id, { action: 'confirm' });
      }
      await invalidate();
      pushToast({ title: '已全部确认', body: `${pending.length} 条候选记忆`, tone: 'ok' });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusyAll(false);
    }
  };

  const saveEdit = async (memory: Memory) => {
    const nextContent = editText.trim();
    if (!nextContent) {
      setError('记忆内容不能为空');
      return;
    }
    if (busyId) return;
    setBusyId(memory.id);
    setError(null);
    try {
      await api.correctMemory(memory.id, { newContent: nextContent });
      await invalidate();
      setEditingId(null);
      setEditText('');
      pushToast({ title: '记忆已纠正', body: memory.id, tone: 'ok' });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (memory: Memory) => {
    if (busyId) return;
    if (typeof window !== 'undefined' && !window.confirm('删除这条已确认记忆？此操作不可撤销。')) return;
    setBusyId(memory.id);
    setError(null);
    try {
      await api.deleteMemory(memory.id);
      await invalidate();
      pushToast({ title: '记忆已删除', body: memory.content.slice(0, 60), tone: 'warn' });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusyId(null);
    }
  };

  const memoryActions = (memory: Memory, className: string) => (
    <div className={className}>
      {editingId === memory.id ? (
        <div className="mem-edit">
          <textarea
            value={editText}
            onChange={(event) => setEditText(event.target.value)}
            aria-label="纠正记忆内容"
            rows={3}
          />
          <div className="mem-edit-actions">
            <button
              type="button"
              className="btn btn-ghost sm"
              onClick={() => {
                setEditingId(null);
                setEditText('');
              }}
              disabled={busyId === memory.id}
            >
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary sm"
              onClick={() => void saveEdit(memory)}
              disabled={busyId === memory.id}
            >
              保存
            </button>
          </div>
        </div>
      ) : (
        <>
          <button
            type="button"
            className="btn btn-ghost sm"
            onClick={() => {
              setEditingId(memory.id);
              setEditText(memory.content);
            }}
            disabled={Boolean(busyId)}
          >
            <Pencil size={12} aria-hidden="true" /> 纠正
          </button>
          <button
            type="button"
            className="btn btn-ghost sm"
            onClick={() => void remove(memory)}
            disabled={Boolean(busyId)}
          >
            <Trash2 size={12} aria-hidden="true" /> 删除
          </button>
        </>
      )}
    </div>
  );

  return (
    <section className="page hub-page" data-page="memory">
      <div className="page-head">
        <div>
          <p className="eyebrow">长期记忆 · 仅保存你确认过的内容</p>
          <h1 className="h1">
            关于你，我记住了 <em className="hl">{confirmed.length}</em> 件事。
          </h1>
        </div>
        <div className="page-head-actions">
          <button type="button" className="btn btn-ghost sm" onClick={() => void memoriesQuery.refetch()}>
            <RefreshCw size={13} aria-hidden="true" /> 刷新
          </button>
        </div>
      </div>

      {error ? (
        <p className="review-error" role="alert">
          {error}
        </p>
      ) : null}
      {memoriesQuery.isError ? (
        <p className="review-error" role="alert">
          记忆读取失败：{errorMessage(memoriesQuery.error)}
        </p>
      ) : null}

      <div className="mem-inbox">
        <div className="block-head">
          <h3>
            <span className="pulse-dot" aria-hidden="true" />
            待确认 · 来自会话与复盘候选
          </h3>
          <div className="mem-inbox-tools">
            <small className="muted">AI 提议，你说了算</small>
            <button
              type="button"
              className="btn btn-ghost sm"
              onClick={() => void confirmAll()}
              disabled={busyAll || pending.length === 0}
            >
              {busyAll ? '确认中…' : `全部确认${pending.length > 0 ? ` (${pending.length})` : ''}`}
            </button>
          </div>
        </div>
        {memoriesQuery.isPending ? (
          <p className="muted">正在读取记忆候选…</p>
        ) : pending.length === 0 ? (
          <div className="inbox-empty">
            <span className="pill ok">已清空</span>
            <p className="muted">当前没有待确认的记忆候选；新的候选会由会话或复盘写入这里。</p>
          </div>
        ) : (
          <ul className="inbox-list">
            {pending.map((memory) => {
              const kind = MEMORY_KIND[memory.type] ?? { label: memory.type, cls: 'fact' };
              return (
                <li key={memory.id} className="inbox-item">
                  <span className={`kind ${kind.cls}`}>{kind.label}</span>
                  <p>{memory.content}</p>
                  <small>
                    来自 {sourceLabel(memory)} · {formatDateTime(memory.createdAt)} · 置信度{' '}
                    {Math.round(memory.confidence * 100)}%
                  </small>
                  <div className="inbox-actions">
                    <button
                      type="button"
                      className="btn btn-ghost sm"
                      onClick={() => void decide(memory, 'reject')}
                      disabled={busyId === memory.id || busyAll}
                    >
                      <X size={12} aria-hidden="true" /> 忽略
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary sm"
                      onClick={() => void decide(memory, 'confirm')}
                      disabled={busyId === memory.id || busyAll}
                    >
                      <Check size={12} aria-hidden="true" /> 确认记住
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="exec-toolbar mem-toolbar">
        <div className="seg" role="group" aria-label="记忆类型">
          {(
            [
              ['all', '全部'],
              ['working', '工作'],
              ['episodic', '情景'],
              ['semantic', '语义'],
              ['procedural', '程序'],
            ] as Array<[MemoryTypeFilter, string]>
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={type === value ? 'is-active' : ''}
              aria-pressed={type === value}
              onClick={() => setType(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mem-toolbar-right">
          <div className="exec-search-box" style={{ minWidth: 170, maxWidth: 240 }}>
            <Search size={14} aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索记忆内容或来源…"
              aria-label="搜索记忆"
              autoComplete="off"
            />
          </div>
          <select
            className="exec-sel"
            aria-label="记忆排序"
            value={sort}
            onChange={(event) => setSort(event.target.value as MemorySort)}
          >
            <option value="newest">时间最新 ↓</option>
            <option value="oldest">时间最早 ↑</option>
            <option value="conf">置信度最高</option>
          </select>
          <div className="seg" role="group" aria-label="记忆视图">
            <button
              type="button"
              className={view === 'grid' ? 'is-active' : ''}
              aria-pressed={view === 'grid'}
              onClick={() => setView('grid')}
            >
              卡片
            </button>
            <button
              type="button"
              className={view === 'list' ? 'is-active' : ''}
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
            >
              列表
            </button>
          </div>
        </div>
      </div>

      {memoriesQuery.isPending ? (
        <p className="muted">正在读取已确认记忆…</p>
      ) : filtered.length === 0 ? (
        <div className="block" style={{ padding: 'var(--s-6)', textAlign: 'center' }}>
          <p className="muted" style={{ margin: 0 }}>
            {confirmed.length === 0
              ? '还没有已确认的记忆。先在待确认区确认一条候选。'
              : '没有符合当前筛选条件的记忆。'}
          </p>
        </div>
      ) : view === 'grid' ? (
        <div className="mem-grid">
          {filtered.map((memory) => {
            const kind = MEMORY_KIND[memory.type] ?? { label: memory.type, cls: 'fact' };
            return (
              <article key={memory.id} className="mem-card">
                <div className="mem-card-top">
                  <span className={`kind ${kind.cls}`}>{kind.label}</span>
                  <span className="mem-card-date">{formatDateTime(memory.createdAt)}</span>
                </div>
                {editingId === memory.id ? (
                  memoryActions(memory, 'mem-card-reveal is-editing')
                ) : (
                  <>
                    <p>{memory.content}</p>
                    <small className="muted">
                      {sourceLabel(memory)} · 置信度 {Math.round(memory.confidence * 100)}%
                    </small>
                    <div className="mem-card-reveal mem-card-actions">
                      {memoryActions(memory, 'mem-card-actions')}
                    </div>
                  </>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="mem-grid is-list">
          {filtered.map((memory) => {
            const kind = MEMORY_KIND[memory.type] ?? { label: memory.type, cls: 'fact' };
            return (
              <article key={memory.id} className={`mem-row ${editingId === memory.id ? 'is-editing' : ''}`}>
                <span className={`kind ${kind.cls}`}>{kind.label}</span>
                {editingId === memory.id ? (
                  memoryActions(memory, 'mem-row-actions')
                ) : (
                  <>
                    <p>{memory.content}</p>
                    <span className="mem-row-src">
                      {sourceLabel(memory)}
                    </span>
                    <span className="mem-row-ts">{formatDateTime(memory.createdAt)}</span>
                    {memoryActions(memory, 'mem-row-actions')}
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
