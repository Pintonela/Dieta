/** Treinos do Hevy, só leitura. O Worker entrega título, início, duração e as séries de cada exercício. */
import { localDateKey } from './orbe-state.ts';

export type SetDetail = {
  type: 'normal' | 'warmup' | 'dropset' | 'failure' | null;
  weightKg: number | null;
  reps: number | null;
  distanceMeters: number | null;
  durationSeconds: number | null;
  rpe: number | null;
};
/** `details` é null quando o Worker não informou as séries uma a uma. */
export type Exercise = { title: string; sets: number | null; details: SetDetail[] | null };

export type Workout = {
  id: string;
  startTime: string;
  title: string;
  durationSeconds: number | null;
  exercises: Exercise[];
};

/** `more`: pode haver treinos mais antigos que não foram buscados. */
export type Training = { fetchedAt: string; more: boolean; workouts: Workout[] };

type Dict = Record<string, unknown>;
const isDict = (value: unknown): value is Dict => typeof value === 'object' && value !== null && !Array.isArray(value);
const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);

const SET_TYPES = ['normal', 'warmup', 'dropset', 'failure'] as const;
const parseSet = (value: unknown): SetDetail => {
  const set = isDict(value) ? value : {};
  return {
    type: SET_TYPES.find((type) => type === set.type) ?? null,
    weightKg: count(set.weightKg),
    reps: count(set.reps),
    distanceMeters: count(set.distanceMeters),
    durationSeconds: count(set.durationSeconds),
    rpe: count(set.rpe),
  };
};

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
        details: Array.isArray(exercise.setDetails) ? exercise.setDetails.map(parseSet) : null,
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

/** Número sem casas sobrando, com vírgula: 82.5 → "82,5". */
const plain = (value: number) => String(Math.round(value * 100) / 100).replace('.', ',');
const time = (seconds: number) => {
  const total = Math.round(seconds);
  const [hours, minutes, rest] = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), String(total % 60).padStart(2, '0')];
  if (hours) return `${hours}:${String(minutes).padStart(2, '0')}:${rest}`;
  return minutes ? `${minutes}:${rest} min` : `${total} s`;
};

/** "80 kg × 10", "12 repetições", "5 km · 25:30 min"; null quando nada foi registrado. */
export function describeSet(set: SetDetail): string | null {
  const reps = set.reps === null ? null : `${plain(set.reps)} ${set.reps === 1 ? 'repetição' : 'repetições'}`;
  const load = set.weightKg === null ? reps : set.reps === null ? `${plain(set.weightKg)} kg` : `${plain(set.weightKg)} kg × ${plain(set.reps)}`;
  const distance = set.distanceMeters === null ? null : set.distanceMeters >= 1000 ? `${plain(set.distanceMeters / 1000)} km` : `${plain(set.distanceMeters)} m`;
  return [load, distance, set.durationSeconds === null ? null : time(set.durationSeconds)].filter((part) => part !== null).join(' · ') || null;
}

/** Série de maior carga, fora o aquecimento; com carga igual, a de mais repetições. */
export function topSet({ details }: Exercise): SetDetail | null {
  const loaded = (details ?? []).filter((set) => set.type !== 'warmup' && set.weightKg !== null && set.weightKg > 0);
  return loaded.reduce<SetDetail | null>((best, set) => {
    if (!best || set.weightKg! > best.weightKg!) return set;
    return set.weightKg === best.weightKg && (set.reps ?? 0) > (best.reps ?? 0) ? set : best;
  }, null);
}

/** Maior carga do mesmo exercício no treino anterior mais recente, só entre os treinos recebidos. */
export function previousTop({ workouts }: Training, workout: Workout, title: string) {
  for (const earlier of workouts) {
    if (earlier.startTime >= workout.startTime) continue;
    const top = earlier.exercises.filter((exercise) => exercise.title === title).map(topSet).find((set) => set !== null);
    if (top) return { set: top, startTime: earlier.startTime };
  }
  return null;
}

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
