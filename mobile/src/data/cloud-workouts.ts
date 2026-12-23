/**
 * Roda dentro da página do Worker, com a sessão do Access. Usa a mesma página de 5 treinos do site.
 * Uma falha depois da primeira página não descarta o que já chegou.
 */
const READ_FUNCTION = `async function (send) {
  const size = 5;
  try {
    const workouts = [];
    let more = true;
    for (let page = 1; page <= 3; page++) {
      const response = await fetch('/api/workouts?page=' + page + '&pageSize=' + size, {
        mode: 'same-origin', credentials: 'same-origin', redirect: 'manual', cache: 'no-store',
      });
      if (response.type === 'opaqueredirect' || response.status === 401) return send({ type: 'login' });
      if (!response.ok) {
        if (page === 1) return send({ type: 'failed', status: response.status, error: 'workouts' });
        break;
      }
      const list = (await response.json()).workouts;
      if (!Array.isArray(list)) return send({ type: 'failed', status: 0, error: 'invalid' });
      workouts.push(...list);
      if (list.length < size) { more = false; break; }
    }
    send({ type: 'loaded', body: JSON.stringify({ workouts, more }) });
  } catch (_) {
    send({ type: 'failed', status: 0, error: 'network' });
  }
}`;

export const READ_WORKOUTS_SCRIPT = `(${READ_FUNCTION})((result) => window.ReactNativeWebView.postMessage(JSON.stringify(result))); true;`;
