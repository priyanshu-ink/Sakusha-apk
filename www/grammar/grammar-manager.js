import { initHarper, checkWithHarper, disposeHarper } from './engines/harper-engine.js';

function getActiveTarget(editorEl, triggerMode) {
  if (!editorEl) return null;

  if (triggerMode === 'selection') {
    if (editorEl.tagName === 'TEXTAREA') {
      const s = editorEl.selectionStart;
      const e = editorEl.selectionEnd;
      if (s === e) return null;
      const text = editorEl.value.slice(s, e);
      return text.trim() ? { text, offsetBase: s, scope: 'selection', block: null } : null;
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !editorEl.contains(sel.anchorNode)) return null;
    const text = sel.toString();
    return text.trim() ? { text, offsetBase: 0, scope: 'selection', block: null } : null;
  }

  if (editorEl.tagName === 'TEXTAREA') {
    const val = editorEl.value;
    const pos = editorEl.selectionStart ?? val.length;
    const start = val.lastIndexOf('\n', pos - 1) + 1;
    let end = val.indexOf('\n', pos);
    if (end === -1) end = val.length;
    const text = val.slice(start, end);
    return text.trim() ? { text, offsetBase: start, scope: 'paragraph', block: null } : null;
  }

  const sel = window.getSelection();
  if (!sel || !sel.anchorNode || !editorEl.contains(sel.anchorNode)) return null;
  const node = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
  const block = node?.closest('p, div, li, h1, h2, h3, h4, blockquote');
  if (block && editorEl.contains(block) && block !== editorEl) {
    const text = block.textContent || '';
    return text.trim() ? { text, offsetBase: 0, scope: 'paragraph', block } : null;
  }

  const text = editorEl.textContent || '';
  return text.trim() ? { text, offsetBase: 0, scope: 'paragraph', block: editorEl } : null;
}

function addBasicPunctuationChecks(text, existing = []) {
  const extra = [];
  const used = (s, e) => existing.some((it) => !(e <= it.start || s >= it.end));

  const reSpace = /([A-Za-z]),([A-Za-z])/g;
  let m;
  while ((m = reSpace.exec(text)) !== null) {
    const start = m.index;
    const end = m.index + m[0].length;
    if (!used(start, end)) {
      extra.push({
        id: `punct_sp_${start}`,
        engine: 'basic',
        start,
        end,
        original: m[0],
        action: 'replace',
        replacement: `${m[1]}, ${m[2]}`,
        alternatives: [{ action: 'replace', text: `${m[1]}, ${m[2]}` }],
        message: 'Comma ke baad space lagao.',
        kind: 'Punctuation'
      });
    }
  }

  const trimmed = text.trimEnd();
  if (trimmed.length > 0 && trimmed.split(/\s+/).length >= 4 && !/[.!?:"'”’)]$/.test(trimmed)) {
    const lastSpace = trimmed.lastIndexOf(' ');
    const start = lastSpace === -1 ? 0 : lastSpace + 1;
    const end = trimmed.length;
    const lastWord = trimmed.slice(start, end);
    if (!used(start, end)) {
      extra.push({
        id: `punct_end_${end}`,
        engine: 'basic',
        start,
        end,
        original: lastWord,
        action: 'replace',
        replacement: `${lastWord}.`,
        alternatives: [{ action: 'replace', text: `${lastWord}.` }],
        message: 'Sentence ke end mein full stop missing hai.',
        kind: 'Punctuation'
      });
    }
  }

  return [...existing, ...extra];
}

export function createGrammarManager(options = {}) {
  const getEditor = options.getEditor || (() => options.editorEl || null);
  let state = {
    engine: 'harper', // 'harper' | 'coedit'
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
      try { fn(payload); } catch (_) {}
    }
    if (typeof options.onResults === 'function') {
      try { options.onResults(payload); } catch (_) {}
    }
  }

  async function checkNow(modeOverride) {
    if (state.isComposing) return [];
    const editorEl = getEditor();
    const mode = modeOverride || (state.autoCheck ? 'paragraph' : 'selection');
    const target = getActiveTarget(editorEl, mode);
    if (!target) {
      emit({ issues: [], target: null, engine: state.engine, loading: false });
      return [];
    }

    const myRun = ++runId;
    emit({ issues: [], target, engine: state.engine, loading: true });

    try {
      let issues = [];
      if (state.engine === 'coedit') {
        const { checkWithCoedit } = await import('./engines/coedit-engine.js');
        issues = await checkWithCoedit(target.text);
      } else {
        const raw = await checkWithHarper(target.text);
        issues = addBasicPunctuationChecks(target.text, raw);
      }
      if (myRun !== runId) return [];
      emit({ issues, target, engine: state.engine, loading: false });
      return issues;
    } catch (err) {
      if (myRun !== runId) return [];
      emit({ issues: [], target, engine: state.engine, loading: false, error: err?.message || String(err) });
      return [];
    }
  }

  function scheduleCheck() {
    clearTimeout(timer);
    if (!state.autoCheck || state.isComposing) return;
    if (state.triggerMode === 'instant' && state.engine === 'harper') {
      checkNow('paragraph');
    } else {
      // Local AI par hamesha minimum 600ms delay taaki CPU freeze na ho
      const wait = state.engine === 'coedit' ? Math.max(600, state.delayMs) : state.delayMs;
      timer = setTimeout(() => checkNow('paragraph'), wait);
    }
  }

  return {
    init: () => initHarper(),
    checkNow,
    scheduleCheck,
    onSelectionChange: () => {
      if (!state.autoCheck) {
        clearTimeout(timer);
        timer = setTimeout(() => checkNow('selection'), 300);
      }
    },
    setComposing: (val) => { state.isComposing = Boolean(val); },
    setConfig: (patch = {}) => { state = { ...state, ...patch }; },
    getConfig: () => ({ ...state }),
    onResults: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    dispose: async () => {
      clearTimeout(timer);
      listeners.clear();
      await disposeHarper();
      try {
        const { disposeCoedit } = await import('./engines/coedit-engine.js');
        await disposeCoedit();
      } catch (_) {}
    }
  };
}
