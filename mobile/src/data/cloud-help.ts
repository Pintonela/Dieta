import { run } from '@/data/cloud-photos';
import type { HelpMessage, Trouble } from '@/domain/help';

export const buildHelpScript = (message: string, context: Partial<Trouble> & { version: string; platform: string }) => run('/api/help', { message, context });
export const READ_HELP_SCRIPT = run('/api/help');
export const buildHelpDoneScript = ({ from, sentAt }: HelpMessage) => run('/api/help/done', { from, sentAt });
export const READ_VERSIONS_SCRIPT = run('/api/state/history');
export const buildRestoreScript = (version: number, current: number) => run('/api/state/restore', { version, current });

/** A última falha vista neste uso do app, para ir junto com o pedido de ajuda. Fica só na memória. */
let last: Trouble | null = null;
export const keepTrouble = (trouble: Trouble) => { last = trouble; };
export const lastTrouble = () => last;
