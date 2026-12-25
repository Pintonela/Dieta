/** Fotos de evolução no Worker, com a sessão do Access. A conta vem da sessão, nunca do que o app envia. */
export const run = (path: string, value?: unknown) => `(async function (value, send) {
  const post = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) };
  try {
    const response = await fetch(${JSON.stringify(path)}, { mode: 'same-origin', credentials: 'same-origin', redirect: 'manual', cache: 'no-store', ...(value ? post : {}) });
    if (response.type === 'opaqueredirect' || response.status === 401) return send({ type: 'login' });
    const body = await response.text();
    if (response.ok) return send({ type: 'loaded', body });
    send({ type: 'failed', status: response.status, error: body.slice(0, 200) });
  } catch (_) {
    send({ type: 'failed', status: 0, error: 'network' });
  }
})(${JSON.stringify(value ?? null)}, (result) => window.ReactNativeWebView.postMessage(JSON.stringify(result))); true;`;

export const LIST_PHOTOS_SCRIPT = run('/api/photos');
export const buildPhotoScript = (id: string) => run(`/api/photos/item?id=${encodeURIComponent(id)}`);
export const buildSavePhotoScript = (photo: { id: string; date: string; image: string }) => run('/api/photos/save', photo);
export const buildDeletePhotoScript = (id: string) => run('/api/photos/delete', { id });
