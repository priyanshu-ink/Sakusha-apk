import { initHarper, checkWithHarper, disposeHarper } from './engines/harper-engine.js';

function getActiveTarget(editorEl, triggerMode) {
  if (!editorEl) return null;

  // Selection mode
  if (triggerMode === 'selection') {
    if (editorEl.tagName === 'TEXTAREA') {
      const s = editorEl.selectionStart;
      const e = editorEl.selectionEnd;
      if (s === e) return null;
      const text = editorEl.value.slice(s, e);
      return text.trim()
        ? { text, offsetBase: s, scope: 'selection', block: null, blockEl: null }
        : null;
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !editorEl.contains(sel.anchorNode)) return null;
    const text = sel.toString();
    return text.trim()
      ? { text, offsetBase: 0, scope: 'selection', block: null, blockEl: null }
      : null;
  }

  // Active paragraph mode (kabhi poora chapter nahi)
  if (editorEl.tagName === 'TEXTAREA') {
    const val = editorEl.value;
    const pos = editorEl.selectionStart ?? val.length;
    const start = val.lastIndexOf('\n', pos - 1) + 1;
    let end = val.indexOf('\n', pos);
    if (end === -1) end = val.length;
    const text = val.slice(start, end);
    return text.trim()
      ? { text, offsetBase: start, scope: 'paragraph', block: null, blockEl: null }
      : null;
  }

  const sel = window.getSelection();
  if (!sel || !sel.anchorNode || !editorEl.contains(sel.anchorNode)) return null;
  const node = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
  const block = node?.closest('p, div, li, h1, h2, h3, h4, blockquote');
  if (block && editorEl.contains(block) && block !== editorEl) {
    const text = block.textContent || '';
    return text.trim()
      ? { text, offsetBase: 0, scope: 'paragraph', block, blockEl: block }
      : null;
  }

  // Fallback: agar #visualEditor mein seedha bina <p>/<div> ke text likha ho
  const text = editorEl.textContent || '';
  return text.trim()
    ? { text, offsetBase: 0, scope: 'paragraph', block: editorEl, blockEl: editorEl }
    : null;
}

export function createGrammarManager(options = {}) {
  const getEditor = options.getEditor || (() => options.editorEl || null);
  let state = {
    engine: 'harper',
    autoCheck: true,
    triggerMode: 'delay',
    delayMs: 500,
    isComposing: false
  };

  let timer = null;
  let runId = 0;
  const listeners = new Set();

  function emit(payload) {
    for (const fn of listeners) {
      try {
        fn(payload);
      } catch (err) {
        console.warn('[Grammar] listener error:', err);
      }
    }
    if (typeof options.onResults === 'function') {
      try {
        options.onResults(payload);
      } catch (err) {
        console.warn('[Grammar] onResults error:', err);
      }
    }
  }

  async function checkNow(modeOverride) {
    if (state.isComposing) return [];

    if (modeOverride && typeof modeOverride === 'object') {
      state = { ...state, ...modeOverride };
      modeOverride = undefined;
    }

    const editorEl = getEditor();
    const mode =
      typeof modeOverride === 'string'
        ? modeOverride
        : state.triggerMode === 'selection' || !state.autoCheck
          ? 'selection'
          : 'paragraph';

    const target = getActiveTarget(editorEl, mode);
    if (!target) {
      emit({ issues: [], target: null, engine: state.engine, loading: false });
      return [];
    }

    const myRun = ++runId;
    emit({ issues: [], target, engine: state.engine, loading: true });

    try {
      const issues = await checkWithHarper(target.text);
      if (myRun !== runId) return []; // purana slow result drop
      emit({ issues, target, engine: state.engine, loading: false });
      return issues;
    } catch (err) {
      if (myRun !== runId) return [];
      const message = err?.message || String(err);
      if (typeof options.onError === 'function') {
        try { options.onError(err); } catch (_) {}
      }
      emit({ issues: [], target, engine: state.engine, loading: false, error: message });
      return [];
    }
  }

  function scheduleCheck(cfgPatch) {
    if (cfgPatch && typeof cfgPatch === 'object') {
      state = { ...state, ...cfgPatch };
    }
    clearTimeout(timer);
    if (!state.autoCheck || state.isComposing) return;

    const mode = state.triggerMode === 'selection' ? 'selection' : 'paragraph';
    if (state.triggerMode === 'instant') {
      checkNow(mode);
    } else {
      timer = setTimeout(() => checkNow(mode), state.delayMs);
    }
  }

  async function dispose() {
    clearTimeout(timer);
    listeners.clear();
    await disposeHarper();
  }

  return {
    init: () => initHarper(),
    checkNow,
    scheduleCheck,
    onSelectionChange: () => {
      if (!state.autoCheck || state.triggerMode === 'selection') {
        clearTimeout(timer);
        timer = setTimeout(() => checkNow('selection'), 250);
      }
    },
    setComposing: (val) => { state.isComposing = Boolean(val); },
    setConfig: (patch = {}) => { state = { ...state, ...patch }; },
    getConfig: () => ({ ...state }),
    onResults: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    dispose,
    destroy: dispose
  };
}
