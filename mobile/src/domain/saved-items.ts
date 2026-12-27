/** Rotinas e treinos montados: ficam no aparelho e, com a pessoa conectada, também na nuvem. */
import { cares } from './body-care.ts';
import { isOwnRoutine, readOwnRoutine } from './routines.ts';
import { readOwnExercise } from './own-exercises.ts';
import type { CatalogExercise } from './training-catalog.ts';
import type { Routine } from './training.ts';
import { parsePlans, type WorkoutPlan } from './workout-plan.ts';
import { isDict } from './workouts.ts';

type Kept = { kind: 'rotina'; content: Routine | null } | { kind: 'treino'; content: WorkoutPlan | null } | { kind: 'exercicio'; content: CatalogExercise | null };
/** `content` null: apagado, e a nuvem ainda precisa saber. `pending`: mudança que ainda não chegou à nuvem. */
export type SavedItem = Kept & { id: string; updatedAt: string; pending?: boolean; /** Lida por uma versão que não conhecia os grupos: a nuvem precisa mandar de novo, uma vez. */ again?: boolean };

const isMoment = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));

function readItem(raw: unknown): SavedItem | null {
  if (!isDict(raw) || typeof raw.id !== 'string' || !isMoment(raw.updatedAt)) return null;
  const base = { id: raw.id, updatedAt: raw.updatedAt, ...(raw.pending === true ? { pending: true } : {}), ...(raw.again === true ? { again: true } : {}) };
  if (raw.kind === 'rotina') {
    const content = raw.content === null ? null : readOwnRoutine(raw.content);
    return raw.content !== null && !content ? null : { ...base, kind: 'rotina', content };
  }
  if (raw.kind === 'exercicio') {
    const content = raw.content === null ? null : readOwnExercise(raw.content);
    return raw.content !== null && !content ? null : { ...base, kind: 'exercicio', content };
  }
  if (raw.kind !== 'treino') return null;
  const [content = null] = raw.content === null ? [] : parsePlans(JSON.stringify([raw.content]));
  return raw.content !== null && !content ? null : { ...base, kind: 'treino', content };
}
const readItems = (list: unknown) => (Array.isArray(list) ? list : []).flatMap((raw) => readItem(raw) ?? []);

/** O que está no aparelho. A lista antiga, só de treinos montados, entra como mudança a enviar. */
export function parseSaved(content: string | null): SavedItem[] {
  let raw: unknown;
  try {
    raw = JSON.parse(content ?? '[]');
  } catch {
    return [];
  }
  if (Array.isArray(raw)) {
    return parsePlans(content).map((plan) => ({ id: plan.id, kind: 'treino', content: plan, pending: true, updatedAt: new Date(isMoment(plan.createdAt) ? plan.createdAt : 0).toISOString() }));
  }
  if (!isDict(raw)) return [];
  const items = readItems(raw.items);
  return Number(raw.version) >= VERSION ? items : items.map((item) => (item.kind === 'rotina' && item.content && !item.pending ? { ...item, again: true } : item));
}
/** 3: as rotinas passaram a guardar o grupo e a ordem. */
const VERSION = 3;
export const writeSaved = (items: SavedItem[]) => JSON.stringify({ version: VERSION, items });

/** Treino com cuidado do corpo diz onde a pessoa sente dor: não sai do aparelho. */
export const staysHere = ({ kind, content }: SavedItem) => kind === 'treino' && content !== null && (cares(content.answers.care) || content.exercises.some(({ care }) => care));

const newest = (items: SavedItem[]) => [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
export const plansOf = (items: SavedItem[]) => newest(items).flatMap((item) => (item.kind === 'treino' && item.content ? [item.content] : []));
export const routinesOf = (items: SavedItem[]) => newest(items).flatMap((item) => (item.kind === 'rotina' && item.content ? [item.content] : []));
export const exercisesIn = (items: SavedItem[]) => newest(items).flatMap((item) => (item.kind === 'exercicio' && item.content ? [item.content] : []));

/** Mais novo que a versão anterior, mesmo com o relógio do aparelho atrasado. */
const after = (previous: string | undefined, now: Date) => new Date(Math.max(now.getTime(), previous ? Date.parse(previous) + 1 : 0)).toISOString();

/** Aplica a lista nova: o que mudou vira pendência e o que saiu vira apagado. */
function replace(items: SavedItem[], next: (Kept & { id: string })[], kind: SavedItem['kind'], now: Date): SavedItem[] {
  const known = new Map(items.map((item) => [item.id, item]));
  const kept = new Set(next.map(({ id }) => id));
  const changed = next.map((entry): SavedItem => {
    const before = known.get(entry.id);
    return before && JSON.stringify(before.content) === JSON.stringify(entry.content) ? before : { ...entry, updatedAt: after(before?.updatedAt, now), pending: true };
  });
  const rest = items.filter(({ id }) => !kept.has(id)).flatMap((item): SavedItem[] => {
    if (item.kind !== kind || item.content === null) return [item];
    return staysHere(item) ? [] : [{ id: item.id, kind, content: null, updatedAt: after(item.updatedAt, now), pending: true }];
  });
  return [...changed, ...rest];
}
export const changePlans = (items: SavedItem[], change: (plans: WorkoutPlan[]) => WorkoutPlan[], now = new Date()) =>
  replace(items, change(plansOf(items)).map((content) => ({ id: content.id, kind: 'treino', content })), 'treino', now);
export const changeRoutines = (items: SavedItem[], change: (routines: Routine[]) => Routine[], now = new Date()) =>
  replace(items, change(routinesOf(items)).filter(isOwnRoutine).map((content) => ({ id: content.id, kind: 'rotina', content })), 'rotina', now);
export const changeExercises = (items: SavedItem[], change: (exercises: CatalogExercise[]) => CatalogExercise[], now = new Date()) =>
  replace(items, change(exercisesIn(items)).map((content) => ({ id: content.id, kind: 'exercicio', content })), 'exercicio', now);

const MAX_SENT = 50;
const MAX_BYTES = 1_000_000;
/** Pedido à nuvem: as mudanças pendentes e a versão do que já está aqui. */
export function syncRequest(items: SavedItem[]) {
  let size = 0;
  const sent = items.filter((item) => item.pending && !staysHere(item)).slice(0, MAX_SENT).filter((item) => (size += JSON.stringify(item).length * 2) < MAX_BYTES);
  return {
    items: sent.map(({ id, kind, updatedAt, content }) => ({ id, kind, updatedAt, content })),
    known: Object.fromEntries(items.filter(({ pending, again }) => !pending && !again).map(({ id, updatedAt }) => [id, updatedAt])),
  };
}
/** Junta a resposta da nuvem. O que mudou aqui durante o envio continua pendente. */
export function mergeSaved(items: SavedItem[], request: ReturnType<typeof syncRequest>, body: string): SavedItem[] {
  const raw: unknown = JSON.parse(body);
  if (!isDict(raw) || !Array.isArray(raw.items)) throw new Error('O servidor não respondeu como esperado. Tente de novo.');
  const received = readItems(raw.items);
  const sent = new Map(request.items.map(({ id, updatedAt }) => [id, updatedAt]));
  const merged = new Map(items.map((item) => [item.id, sent.get(item.id) === item.updatedAt ? { ...item, pending: undefined } : item]));
  for (const item of received) {
    const here = merged.get(item.id);
    if (!here || item.updatedAt >= here.updatedAt) merged.set(item.id, item);
  }
  // Apagado que a nuvem já conhece não precisa mais ocupar o aparelho, mas a versão fica para não voltar.
  return [...merged.values()];
}
export const waiting = (items: SavedItem[]) => items.filter((item) => item.pending && !staysHere(item)).length;
