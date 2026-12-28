import { listCoeditFiles } from '../coedit-downloader.js';

const MAX_CACHE = 50;
const cache = new Map();

let worker = null;
let reqId = 0;
let pending = new Map();

function buildConvertedFileEntries(rawFiles) {
  const convert = window?.Capacitor?.convertFileSrc
    ? (p) => window.Capacitor.convertFileSrc(p)
    : (p) => p;

  const map = new Map();
  if (rawFiles instanceof Map) {
    for (const [name, path] of rawFiles.entries()) {
      map.set(name, convert(path));
    }
  } else if (Array.isArray(rawFiles)) {
    for (const f of rawFiles) {
      if (f?.name && f?.path) map.set(f.name, convert(f.path));
    }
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
    const msg = err?.message || 'Worker crashed';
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

export async function checkWithCoedit(text) {
  const input = String(text || '').trim();
  if (!input) return '';

  if (cache.has(input)) return cache.get(input);

  const rawFiles = await listCoeditFiles();
  const files = buildConvertedFileEntries(rawFiles);
  if (!files.length) {
    throw new Error('CoEdIT model files not downloaded yet.');
  }

  const corrected = await callWorker('check', { text: input, files });
  setCache(input, corrected);
  return corrected;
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
  cache.clear();
}
