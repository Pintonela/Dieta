/** Catálogo de exercícios do Hevy: nomes em português, filtros e gravações. */
import { isDict } from './workouts.ts';
import type { ExerciseSummary } from './training.ts';

export const MUSCLES: Record<string, string> = {
  chest: 'Peito', lats: 'Dorsais', upper_back: 'Parte de cima das costas', lower_back: 'Lombar', traps: 'Trapézio', shoulders: 'Ombros',
  biceps: 'Bíceps', triceps: 'Tríceps', forearms: 'Antebraços', abdominals: 'Abdômen', quadriceps: 'Quadríceps', hamstrings: 'Posteriores da coxa',
  glutes: 'Glúteos', calves: 'Panturrilhas', abductors: 'Abdutores', adductors: 'Adutores', neck: 'Pescoço', cardio: 'Cardio', full_body: 'Corpo inteiro', other: 'Outro',
};
export const EQUIPMENT: Record<string, string> = {
  none: 'Sem equipamento', barbell: 'Barra', dumbbell: 'Halteres', kettlebell: 'Kettlebell', machine: 'Máquina', plate: 'Anilha',
  resistance_band: 'Elástico', suspension: 'Fita de suspensão', other: 'Outro',
};
export const EXERCISE_TYPES: Record<string, string> = {
  weight_reps: 'Carga e repetições', reps_only: 'Só repetições', bodyweight_reps: 'Peso do corpo, com carga extra', bodyweight_assisted_reps: 'Peso do corpo, com ajuda',
  duration: 'Tempo', weight_duration: 'Carga e tempo', distance_duration: 'Distância e tempo', short_distance_weight: 'Carga e distância curta',
};
export const optionsOf = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));
export const labelOf = (labels: Record<string, string>, value: string | null) => (value === null ? null : labels[value] ?? 'Outro');

export type CatalogExercise = {
  id: string; title: string; custom: boolean; type: string | null; muscle: string | null; otherMuscles: string[]; equipment: string | null; image: string | null;
};
/** `done` falso: a cópia ainda está sendo montada. `paused`: a última leitura do Hevy falhou. */
export type Catalog = { exercises: CatalogExercise[]; syncedAt: string | null; done: boolean; paused: boolean };

const word = (value: unknown) => (typeof value === 'string' && value ? value : null);

export function parseCatalog(body: string): Catalog {
  const raw: unknown = JSON.parse(body);
  if (!isDict(raw) || !Array.isArray(raw.exercises)) throw new Error('O servidor não respondeu como esperado. Tente de novo.');
  return {
    done: raw.done === true,
    paused: raw.paused === true,
    syncedAt: word(raw.syncedAt),
    exercises: raw.exercises.filter(isDict).flatMap((entry) => (typeof entry.id === 'string' && typeof entry.title === 'string' ? [{
      id: entry.id, title: entry.title, custom: entry.custom === true, type: word(entry.type), muscle: word(entry.muscle), equipment: word(entry.equipment), image: word(entry.image),
      otherMuscles: (Array.isArray(entry.otherMuscles) ? entry.otherMuscles : []).filter((muscle) => typeof muscle === 'string'),
    }] : [])),
  };
}

/** Exercício da lista; `done` traz quantas vezes foi feito, ou null se nunca apareceu nos treinos. */
export type ExerciseItem = CatalogExercise & { done: { sessions: number; lastTime: string } | null; aliases?: string[] };

/** Junta o catálogo aos exercícios já feitos, inclusive os que não existem mais no Hevy. */
export function mergeExercises(catalog: CatalogExercise[], history: ExerciseSummary[]): ExerciseItem[] {
  const done = new Map(history.map((entry) => [entry.id, entry]));
  const known = new Set(catalog.map(({ id }) => id));
  return [
    ...catalog.map((entry) => ({ ...entry, done: done.get(entry.id) ?? null })),
    ...history.filter(({ id }) => !known.has(id)).map((entry) => ({
      id: entry.id, title: entry.title, custom: false, type: null, muscle: null, otherMuscles: [], equipment: null, image: null, done: entry,
    })),
  ];
}

export type Filter = { query: string; onlyDone: boolean; muscle: string; equipment: string };
const simplify = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Encontra com ou sem acento, em qualquer ordem das palavras. O músculo vale como principal ou secundário. */
export function filterExercises(items: ExerciseItem[], { query, onlyDone, muscle, equipment }: Filter) {
  const words = simplify(query).split(/\s+/).filter(Boolean);
  const found = items.filter((item) =>
    (!onlyDone || item.done) && (!muscle || item.muscle === muscle || item.otherMuscles.includes(muscle)) && (!equipment || item.equipment === equipment) &&
    (!words.length || [item.title, ...(item.aliases ?? [])].some((name) => { const text = simplify(name); return words.every((entry) => text.includes(entry)); })));
  return onlyDone
    ? found.sort((a, b) => b.done!.lastTime.localeCompare(a.done!.lastTime))
    : found.sort((a, b) => Number(a.muscle !== muscle) - Number(b.muscle !== muscle) || a.title.localeCompare(b.title, 'pt-BR'));
}

/** Código único do pedido: repetir a tentativa com o mesmo código não cria outro exercício. */
export const newRequestId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2).padEnd(12, '0')}`;

export type NewExercise = { title: string; type: string; muscle: string; equipment: string; otherMuscles: string[] };
export function problemOf({ title, type, muscle, equipment }: NewExercise) {
  if (!title.trim()) return 'Escreva o nome do exercício.';
  if (!(type in EXERCISE_TYPES)) return 'Escolha o que você anota nas séries.';
  if (!(muscle in MUSCLES)) return 'Escolha o músculo principal.';
  return equipment in EQUIPMENT ? null : 'Escolha o equipamento.';
}

/** 'unknown' é o caso em que o pedido pode ter chegado ao Hevy sem que a resposta voltasse. */
export type SendOutcome = 'ok' | 'login' | 'missing' | 'exists' | 'limit' | 'rejected' | 'changed' | 'losses' | 'unknown';
export function outcomeOf(result: { type: string; body?: string }): SendOutcome {
  if (result.type === 'login') return 'login';
  if (result.type !== 'loaded') return 'unknown';
  const { status, code } = JSON.parse(result.body ?? '{}') as { status?: number; code?: string | null };
  if (status === 200) return 'ok';
  if (code === 'exists' || code === 'limit' || code === 'changed' || code === 'losses' || code === 'unknown') return code;
  if (status === 404 || status === 503) return 'missing';
  return status !== undefined && status >= 400 && status < 500 ? 'rejected' : 'unknown';
}
