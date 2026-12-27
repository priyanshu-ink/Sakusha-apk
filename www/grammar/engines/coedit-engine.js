import { getCoeditStatus } from '../coedit-downloader.js';

const TRANSFORMERS_CDN = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
const PROMPT_PREFIX = 'Fix grammatical errors in this sentence: ';

let pipe = null;
let initPromise = null;

function splitSentencesWithOffsets(text) {
  const parts = [];
  const re = /[^.!?\n]+[.!?]*/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const raw = m[0];
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const lead = raw.indexOf(trimmed);
    parts.push({
      text: trimmed,
      start: m.index + lead,
      end: m.index + lead + trimmed.length
    });
  }
  return parts;
}

function buildLocalFetch(fileMap) {
  const origFetch = window.fetch.bind(window);
  return async (input, init) => {
    const urlStr = typeof input === 'string' ? input : input?.url || '';
    const baseName = urlStr.split('?')[0].split('/').pop();
    if (fileMap.has(baseName)) {
      const nativePath = fileMap.get(baseName);
      const localUrl = window.Capacitor?.convertFileSrc
        ? window.Capacitor.convertFileSrc(nativePath)
        : nativePath;
      return origFetch(localUrl, init);
    }
    return origFetch(input, init);
  };
}

export async function initCoedit() {
  if (pipe) return pipe;
  if (!initPromise) {
    initPromise = (async () => {
      const status = await getCoeditStatus();
      if (!status.ready) {
        throw new Error('CoEdIT-Small model downloaded nahi hai.');
      }

      const fileMap = new Map();
      for (const f of status.files) {
        const name = f.path.split('/').pop();
        fileMap.set(name, f.path);
      }

      const { env, pipeline } = await import(/* @vite-ignore */ TRANSFORMERS_CDN);
      env.allowRemoteModels = false;
      env.allowLocalModels = true;
      env.localModelPath = '/coedit-local/';
      env.useBrowserCache = false;
      env.useWasmCache = true;
      env.fetch = buildLocalFetch(fileMap);
      if (env.backends?.onnx?.wasm) {
        env.backends.onnx.wasm.numThreads = 1;
      }

      pipe = await pipeline('text2text-generation', 'quietchip-coedit', {
        dtype: 'q8',
        device: 'wasm'
      });
      return pipe;
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export async function checkWithCoedit(text) {
  if (!text || !text.trim()) return [];
  const runner = await initCoedit();
  const sentences = splitSentencesWithOffsets(text);
  const results = [];

  for (let i = 0; i < sentences.length; i++) {
    const s = sentences[i];
    const out = await runner(PROMPT_PREFIX + s.text, {
      max_new_tokens: Math.min(160, Math.max(32, Math.ceil(s.text.length * 1.3)))
    });
    const fixed = (out?.[0]?.generated_text || '').trim();
    if (fixed && fixed !== s.text) {
      results.push({
        id: `coedit_${s.start}_${s.end}_${i}`,
        engine: 'coedit',
        start: s.start,
        end: s.end,
        original: s.text,
        action: 'replace',
        replacement: fixed,
        alternatives: [{ action: 'replace', text: fixed }],
        message: 'Tense, punctuation & grammar suggestion',
        kind: 'Rewrite'
      });
    }
  }

  return results;
}

export async function disposeCoedit() {
  const active = pipe;
  pipe = null;
  initPromise = null;
  try {
    await active?.dispose?.();
  } catch (_) {}
}
