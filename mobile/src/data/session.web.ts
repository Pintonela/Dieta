import { WEB_CLOUD } from '@/data/cloud';

const WAIT_MS = 8_000;

/** Quem abriu a página já entrou pelo Cloudflare Access: busca os dados da conta logo no início. `null` sem internet ou sem sessão. */
export async function readSession(): Promise<string | null> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), WAIT_MS);
  try {
    const response = await fetch(`${WEB_CLOUD}/api/state`, { credentials: 'same-origin', redirect: 'manual', cache: 'no-store', signal: stop.signal });
    return response.ok ? await response.text() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Abrir a página de novo leva à tela de login quando a sessão acabou. */
export const signIn: (() => void) | null = () => window.location.replace('/');
export const signOut: (() => void) | null = () => window.location.replace(WEB_CLOUD ? '/' : '/cdn-cgi/access/logout');
