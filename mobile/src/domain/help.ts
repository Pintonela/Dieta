/** Pedido de ajuda: a mensagem da pessoa e dados técnicos do app. Nada de saúde vai junto. */
export type Trouble = { screen: string; error: string; at?: string };
/** `build`: qual publicação está em uso. O número da versão só muda com um instalador novo. */
export type HelpContext = Partial<Trouble> & { version: string; platform: string; build: string; pending: string; sync: string };
export function parseTrouble(content: string | null, now = Date.now()): Trouble | null {
  try {
    const { screen, error, at } = JSON.parse(content ?? '') as Partial<Trouble>;
    if (typeof screen !== 'string' || typeof error !== 'string' || typeof at !== 'string') return null;
    return now - Date.parse(at) < 2 * 86_400_000 ? { screen, error, at } : null;
  } catch {
    return null;
  }
}
export const MAX_HELP = 1000;

/** Só o tipo da falha e o lugar no código. O texto do erro fica de fora: ele pode citar o que a pessoa digitou. */
export function troubleOf(screen: string, error: unknown): Trouble {
  const { name = 'Error', stack = '' } = error instanceof Error ? error : {};
  const place = /at (\w[\w.$]*)/.exec(stack)?.[1] ?? '';
  return { screen, error: [name, place].filter(Boolean).join(' em ') };
}

export type HelpMessage = { from: string; sentAt: string; email: string; message: string; context: Record<string, string> };
export function parseHelp(body: string): HelpMessage[] {
  const raw = JSON.parse(body) as { messages?: Partial<HelpMessage>[] };
  if (!Array.isArray(raw?.messages)) throw new Error('Resposta inválida.');
  return raw.messages.map((entry) => ({ from: String(entry.from), sentAt: String(entry.sentAt), email: String(entry.email ?? ''), message: String(entry.message ?? ''), context: entry.context ?? {} }));
}

export type SavedVersion = { version: number; savedAt: string };
export function parseVersions(body: string): { current: number; versions: SavedVersion[] } {
  const raw = JSON.parse(body) as { current?: unknown; versions?: Partial<SavedVersion>[] };
  if (typeof raw?.current !== 'number' || !Array.isArray(raw.versions)) throw new Error('Resposta inválida.');
  return { current: raw.current, versions: raw.versions.flatMap(({ version, savedAt }) => (typeof version === 'number' && typeof savedAt === 'string' ? [{ version, savedAt }] : [])) };
}
