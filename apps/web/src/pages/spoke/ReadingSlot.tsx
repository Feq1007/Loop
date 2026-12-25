import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookPlus, Brain, Search } from 'lucide-react';
import { api } from '../../api/client';
import { Dialog, SelectMenu } from '../../design-system';
import { errorMessage } from '../../lib/format';
import { useUiStore } from '../../stores/ui-store';
import type { SpokeSlotProps } from './SpokeSlotRegistry';
import { splitKnowledgeChunks } from './spoke-slot-utils';

const SOURCE_TYPE_FILTER_OPTIONS = [
  { value: 'all', label: '全部类型' },
  { value: 'book', label: '书籍' },
  { value: 'article', label: '文章' },
  { value: 'note', label: '笔记' },
];

const SOURCE_TYPE_CREATE_OPTIONS = [
  { value: 'book', label: '书籍' },
  { value: 'article', label: '文章' },
  { value: 'note', label: '笔记' },
];

export function ReadingSlot({ selectedItem, onRefresh }: SpokeSlotProps) {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);

  const [queryText, setQueryText] = useState('');
  const [sourceTypeFilter, setSourceTypeFilter] = useState('all');
  const [indexOpen, setIndexOpen] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [newAuthor, setNewAuthor] = useState('');
  const [newSourceType, setNewSourceType] = useState('book');
  const [newUrl, setNewUrl] = useState('');
  const [newRawText, setNewRawText] = useState('');

  const overviewQuery = useQuery({
    queryKey: ['knowledge-overview'],
    queryFn: api.getKnowledgeOverview,
    staleTime: 10_000,
  });

  const searchQuery = useQuery({
    queryKey: ['knowledge-search', queryText.trim(), sourceTypeFilter],
    queryFn: () => api.searchKnowledge(queryText.trim(), sourceTypeFilter),
    staleTime: 5_000,
  });

  const invalidate = () => {
    void Promise.all([
      queryClient.invalidateQueries({ queryKey: ['knowledge-overview'] }),
      queryClient.invalidateQueries({ queryKey: ['knowledge-search'] }),
      queryClient.invalidateQueries({ queryKey: ['spoke-workspace', 'reading'] }),
    ]);
    onRefresh();
  };

  const indexMutation = useMutation({
    mutationFn: () => {
      const title = newTitle.trim();
      if (!title) throw new Error('请输入书名或资料标题');
      const chunks = splitKnowledgeChunks(newRawText);
      if (chunks.length === 0) throw new Error('请输入至少一段书摘或笔记内容');
      return api.indexKnowledgeSource({
        title,
        author: newAuthor.trim() || undefined,
        sourceType: newSourceType,
        url: newUrl.trim() || undefined,
        linkedTaskId: selectedItem?.task.id,
        chunks,
      });
    },
    onSuccess: (src) => {
      setIndexOpen(false);
      setNewTitle('');
      setNewAuthor('');
      setNewUrl('');
      setNewRawText('');
      invalidate();
      pushToast({ title: '已入库并建立 FTS5 索引', body: src.title, tone: 'ok' });
    },
    onError: (err) => pushToast({ title: '入库失败', body: errorMessage(err), tone: 'err' }),
  });

  const proposeMemoryMutation = useMutation({
    mutationFn: (payload: { sourceId: string; title: string; locator: string | null; snippet: string }) =>
      api.proposeMemoryCandidate({
        scope: 'reading',
        type: 'semantic',
        content: `[${payload.title}${payload.locator ? ` · ${payload.locator}` : ''}] ${payload.snippet}`,
        sourceType: 'knowledge_chunk',
        sourceId: payload.sourceId,
        confidence: 0.8,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['memories'] });
      pushToast({
        title: '已送入 06 记忆沉淀收件箱',
        body: '确认后将在阅读与探索中按 Scope 自动检索',
        tone: 'ok',
      });
    },
    onError: (err) => pushToast({ title: '沉淀记忆失败', body: errorMessage(err), tone: 'err' }),
  });

  const overview = overviewQuery.data;
  const hits = searchQuery.data ?? [];

  const handleIndexSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    indexMutation.mutate();
  };

  return (
    <div className="spoke-slot">
      <header className="spoke-slot__head">
        <div>
          <span className="loop-eyebrow">Reading · 书库与 FTS5 知识库</span>
          <h2>原文定位检索与记忆沉淀</h2>
          <p>
            {overview
              ? `已入库 ${overview.totalSources} 本/篇 · 共 ${overview.totalChunks} 条可定位 FTS5 切片`
              : '正在加载书库统计…'}
          </p>
        </div>
        <button
          type="button"
          className="loop-btn loop-btn--primary sm"
          onClick={() => setIndexOpen(true)}
        >
          <BookPlus size={13} aria-hidden="true" />
          入库书摘与切片
        </button>
      </header>

      <div className="spoke-slot__columns">
        <div className="spoke-slot__box">
          <h3>FTS5 原文定位检索</h3>
          <div className="spoke-slot__row">
            <input
              className="loop-input"
              value={queryText}
              onChange={(event) => setQueryText(event.target.value)}
              placeholder="输入关键词检索书摘、观点或原文…"
            />
            <SelectMenu
              ariaLabel="来源类型筛选"
              value={sourceTypeFilter}
              onChange={setSourceTypeFilter}
              options={SOURCE_TYPE_FILTER_OPTIONS}
            />
            <Search size={14} aria-hidden="true" />
          </div>

          {hits.length === 0 ? (
            <div className="loop-empty">未检索到匹配的切片。可先点击右上角「入库书摘与切片」。</div>
          ) : (
            <div className="spoke-slot__list">
              {hits.map((hit) => (
                <article key={hit.chunkId} className="spoke-slot__item">
                  <div className="spoke-slot__item-head">
                    <strong>{hit.sourceTitle}</strong>
                    <span className="loop-tag">{hit.locator ?? '片段'}</span>
                  </div>
                  <div className="spoke-slot__item-meta">
                    {hit.sourceType}
                    {hit.author ? ` · ${hit.author}` : ''}
                  </div>
                  <div>{hit.snippet}</div>
                  <div>
                    <button
                      type="button"
                      className="loop-btn loop-btn--ghost sm"
                      disabled={proposeMemoryMutation.isPending}
                      onClick={() =>
                        proposeMemoryMutation.mutate({
                          sourceId: hit.sourceId,
                          title: hit.sourceTitle,
                          locator: hit.locator,
                          snippet: hit.snippet,
                        })
                      }
                    >
                      <Brain size={12} aria-hidden="true" />
                      沉淀为候选记忆
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        <div className="spoke-slot__box">
          <h3>近期入库书目 ({overview?.recentSources.length ?? 0})</h3>
          {(overview?.recentSources ?? []).length === 0 ? (
            <div className="loop-empty">书库暂空，入库后会在这里显示。</div>
          ) : (
            <div className="spoke-slot__list">
              {(overview?.recentSources ?? []).map((src) => (
                <article key={src.id} className="spoke-slot__item">
                  <div className="spoke-slot__item-head">
                    <strong>{src.title}</strong>
                    <span className="loop-tag">{src.sourceType}</span>
                  </div>
                  <div className="spoke-slot__item-meta">
                    {src.author || '未知作者'} · {src.parseStatus}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>

      <Dialog
        open={indexOpen}
        onClose={() => setIndexOpen(false)}
        title="入库书摘与 FTS5 切片"
        description="支持按二级标题（## 章节）或空行自动切分定位切片。"
        size="md"
        dismissible={!indexMutation.isPending}
      >
        <form className="loop-form-grid" onSubmit={handleIndexSubmit}>
          <label className="loop-field">
            <span className="loop-field__label">书名 / 资料标题</span>
            <input
              className="loop-input"
              value={newTitle}
              onChange={(event) => setNewTitle(event.target.value)}
              placeholder="例如：《原则》精读笔记"
              data-autofocus
            />
          </label>
          <div className="spoke-slot__row">
            <input
              className="loop-input"
              value={newAuthor}
              onChange={(event) => setNewAuthor(event.target.value)}
              placeholder="作者（可选）"
            />
            <SelectMenu
              ariaLabel="资料类型"
              value={newSourceType}
              onChange={setNewSourceType}
              options={SOURCE_TYPE_CREATE_OPTIONS}
            />
          </div>
          <label className="loop-field">
            <span className="loop-field__label">来源链接（可选）</span>
            <input
              className="loop-input"
              value={newUrl}
              onChange={(event) => setNewUrl(event.target.value)}
              placeholder="https://..."
            />
          </label>
          <label className="loop-field">
            <span className="loop-field__label">正文 / 摘录（自动切片）</span>
            <textarea
              className="loop-textarea"
              rows={6}
              value={newRawText}
              onChange={(event) => setNewRawText(event.target.value)}
              placeholder={'## 第 1 章\n核心观点与原文引用...\n\n## 第 2 章\n反例与边界...'}
            />
          </label>
          <div className="loop-actions">
            <button
              type="button"
              className="loop-btn loop-btn--ghost"
              onClick={() => setIndexOpen(false)}
              disabled={indexMutation.isPending}
            >
              取消
            </button>
            <button
              type="submit"
              className="loop-btn loop-btn--primary"
              disabled={indexMutation.isPending}
            >
              {indexMutation.isPending ? '索引中…' : '入库并建立索引'}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
