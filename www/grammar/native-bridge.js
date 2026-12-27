function getPlugin() {
  return window.Capacitor?.Plugins?.GrammarBridge || null;
}

export function isNativeBridgeAvailable() {
  return Boolean(getPlugin());
}

export async function getModelStatus(fileName) {
  const plugin = getPlugin();
  if (!plugin) return { exists: false, sizeBytes: 0, path: '', downloading: false, native: false };
  const res = await plugin.getModelStatus({ fileName });
  return { ...res, native: true };
}

export async function downloadModel(url, fileName, onProgress) {
  const plugin = getPlugin();
  if (!plugin) throw new Error('Native GrammarBridge unavailable');

  let listener = null;
  if (typeof onProgress === 'function') {
    listener = await plugin.addListener('downloadProgress', (data) => {
      if (data?.fileName === fileName) onProgress(data);
    });
  }

  try {
    await plugin.downloadModel({ url, fileName });
    return () => listener?.remove?.();
  } catch (err) {
    await listener?.remove?.();
    throw err;
  }
}

export async function cancelModelDownload() {
  const plugin = getPlugin();
  if (!plugin) return;
  await plugin.cancelDownload();
}

export async function deleteModel(fileName) {
  const plugin = getPlugin();
  if (!plugin) return { deleted: false };
  return plugin.deleteModel({ fileName });
}

export async function onAppBackground(callback) {
  const plugin = getPlugin();
  if (!plugin || typeof callback !== 'function') return () => {};
  const listener = await plugin.addListener('appBackground', () => {
    try { callback(); } catch (_) {}
  });
  return () => listener?.remove?.();
}
