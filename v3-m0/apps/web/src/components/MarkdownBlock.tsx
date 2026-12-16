import React from 'react';

interface Props {
  content: string;
  compact?: boolean;
}

/**
 * 轻量安全 Markdown 渲染器（纯 React 元素树，无 dangerouslySetInnerHTML，彻底防 XSS）
 */
export function MarkdownBlock({ content, compact = false }: Props) {
  const lines = (content || '').replace(/\r\n/g, '\n').split('\n');
  const elements: React.ReactNode[] = [];
  let inCode = false;
  let codeLines: string[] = [];

  const renderInline = (text: string): React.ReactNode[] => {
    const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return <strong key={idx}>{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        return (
          <code
            key={idx}
            style={{
              background: 'var(--surface-warm)',
              border: '1px solid var(--border)',
              borderRadius: 4,
              padding: '1px 5px',
              fontSize: '0.9em',
            }}
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  lines.forEach((line, idx) => {
    if (line.trim().startsWith('```')) {
      if (inCode) {
        elements.push(
          <pre key={`code-${idx}`} className="wp-code" style={{ margin: '8px 0' }}>
            {codeLines.join('\n')}
          </pre>
        );
        codeLines = [];
        inCode = false;
      } else {
        inCode = true;
      }
      return;
    }

    if (inCode) {
      codeLines.push(line);
      return;
    }

    if (!line.trim()) {
      elements.push(<div key={`sp-${idx}`} style={{ height: compact ? 4 : 8 }} />);
      return;
    }

    if (line.startsWith('### ')) {
      elements.push(
        <h4 key={idx} style={{ fontSize: compact ? 13 : 14.5, fontWeight: 700, marginTop: 8, marginBottom: 4 }}>
          {renderInline(line.slice(4))}
        </h4>
      );
      return;
    }

    if (line.startsWith('## ')) {
      elements.push(
        <h3 key={idx} style={{ fontSize: compact ? 14 : 16, fontWeight: 750, marginTop: 10, marginBottom: 4 }}>
          {renderInline(line.slice(3))}
        </h3>
      );
      return;
    }

    if (line.startsWith('# ')) {
      elements.push(
        <h2 key={idx} style={{ fontSize: compact ? 15 : 18, fontWeight: 800, marginTop: 10, marginBottom: 6 }}>
          {renderInline(line.slice(2))}
        </h2>
      );
      return;
    }

    if (/^[-*]\s+/.test(line.trim())) {
      const itemText = line.trim().replace(/^[-*]\s+/, '');
      elements.push(
        <div key={idx} style={{ display: 'flex', gap: 7, paddingLeft: 4, marginBottom: 3 }}>
          <span style={{ color: 'var(--terra)', fontWeight: 700 }}>•</span>
          <span>{renderInline(itemText)}</span>
        </div>
      );
      return;
    }

    if (line.trim().startsWith('> ')) {
      elements.push(
        <blockquote
          key={idx}
          style={{
            borderLeft: '3px solid var(--terra-border)',
            paddingLeft: 10,
            color: 'var(--ink-2)',
            margin: '6px 0',
          }}
        >
          {renderInline(line.trim().slice(2))}
        </blockquote>
      );
      return;
    }

    elements.push(
      <p key={idx} style={{ marginBottom: 3 }}>
        {renderInline(line)}
      </p>
    );
  });

  if (inCode && codeLines.length > 0) {
    elements.push(
      <pre key="code-tail" className="wp-code" style={{ margin: '8px 0' }}>
        {codeLines.join('\n')}
      </pre>
    );
  }

  return <div style={{ fontSize: compact ? 12.5 : 13.5, lineHeight: 1.6 }}>{elements}</div>;
}
