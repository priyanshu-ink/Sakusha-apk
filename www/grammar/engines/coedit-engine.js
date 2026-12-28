import { getCoeditStatus, COEDIT_FILES } from '../coedit-downloader.js';

const MAX_CACHE = 50;
const cache = new Map();

let worker = null;
let reqId = 0;
let pending = new Map();
let cachedEntries = null;

function toWebUrl(path) {
  if (!path) return '';
  const s = String(path);
  if (/^(https?:|capacitor:|file:\/\/\/android_asset)/i.test(s)) return s;
  if (typeof window !== 'undefined' && window.Capacitor?.convertFileSrc) {
    return window.Capacitor.convertFileSrc(s);
  }
  return s;
}

async function resolveFileEntries() {
  const status = await getCoeditStatus();
  const map = new Map();

  // Handle common getCoeditStatus() shapes
  const raw = status?.files || status?.fileMap || status?.paths;
  if (raw instanceof Map) {
    for (const [name, path] of raw.entries()) {
      if (name && path) map.set(name, toWebUrl(path));
    }
  } else if (Array.isArray(raw)) {
    for (const item of raw) {
      if (item?.name && item?.path) {
        map.set(item.name, toWebUrl(item.path));
      } else if (item?.name && item?.uri) {
        map.set(item.name, toWebUrl(item.uri));
      } else if (typeof item === 'string' && (status?.dir || status?.baseDir)) {
        const base = String(status.dir || status.baseDir).replace(/\/+$/, '');
        map.set(item.split('/').pop(), toWebUrl(`${base}/${item.split('/').pop()}`));
      }
    }
  } else if (raw && typeof raw === 'object') {
    for (const [name, path] of Object.entries(raw)) {
      if (name && path) map.set(name, toWebUrl(path));
    }
  }

  // Fallback: pair COEDIT_FILES names with status base directory
  if (map.size === 0 && Array.isArray(COEDIT_FILES)) {
    const base = String(status?.dir || status?.baseDir || status?.folder || '').replace(/\/+$/, '');
    if (base) {
      for (const f of COEDIT_FILES) {
        if (f?.name) map.set(f.name, toWebUrl(`${base}/${f.name}`));
      }
    }
  }

  if (map.size === 0) {
    throw new Error('CoEdIT model files not found. Please download the model first.');
  }
  return Array.from(map.entries());
}

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./coedit-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const { id, ok, result, error } = e.data || {};
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    if (ok) entry.resolve(result);
    else entry.reject(new Error(error || 'CoEdIT worker error'));
  };
  worker.onerror = (err) => {
    const msg = err?.message || 'CoEdIT worker crashed';
    for (const [, entry] of pending) entry.reject(new Error(msg));
    pending.clear();
    disposeCoedit();
  };
  return worker;
}

function callWorker(type, payload = {}) {
  const w = getWorker();
  const id = ++reqId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ id, type, ...payload });
  });
}

function setCache(key, value) {
  if (cache.size >= MAX_CACHE) {
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }
  cache.set(key, value);
}

function splitSentencesWithOffsets(text) {
  const sentences = [];
  const re = /[^\n.!?]+(?:[.!?]+|$)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const raw = m[0];
    const leadWs = raw.match(/^\s*/)[0].length;
    const trailWs = raw.match(/\s*$/)[0].length;
    const start = m.index + leadWs;
    const end = m.index + raw.length - trailWs;
    if (end > start) {
      sentences.push({
        start,
        end,
        text: text.slice(start, end)
      });
    }
  }
  return sentences;
}

export async function initCoedit() {
  cachedEntries = await resolveFileEntries();
  await callWorker('init', { files: cachedEntries });
  return true;
}

export async function checkWithCoedit(text) {
  const input = String(text || '');
  if (!input.trim()) return [];

  if (!cachedEntries) {
    cachedEntries = await resolveFileEntries();
  }

  const sentences = splitSentencesWithOffsets(input);
  const issues = [];

  for (const s of sentences) {
    let corrected;
    if (cache.has(s.text)) {
      corrected = cache.get(s.text);
    } else {
      corrected = await callWorker('check', { text: s.text, files: cachedEntries });
      corrected = String(corrected ?? s.text).trim();
      setCache(s.text, corrected);
    }

    if (corrected && corrected !== s.text) {
      issues.push({
        start: s.start,
        end: s.end,
        original: s.text,
        replacement: corrected,
        alternatives: [corrected],
        kind: 'grammar',
        message: 'CoEdIT grammar suggestion'
      });
    }
  }

  return issues;
}

export function disposeCoedit() {
  if (worker) {
    try { worker.terminate(); } catch {}
    worker = null;
  }
  for (const [, entry] of pending) {
    entry.reject(new Error('CoEdIT disposed'));
  }
  pending.clear();
  cachedEntries = null;
  cache.clear();
}
