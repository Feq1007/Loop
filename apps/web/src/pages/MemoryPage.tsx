import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Pencil, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { api } from '../api/client';
import { Dialog, SegmentedControl, SelectMenu } from '../design-system';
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

const PROFILE_PRESETS: Array<{
  label: string;
  type: 'working' | 'episodic' | 'semantic' | 'procedural';
  scope: string;
  hint: string;
}> = [
  {
    label: '兴趣与爱好',
    type: 'semantic',
    scope: 'interests',
    hint: '例如：周末喜欢摄影与徒步，长期关注开源效率工具与科技纪录片。',
  },
  {
    label: '工作节奏与习惯',
    type: 'procedural',
    scope: 'global',
    hint: '例如：工作日晚上 19:30 后适合深度开发；每次专注 45 分钟休息 10 分钟。',
  },
  {
    label: '原则与雷区',
    type: 'procedural',
    scope: 'global',
    hint: '例如：所有删除或修改排期的动作必须经过我审批；不要把下午全部排满。',
  },
  {
    label: '长期目标偏好',
    type: 'semantic',
    scope: 'global',
    hint: '例如：现阶段优先保证主线产品迭代和运动习惯，零散探索靠后排。',
  },
];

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
  const [correctTarget, setCorrectTarget] = useState<Memory | null>(null);
  const [correctText, setCorrectText] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Memory | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createType, setCreateType] = useState<'working' | 'episodic' | 'semantic' | 'procedural'>('semantic');
  const [createScope, setCreateScope] = useState('global');
  const [createContent, setCreateContent] = useState('');
  const [createHint, setCreateHint] = useState(
    '例如：工作日晚上 19:30 后更适合做深度开发；所有删除操作必须经过我确认。'
  );
  const [createBusy, setCreateBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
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

  const openCorrect = (memory: Memory) => {
    if (busyId) return;
    setDialogError(null);
    setCorrectTarget(memory);
    setCorrectText(memory.content);
  };

  const closeCorrect = () => {
    if (correctTarget && busyId === correctTarget.id) return;
    setCorrectTarget(null);
    setCorrectText('');
    setDialogError(null);
  };

  const saveEdit = async (memory: Memory) => {
    const nextContent = correctText.trim();
    if (!nextContent) {
      setDialogError('记忆内容不能为空');
      return;
    }
    if (busyId) return;
    setBusyId(memory.id);
    setDialogError(null);
    try {
      await api.correctMemory(memory.id, { newContent: nextContent });
      await invalidate();
      setCorrectTarget(null);
      setCorrectText('');
      pushToast({ title: '记忆已纠正', body: memory.id, tone: 'ok' });
    } catch (cause) {
      setDialogError(errorMessage(cause));
    } finally {
      setBusyId(null);
    }
  };

  const openDelete = (memory: Memory) => {
    if (busyId) return;
    setDialogError(null);
    setDeleteTarget(memory);
  };

  const closeDelete = () => {
    if (deleteTarget && busyId === deleteTarget.id) return;
    setDeleteTarget(null);
    setDialogError(null);
  };

  const closeCreate = () => {
    if (createBusy) return;
    setCreateOpen(false);
    setCreateContent('');
    setDialogError(null);
  };

  const saveCreate = async () => {
    const content = createContent.trim();
    if (!content) {
      setDialogError('请输入记忆内容');
      return;
    }
    if (createBusy) return;
    setCreateBusy(true);
    setDialogError(null);
    try {
      await api.createMemory({
        content,
        type: createType,
        scope: createScope,
      });
      await invalidate();
      setCreateOpen(false);
      setCreateContent('');
      pushToast({ title: '已保存长期记忆', body: content.slice(0, 60), tone: 'ok' });
    } catch (cause) {
      setDialogError(errorMessage(cause));
    } finally {
      setCreateBusy(false);
    }
  };

  const remove = async (memory: Memory) => {
    if (busyId) return;
    setBusyId(memory.id);
    setDialogError(null);
    try {
      await api.deleteMemory(memory.id);
      await invalidate();
      setDeleteTarget(null);
      pushToast({ title: '记忆已删除', body: memory.content.slice(0, 60), tone: 'warn' });
    } catch (cause) {
      setDialogError(errorMessage(cause));
    } finally {
      setBusyId(null);
    }
  };

  const memoryActions = (memory: Memory, className: string) => (
    <div className={className}>
      <button
        type="button"
        className="btn btn-ghost sm"
        onClick={() => openCorrect(memory)}
        disabled={Boolean(busyId)}
      >
        <Pencil size={12} aria-hidden="true" /> 纠正
      </button>
      <button
        type="button"
        className="btn btn-ghost sm"
        onClick={() => openDelete(memory)}
        disabled={Boolean(busyId)}
      >
        <Trash2 size={12} aria-hidden="true" /> 删除
      </button>
    </div>
  );

  const correctBusy = Boolean(correctTarget && busyId === correctTarget.id);
  const deleteBusy = Boolean(deleteTarget && busyId === deleteTarget.id);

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
          <button
            type="button"
            className="btn btn-primary sm"
            onClick={() => {
              setDialogError(null);
              setCreateOpen(true);
            }}
          >
            <Plus size={13} aria-hidden="true" /> 录入记忆
          </button>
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
        <SegmentedControl
          ariaLabel="记忆类型"
          value={type}
          onChange={setType}
          options={
            [
              ['all', '全部'],
              ['working', '工作'],
              ['episodic', '情景'],
              ['semantic', '语义'],
              ['procedural', '程序'],
            ] as Array<[MemoryTypeFilter, string]>
          }
        />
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
          <SelectMenu
            variant="pill"
            align="end"
            ariaLabel="记忆排序"
            value={sort}
            onChange={(value) => setSort(value as MemorySort)}
            options={[
              { value: 'newest', label: '时间最新 ↓' },
              { value: 'oldest', label: '时间最早 ↑' },
              { value: 'conf', label: '置信度最高' },
            ]}
          />
          <SegmentedControl
            ariaLabel="记忆视图"
            value={view}
            onChange={setView}
            options={
              [
                ['grid', '卡片'],
                ['list', '列表'],
              ] as Array<[typeof view, string]>
            }
          />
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
                <p>{memory.content}</p>
                <small className="muted">
                  {sourceLabel(memory)} · 置信度 {Math.round(memory.confidence * 100)}%
                </small>
                <div className="mem-card-reveal mem-card-actions">
                  {memoryActions(memory, 'mem-card-actions')}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="mem-grid is-list">
          {filtered.map((memory) => {
            const kind = MEMORY_KIND[memory.type] ?? { label: memory.type, cls: 'fact' };
            return (
              <article key={memory.id} className="mem-row">
                <span className={`kind ${kind.cls}`}>{kind.label}</span>
                <p>{memory.content}</p>
                <span className="mem-row-src">
                  {sourceLabel(memory)}
                </span>
                <span className="mem-row-ts">{formatDateTime(memory.createdAt)}</span>
                {memoryActions(memory, 'mem-row-actions')}
              </article>
            );
          })}
        </div>
      )}

      <Dialog
        open={createOpen}
        onClose={closeCreate}
        title="手动录入长期记忆"
        description="录入后直接作为已确认记忆保存，可在后续探索、排期与副驾驶对话中被引用。"
        size="md"
        dismissible={!createBusy}
      >
        <div className="loop-form-grid">
          <div className="loop-field">
            <span className="loop-field__label">快捷画像分类</span>
            <div className="mem-preset-row">
              {PROFILE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className="loop-chip"
                  onClick={() => {
                    setCreateType(preset.type);
                    setCreateScope(preset.scope);
                    setCreateHint(preset.hint);
                  }}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 'var(--s-3)' }}>
            <div className="loop-field">
              <span className="loop-field__label">记忆类型</span>
              <SelectMenu
                variant="field"
                ariaLabel="记忆类型"
                value={createType}
                onChange={(val) => setCreateType(val as typeof createType)}
                options={[
                  { value: 'semantic', label: '语义 · 事实与偏好' },
                  { value: 'procedural', label: '程序 · 规则与习惯' },
                  { value: 'working', label: '工作 · 当前上下文' },
                  { value: 'episodic', label: '情景 · 关键经历' },
                ]}
              />
            </div>
            <div className="loop-field">
              <span className="loop-field__label">适用范围</span>
              <SelectMenu
                variant="field"
                ariaLabel="适用范围"
                value={createScope}
                onChange={setCreateScope}
                options={[
                  { value: 'global', label: '全局' },
                  { value: 'interests', label: '兴趣与爱好' },
                  { value: 'reading', label: '阅读与学习' },
                  { value: 'dev-studio', label: '开发计划' },
                  { value: 'video-studio', label: '视频制作' },
                  { value: 'growth', label: '个人成长' },
                ]}
              />
            </div>
          </div>
          <label className="loop-field">
            <span className="loop-field__label">记忆内容</span>
            <textarea
              className="loop-textarea"
              value={createContent}
              onChange={(event) => setCreateContent(event.target.value)}
              placeholder={createHint}
              rows={4}
              maxLength={2000}
              data-autofocus
              aria-label="新记忆内容"
            />
          </label>
          {dialogError ? (
            <p className="loop-field__error" role="alert">
              {dialogError}
            </p>
          ) : null}
          <div className="loop-actions" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="loop-btn loop-btn--ghost"
              onClick={closeCreate}
              disabled={createBusy}
            >
              取消
            </button>
            <button
              type="button"
              className="loop-btn loop-btn--primary"
              onClick={() => void saveCreate()}
              disabled={createBusy || !createContent.trim()}
            >
              {createBusy ? '保存中…' : '保存记忆'}
            </button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={correctTarget !== null}
        onClose={closeCorrect}
        title="纠正这条记忆"
        description="修改后会以你确认过的内容保存为长期记忆，之后的对话与检索都会使用新内容。"
        size="md"
        dismissible={!correctBusy}
      >
        <label className="loop-field">
          <span className="loop-field__label">记忆内容</span>
          <textarea
            className="loop-textarea"
            value={correctText}
            onChange={(event) => setCorrectText(event.target.value)}
            rows={5}
            maxLength={2000}
            data-autofocus
            aria-label="纠正记忆内容"
          />
        </label>
        {dialogError ? (
          <p className="loop-field__error" role="alert">
            {dialogError}
          </p>
        ) : null}
        <div className="loop-actions">
          <button
            type="button"
            className="loop-btn loop-btn--ghost"
            onClick={closeCorrect}
            disabled={correctBusy}
          >
            取消
          </button>
          <button
            type="button"
            className="loop-btn loop-btn--primary"
            onClick={() => {
              if (correctTarget) void saveEdit(correctTarget);
            }}
            disabled={correctBusy}
          >
            {correctBusy ? '保存中…' : '保存修正'}
          </button>
        </div>
      </Dialog>

      <Dialog
        open={deleteTarget !== null}
        onClose={closeDelete}
        title="删除这条记忆？"
        description="删除后它不再参与之后的对话与检索，此操作不可撤销。"
        size="sm"
        dismissible={!deleteBusy}
      >
        {deleteTarget ? <p className="mem-delete-quote">{deleteTarget.content}</p> : null}
        {dialogError ? (
          <p className="loop-field__error" role="alert">
            {dialogError}
          </p>
        ) : null}
        <div className="loop-actions">
          <button
            type="button"
            className="loop-btn loop-btn--ghost"
            onClick={closeDelete}
            disabled={deleteBusy}
          >
            取消
          </button>
          <button
            type="button"
            className="loop-btn loop-btn--primary"
            onClick={() => {
              if (deleteTarget) void remove(deleteTarget);
            }}
            disabled={deleteBusy}
          >
            {deleteBusy ? '删除中…' : '确认删除'}
          </button>
        </div>
      </Dialog>
    </section>
  );
}
