export const CLOUD_ORIGIN = 'https://dieta-hevy-proxy.lukaobr45.workers.dev';
export const CLOUD_STATE_URL = `${CLOUD_ORIGIN}/api/state`;

/**
 * Só o próprio servidor do ORBE pode entregar dados ao app.
 * No Android, a mensagem do WebView traz apenas a origem, sem o caminho da página.
 */
export function isCloudOrigin(url: string) {
  return url === CLOUD_ORIGIN || url.startsWith(`${CLOUD_ORIGIN}/`);
}

/** Página leve do Worker (responde 404): serve só para gravar com a sessão já aberta. */
export const CLOUD_BRIDGE_URL = `${CLOUD_ORIGIN}/app`;

/** A página com os dados: ao terminar de carregar, o texto dela pode ser lido. */
export function isCloudStateUrl(url: string) {
  return /^https:\/\/dieta-hevy-proxy\.lukaobr45\.workers\.dev\/api\/state(?:[?#]|$)/.test(url);
}

export type BridgeFailure = { type: 'login' } | { type: 'failed'; status: number; error: string };

/** Só no navegador: a nuvem simulada de `npm run teste` ou, na versão publicada, o mesmo endereço que entregou a página. */
export const WEB_CLOUD = typeof __DEV__ !== 'undefined' && __DEV__ ? 'http://localhost:8787' : '';
