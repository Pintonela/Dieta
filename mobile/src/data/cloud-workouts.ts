/** Os scripts rodam dentro da página do Worker, com a sessão do Access. São texto porque o Hermes não devolve o código de funções. */
const HELPERS = `
  const call = (path, options) => fetch(path, { mode: 'same-origin', credentials: 'same-origin', redirect: 'manual', cache: 'no-store', ...options });
  const needsLogin = (response) => response.type === 'opaqueredirect' || response.status === 401;`;

/** Cada pedido diz de que conta ele é: se outra entrou em outra aba, o servidor recusa em vez de gravar na conta errada. A leitura do estado fica livre, porque é ela que descobre a troca. */
export const asAccount = (script: string, account: string | null | undefined) =>
  !account || script === READ_STATE_SCRIPT ? script
    : `(function (real) { const fetch = (path, options) => real(path, { ...options, headers: { ...(options || {}).headers, 'X-Norbi-Account': ${JSON.stringify(account)} } });
${script}
})(fetch); true;`;

/** Menor que o prazo da ponte (30 s): o que já chegou é entregue mesmo se uma das buscas travar. */
const TOGETHER_MS = 20_000;
/** Várias leituras na mesma página, ao mesmo tempo. Cada uma responde por si: a falha ou a demora de uma não derruba as outras. */
export const together = (scripts: string[], limit = TOGETHER_MS) => `(function (real) {
  const answers = [];
  let left = ${scripts.length};
  const page = (index) => ({ ReactNativeWebView: { postMessage: (text) => {
    if (answers[index] !== undefined) return;
    answers[index] = text;
    left -= 1;
    if (!left) real.postMessage(JSON.stringify({ type: 'loaded', body: JSON.stringify(answers) }));
  } } });
${scripts.map((script, index) => `  (function (window) { try { ${script}
  } catch (_) { window.ReactNativeWebView.postMessage('{"type":"failed","status":0,"error":"script"}'); } })(page(${index}));`).join('\n')}
  setTimeout(() => { for (let index = 0; index < ${scripts.length}; index += 1) page(index).ReactNativeWebView.postMessage('{"type":"failed","status":0,"error":"timeout"}'); }, ${limit});
})(window.ReactNativeWebView); true;`;
/** Uma gravação vai sozinha: o que vem depois dela pode depender do que ela mudou. Uma foto também: é grande. */
export const travelsAlone = (script: string) => (script.includes('POST') && !script.includes('saved/sync')) || script.includes('/api/photos');

const build = (body: string, input: string | null = null) =>
  `(async function (input, send) {${HELPERS}
  try {${body}} catch (_) {
    send({ type: 'failed', status: 0, error: 'network' });
  }
})(${JSON.stringify(input)}, (result) => window.ReactNativeWebView.postMessage(JSON.stringify(result))); true;`;

/** Os treinos mais recentes guardados na conta. */
export const READ_WORKOUTS_SCRIPT = build(`
    const response = await call('/api/training/workouts?limit=20');
    if (needsLogin(response)) return send({ type: 'login' });
    if (!response.ok) return send({ type: 'failed', status: response.status, error: 'workouts' });
    const page = await response.json();
    send({ type: 'loaded', body: JSON.stringify({ ...page, sync: { ...page.sync, done: true }, more: page.next !== null }) });
  `);

/** Traz do Hevy um pedaço por vez, por poucos segundos. Só a conta do dono tem a chave; nas outras já responde completo. */
const buildBringScript = (path: string) => build(`
    const started = Date.now();
    let sync;
    do {
      const response = await call('/api/training/' + input, { method: 'POST' });
      if (needsLogin(response)) return send({ type: 'login' });
      if (!response.ok) return send({ type: 'failed', status: response.status, error: 'hevy' });
      sync = (await response.json()).sync;
    } while (!sync.done && Date.now() - started < 6000);
    send({ type: 'loaded', body: JSON.stringify({ sync }) });
  `, path);
export const BRING_HISTORY_SCRIPT = buildBringScript('sync');
export const BRING_EXERCISES_SCRIPT = buildBringScript('catalog/sync');

/** Uma leitura de /api/training/…; `path` já vem com os parâmetros codificados. */
export const buildReadScript = (path: string) => build(`
    const response = await call('/api/training/' + input);
    if (needsLogin(response)) return send({ type: 'login' });
    if (!response.ok) return send({ type: 'failed', status: response.status, error: 'training' });
    send({ type: 'loaded', body: await response.text() });
  `, path);

/** Todas as rotinas do Hevy, 10 por página, que é o limite do Hevy. */
/** Os dados da conta, para o aparelho começar do que os outros já gravaram. */
export const READ_STATE_SCRIPT = build(`
    const response = await call('/api/state');
    if (needsLogin(response)) return send({ type: 'login' });
    if (!response.ok) return send({ type: 'failed', status: response.status, error: 'state' });
    send({ type: 'loaded', body: await response.text() });
  `);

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

/** Exercícios já guardados na conta. */
export const READ_CATALOG_SCRIPT = build(`
    const response = await call('/api/training/catalog');
    if (needsLogin(response)) return send({ type: 'login' });
    if (!response.ok) return send({ type: 'failed', status: response.status, error: 'catalog' });
    send({ type: 'loaded', body: JSON.stringify({ ...(await response.json()), done: true, paused: false }) });
  `);

/** Rotinas e treinos montados: envia o que mudou e recebe o que falta neste aparelho. */
export const buildSavedScript = (content: unknown) => build(`
    const response = await call('/api/training/saved/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: input });
    if (needsLogin(response)) return send({ type: 'login' });
    if (!response.ok) return send({ type: 'failed', status: response.status, error: 'saved' });
    send({ type: 'loaded', body: await response.text() });
  `, JSON.stringify(content));

/** Uma gravação de treino pelo Worker, enviada uma única vez. A resposta traz o status e o código do motivo. */
export const buildSendScript = (path: string, content: unknown) => build(`
    const { path, content } = JSON.parse(input);
    const response = await call('/api/training/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(content) });
    if (needsLogin(response)) return send({ type: 'login' });
    let code = null;
    try { code = (await response.json()).code || null; } catch (_) {}
    send({ type: 'loaded', body: JSON.stringify({ status: response.status, code }) });
  `, JSON.stringify({ path, content }));
