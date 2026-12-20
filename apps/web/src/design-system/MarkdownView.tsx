import { Fragment, useMemo, type ReactNode } from 'react';
import {
  parseMarkdownBlocks,
  type MarkdownBlockNode,
  type MarkdownInlineNode,
} from './markdown-parser';

export interface MarkdownViewProps {
  content: string;
  compact?: boolean;
  className?: string;
}

function renderInline(nodes: MarkdownInlineNode[], keyPrefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (node.type) {
      case 'text':
        return <Fragment key={key}>{node.value}</Fragment>;
      case 'code':
        return (
          <code key={key} className="loop-md__inline-code">
            {node.value}
          </code>
        );
      case 'strong':
        return <strong key={key}>{renderInline(node.children, key)}</strong>;
      case 'em':
        return <em key={key}>{renderInline(node.children, key)}</em>;
      case 'del':
        return <del key={key}>{renderInline(node.children, key)}</del>;
      case 'link':
        return (
          <a
            key={key}
            href={node.href}
            className="loop-md__link"
            target="_blank"
            rel="noopener noreferrer"
          >
            {renderInline(node.children, key)}
          </a>
        );
    }
  });
}

function renderBlocks(blocks: MarkdownBlockNode[], keyPrefix: string): ReactNode[] {
  return blocks.map((block, index) => {
    const key = `${keyPrefix}-b${index}`;
    switch (block.type) {
      case 'heading': {
        const children = renderInline(block.children, key);
        const cls = `loop-md__h loop-md__h${block.level}`;
        if (block.level === 1) return <h1 key={key} className={cls}>{children}</h1>;
        if (block.level === 2) return <h2 key={key} className={cls}>{children}</h2>;
        if (block.level === 3) return <h3 key={key} className={cls}>{children}</h3>;
        if (block.level === 4) return <h4 key={key} className={cls}>{children}</h4>;
        if (block.level === 5) return <h5 key={key} className={cls}>{children}</h5>;
        return <h6 key={key} className={cls}>{children}</h6>;
      }
      case 'code':
        return (
          <div key={key} className="loop-md__code-block">
            {block.lang ? <span className="loop-md__code-lang">{block.lang}</span> : null}
            <pre className="loop-md__pre">
              <code>{block.value}</code>
            </pre>
          </div>
        );
      case 'blockquote':
        return (
          <blockquote key={key} className="loop-md__quote">
            {renderBlocks(block.blocks, key)}
          </blockquote>
        );
      case 'list':
        return block.ordered ? (
          <ol key={key} className="loop-md__list is-ordered">
            {block.items.map((item, itemIdx) => (
              <li key={`${key}-li${itemIdx}`}>{renderInline(item, `${key}-li${itemIdx}`)}</li>
            ))}
          </ol>
        ) : (
          <ul key={key} className="loop-md__list">
            {block.items.map((item, itemIdx) => (
              <li key={`${key}-li${itemIdx}`}>{renderInline(item, `${key}-li${itemIdx}`)}</li>
            ))}
          </ul>
        );
      case 'table':
        return (
          <div key={key} className="loop-md__table-wrap">
            <table className="loop-md__table">
              <thead>
                <tr>
                  {block.headers.map((cell, ci) => (
                    <th key={`${key}-th${ci}`}>{renderInline(cell, `${key}-th${ci}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, ri) => (
                  <tr key={`${key}-tr${ri}`}>
                    {row.map((cell, ci) => (
                      <td key={`${key}-td${ri}-${ci}`}>
                        {renderInline(cell, `${key}-td${ri}-${ci}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      case 'hr':
        return <hr key={key} className="loop-md__hr" />;
      case 'paragraph':
        return (
          <p key={key} className="loop-md__p">
            {block.lines.map((lineNodes, li) => (
              <Fragment key={`${key}-ln${li}`}>
                {li > 0 ? <br /> : null}
                {renderInline(lineNodes, `${key}-ln${li}`)}
              </Fragment>
            ))}
          </p>
        );
    }
  });
}

/**
 * 安全的 React Markdown 渲染组件：
 * - 纯 React 元素渲染，不注入原始 HTML 字符串
 * - 链接仅放行 http/https
 * - 支持流式输出中未闭合的围栏代码块
 */
export function MarkdownView({ content, compact = false, className }: MarkdownViewProps) {
  const blocks = useMemo(() => parseMarkdownBlocks(content || ''), [content]);
  const cls = ['loop-md', compact ? 'is-compact' : '', className ?? ''].filter(Boolean).join(' ');
  return <div className={cls}>{renderBlocks(blocks, 'md')}</div>;
}
