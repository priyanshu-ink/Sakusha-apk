
import { env, pipeline } from '../../vendor/transformers/transformers.min.js';

const PREFIX = 'Fix grammatical errors in this sentence: ';
const MODEL_ID = 'vikasghodke/quietchip-grammar-coedit-small-onnx';

let pipe = null;
let loading = null;
let urlMap = new Map();

async function ensurePipe(entries) {
  if (Array.isArray(entries)) {
    urlMap = new Map(entries);
  }

  if (pipe) return pipe;
  if (loading) return loading;

  env.allowLocalModels = true;
  env.allowRemoteModels = false;
  env.useBrowserCache = false;
  env.useCustomCache = true;

  env.customCache = {
    match: async (key) => {
      const name = String(key).split('/').pop().split('?')[0];
      const url = urlMap.get(name);

      if (!url) return undefined;

      const res = await fetch(url);
      return res.ok ? res : undefined;
    },
    put: async () => {}
  };

  // Offline ONNX WASM configuration
  if (env.backends?.onnx?.wasm) {
    env.backends.onnx.wasm.numThreads = 1;

    env.backends.onnx.wasm.wasmPaths =
      new URL('../../vendor/transformers/', import.meta.url).href;
  }

  loading = pipeline('text2text-generation', MODEL_ID, {
    dtype: 'q8',
    device: 'wasm'
  }).then((p) => {
    pipe = p;
    loading = null;
    return p;
  }).catch((err) => {
    loading = null;
    throw err;
  });

  return loading;
}

self.onmessage = async (e) => {
  const { id, type, text, files } = e.data || {};

  try {
    if (type === 'init') {
      await ensurePipe(files);

      self.postMessage({ id, ok: true });
      return;
    }

    if (type === 'check') {
      const input = String(text || '').trim();

      if (!input) {
        self.postMessage({
          id,
          ok: true,
          result: ''
        });
        return;
      }

      const p = await ensurePipe(files);

      const words = input.split(/\s+/).filter(Boolean).length;
      const maxNewTokens = Math.min(
        128,
        Math.ceil(words * 1.6) + 8
      );

      const out = await p(PREFIX + input, {
        num_beams: 1,
        do_sample: false,
        max_new_tokens: maxNewTokens
      });

      const result = String(
        out?.[0]?.generated_text ?? input
      ).trim();

      self.postMessage({
        id,
        ok: true,
        result
      });

      return;
    }

    if (type === 'dispose') {
      pipe = null;
      loading = null;
      urlMap.clear();

      self.postMessage({
        id,
        ok: true
      });
    }

  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err?.message || String(err)
    });
  }
};
