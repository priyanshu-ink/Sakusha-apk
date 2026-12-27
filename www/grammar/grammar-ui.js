const CFG_KEY = 'sk_grammar_cfg_v1';
const DEFAULT_CFG = {
  enabled: true,
  engine: 'harper',       // 'harper' | 'coedit'
  autoCheck: true,
  triggerMode: 'delay',   // 'instant' | 'delay' | 'selection'
  delayMs: 500,           // 100 - 5000
  displayMode: 'inline',  // 'inline' | 'sticky'
  showButtons: false,     // default read-only
  showExplanation: false, // default clean diff only
  sticky: { x: 16, y: 120, w: 280, h: 190 }
};

function loadConfig() {
  try {
    const raw = JSON.parse(localStorage.getItem(CFG_KEY) || '{}');
    return {
      ...DEFAULT_CFG,
      ...raw,
      sticky: { ...DEFAULT_CFG.sticky, ...(raw.sticky || {}) }
    };
  } catch {
    return { ...DEFAULT_CFG, sticky: { ...DEFAULT_CFG.sticky } };
  }
}

function saveConfig(cfg) {
  try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch {}
}

// Block element ke andar UTF-16 offset se DOM Range banata hai (bina HTML chhede)
function createRangeFromOffsets(blockEl, start, end) {
  const walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT);
  let pos = 0;
  let startNode = null, startOff = 0, endNode = null, endOff = 0;
  let node;
  while ((node = walker.nextNode())) {
    const len = node.nodeValue.length;
    if (!startNode && start <= pos + len) {
      startNode = node;
      startOff = Math.max(0, start - pos);
    }
    if (startNode && end <= pos + len) {
      endNode = node;
      endOff = Math.max(0, end - pos);
      break;
    }
    pos += len;
  }
  if (!startNode || !endNode) return null;
  const r = document.createRange();
  r.setStart(startNode, startOff);
  r.setEnd(endNode, endOff);
  return r;
}

function clearHighlights() {
  if (typeof CSS !== 'undefined' && CSS.highlights) {
    CSS.highlights.delete('sk-grammar-issue');
  }
}

function escapeHtml(str = '') {
  return String(str).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

// Poore active sentence ko ek saath inline diff ke saath render karta hai
function buildSentenceDiffHtml(text, issues) {
  if (!text) return '';
  const sorted = [...issues]
    .filter((it) => typeof it.start === 'number' && typeof it.end === 'number' && it.end >= it.start)
    .sort((a, b) => a.start - b.start);

  let html = '';
  let cursor = 0;

  for (const it of sorted) {
    if (it.start < cursor) continue; // overlapping issue skip
    html += escapeHtml(text.slice(cursor, it.start));
    const orig = escapeHtml(text.slice(it.start, it.end) || it.original || '');

    if (it.replacement === null) {
      html += `<span class="sk-g-del">${orig}</span>`;
    } else if (it.action === 'insert_after') {
      html += `${orig}<span class="sk-g-add">${escapeHtml(it.replacement)}</span>`;
    } else if (it.action === 'remove' || it.replacement === '') {
      html += `<span class="sk-g-del">${orig}</span>`;
    } else {
      html += `<span class="sk-g-del">${orig}</span> <span class="sk-g-add">${escapeHtml(it.replacement)}</span>`;
    }
    cursor = it.end;
  }

  html += escapeHtml(text.slice(cursor));
  return html;
}

export function createGrammarUI({ editorEl, onConfigChange, onAccepted }) {
  let activeEditorEl = editorEl || null;
  const cfg = loadConfig();
  const ignored = new Set();
  const hasHighlightsApi =
    typeof CSS !== 'undefined' && Boolean(CSS.highlights) && typeof Highlight !== 'undefined';
  let lastItems = [];
  let lastTarget = null;

  // --- Ghost overlay (Inline Fade) ---
  const ghostEl = document.createElement('div');
  ghostEl.className = 'sk-g-ghost';
  document.body.appendChild(ghostEl);

  // --- Sticky Note ---
  const stickyEl = document.createElement('div');
  stickyEl.className = 'sk-g-sticky';
  stickyEl.innerHTML = `
    <div class="sk-g-sticky-head">
      <span>Grammar Notes</span>
      <button class="sk-g-btn" data-close>✕</button>
    </div>
    <div class="sk-g-sticky-body"></div>
    <div class="sk-g-resize" title="Resize"></div>
  `;
  document.body.appendChild(stickyEl);
  const stickyBody = stickyEl.querySelector('.sk-g-sticky-body');
  const stickyHead = stickyEl.querySelector('.sk-g-sticky-head');
  const stickyResize = stickyEl.querySelector('.sk-g-resize');

  function applyStickyRect() {
    const s = cfg.sticky;
    stickyEl.style.left = `${Math.max(8, Math.min(window.innerWidth - 100, s.x))}px`;
    stickyEl.style.top = `${Math.max(8, Math.min(window.innerHeight - 80, s.y))}px`;
    stickyEl.style.width = `${s.w}px`;
    stickyEl.style.height = `${s.h}px`;
  }
  applyStickyRect();

  // Pointer drag (touch + mouse)
  stickyHead.addEventListener('pointerdown', (e) => {
    if (e.target.closest('[data-close]')) return;
    stickyHead.setPointerCapture(e.pointerId);
    const sx = e.clientX, sy = e.clientY;
    const ox = cfg.sticky.x, oy = cfg.sticky.y;
    const move = (ev) => {
      cfg.sticky.x = ox + (ev.clientX - sx);
      cfg.sticky.y = oy + (ev.clientY - sy);
      applyStickyRect();
    };
    const up = () => {
      stickyHead.removeEventListener('pointermove', move);
      stickyHead.removeEventListener('pointerup', up);
      saveConfig(cfg);
    };
    stickyHead.addEventListener('pointermove', move);
    stickyHead.addEventListener('pointerup', up);
  });

  // Pointer resize (touch-friendly corner handle)
  stickyResize.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    stickyResize.setPointerCapture(e.pointerId);
    const sx = e.clientX, sy = e.clientY;
    const ow = cfg.sticky.w, oh = cfg.sticky.h;
    const move = (ev) => {
      cfg.sticky.w = Math.max(210, Math.min(window.innerWidth - 20, ow + (ev.clientX - sx)));
      cfg.sticky.h = Math.max(110, Math.min(window.innerHeight * 0.72, oh + (ev.clientY - sy)));
      applyStickyRect();
    };
    const up = () => {
      stickyResize.removeEventListener('pointermove', move);
      stickyResize.removeEventListener('pointerup', up);
      saveConfig(cfg);
    };
    stickyResize.addEventListener('pointermove', move);
    stickyResize.addEventListener('pointerup', up);
  });

  stickyEl.querySelector('[data-close]').onclick = () => {
    stickyEl.style.display = 'none';
  };

  // --- Settings FAB & Popover ---
  const fabBtn = document.createElement('button');
  fabBtn.className = 'sk-g-fab';
  fabBtn.textContent = 'Grammar';
  document.body.appendChild(fabBtn);

  const panelEl = document.createElement('div');
  panelEl.className = 'sk-g-settings';
  panelEl.innerHTML = `
    <div class="sk-g-row">
      <span>Grammar ON</span>
      <input type="checkbox" data-k="enabled">
    </div>
    <div class="sk-g-row">
      <span>Engine</span>
      <select data-k="engine">
        <option value="harper">Harper (Fast)</option>
        <option value="coedit">CoEdIT-Small (AI)</option>
      </select>
    </div>
    <div class="sk-g-row">
      <span>Auto Check</span>
      <input type="checkbox" data-k="autoCheck">
    </div>
    <div class="sk-g-row">
      <span>Mode</span>
      <select data-k="triggerMode">
        <option value="instant">Instant</option>
        <option value="delay">Delay</option>
        <option value="selection">Selection Only</option>
      </select>
    </div>
    <div class="sk-g-row" data-delay-row>
      <span>Delay: <b data-delay-val></b>s</span>
      <input type="range" min="100" max="5000" step="100" data-k="delayMs" style="width:120px">
    </div>
    <div class="sk-g-row">
      <span>Display</span>
      <select data-k="displayMode">
        <option value="inline">Inline Fade</option>
        <option value="sticky">Sticky Note</option>
      </select>
    </div>
    <div class="sk-g-row">
      <span>Accept / Ignore Buttons</span>
      <input type="checkbox" data-k="showButtons">
    </div>
    <div class="sk-g-row">
      <span>Show Explanation</span>
      <input type="checkbox" data-k="showExplanation">
    </div>
    <div style="border-top:1px solid rgba(245,158,11,0.25);margin-top:8px;padding-top:8px;">
      <div class="sk-g-row" style="margin-bottom:6px;">
        <span>AI Model (CoEdIT-Small)</span>
        <span data-ai-status style="font-size:11px;opacity:.85;">Checking...</span>
      </div>
      <div data-ai-bar-wrap style="display:none;height:4px;background:rgba(255,255,255,0.1);border-radius:4px;overflow:hidden;margin-bottom:6px;">
        <div data-ai-bar style="height:100%;width:0%;background:#f59e0b;transition:width .2s;"></div>
      </div>
      <div class="sk-g-row" style="gap:6px;">
        <button type="button" data-ai-dl class="sk-g-btn" style="flex:1;background:#f59e0b;color:#111;font-weight:600;">Download (~93 MB)</button>
        <button type="button" data-ai-del class="sk-g-btn" style="display:none;">Delete</button>
      </div>
    </div>
  `;
  document.body.appendChild(panelEl);

  // --- Optional CoEdIT-Small AI Download Controls ---
  const aiStatusEl = panelEl.querySelector('[data-ai-status]');
  const aiBarWrap = panelEl.querySelector('[data-ai-bar-wrap]');
  const aiBar = panelEl.querySelector('[data-ai-bar]');
  const aiDlBtn = panelEl.querySelector('[data-ai-dl]');
  const aiDelBtn = panelEl.querySelector('[data-ai-del]');
  let aiBusy = false;

  async function refreshAiStatus() {
    try {
      const { getCoeditStatus } = await import('./coedit-downloader.js');
      const st = await getCoeditStatus();
      if (!st.native) {
        aiStatusEl.textContent = 'APK only';
        aiDlBtn.disabled = true;
        aiDlBtn.textContent = 'Download (~93 MB)';
        aiDelBtn.style.display = 'none';
        return;
      }
      if (st.ready) {
        const mb = (st.totalBytes / (1024 * 1024)).toFixed(1);
        aiStatusEl.textContent = `Ready (${mb} MB)`;
        aiDlBtn.style.display = 'none';
        aiDelBtn.style.display = 'inline-block';
        aiBarWrap.style.display = 'none';
      } else {
        aiStatusEl.textContent = 'Not installed';
        aiDlBtn.style.display = 'inline-block';
        aiDlBtn.disabled = false;
        aiDlBtn.textContent = 'Download (~93 MB)';
        aiDelBtn.style.display = 'none';
      }
    } catch (err) {
      aiStatusEl.textContent = (err?.message || String(err)).slice(0, 45);
    }
  }

  aiDlBtn.addEventListener('click', async () => {
    const mod = await import('./coedit-downloader.js');
    if (aiBusy) {
      await mod.cancelCoeditDownload();
      return;
    }
    aiBusy = true;
    aiDlBtn.textContent = 'Cancel';
    aiBarWrap.style.display = 'block';
    aiBar.style.width = '0%';
    try {
      await mod.downloadCoeditAll((ev) => {
        if (ev.status === 'downloading' && ev.total > 0) {
          const pct = Math.min(100, Math.round((ev.received / ev.total) * 100));
          aiBar.style.width = `${pct}%`;
          aiStatusEl.textContent = `File ${ev.index}/${ev.totalFiles} · ${pct}%`;
        } else if (ev.status === 'skipped' || ev.status === 'done') {
          aiStatusEl.textContent = `File ${ev.index}/${ev.totalFiles} saved`;
        } else if (ev.status === 'cancelled') {
          aiStatusEl.textContent = 'Cancelled';
        }
      });
    } catch (err) {
      aiStatusEl.textContent = err?.message || 'Error';
    } finally {
      aiBusy = false;
      refreshAiStatus();
    }
  });

  aiDelBtn.addEventListener('click', async () => {
    const { deleteCoeditAll } = await import('./coedit-downloader.js');
    aiStatusEl.textContent = 'Deleting...';
    await deleteCoeditAll();
    refreshAiStatus();
  });

  refreshAiStatus();

  function syncPanel() {
    panelEl.querySelector('[data-k="enabled"]').checked = cfg.enabled;
    panelEl.querySelector('[data-k="engine"]').value = cfg.engine;
    panelEl.querySelector('[data-k="autoCheck"]').checked = cfg.autoCheck;
    panelEl.querySelector('[data-k="triggerMode"]').value = cfg.triggerMode;
    panelEl.querySelector('[data-k="delayMs"]').value = cfg.delayMs;
    panelEl.querySelector('[data-delay-val]').textContent = (cfg.delayMs / 1000).toFixed(1);
    panelEl.querySelector('[data-delay-row]').style.display = cfg.triggerMode === 'delay' ? 'flex' : 'none';
    panelEl.querySelector('[data-k="displayMode"]').value = cfg.displayMode;
    panelEl.querySelector('[data-k="showButtons"]').checked = cfg.showButtons;
    panelEl.querySelector('[data-k="showExplanation"]').checked = cfg.showExplanation;
  }
  syncPanel();

  fabBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = panelEl.style.display === 'block';
    panelEl.style.display = isOpen ? 'none' : 'block';
    if (!isOpen) refreshAiStatus();
  });

  document.addEventListener('click', (e) => {
    if (panelEl.style.display === 'block' && !panelEl.contains(e.target) && e.target !== fabBtn) {
      panelEl.style.display = 'none';
    }
  });

  panelEl.addEventListener('input', (e) => {
    const k = e.target?.dataset?.k;
    if (!k) return;
    if (e.target.type === 'checkbox') cfg[k] = e.target.checked;
    else if (k === 'delayMs') cfg[k] = Number(e.target.value);
    else cfg[k] = e.target.value;
    saveConfig(cfg);
    syncPanel();
    if (!cfg.enabled) {
      clearHighlights();
      ghostEl.style.display = 'none';
      stickyEl.style.display = 'none';
    } else {
      render(lastItems, lastTarget);
    }
    onConfigChange?.(getConfig());
  });

  function renderActionsHtml(item, idx) {
    if (!cfg.showButtons) return '';
    return `
      <div class="sk-g-actions">
        ${item.replacement !== null ? `<button type="button" class="sk-g-btn sk-g-accept" data-accept="${idx}">Accept</button>` : ''}
        <button type="button" class="sk-g-btn" data-ignore="${idx}">Ignore</button>
      </div>
    `;
  }

  function applyReplacement(item, target) {
    if (item.replacement === null) return;
    const el = activeEditorEl;
    if (el && el.tagName === 'TEXTAREA') {
      const start = (target?.offsetBase || 0) + item.start;
      const end = (target?.offsetBase || 0) + item.end;
      const val = el.value;
      if (item.action === 'insert_after') {
        el.value = val.slice(0, end) + item.replacement + val.slice(end);
      } else {
        el.value = val.slice(0, start) + item.replacement + val.slice(end);
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }

    const blockEl = target?.blockEl || target?.block;
    if (!blockEl) return;
    const r = createRangeFromOffsets(blockEl, item.start, item.end);
    if (!r) return;
    r.deleteContents();
    if (item.action !== 'remove' && item.replacement) {
      r.insertNode(document.createTextNode(item.replacement));
    }
    blockEl.normalize();
    el?.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function bindActionClicks(container, visible) {
    if (!cfg.showButtons) return;
    container.querySelectorAll('[data-accept]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const it = visible[Number(btn.dataset.accept)];
        if (!it) return;
        applyReplacement(it, lastTarget);
        onAccepted?.(it, lastTarget);
      };
    });
    container.querySelectorAll('[data-ignore]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const it = visible[Number(btn.dataset.ignore)];
        if (!it) return;
        ignored.add(`${it.original}::${it.start}::${it.end}`);
        render(lastItems, lastTarget);
      };
    });
  }

  function render(items = [], target = null) {
    lastItems = items;
    lastTarget = target;
    clearHighlights();
    ghostEl.style.display = 'none';

    if (!cfg.enabled) {
      stickyEl.style.display = 'none';
      return;
    }

    const visible = items.filter((it) => !ignored.has(`${it.original}::${it.start}::${it.end}`));
    const fullDiffHtml = target?.text ? buildSentenceDiffHtml(target.text, visible) : '';

    if (cfg.displayMode === 'sticky') {
      stickyEl.style.display = 'flex';
      if (!visible.length) {
        stickyBody.innerHTML = `<div class="sk-g-empty">No suggestions in active chunk.</div>`;
        return;
      }
      const headerDiff = fullDiffHtml
        ? `<div class="sk-g-item" style="line-height:1.5;border-bottom:1px solid rgba(245,158,11,0.2);padding-bottom:6px;margin-bottom:6px;">${fullDiffHtml}</div>`
        : '';
      const detailsHtml = (cfg.showExplanation || cfg.showButtons)
        ? visible.map((it, i) => `
            <div class="sk-g-item">
              ${cfg.showExplanation ? `<div class="sk-g-msg">${escapeHtml(it.message)}</div>` : `<div><span class="sk-g-del">${escapeHtml(it.original)}</span>${it.replacement !== null ? ` → <span class="sk-g-add">${escapeHtml(it.replacement || '(remove)')}</span>` : ''}</div>`}
              ${renderActionsHtml(it, i)}
            </div>
          `).join('')
        : '';
      stickyBody.innerHTML = headerDiff + detailsHtml;
      bindActionClicks(stickyBody, visible);
      return;
    }

    // Inline Fade mode
    stickyEl.style.display = 'none';
    if (!visible.length) return;

    let anchorRect = null;
    const blockEl = target?.blockEl || target?.block;
    if (hasHighlightsApi && blockEl) {
      const ranges = [];
      for (const it of visible) {
        const r = createRangeFromOffsets(blockEl, it.start, it.end);
        if (r) {
          ranges.push(r);
          if (!anchorRect) anchorRect = r.getBoundingClientRect();
        }
      }
      if (ranges.length) {
        CSS.highlights.set('sk-grammar-issue', new Highlight(...ranges));
      }
    }

    // Poora active sentence inline diff card (saari galtiyan ek saath)
    const first = visible[0];
    ghostEl.classList.toggle('is-interactive', cfg.showButtons);
    ghostEl.innerHTML = `
      <div style="line-height:1.5;max-width:min(90vw,340px);">${fullDiffHtml || `<span class="sk-g-del">${escapeHtml(first.original)}</span>${first.replacement !== null ? ` → <span class="sk-g-add">${escapeHtml(first.replacement || '(remove)')}</span>` : ''}`}</div>
      ${cfg.showExplanation ? `<div class="sk-g-msg" style="margin-top:4px;">${escapeHtml(first.message)}</div>` : ''}
      ${renderActionsHtml(first, 0)}
    `;
    if (anchorRect && anchorRect.width > 0) {
      ghostEl.style.left = `${Math.max(8, Math.min(window.innerWidth - 300, anchorRect.left))}px`;
      ghostEl.style.top = `${Math.min(window.innerHeight - 110, anchorRect.bottom + 6)}px`;
      ghostEl.style.bottom = 'auto';
    } else {
      ghostEl.style.left = '12px';
      ghostEl.style.top = 'auto';
      ghostEl.style.bottom = '128px';
    }
    ghostEl.style.display = 'block';
    bindActionClicks(ghostEl, visible);
  }

  function getConfig() {
    return {
      ...cfg,
      triggerMode: cfg.autoCheck ? cfg.triggerMode : 'selection'
    };
  }

  return {
    render,
    getConfig,
    setEditor: (el) => { activeEditorEl = el || null; },
    clear: () => {
      clearHighlights();
      ghostEl.style.display = 'none';
      stickyEl.style.display = 'none';
    },
    destroy: () => {
      clearHighlights();
      ghostEl.remove();
      stickyEl.remove();
      fabBtn.remove();
      panelEl.remove();
    }
  };
}
