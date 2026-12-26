import { formatDate, localDateKey } from './orbe-state.ts';

export type Form = Record<string, string>;
const DAYS_KEPT = 7;
/** O que a tela já traz preenchido não conta como resposta. */
const isTyped = (form: Form) => Object.entries(form).some(([id, value]) => id !== 'date' && id !== 'manualSource' && value);

/** `null`: ainda não há resposta para guardar. */
export const packDraft = (screen: string, form: Form, at: number, now = new Date()) => (isTyped(form) ? JSON.stringify({ screen, at, form, day: localDateKey(now), time: now.getTime() }) : null);

/** Rascunho da mesma tela, com até uma semana. Em outro dia, a data volta a ser a de hoje. */
export function unpackDraft(content: string | null, screen: string, now = new Date()): { form: Form; at: number } | null {
  try {
    const draft = JSON.parse(content ?? 'null') as { screen?: unknown; at?: unknown; form?: unknown; day?: unknown; time?: unknown } | null;
    if (!draft || draft.screen !== screen || typeof draft.at !== 'number' || !Number.isInteger(draft.at) || typeof draft.time !== 'number' || typeof draft.form !== 'object' || draft.form === null) return null;
    if (now.getTime() - draft.time > DAYS_KEPT * 86_400_000) return null;
    const form = Object.fromEntries(Object.entries(draft.form).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
    return isTyped(form) ? { form: draft.day === localDateKey(now) ? form : { ...form, date: formatDate(localDateKey(now)) }, at: draft.at } : null;
  } catch {
    return null;
  }
}
