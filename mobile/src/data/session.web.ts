import { WEB_CLOUD } from '@/data/cloud';

export type SessionIssue = 'login' | 'denied' | 'failed';
export type Session = { body: string | null; issue: SessionIssue | null };

const WAIT_MS = 8_000;

/** Quem abriu a página já entrou pelo Cloudflare Access: busca os dados da conta logo no início. Sem os dados, diz o motivo. */
export async function readSession(): Promise<Session> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), WAIT_MS);
  try {
    const response = await fetch(`${WEB_CLOUD}/api/state`, { credentials: 'same-origin', redirect: 'manual', cache: 'no-store', signal: stop.signal });
    if (response.ok) return { body: await response.text(), issue: null };
    // Sessão vencida: o Access desvia para a tela de entrar, e o desvio chega aqui sem código.
    return { body: null, issue: response.status === 403 ? 'denied' : response.status === 401 || response.type === 'opaqueredirect' ? 'login' : 'failed' };
  } catch {
    return { body: null, issue: 'failed' };
  } finally {
    clearTimeout(timer);
  }
}

/** Abrir a página de novo leva à tela de login quando a sessão acabou. */
export const signIn: (() => void) | null = () => window.location.replace('/');
export const signOut: (() => void) | null = () => window.location.replace(WEB_CLOUD ? '/' : '/cdn-cgi/access/logout');
