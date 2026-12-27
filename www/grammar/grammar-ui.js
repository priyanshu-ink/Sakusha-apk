const CFG_KEY = 'sk_grammar_cfg_v1';
const DEFAULT_CFG = {
  enabled: true,
  autoCheck: true,
  triggerMode: 'delay',   // 'instant' | 'delay' | 'selection'
  delayMs: 500,           // 100 - 5000
  displayMode: 'inline',  // 'inline' | 'sticky'
  showButtons: false,     // default read-only
  sticky: { x: 16, y: 120, w: 260, h: 190 }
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

export function createGrammarUI({ editorEl, onConfigChange, onAccepted }) {
  const cfg = loadConfig();
  const ignored = new Set();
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
  `;
  document.body.appendChild(panelEl);

  function syncPanel() {
    panelEl.querySelector('[data-k="enabled"]').checked = cfg.enabled;
    panelEl.querySelector('[data-k="autoCheck"]').checked = cfg.autoCheck;
    panelEl.querySelector('[data-k="triggerMode"]').value = cfg.triggerMode;
    panelEl.querySelector('[data-k="delayMs"]').value = cfg.delayMs;
    panelEl.querySelector('[data-delay-val]').textContent = (cfg.delayMs / 1000).toFixed(1);
    panelEl.querySelector('[data-delay-row]').style.display = cfg.triggerMode === 'delay' ? 'flex' : 'none';
    panelEl.querySelector('[data-k="displayMode"]').value = cfg.displayMode;
    panelEl.querySelector('[data-k="showButtons"]').checked = cfg.showButtons;
  }
  syncPanel();

  fabBtn.onclick = () => {
    panelEl.style.display = panelEl.style.display === 'block' ? 'none' : 'block';
  };

  panelEl.addEventListener('change', (e) => {
    const k = e.target.dataset.k;
    if (!k) return;
    if (e.target.type === 'checkbox') cfg[k] = e.target.checked;
    else if (k === 'delayMs') cfg[k] = Number(e.target.value);
    else cfg[k] = e.target.value;

    if (k === 'autoCheck' && !cfg.autoCheck) cfg.triggerMode = 'selection';
    saveConfig(cfg);
    syncPanel();
    render(lastItems, lastTarget);
    onConfigChange?.(getConfig());
  });

  panelEl.querySelector('[data-k="delayMs"]').addEventListener('input', (e) => {
    cfg.delayMs = Number(e.target.value);
    panelEl.querySelector('[data-delay-val]').textContent = (cfg.delayMs / 1000).toFixed(1);
  });

  // --- Suggestion key & safe apply ---
  function itemKey(item) {
    return `${item.start}:${item.end}:${item.original}:${item.replacement || ''}`;
  }

  function applySuggestion(item) {
    if (item.action === 'note' || !editorEl) return;
    const rep = item.action === 'remove'
      ? ''
      : item.action === 'insert_after'
        ? item.original + (item.replacement || '')
        : (item.replacement ?? '');

    if (editorEl.tagName === 'TEXTAREA') {
      editorEl.focus();
      editorEl.setRangeText(rep, item.start, item.end, 'end');
      editorEl.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (lastTarget?.blockEl) {
      const range = createRangeFromOffsets(lastTarget.blockEl, item.start, item.end);
      if (range) {
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        document.execCommand('insertText', false, rep);
      }
    }
    onAccepted?.(item);
  }

  function renderActionsHtml(item, idx) {
    if (!cfg.showButtons) return '';
    return `
      <div class="sk-g-actions">
        ${item.action !== 'note' ? `<button class="sk-g-btn sk-g-btn-accept" data-accept="${idx}">Accept</button>` : ''}
        <button class="sk-g-btn" data-ignore="${idx}">Ignore</button>
      </div>
    `;
  }

  function bindActionClicks(container, items) {
    container.querySelectorAll('[data-accept]').forEach((btn) => {
      btn.onclick = () => applySuggestion(items[Number(btn.dataset.accept)]);
    });
    container.querySelectorAll('[data-ignore]').forEach((btn) => {
      btn.onclick = () => {
        const it = items[Number(btn.dataset.ignore)];
        if (it) ignored.add(itemKey(it));
        render(lastItems, lastTarget);
      };
    });
  }

  // --- Main Render ---
  function render(items = [], target = null) {
    lastItems = items;
    lastTarget = target;
    clearHighlights();
    ghostEl.style.display = 'none';

    if (!cfg.enabled) {
      stickyEl.style.display = 'none';
      return;
    }

    const visible = items.filter((it) => !ignored.has(itemKey(it)));

    // CSS.highlights fallback check
    const hasHighlightsApi = typeof CSS !== 'undefined' && Boolean(CSS.highlights);
    const effectiveMode = (cfg.displayMode === 'inline' && !hasHighlightsApi && editorEl?.tagName !== 'TEXTAREA')
      ? 'sticky'
      : cfg.displayMode;

    if (effectiveMode === 'sticky') {
      stickyEl.style.display = visible.length ? 'flex' : 'none';
      stickyBody.innerHTML = visible.length
        ? visible.map((it, i) => `
            <div class="sk-g-item">
              <div><span class="sk-g-del">${escapeHtml(it.original)}</span>${it.replacement !== null ? ` → <span class="sk-g-add">${escapeHtml(it.replacement || '(remove)')}</span>` : ''}</div>
              <div class="sk-g-msg">${escapeHtml(it.message)}</div>
              ${renderActionsHtml(it, i)}
            </div>
          `).join('')
        : `<div class="sk-g-empty">No suggestions in active chunk.</div>`;
      bindActionClicks(stickyBody, visible);
      return;
    }

    // Inline Fade mode
    stickyEl.style.display = 'none';
    if (!visible.length) return;

    let anchorRect = null;
    if (hasHighlightsApi && target?.blockEl) {
      const ranges = [];
      for (const it of visible) {
        const r = createRangeFromOffsets(target.blockEl, it.start, it.end);
        if (r) {
          ranges.push(r);
          if (!anchorRect) anchorRect = r.getBoundingClientRect();
        }
      }
      if (ranges.length) {
        CSS.highlights.set('sk-grammar-issue', new Highlight(...ranges));
      }
    }

    // Ghost suggestion card (first issue)
    const first = visible[0];
    ghostEl.classList.toggle('is-interactive', cfg.showButtons);
    ghostEl.innerHTML = `
      <div><span class="sk-g-del">${escapeHtml(first.original)}</span>${first.replacement !== null ? ` → <span class="sk-g-add">${escapeHtml(first.replacement || '(remove)')}</span>` : ''}</div>
      <div class="sk-g-msg">${escapeHtml(first.message)}${visible.length > 1 ? ` (+${visible.length - 1} more)` : ''}</div>
      ${renderActionsHtml(first, 0)}
    `;
    if (anchorRect && anchorRect.width > 0) {
      ghostEl.style.left = `${Math.max(8, Math.min(window.innerWidth - 260, anchorRect.left))}px`;
      ghostEl.style.top = `${Math.min(window.innerHeight - 90, anchorRect.bottom + 6)}px`;
    } else {
      // TEXTAREA ya fallback position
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
