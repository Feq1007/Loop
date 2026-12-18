import '/assets/foliate-js/view.js';
import { Overlayer } from '/assets/foliate-js/overlayer.js';

const THEMES = {
  light: { bg: '#ffffff', fg: '#1c1917', label: '日间白' },
  sepia: { bg: '#f6f1e7', fg: '#3b2f23', label: '护眼纸' },
  dark:  { bg: '#18181b', fg: '#e4e4e7', label: '夜间黑' }
};

const HL_HEX = {
  yellow: 'rgba(250, 204, 21, 0.42)',
  blue:   'rgba(59, 130, 246, 0.30)',
  green:  'rgba(34, 197, 94, 0.30)',
  pink:   'rgba(236, 72, 153, 0.30)',
  purple: 'rgba(139, 92, 246, 0.30)'
};

let activeSession = null;

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildReaderCSS(themeKey, fontSize) {
  const t = THEMES[themeKey] || THEMES.sepia;
  return `
    html, body {
      background: ${t.bg} !important;
      color: ${t.fg} !important;
      font-size: ${fontSize}px !important;
    }
    p, li, blockquote, dd {
      line-height: 1.75;
    }
  `;
}

function renderTocItems(items, onSelect, depth = 0) {
  if (!Array.isArray(items) || !items.length) return '';
  return items.map((item) => `
    <div style="padding-left:${depth * 14}px;">
      <div class="rh-toc-item" data-href="${esc(item.href || '')}"
        style="padding:6px 8px;border-radius:6px;cursor:pointer;font-size:12.5px;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
        ${esc(item.label || '章节')}
      </div>
      ${item.subitems ? renderTocItems(item.subitems, onSelect, depth + 1) : ''}
    </div>
  `).join('');
}

window.openFoliateReader = async function openFoliateReader(book, initialNotes = []) {
  closeFoliateReader(false);

  const overlay = document.createElement('div');
  overlay.id = 'rh-reader-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:9500;background:#f6f1e7;display:flex;flex-direction:column;';

  overlay.innerHTML = `
    <header style="height:50px;background:var(--surface);border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;padding:0 14px;gap:10px;flex-shrink:0;">
      <div style="display:flex;align-items:center;gap:8px;min-width:0;">
        <button class="btn btn-sm" id="rh-rdr-close">← 返回书库</button>
        <button class="btn btn-sm" id="rh-rdr-toc-btn">📑 目录</button>
        <span style="font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:260px;">${esc(book.title)}</span>
        <span id="rh-rdr-chapter" style="font-size:12px;color:var(--ink-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:220px;"></span>
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        <span id="rh-rdr-timer" style="font-family:var(--font-mono);font-size:12px;padding:3px 8px;border-radius:99px;background:var(--pine-soft);color:var(--pine);font-weight:600;">⏱️ 00:00</span>
        <span id="rh-rdr-pct" style="font-family:var(--font-mono);font-size:12px;color:var(--ink-2);min-width:42px;text-align:right;">${book.progress || 0}%</span>
        <button class="btn btn-sm" id="rh-rdr-font-dec" title="减小字号">A-</button>
        <button class="btn btn-sm" id="rh-rdr-font-inc" title="增大字号">A+</button>
        <select class="select" id="rh-rdr-theme" style="height:28px;font-size:12px;padding:0 8px;">
          <option value="sepia">护眼纸</option>
          <option value="light">日间白</option>
          <option value="dark">夜间黑</option>
        </select>
        <select class="select" id="rh-rdr-flow" style="height:28px;font-size:12px;padding:0 8px;">
          <option value="paginated">分页</option>
          <option value="scrolled">滚动</option>
        </select>
        ${(book.format || '').toLowerCase() === 'pdf' ? `<button class="btn btn-sm" id="rh-rdr-pdf-mode" title="在批注模式(foliate-js)与浏览器原生PDF预览间切换">${book._nativePdf ? '🔄 批注模式' : '🔄 原生PDF'}</button>` : ''}
        <button class="btn btn-sm btn-primary" id="rh-rdr-notes-btn">📝 笔记 (${initialNotes.length})</button>
      </div>
    </header>

    <div style="flex:1;min-height:0;display:flex;position:relative;">
      <aside id="rh-rdr-toc" style="width:260px;background:var(--surface);border-right:1px solid var(--border);overflow:auto;padding:10px;display:none;flex-shrink:0;"></aside>

      <div id="rh-rdr-stage" style="flex:1;min-width:0;position:relative;display:flex;flex-direction:column;">
        <div id="rh-rdr-loading" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:14px;color:var(--ink-2);pointer-events:none;">
          正在加载电子书...
        </div>
        <button id="rh-rdr-prev" style="position:absolute;left:10px;top:50%;transform:translateY(-50%);z-index:10;width:36px;height:56px;border-radius:8px;border:1px solid var(--border);background:rgba(255,255,255,0.75);cursor:pointer;font-size:18px;">‹</button>
        <button id="rh-rdr-next" style="position:absolute;right:10px;top:50%;transform:translateY(-50%);z-index:10;width:36px;height:56px;border-radius:8px;border:1px solid var(--border);background:rgba(255,255,255,0.75);cursor:pointer;font-size:18px;">›</button>
      </div>

      <aside id="rh-rdr-notes" style="width:340px;background:var(--surface);border-left:1px solid var(--border);overflow:auto;padding:12px;display:${book._nativePdf ? 'block' : 'none'};flex-shrink:0;">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
          <span style="font-weight:700;font-size:13px;">📝 本书书摘与笔记</span>
          <button class="btn btn-sm" id="rh-rdr-add-note" title="打开完整笔记弹窗">弹窗编辑</button>
        </div>
        <form id="rh-rdr-quick-note-form" style="background:var(--surface-warm);border:1px solid var(--border);border-radius:8px;padding:10px;margin-bottom:10px;display:flex;flex-direction:column;gap:7px;">
          <div style="display:flex;gap:6px;align-items:center;">
            <input class="input" id="rh-qn-loc" style="flex:1;height:28px;font-size:12px;padding:0 8px;" placeholder="当前页/章节（可选）" />
            <select class="select" id="rh-qn-color" style="height:28px;font-size:12px;padding:0 6px;">
              <option value="yellow">黄</option>
              <option value="blue">蓝</option>
              <option value="green">绿</option>
              <option value="pink">粉</option>
              <option value="purple">紫</option>
            </select>
          </div>
          <textarea class="input" id="rh-qn-quote" style="width:100%;min-height:42px;font-size:12px;padding:6px 8px;" placeholder="摘录原文（可选，不选文字也能直接记）"></textarea>
          <textarea class="input" id="rh-qn-content" style="width:100%;min-height:64px;font-size:12.5px;padding:6px 8px;" placeholder="直接写下当前页的想法或笔记..." required></textarea>
          <button type="submit" class="btn btn-sm btn-primary" style="width:100%;justify-content:center;">💾 直接保存笔记到当前位置</button>
        </form>
        <div id="rh-rdr-notes-list" style="display:flex;flex-direction:column;gap:8px;"></div>
      </aside>
    </div>

    <div id="rh-rdr-sel-bar" style="display:none;position:fixed;z-index:9600;background:#1c1917;color:#fff;padding:6px 8px;border-radius:8px;box-shadow:0 6px 20px rgba(0,0,0,0.25);align-items:center;gap:6px;font-size:12px;">
      <button class="btn btn-sm" style="background:#eab308;border:none;color:#1c1917;padding:3px 7px;" data-hl="yellow">黄</button>
      <button class="btn btn-sm" style="background:#3b82f6;border:none;color:#fff;padding:3px 7px;" data-hl="blue">蓝</button>
      <button class="btn btn-sm" style="background:#22c55e;border:none;color:#fff;padding:3px 7px;" data-hl="green">绿</button>
      <button class="btn btn-sm" style="background:#fff;border:none;color:#1c1917;padding:3px 8px;" id="rh-sel-annotate">📝 批注</button>
    </div>
  `;

  document.body.appendChild(overlay);

  const state = {
    book,
    notes: [...initialNotes],
    theme: 'sepia',
    fontSize: 17,
    flow: 'paginated',
    currentChapter: '',
    currentPageLabel: '',
    currentCfi: book.cfi || '',
    currentProgress: book.progress || 0,
    startedAtMs: Date.now(),
    pendingSelection: null,
    view: null,
    keydownHandler: null
  };

  const timerEl = document.getElementById('rh-rdr-timer');
  const timerId = setInterval(() => {
    const secs = Math.floor((Date.now() - state.startedAtMs) / 1000);
    const m = String(Math.floor(secs / 60)).padStart(2, '0');
    const s = String(secs % 60).padStart(2, '0');
    if (timerEl) timerEl.textContent = `⏱️ ${m}:${s}`;
  }, 1000);

  activeSession = { overlay, timerId, state };

  const renderNotesDrawer = () => {
    const btn = document.getElementById('rh-rdr-notes-btn');
    if (btn) btn.textContent = `📝 笔记 (${state.notes.length})`;
    const list = document.getElementById('rh-rdr-notes-list');
    if (!list) return;
    if (!state.notes.length) {
      list.innerHTML = `<div style="font-size:12px;color:var(--ink-3);text-align:center;padding:24px 8px;">划选正文或直接在上方输入即可记笔记</div>`;
      return;
    }
    list.innerHTML = state.notes.map((n) => `
      <div class="rh-drawer-note" data-cfi="${esc(n.cfi || '')}" style="background:var(--surface-warm);border:1px solid var(--border);border-left:3px solid ${HL_HEX[n.color] || '#eab308'};border-radius:6px;padding:8px 10px;cursor:${n.cfi ? 'pointer' : 'default'};">
        ${n.chapter ? `<div style="font-size:11px;color:var(--ink-3);margin-bottom:3px;">${esc(n.chapter)}</div>` : ''}
        ${n.quote ? `<div style="font-size:12px;color:var(--ink-2);background:${HL_HEX[n.color] || HL_HEX.yellow};padding:4px 6px;border-radius:4px;margin-bottom:4px;">${esc(n.quote)}</div>` : ''}
        ${n.content ? `<div style="font-size:12.5px;color:var(--ink);white-space:pre-wrap;">${esc(n.content)}</div>` : ''}
      </div>
    `).join('');
    list.querySelectorAll('.rh-drawer-note').forEach((el) => {
      el.onclick = () => {
        const cfi = el.dataset.cfi;
        if (cfi && state.view) state.view.goTo(cfi).catch(() => {});
      };
    });
  };
  renderNotesDrawer();

  window.rhNotifyReaderNoteSaved = (savedNote, isEdit) => {
    if (!activeSession || savedNote.bookId !== state.book.id) return;
    if (isEdit) {
      const idx = state.notes.findIndex((x) => x.id === savedNote.id);
      if (idx !== -1) state.notes[idx] = savedNote;
    } else {
      state.notes.unshift(savedNote);
    }
    renderNotesDrawer();
  };

  const quickForm = document.getElementById('rh-rdr-quick-note-form');
  if (quickForm) {
    quickForm.onsubmit = async (e) => {
      e.preventDefault();
      const locInput = document.getElementById('rh-qn-loc');
      const colorInput = document.getElementById('rh-qn-color');
      const quoteInput = document.getElementById('rh-qn-quote');
      const contentInput = document.getElementById('rh-qn-content');
      const content = (contentInput.value || '').trim();
      const quote = (quoteInput.value || '').trim();
      if (!content && !quote) return;
      const chapter = (locInput.value || '').trim()
        || [state.currentPageLabel, state.currentChapter].filter(Boolean).join(' · ')
        || `进度 ${state.currentProgress || 0}%`;
      const resp = await fetch('/api/reading/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookId: book.id,
          type: quote ? 'highlight' : 'note',
          color: colorInput.value || 'yellow',
          cfi: state.currentCfi || '',
          chapter,
          quote,
          content
        })
      });
      if (resp.ok) {
        const { note } = await resp.json();
        state.notes.unshift(note);
        renderNotesDrawer();
        quoteInput.value = '';
        contentInput.value = '';
        if (typeof window.renderReadingHubView === 'function') {
          window.renderReadingHubView(true);
        }
      }
    };
  }

  document.getElementById('rh-rdr-toc-btn').onclick = () => {
    const el = document.getElementById('rh-rdr-toc');
    el.style.display = el.style.display === 'none' ? 'block' : 'none';
  };
  document.getElementById('rh-rdr-notes-btn').onclick = () => {
    const el = document.getElementById('rh-rdr-notes');
    el.style.display = el.style.display === 'none' ? 'block' : 'none';
  };
  document.getElementById('rh-rdr-add-note').onclick = () => {
    if (typeof window.rhOpenNoteModal === 'function') {
      window.rhOpenNoteModal(book.id, '', '', state.currentChapter, state.currentCfi);
    }
  };
  document.getElementById('rh-rdr-close').onclick = () => closeFoliateReader(true);

  const pdfModeBtn = document.getElementById('rh-rdr-pdf-mode');
  if (pdfModeBtn) {
    pdfModeBtn.onclick = () => {
      const nextBook = { ...book, _nativePdf: !book._nativePdf };
      openFoliateReader(nextBook, state.notes);
    };
  }

  const stage = document.getElementById('rh-rdr-stage');
  const loadingEl = document.getElementById('rh-rdr-loading');
  const fileUrl = `/api/reading/books/${encodeURIComponent(book.id)}/file`;
  const fmt = (book.format || '').toLowerCase();

  // Optional native browser PDF viewer (only when user toggles it)
  if (fmt === 'pdf' && book._nativePdf) {
    if (loadingEl) loadingEl.remove();
    document.getElementById('rh-rdr-prev').style.display = 'none';
    document.getElementById('rh-rdr-next').style.display = 'none';
    document.getElementById('rh-rdr-toc-btn').style.display = 'none';
    document.getElementById('rh-rdr-font-dec').style.display = 'none';
    document.getElementById('rh-rdr-font-inc').style.display = 'none';
    document.getElementById('rh-rdr-theme').style.display = 'none';
    document.getElementById('rh-rdr-flow').style.display = 'none';
    const iframe = document.createElement('iframe');
    iframe.src = `${fileUrl}#toolbar=1&navpanes=1&view=FitH`;
    iframe.style.cssText = 'width:100%;height:100%;border:none;background:#525659;';
    stage.appendChild(iframe);
    return;
  }

  // TXT fallback for clean reading
  if (fmt === 'txt') {
    const res = await fetch(fileUrl);
    const text = await res.text();
    if (loadingEl) loadingEl.remove();
    const pre = document.createElement('div');
    pre.style.cssText = 'flex:1;overflow:auto;padding:36px 14%;font-size:17px;line-height:1.85;white-space:pre-wrap;color:#1c1917;';
    pre.textContent = text;
    stage.appendChild(pre);
    document.getElementById('rh-rdr-prev').style.display = 'none';
    document.getElementById('rh-rdr-next').style.display = 'none';
    return;
  }

  try {
    const res = await fetch(fileUrl);
    if (!res.ok) throw new Error('无法加载书籍文件');
    const blob = await res.blob();
    const file = new File([blob], book.fileName || `${book.title}.${book.format || 'epub'}`, { type: blob.type });

    const view = document.createElement('foliate-view');
    view.style.cssText = 'width:100%;height:100%;display:block;';
    stage.appendChild(view);
    state.view = view;

    await view.open(file);
    if (loadingEl) loadingEl.remove();

    const applyStyle = () => {
      const t = THEMES[state.theme] || THEMES.sepia;
      overlay.style.background = t.bg;
      view.renderer?.setStyles?.(buildReaderCSS(state.theme, state.fontSize));
    };
    applyStyle();

    // Load TOC
    const toc = view.book?.toc;
    const tocEl = document.getElementById('rh-rdr-toc');
    if (toc && toc.length) {
      tocEl.innerHTML = `<div style="font-weight:700;font-size:13px;margin-bottom:8px;">📑 目录</div>` + renderTocItems(toc);
      tocEl.querySelectorAll('.rh-toc-item').forEach((item) => {
        item.onclick = () => {
          const href = item.dataset.href;
          if (href) view.goTo(href).catch(() => {});
        };
      });
    } else {
      tocEl.innerHTML = `<div style="font-size:12px;color:var(--ink-3);padding:12px;">本书暂无目录信息</div>`;
    }

    // Highlight annotations
    view.addEventListener('draw-annotation', (e) => {
      const { draw, annotation } = e.detail;
      draw(Overlayer.highlight, { color: HL_HEX[annotation.color] || HL_HEX.yellow });
    });

    for (const n of state.notes) {
      if (n.cfi) {
        view.addAnnotation({ value: n.cfi, color: n.color || 'yellow', note: n.content || '' }).catch(() => {});
      }
    }

    // Selection toolbar inside iframe documents
    const selBar = document.getElementById('rh-rdr-sel-bar');
    const hideSelBar = () => { selBar.style.display = 'none'; };

    const saveHighlight = async (color, withNote = false) => {
      if (!state.pendingSelection) return;
      const { quote, cfi } = state.pendingSelection;
      hideSelBar();
      if (withNote && typeof window.rhOpenNoteModal === 'function') {
        window.rhOpenNoteModal(book.id, '', quote, state.currentChapter, cfi);
        view.addAnnotation({ value: cfi, color }).catch(() => {});
        return;
      }
      const resp = await fetch('/api/reading/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookId: book.id,
          type: 'highlight',
          color,
          cfi,
          chapter: state.currentChapter,
          quote,
          content: ''
        })
      });
      if (resp.ok) {
        const { note } = await resp.json();
        state.notes.unshift(note);
        renderNotesDrawer();
        view.addAnnotation({ value: cfi, color }).catch(() => {});
      }
    };

    selBar.querySelectorAll('[data-hl]').forEach((btn) => {
      btn.onclick = () => saveHighlight(btn.dataset.hl, false);
    });
    document.getElementById('rh-sel-annotate').onclick = () => saveHighlight('yellow', true);

    let lastWheelAt = 0;
    const handleKeyNav = (e) => {
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const k = e.key;
      if (k === 'ArrowLeft' || k === 'PageUp' || (state.flow === 'paginated' && k === 'ArrowUp')) {
        e.preventDefault();
        view.goLeft();
      } else if (k === 'ArrowRight' || k === 'PageDown' || (state.flow === 'paginated' && (k === 'ArrowDown' || k === ' '))) {
        e.preventDefault();
        view.goRight();
      }
    };
    state.keydownHandler = handleKeyNav;
    window.addEventListener('keydown', handleKeyNav);

    view.addEventListener('load', ({ detail: { doc, index } }) => {
      doc.addEventListener('mouseup', () => {
        const sel = doc.defaultView?.getSelection();
        const text = sel ? sel.toString().trim() : '';
        if (!text || sel.rangeCount === 0) {
          hideSelBar();
          return;
        }
        const range = sel.getRangeAt(0);
        const cfi = view.getCFI(index, range);
        state.pendingSelection = { quote: text, cfi };
        const rect = range.getBoundingClientRect();
        const frameRect = view.getBoundingClientRect();
        selBar.style.left = `${Math.max(16, Math.min(window.innerWidth - 220, frameRect.left + rect.left))}px`;
        selBar.style.top = `${Math.max(58, frameRect.top + rect.top - 42)}px`;
        selBar.style.display = 'flex';
      });
      doc.addEventListener('keydown', handleKeyNav);
      doc.addEventListener('wheel', (e) => {
        if (state.flow !== 'paginated') return;
        const now = Date.now();
        if (now - lastWheelAt < 180) return;
        if (Math.abs(e.deltaY) > 15) {
          lastWheelAt = now;
          if (e.deltaY > 0) view.goRight();
          else view.goLeft();
        }
      }, { passive: true });
    });

    let saveProgressTimer = null;
    view.addEventListener('relocate', ({ detail }) => {
      const pct = Math.round((detail.fraction || 0) * 100);
      state.currentProgress = pct;
      state.currentCfi = detail.cfi || state.currentCfi;
      state.currentChapter = detail.tocItem?.label || state.currentChapter;
      if (detail.pageItem?.label) {
        state.currentPageLabel = `第 ${detail.pageItem.label} 页`;
      } else if (detail.section && fmt === 'pdf') {
        state.currentPageLabel = `第 ${detail.section.current + 1} / ${detail.section.total} 页`;
      } else if (detail.location) {
        state.currentPageLabel = `位置 ${detail.location.current + 1}/${detail.location.total}`;
      }
      const locText = [state.currentPageLabel, state.currentChapter].filter(Boolean).join(' · ');
      const locInput = document.getElementById('rh-qn-loc');
      if (locInput && locText) locInput.placeholder = `当前：${locText}`;
      document.getElementById('rh-rdr-pct').textContent = `${pct}%`;
      document.getElementById('rh-rdr-chapter').textContent = locText ? `· ${locText}` : '';
      clearTimeout(saveProgressTimer);
      saveProgressTimer = setTimeout(() => {
        fetch(`/api/reading/books/${encodeURIComponent(book.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            progress: pct,
            cfi: state.currentCfi,
            status: book.status === 'to_read' ? 'reading' : undefined
          })
        }).catch(() => {});
      }, 800);
    });

    await view.init({ lastLocation: book.cfi || undefined });

    document.getElementById('rh-rdr-prev').onclick = () => view.goLeft();
    document.getElementById('rh-rdr-next').onclick = () => view.goRight();
    document.getElementById('rh-rdr-font-dec').onclick = () => {
      state.fontSize = Math.max(12, state.fontSize - 1);
      applyStyle();
    };
    document.getElementById('rh-rdr-font-inc').onclick = () => {
      state.fontSize = Math.min(28, state.fontSize + 1);
      applyStyle();
    };
    document.getElementById('rh-rdr-theme').onchange = (e) => {
      state.theme = e.target.value;
      applyStyle();
    };
    document.getElementById('rh-rdr-flow').onchange = (e) => {
      state.flow = e.target.value;
      view.renderer?.setAttribute('flow', e.target.value);
    };
  } catch (err) {
    if (loadingEl) loadingEl.textContent = `加载失败：${err.message}`;
  }
};

async function closeFoliateReader(saveSession = true) {
  if (!activeSession) return;
  const { overlay, timerId, state } = activeSession;
  activeSession = null;
  clearInterval(timerId);
  if (state.keydownHandler) {
    window.removeEventListener('keydown', state.keydownHandler);
  }
  overlay.remove();

  if (saveSession) {
    const mins = Math.round((Date.now() - state.startedAtMs) / 60000);
    if (mins >= 1) {
      await fetch('/api/reading/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookId: state.book.id,
          date: new Date().toISOString().slice(0, 10),
          minutes: mins,
          progressAfter: state.currentProgress,
          note: state.currentChapter ? `阅读至：${state.currentChapter}` : ''
        })
      }).catch(() => {});
    }
    if (typeof window.renderReadingHubView === 'function') {
      window.renderReadingHubView(true);
    }
  }
}
