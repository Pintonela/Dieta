/** Os scripts rodam dentro da página do Worker, com a sessão do Access. São texto porque o Hermes não devolve o código de funções. */
const HELPERS = `
  const call = (path, options) => fetch(path, { mode: 'same-origin', credentials: 'same-origin', redirect: 'manual', cache: 'no-store', ...options });
  const needsLogin = (response) => response.type === 'opaqueredirect' || response.status === 401;`;

const build = (body: string, input: string | null = null) =>
  `(async function (input, send) {${HELPERS}
  try {${body}} catch (_) {
    send({ type: 'failed', status: 0, error: 'network' });
  }
})(${JSON.stringify(input)}, (result) => window.ReactNativeWebView.postMessage(JSON.stringify(result))); true;`;

/**
 * Pede ao Worker que guarde o que falta do Hevy, por poucos segundos, e lê os treinos mais recentes.
 * Se o servidor ainda não guarda o histórico (404 ou 503), lê direto do Hevy, 5 por página, como o site.
 * Uma falha depois da primeira página não descarta o que já chegou.
 */
export const READ_WORKOUTS_SCRIPT = build(`
    let sync = null;
    let available = true;
    const started = Date.now();
    do {
      const response = await call('/api/training/sync', { method: 'POST' });
      if (needsLogin(response)) return send({ type: 'login' });
      if (!response.ok) { available = response.status !== 404 && response.status !== 503; sync = null; break; }
      sync = (await response.json()).sync;
    } while (!sync.done && Date.now() - started < 6000);
    if (available) {
      const response = await call('/api/training/workouts?limit=20');
      if (needsLogin(response)) return send({ type: 'login' });
      const page = response.ok ? await response.json() : null;
      if (page && (page.workouts.length || page.sync.done)) {
        return send({ type: 'loaded', body: JSON.stringify({ ...page, more: page.next !== null || !page.sync.done, paused: sync === null }) });
      }
    }
    const size = 5;
    const workouts = [];
    let more = true;
    for (let page = 1; page <= 3; page++) {
      const response = await call('/api/workouts?page=' + page + '&pageSize=' + size);
      if (needsLogin(response)) return send({ type: 'login' });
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
  `);

/** Uma leitura de /api/training/…; `path` já vem com os parâmetros codificados. */
export const buildReadScript = (path: string) => build(`
    const response = await call('/api/training/' + input);
    if (needsLogin(response)) return send({ type: 'login' });
    if (!response.ok) return send({ type: 'failed', status: response.status, error: 'training' });
    send({ type: 'loaded', body: await response.text() });
  `, path);

/** Todas as rotinas, 10 por página, que é o limite do Hevy. */
export const READ_ROUTINES_SCRIPT = build(`
    const routines = [];
    let more = true;
    for (let page = 1; more && page <= 10; page++) {
      const response = await call('/api/training/routines?page=' + page);
      if (needsLogin(response)) return send({ type: 'login' });
      if (!response.ok) {
        if (page === 1) return send({ type: 'failed', status: response.status, error: 'routines' });
        break;
      }
      const body = await response.json();
      routines.push(...body.routines);
      more = body.more;
    }
    send({ type: 'loaded', body: JSON.stringify({ routines, more }) });
  `);

/** Catálogo de exercícios. O Worker só relê o Hevy quando a cópia dele está velha ou com `force`. */
const buildCatalogScript = (force: boolean) => build(`
    const started = Date.now();
    let query = input;
    let done = false;
    let paused = false;
    do {
      const response = await call('/api/training/catalog/sync' + query, { method: 'POST' });
      if (needsLogin(response)) return send({ type: 'login' });
      if (response.status === 404 || response.status === 503) return send({ type: 'failed', status: response.status, error: 'catalog' });
      if (!response.ok) { paused = true; break; }
      done = (await response.json()).sync.done;
      query = '';
    } while (!done && Date.now() - started < 8000);
    const response = await call('/api/training/catalog');
    if (needsLogin(response)) return send({ type: 'login' });
    const page = response.ok ? await response.json() : null;
    if (!page || (paused && !page.exercises.length)) return send({ type: 'failed', status: response.ok ? 502 : response.status, error: 'catalog' });
    send({ type: 'loaded', body: JSON.stringify({ ...page, done, paused }) });
  `, force ? '?force=1' : '');
export const READ_CATALOG_SCRIPT = buildCatalogScript(false);
export const REFRESH_CATALOG_SCRIPT = buildCatalogScript(true);

/** Uma gravação no Hevy pelo Worker, enviada uma única vez. A resposta traz o status e o código do motivo. */
export const buildSendScript = (path: string, content: unknown) => build(`
    const { path, content } = JSON.parse(input);
    const response = await call('/api/training/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(content) });
    if (needsLogin(response)) return send({ type: 'login' });
    let code = null;
    try { code = (await response.json()).code || null; } catch (_) {}
    send({ type: 'loaded', body: JSON.stringify({ status: response.status, code }) });
  `, JSON.stringify({ path, content }));
