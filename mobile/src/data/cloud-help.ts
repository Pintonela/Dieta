import { run } from '@/data/cloud-photos';
import { readTrouble, writeTrouble } from '@/data/look-storage';
import { parseTrouble, type HelpContext, type HelpMessage, type Trouble } from '@/domain/help';

export const buildHelpScript = (message: string, context: HelpContext) => run('/api/help', { message, context });
export const READ_HELP_SCRIPT = run('/api/help');
export const buildHelpDoneScript = ({ from, sentAt }: HelpMessage) => run('/api/help/done', { from, sentAt });
export const READ_VERSIONS_SCRIPT = run('/api/state/history');
export const buildRestoreScript = (version: number, current: number) => run('/api/state/restore', { version, current });

/** A última falha, por até 2 dias, para ir junto com o pedido de ajuda. */
export const keepTrouble = (trouble: Trouble) => writeTrouble(JSON.stringify({ ...trouble, at: new Date().toISOString() }));
export const lastTrouble = () => parseTrouble(readTrouble());
