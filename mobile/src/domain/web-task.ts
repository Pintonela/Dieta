type Send = (path: string, options: RequestInit) => Promise<Response>;

/**
 * Roda um script de nuvem na própria página e avisa o resultado uma vez.
 * No prazo ou na desistência, os pedidos em curso são cortados: uma gravação atrasada voltaria depois e apagaria uma mudança mais nova.
 */
export function runTask(script: string, limit: number, send: Send, onResult: (result: unknown) => void) {
  const cut = new AbortController();
  let open = true;
  const finish = (result: unknown) => {
    if (!open) return;
    open = false;
    clearTimeout(timer);
    onResult(result);
    // O resultado já saiu: um pedido que ainda estivesse preso não serve para mais nada.
    cut.abort();
  };
  const timer = setTimeout(() => {
    finish({ type: 'failed', status: 0, error: 'timeout' });
  }, limit);
  const guarded = (path: string, options: RequestInit = {}) => send(path, { ...options, signal: cut.signal });
  new Function('fetch', 'window', script)(guarded, { ReactNativeWebView: { postMessage: (text: string) => finish(JSON.parse(text)) } });
  return () => {
    open = false;
    clearTimeout(timer);
    cut.abort();
  };
}
