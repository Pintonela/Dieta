export type SessionIssue = 'login' | 'denied' | 'failed';
export type Session = { body: string | null; issue: SessionIssue | null };

/** No celular, a sessão vive nos cookies do WebView e só muda pela tela de entrar. */
export const readSession = async (): Promise<Session> => ({ body: null, issue: null });
export const signIn: (() => void) | null = null;
export const signOut: (() => void) | null = null;
