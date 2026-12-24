/** Exercícios que a pessoa criou no Norbi. Ficam no aparelho e na conta dela, como as rotinas. */
import { EQUIPMENT, EXERCISE_TYPES, MUSCLES, problemOf, type Catalog, type CatalogExercise, type NewExercise } from './training-catalog.ts';
import { isDict } from './workouts.ts';

const PREFIX = 'meu-';
const MAX_OWN = 300;
export const isOwnExercise = (id: string) => id.startsWith(PREFIX);
export const newExerciseId = (now = Date.now(), random = Math.random()) => `${PREFIX}${now.toString(36)}-${random.toString(36).slice(2, 8).padEnd(6, '0')}`;

export function readOwnExercise(raw: unknown): CatalogExercise | null {
  if (!isDict(raw) || typeof raw.id !== 'string' || !isOwnExercise(raw.id) || typeof raw.title !== 'string') return null;
  const [type, muscle, equipment] = [raw.type, raw.muscle, raw.equipment].map((value) => (typeof value === 'string' ? value : ''));
  if (!raw.title.trim() || !(type in EXERCISE_TYPES) || !(muscle in MUSCLES) || !(equipment in EQUIPMENT)) return null;
  const otherMuscles = (Array.isArray(raw.otherMuscles) ? raw.otherMuscles : []).filter((entry): entry is string => typeof entry === 'string' && entry in MUSCLES && entry !== muscle);
  return { id: raw.id, title: raw.title.trim().slice(0, 100), custom: true, type, muscle, equipment, otherMuscles, image: null };
}

const nameOf = (title: string) => title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');

/** Cria, ou corrige o de mesmo `id`. Lança a explicação quando falta algo ou o nome já é de outro exercício da pessoa. */
export function saveExercise(list: CatalogExercise[], form: NewExercise, id: string, others: { id: string; title: string }[] = []): CatalogExercise[] {
  const problem = problemOf(form);
  if (problem) throw new Error(problem);
  const exercise = readOwnExercise({ ...form, id });
  if (!exercise) throw new Error('Não foi possível guardar este exercício.');
  if ([...list, ...others].some((entry) => entry.id !== id && nameOf(entry.title) === nameOf(form.title))) throw new Error('Você já tem um exercício com esse nome.');
  if (list.some((entry) => entry.id === id)) return list.map((entry) => (entry.id === id ? exercise : entry));
  if (list.length >= MAX_OWN) throw new Error(`Há ${MAX_OWN} exercícios criados. Apague um para criar outro.`);
  return [exercise, ...list];
}

/** Junta os criados no Norbi à lista guardada na conta. */
export function withOwn(catalog: Catalog | null, own: CatalogExercise[]): Catalog | null {
  if (!own.length) return catalog;
  const mine = new Set(own.map(({ id }) => id));
  return { ...(catalog ?? { syncedAt: null, done: true, paused: false }), exercises: [...own, ...(catalog?.exercises ?? []).filter(({ id }) => !mine.has(id))] };
}
