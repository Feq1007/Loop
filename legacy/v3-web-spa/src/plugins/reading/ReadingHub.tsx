import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Search, Plus, Quote } from 'lucide-react';
import { api } from '../../api/client';
import { useUiStore } from '../../stores/ui-store';

export default function ReadingHub() {
  const queryClient = useQueryClient();
  const pushToast = useUiStore((s) => s.pushToast);

  const [query, setQuery] = useState('');
  const [submittedQ, setSubmittedQ] = useState('');

  const [srcTitle, setSrcTitle] = useState('');
  const [srcAuthor, setSrcAuthor] = useState('');
  const [srcLocator, setSrcLocator] = useState('第 1 章 · 核心摘录');
  const [srcContent, setSrcContent] = useState('');

  const { data: overview } = useQuery({
    queryKey: ['knowledge-overview'],
    queryFn: api.getKnowledgeOverview,
  });

  const { data: hits = [], isFetching } = useQuery({
    queryKey: ['knowledge-search', submittedQ],
    queryFn: () => api.searchKnowledge(submittedQ),
  });

  const indexMut = useMutation({
    mutationFn: () =>
      api.indexKnowledgeSource({
        sourceType: 'book',
        title: srcTitle.trim(),
        author: srcAuthor.trim() || undefined,
        chunks: srcContent
          .split(/\n{2,}/)
          .map((c) => c.trim())
          .filter(Boolean)
          .map((content, i) => ({
            locator: i === 0 ? srcLocator.trim() || '摘录 #1' : `${srcLocator.trim() || '摘录'} #${i + 1}`,
            content,
          })),
      }),
    onSuccess: () => {
      setSrcTitle('');
      setSrcAuthor('');
      setSrcContent('');
      void queryClient.invalidateQueries({ queryKey: ['knowledge-overview'] });
      void queryClient.invalidateQueries({ queryKey: ['knowledge-search'] });
      pushToast({ title: '书摘与知识切片已写入 SQLite FTS5 索引', tone: 'pine' });
    },
    onError: (err) => pushToast({ title: '索引失败', body: (err as Error).message, tone: 'terra' }),
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="wp-grid-3">
        <div className="wp-kpi">
          <div className="wp-kpi-label">已入库书籍与资料</div>
          <div className="wp-kpi-val">{overview?.totalSources ?? 0}</div>
        </div>
        <div className="wp-kpi">
          <div className="wp-kpi-label">FTS5 原文定位切片</div>
          <div className="wp-kpi-val" style={{ color: 'var(--pine)' }}>
            {overview?.totalChunks ?? 0}
          </div>
        </div>
        <div className="wp-kpi">
          <div className="wp-kpi-label">检索引擎</div>
          <div className="wp-kpi-val" style={{ fontSize: 16 }}>SQLite FTS5 + Locator</div>
        </div>
      </div>

      {/* FTS5 Search Bar */}
      <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14.5 }}>
          <Search size={15} color="var(--cobalt)" /> 原文定位全文检索（带章节 / 段落 Locator 溯源）
        </strong>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            style={{ flex: 1 }}
            placeholder="输入关键词检索书摘与笔记切片（如：原则 / 架构 / 复利）..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && setSubmittedQ(query.trim())}
          />
          <button
            className="wp-btn wp-btn-cobalt"
            onClick={() => setSubmittedQ(query.trim())}
          >
            {isFetching ? '检索中...' : 'FTS5 检索'}
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {hits.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
              暂无匹配切片，可在下方录入新的阅读笔记与书摘。
            </div>
          ) : (
            hits.map((h) => (
              <div key={h.chunkId} className="wp-card-warm" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: 13 }}>
                    <Quote size={12} style={{ marginRight: 5, verticalAlign: -1 }} />
                    《{h.sourceTitle}》{h.author ? ` · ${h.author}` : ''}
                  </strong>
                  <span className="wp-badge wp-badge-cobalt">{h.locator || '原文片段'}</span>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--ink)', lineHeight: 1.6 }}>{h.snippet}</div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="wp-grid-2">
        {/* Recent Sources */}
        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14.5 }}>
            <BookOpen size={15} color="var(--terra)" /> 书库与资料清单
          </strong>
          {(overview?.recentSources || []).length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>暂无已索引书源</div>
          ) : (
            (overview?.recentSources || []).map((s) => (
              <div key={s.id} className="wp-row">
                <div>
                  <strong style={{ fontSize: 13 }}>{s.title}</strong>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                    {s.author || '未知作者'} · {s.createdAt.slice(0, 10)}
                  </div>
                </div>
                <span className="wp-badge wp-badge-muted">{s.sourceType}</span>
              </div>
            ))
          )}
        </div>

        {/* Add Knowledge Source */}
        <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <strong style={{ fontSize: 14.5 }}>新增书摘 / 精读切片入库</strong>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              style={{ flex: 2 }}
              placeholder="书名 / 论文标题"
              value={srcTitle}
              onChange={(e) => setSrcTitle(e.target.value)}
            />
            <input
              style={{ flex: 1 }}
              placeholder="作者（可选）"
              value={srcAuthor}
              onChange={(e) => setSrcAuthor(e.target.value)}
            />
          </div>
          <input
            placeholder="定位标识 Locator（如：第 3 章 P.88）"
            value={srcLocator}
            onChange={(e) => setSrcLocator(e.target.value)}
          />
          <textarea
            rows={5}
            placeholder="粘贴高密度摘录或笔记（空行自动分段为多条 FTS5 切片）..."
            value={srcContent}
            onChange={(e) => setSrcContent(e.target.value)}
          />
          <button
            className="wp-btn wp-btn-primary"
            disabled={!srcTitle.trim() || !srcContent.trim() || indexMut.isPending}
            onClick={() => indexMut.mutate()}
          >
            <Plus size={14} /> 写入 FTS5 知识库
          </button>
        </div>
      </div>
    </div>
  );
}
