import {
  isNativeBridgeAvailable,
  getModelStatus,
  downloadModel,
  cancelModelDownload,
  deleteModel
} from './native-bridge.js';

const BASE = 'https://huggingface.co/vikasghodke/quietchip-grammar-coedit-small-onnx/resolve/main';

export const COEDIT_FILES = [
  { name: 'encoder_model_quantized.onnx', url: `${BASE}/onnx/encoder_model_quantized.onnx` },
  { name: 'decoder_model_merged_quantized.onnx', url: `${BASE}/onnx/decoder_model_merged_quantized.onnx` },
  { name: 'tokenizer.json', url: `${BASE}/tokenizer.json` },
  { name: 'tokenizer_config.json', url: `${BASE}/tokenizer_config.json` },
  { name: 'config.json', url: `${BASE}/config.json` },
  { name: 'generation_config.json', url: `${BASE}/generation_config.json` }
];

export async function getCoeditStatus() {
  if (!isNativeBridgeAvailable()) {
    return { ready: false, native: false, totalBytes: 0, files: [] };
  }
  const files = await Promise.all(COEDIT_FILES.map((f) => getModelStatus(f.name)));
  const ready = files.every((f) => f.exists);
  const totalBytes = files.reduce((sum, f) => sum + (f.sizeBytes || 0), 0);
  return { ready, native: true, totalBytes, files };
}

export async function downloadCoeditAll(onProgress) {
  if (!isNativeBridgeAvailable()) {
    throw new Error('Android app ke andar hi download chalega');
  }
  let cancelled = false;
  for (let i = 0; i < COEDIT_FILES.length; i++) {
    if (cancelled) break;
    const item = COEDIT_FILES[i];
    const st = await getModelStatus(item.name);
    if (st.exists) {
      onProgress?.({ index: i + 1, totalFiles: COEDIT_FILES.length, fileName: item.name, status: 'skipped' });
      continue;
    }

    await new Promise((resolve, reject) => {
      let detach = () => {};
      downloadModel(item.url, item.name, (ev) => {
        onProgress?.({ index: i + 1, totalFiles: COEDIT_FILES.length, ...ev });
        if (ev.status === 'done') {
          detach();
          resolve();
        } else if (ev.status === 'cancelled') {
          cancelled = true;
          detach();
          resolve();
        } else if (ev.status === 'error') {
          detach();
          reject(new Error(ev.error || 'Download failed'));
        }
      })
        .then((fn) => { detach = fn; })
        .catch(reject);
    });
  }
  return getCoeditStatus();
}

export async function cancelCoeditDownload() {
  await cancelModelDownload();
}

export async function deleteCoeditAll() {
  for (const f of COEDIT_FILES) {
    await deleteModel(f.name);
  }
  return getCoeditStatus();
}
