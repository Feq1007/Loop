import { describe, expect, it } from 'vitest';
import {
  isSafeHttpUrl,
  parseMarkdownBlocks,
  parseMarkdownInline,
} from '../src/design-system/markdown-parser';

describe('safe markdown parser', () => {
  it('parses headings, lists, blockquotes, hr, tables and fenced code blocks', () => {
    const md = [
      '## 核心结论',
      '',
      '这是一个**加粗**、*斜体*、~~删除~~与 `inline_code` 示例，附带 [GitHub](https://github.com/Feq1007/Loop)。',
      '',
      '- 项目一',
      '- 项目二',
      '',
      '1. 第一步',
      '2. 第二步',
      '',
      '> 引用内容',
      '',
      '---',
      '',
      '| 文件 | 类型 |',
      '| --- | --- |',
      '| index.html | 入口 |',
      '',
      '```ts',
      'const ok = true;',
      '```',
    ].join('\n');

    const blocks = parseMarkdownBlocks(md);
    expect(blocks.map((b) => b.type)).toEqual([
      'heading',
      'paragraph',
      'list',
      'list',
      'blockquote',
      'hr',
      'table',
      'code',
    ]);

    const heading = blocks[0];
    expect(heading.type === 'heading' && heading.level).toBe(2);

    const para = blocks[1];
    expect(para.type).toBe('paragraph');
    if (para.type === 'paragraph') {
      const types = para.lines[0].map((n) => n.type);
      expect(types).toContain('strong');
      expect(types).toContain('em');
      expect(types).toContain('del');
      expect(types).toContain('code');
      expect(types).toContain('link');
    }

    const table = blocks[6];
    expect(table.type).toBe('table');
    if (table.type === 'table') {
      expect(table.headers.length).toBe(2);
      expect(table.rows.length).toBe(1);
    }

    const code = blocks[7];
    expect(code.type).toBe('code');
    if (code.type === 'code') {
      expect(code.lang).toBe('ts');
      expect(code.value).toBe('const ok = true;');
    }
  });

  it('handles unclosed fenced code blocks during streaming gracefully', () => {
    const blocks = parseMarkdownBlocks('说明\n```json\n{"a": 1');
    expect(blocks.length).toBe(2);
    expect(blocks[1]).toEqual({ type: 'code', lang: 'json', value: '{"a": 1' });
  });

  it('neutralizes unsafe link schemes and leaves raw HTML as plain text', () => {
    expect(isSafeHttpUrl('https://github.com/Feq1007/Loop')).toBe(true);
    expect(isSafeHttpUrl('http://127.0.0.1:5173')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);

    const nodes = parseMarkdownInline(
      '[bad](javascript:alert(1)) [data](data:text/html,hi) <script>alert(1)</script>'
    );
    expect(nodes.some((n) => n.type === 'link')).toBe(false);
    const joinedText = nodes.map((n) => (n.type === 'text' ? n.value : '')).join('');
    expect(joinedText).toContain('bad');
    expect(joinedText).toContain('<script>alert(1)</script>');
  });
});
