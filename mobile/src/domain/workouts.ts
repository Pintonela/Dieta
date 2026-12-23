/** Treinos do Hevy, só leitura. O Worker entrega título, início, duração e séries por exercício. */
import { localDateKey } from './orbe-state.ts';

export type Workout = {
  id: string;
  startTime: string;
  title: string;
  durationSeconds: number | null;
  exercises: { title: string; sets: number | null }[];
};

/** `more`: pode haver treinos mais antigos que não foram buscados. */
export type Training = { fetchedAt: string; more: boolean; workouts: Workout[] };

type Dict = Record<string, unknown>;
const isDict = (value: unknown): value is Dict => typeof value === 'object' && value !== null && !Array.isArray(value);
const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);

export function parseTraining(body: string, now = new Date()): Training {
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    raw = null;
  }
  if (!isDict(raw) || !Array.isArray(raw.workouts)) throw new Error('O Hevy não respondeu como esperado. Tente de novo.');
  const unique = new Map<string, Workout>();
  for (const entry of raw.workouts) {
    if (!isDict(entry) || (typeof entry.id !== 'string' && typeof entry.id !== 'number')) continue;
    if (typeof entry.startTime !== 'string' || !Number.isFinite(Date.parse(entry.startTime))) continue;
    unique.set(String(entry.id), {
      id: String(entry.id),
      startTime: new Date(entry.startTime).toISOString(),
      title: typeof entry.title === 'string' && entry.title.trim() ? entry.title : 'Treino sem nome',
      durationSeconds: count(entry.durationSeconds),
      exercises: (Array.isArray(entry.exercises) ? entry.exercises : []).filter(isDict).map((exercise) => ({
        title: typeof exercise.title === 'string' && exercise.title.trim() ? exercise.title : 'Exercício sem nome',
        sets: count(exercise.sets),
      })),
    });
  }
  const workouts = [...unique.values()].sort((a, b) => b.startTime.localeCompare(a.startTime));
  return { fetchedAt: now.toISOString(), more: raw.more === true, workouts };
}

/** Soma só o que foi informado; se nada foi, o total é ausente, e não zero. */
const sumKnown = (values: (number | null)[]) => {
  const known = values.filter((value) => value !== null);
  return known.length ? known.reduce((total, value) => total + value, 0) : null;
};

export const setsOf = (workout: Workout) => sumKnown(workout.exercises.map((exercise) => exercise.sets));

/** Hoje e os seis dias anteriores, no horário local. */
export function lastSevenDays({ workouts, more }: Training, now = new Date()) {
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + index);
    return { date, key: localDateKey(date) };
  });
  const keyOf = (workout: Workout) => localDateKey(new Date(workout.startTime));
  const sessions = workouts.filter((workout) => days.some((day) => day.key === keyOf(workout)));
  const trained = new Set(sessions.map(keyOf));
  return {
    days: days.map((day) => ({ ...day, trained: trained.has(day.key) })),
    sessions: sessions.length,
    trainedDays: trained.size,
    durationSeconds: sumKnown(sessions.map((workout) => workout.durationSeconds)),
    sets: sumKnown(sessions.map(setsOf)),
    /** Falso quando os treinos recebidos não chegam ao começo da janela. */
    complete: !more || workouts.some((workout) => keyOf(workout) < days[0].key),
  };
}
