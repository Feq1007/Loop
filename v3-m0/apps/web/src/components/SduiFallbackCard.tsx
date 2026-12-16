import React from 'react';
import { buildVaultStreamUrl } from '../api/client';
import type { SduiBlock, SduiHubCard } from '../types/api';
import { MarkdownBlock } from './MarkdownBlock';

interface Props {
  card: SduiHubCard;
  onQuickAction?: (route: string, pluginId: string) => void;
  onOpenTask?: (taskId: string) => void;
}

/**
 * 通用 Server-Driven UI (SDUI) 渲染器
 * 当新插件未提供专属 React 懒加载工作区时，自动降级渲染标准声明式卡片。
 */
export function SduiFallbackCard({ card, onQuickAction, onOpenTask }: Props) {
  const renderBlock = (block: SduiBlock, idx: number) => {
    if (block.type === 'MetricRow' && Array.isArray(block.items)) {
      return (
        <div
          key={idx}
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${Math.min(4, Math.max(1, block.items.length))}, minmax(0, 1fr))`,
            gap: 10,
          }}
        >
          {block.items.map((item, i) => (
            <div key={i} className="wp-card-warm" style={{ textAlign: 'center', padding: '10px 8px' }}>
              <div style={{ fontSize: 18, fontWeight: 780, color: 'var(--ink)' }}>
                {String(item.value ?? '-')}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                {String(item.label ?? '')}
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (
      (block.type === 'TaskList' ||
        block.type === 'RecordList' ||
        block.type === 'SourceList' ||
        block.type === 'Checklist' ||
        block.type === 'Timeline') &&
      Array.isArray(block.items)
    ) {
      return (
        <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {block.title ? (
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-2)' }}>{block.title}</div>
          ) : null}
          {block.items.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>暂无数据</div>
          ) : (
            block.items.map((item, i) => {
              const clickable = block.type === 'TaskList' && typeof item.id === 'string' && onOpenTask;
              return (
                <div
                  key={i}
                  className={`wp-row ${clickable ? 'wp-row-clickable' : ''}`}
                  style={{ padding: '8px 10px' }}
                  onClick={() => {
                    if (clickable) onOpenTask(String(item.id));
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>
                      {item.code ? <span className="wp-badge wp-badge-muted" style={{ marginRight: 6 }}>{String(item.code)}</span> : null}
                      {String(item.title || item.note || item.category || item.text || JSON.stringify(item).slice(0, 60))}
                    </div>
                    {item.subtitle || item.date ? (
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                        {String(item.subtitle || item.date)}
                      </div>
                    ) : null}
                  </div>
                  {item.amount !== undefined ? (
                    <span className="wp-badge wp-badge-ochre">¥{String(item.amount)}</span>
                  ) : item.status ? (
                    <span className="wp-badge wp-badge-cobalt">{String(item.status)}</span>
                  ) : item.sourceType ? (
                    <span className="wp-badge wp-badge-muted">{String(item.sourceType)}</span>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      );
    }

    if (block.type === 'AudioPlayer' && block.url) {
      const src = block.url.startsWith('http') ? block.url : buildVaultStreamUrl(block.url);
      return (
        <div key={idx} className="wp-card-warm">
          {block.title ? <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>{block.title}</div> : null}
          <audio controls src={src} style={{ width: '100%' }} />
        </div>
      );
    }

    return (
      <div key={idx} className="wp-card-warm">
        <MarkdownBlock content={block.content || ''} compact />
      </div>
    );
  };

  return (
    <div className="wp-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div>
          <strong style={{ fontSize: 15.5 }}>{card.title}</strong>
          <span className="wp-badge wp-badge-muted" style={{ marginLeft: 8 }}>
            SDUI v{card.schemaVersion}
          </span>
        </div>
        <span className="wp-badge wp-badge-cobalt">{card.categoryDir || card.pluginId}</span>
      </div>

      {card.blocks.map(renderBlock)}

      {Array.isArray(card.quickActions) && card.quickActions.length > 0 ? (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 4 }}>
          {card.quickActions.map((act) => (
            <button
              key={act.id}
              className="wp-btn wp-btn-cobalt wp-btn-sm"
              onClick={() => onQuickAction?.(act.route, card.pluginId)}
            >
              {act.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
