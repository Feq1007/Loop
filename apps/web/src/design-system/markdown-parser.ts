export type MarkdownInlineNode =
  | { type: 'text'; value: string }
  | { type: 'code'; value: string }
  | { type: 'strong'; children: MarkdownInlineNode[] }
  | { type: 'em'; children: MarkdownInlineNode[] }
  | { type: 'del'; children: MarkdownInlineNode[] }
  | { type: 'link'; href: string; children: MarkdownInlineNode[] };

export type MarkdownBlockNode =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; children: MarkdownInlineNode[] }
  | { type: 'code'; lang: string | null; value: string }
  | { type: 'blockquote'; blocks: MarkdownBlockNode[] }
  | { type: 'list'; ordered: boolean; items: MarkdownInlineNode[][] }
  | { type: 'table'; headers: MarkdownInlineNode[][]; rows: MarkdownInlineNode[][][] }
  | { type: 'hr' }
  | { type: 'paragraph'; lines: MarkdownInlineNode[][] };

/**
 * 仅允许 http / https 绝对链接，拒绝 javascript: / data: / vbscript: 等危险协议。
 */
export function isSafeHttpUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function pushText(out: MarkdownInlineNode[], value: string): void {
  if (!value) return;
  const last = out[out.length - 1];
  if (last && last.type === 'text') {
    last.value += value;
  } else {
    out.push({ type: 'text', value });
  }
}

export function parseMarkdownInline(input: string): MarkdownInlineNode[] {
  const out: MarkdownInlineNode[] = [];
  let i = 0;

  while (i < input.length) {
    // 1) 行内代码 `code`
    if (input[i] === '`') {
      const end = input.indexOf('`', i + 1);
      if (end > i + 1) {
        out.push({ type: 'code', value: input.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }

    // 2) 链接 [label](url)
    if (input[i] === '[') {
      const closeBracket = input.indexOf(']', i + 1);
      if (closeBracket > i + 1 && input[closeBracket + 1] === '(') {
        const closeParen = input.indexOf(')', closeBracket + 2);
        if (closeParen > closeBracket + 2) {
          const label = input.slice(i + 1, closeBracket);
          const href = input.slice(closeBracket + 2, closeParen).trim();
          if (isSafeHttpUrl(href)) {
            out.push({
              type: 'link',
              href,
              children: parseMarkdownInline(label),
            });
            i = closeParen + 1;
            continue;
          }
          // 不安全协议：降级为纯文本保留显示，绝不生成可点击 href
          pushText(out, label);
          i = closeParen + 1;
          continue;
        }
      }
    }

    // 3) 加粗 **text** / __text__
    if (input.startsWith('**', i) || input.startsWith('__', i)) {
      const marker = input.slice(i, i + 2);
      const end = input.indexOf(marker, i + 2);
      if (end > i + 2) {
        out.push({
          type: 'strong',
          children: parseMarkdownInline(input.slice(i + 2, end)),
        });
        i = end + 2;
        continue;
      }
    }

    // 4) 删除线 ~~text~~
    if (input.startsWith('~~', i)) {
      const end = input.indexOf('~~', i + 2);
      if (end > i + 2) {
        out.push({
          type: 'del',
          children: parseMarkdownInline(input.slice(i + 2, end)),
        });
        i = end + 2;
        continue;
      }
    }

    // 5) 斜体 *text*（避开孤立 * 与 * 后直接跟空格的列表残片）
    if (input[i] === '*' && input[i + 1] !== '*' && input[i + 1] !== ' ' && i + 1 < input.length) {
      const end = input.indexOf('*', i + 1);
      if (end > i + 1 && input[end - 1] !== ' ') {
        out.push({
          type: 'em',
          children: parseMarkdownInline(input.slice(i + 1, end)),
        });
        i = end + 1;
        continue;
      }
    }

    // 6) 裸链接 https://... / http://...
    if (input.startsWith('http://', i) || input.startsWith('https://', i)) {
      const rest = input.slice(i);
      const match = rest.match(/^https?:\/\/[^\s<>"'\u3000）】》]+/);
      if (match) {
        const raw = match[0];
        const cleaned = raw.replace(/[.,;:!?，。；：！？)\]}>]+$/g, '');
        if (cleaned && isSafeHttpUrl(cleaned)) {
          out.push({
            type: 'link',
            href: cleaned,
            children: [{ type: 'text', value: cleaned }],
          });
          i += cleaned.length;
          continue;
        }
      }
    }

    pushText(out, input[i]);
    i += 1;
  }

  return out;
}

const HEADING_RE = /^\s{0,3}(#{1,6})\s+(.*)$/;
const FENCE_RE = /^\s{0,3}(`{3,}|~{3,})([^`]*)$/;
const HR_RE = /^\s{0,3}(?:-\s*){3,}$|^\s{0,3}(?:\*\s*){3,}$|^\s{0,3}(?:_\s*){3,}$/;
const BLOCKQUOTE_RE = /^\s{0,3}>\s?(.*)$/;
const UL_RE = /^\s*[-*+]\s+(.*)$/;
const OL_RE = /^\s*\d+[.)]\s+(.*)$/;
const TABLE_SEP_RE = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/;

function splitTableCells(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isBlockStarter(lines: string[], index: number): boolean {
  const line = lines[index];
  if (!line || !line.trim()) return true;
  if (FENCE_RE.test(line)) return true;
  if (HEADING_RE.test(line)) return true;
  if (HR_RE.test(line)) return true;
  if (BLOCKQUOTE_RE.test(line)) return true;
  if (UL_RE.test(line)) return true;
  if (OL_RE.test(line)) return true;
  if (
    index + 1 < lines.length &&
    line.includes('|') &&
    TABLE_SEP_RE.test(lines[index + 1])
  ) {
    return true;
  }
  return false;
}

export function parseMarkdownBlocks(input: string): MarkdownBlockNode[] {
  const lines = input.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const blocks: MarkdownBlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // 跳过空行
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // 1) 围栏代码块（支持流式输出中未闭合的代码块）
    const fenceMatch = line.match(FENCE_RE);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      const lang = fenceMatch[2].trim() || null;
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length) {
        const closeRe = new RegExp(`^\\s{0,3}${marker[0]}{${marker.length},}\\s*$`);
        if (closeRe.test(lines[i])) {
          i += 1;
          break;
        }
        codeLines.push(lines[i]);
        i += 1;
      }
      blocks.push({ type: 'code', lang, value: codeLines.join('\n') });
      continue;
    }

    // 2) 标题
    const headingMatch = line.match(HEADING_RE);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6;
      const text = headingMatch[2].replace(/\s+#+\s*$/, '').trim();
      blocks.push({ type: 'heading', level, children: parseMarkdownInline(text) });
      i += 1;
      continue;
    }

    // 3) 分隔线
    if (HR_RE.test(line)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // 4) 表格
    if (i + 1 < lines.length && line.includes('|') && TABLE_SEP_RE.test(lines[i + 1])) {
      const headers = splitTableCells(line).map((cell) => parseMarkdownInline(cell));
      const rows: MarkdownInlineNode[][][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        const cells = splitTableCells(lines[i]);
        while (cells.length < headers.length) cells.push('');
        rows.push(cells.slice(0, headers.length).map((cell) => parseMarkdownInline(cell)));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // 5) 引用块
    if (BLOCKQUOTE_RE.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const m = lines[i].match(BLOCKQUOTE_RE);
        if (!m) break;
        quoteLines.push(m[1]);
        i += 1;
      }
      blocks.push({ type: 'blockquote', blocks: parseMarkdownBlocks(quoteLines.join('\n')) });
      continue;
    }

    // 6) 无序列表
    if (UL_RE.test(line)) {
      const items: MarkdownInlineNode[][] = [];
      while (i < lines.length) {
        const m = lines[i].match(UL_RE);
        if (!m) break;
        items.push(parseMarkdownInline(m[1]));
        i += 1;
      }
      blocks.push({ type: 'list', ordered: false, items });
      continue;
    }

    // 7) 有序列表
    if (OL_RE.test(line)) {
      const items: MarkdownInlineNode[][] = [];
      while (i < lines.length) {
        const m = lines[i].match(OL_RE);
        if (!m) break;
        items.push(parseMarkdownInline(m[1]));
        i += 1;
      }
      blocks.push({ type: 'list', ordered: true, items });
      continue;
    }

    // 8) 普通段落（保留单换行）
    const paraLines: MarkdownInlineNode[][] = [];
    while (i < lines.length && !isBlockStarter(lines, i)) {
      paraLines.push(parseMarkdownInline(lines[i]));
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', lines: paraLines });
    } else {
      paraLines.push(parseMarkdownInline(line));
      blocks.push({ type: 'paragraph', lines: paraLines });
      i += 1;
    }
  }

  return blocks;
}
