/** Treinos do Hevy, só leitura. O Worker entrega título, início, duração e as séries de cada exercício. */
import { localDateKey } from './orbe-state.ts';

export type SetDetail = {
  type: 'normal' | 'warmup' | 'dropset' | 'failure' | 'backoff' | null;
  weightKg: number | null;
  reps: number | null;
  distanceMeters: number | null;
  durationSeconds: number | null;
  rpe: number | null;
};
/** `details` é null quando o Worker não informou as séries uma a uma; `templateId` só vem do histórico guardado. */
export type Exercise = { title: string; sets: number | null; details: SetDetail[] | null; templateId?: string;
  /** Zona do cardio, de 1 a 5. Ausente: não informada. */
  zone?: number };

export type Workout = {
  id: string;
  startTime: string;
  title: string;
  durationSeconds: number | null;
  exercises: Exercise[];
};

/** Situação da cópia do Hevy no servidor. `paused`: a última tentativa de atualizar falhou. */
export type HistorySync = { done: boolean; stored: number; expected: number | null; syncedAt: string | null; paused: boolean;
  /** Treinos concluídos no Norbi, fora os que vieram do Hevy. */
  own?: number };
/** Só os treinos guardados pelo Norbi podem ser apagados por ele. */
export const isOwn = ({ id }: Pick<Workout, 'id'>) => id.startsWith('norbi-');

/**
 * `more`: pode haver treinos mais antigos que não foram buscados.
 * `next`: de onde continuar a leitura. `sync` falta quando o servidor ainda não guarda o histórico.
 */
export type Training = { fetchedAt: string; more: boolean; workouts: Workout[]; next?: string | null; sync?: HistorySync };

type Dict = Record<string, unknown>;
export const isDict = (value: unknown): value is Dict => typeof value === 'object' && value !== null && !Array.isArray(value);
export const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);

export const isZone = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 5;

export const SET_NAMES = { warmup: 'Aquecimento', backoff: 'Back-off', dropset: 'Drop set', failure: 'Até a falha' };

/** Só as séries válidas levam número. `share`: parte da carga de trabalho, nas séries que o app acrescenta antes. */
export function setNames(sets: { type: SetDetail['type']; share?: number }[]) {
  const kindOf = ({ type, share }: (typeof sets)[number]) => (type !== 'warmup' ? 'Série' : share && share > WARM_SHARE ? 'Preparatória' : 'Aquecimento');
  return sets.map((set, index) => {
    const kind = kindOf(set);
    const place = sets.slice(0, index + 1).filter((other) => kindOf(other) === kind).length;
    if (kind !== 'Série') return sets.filter((other) => kindOf(other) === kind).length > 1 ? `${kind} ${place}` : kind;
    return set.type && set.type !== 'normal' && set.type !== 'warmup' ? `Série ${place} · ${SET_NAMES[set.type]}` : `Série ${place}`;
  });
}
/** Aquecimento bem leve, em % da carga de trabalho. */
export const WARM_SHARE = 40;

const SET_TYPES = ['normal', 'warmup', 'dropset', 'failure', 'backoff'] as const;
export const parseSet = (value: unknown): SetDetail => {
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
  if (!isDict(raw) || !Array.isArray(raw.workouts)) throw new Error('O servidor não respondeu como esperado. Tente de novo.');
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
        ...(typeof exercise.templateId === 'string' ? { templateId: exercise.templateId } : {}),
        ...(isZone(exercise.zone) ? { zone: exercise.zone } : {}),
      })),
    });
  }
  const workouts = [...unique.values()].sort((a, b) => b.startTime.localeCompare(a.startTime));
  const training: Training = { fetchedAt: now.toISOString(), more: raw.more === true, workouts };
  const { sync } = raw;
  if (!isDict(sync)) return training;
  return {
    ...training,
    next: typeof raw.next === 'string' ? raw.next : null,
    sync: {
      done: sync.done === true,
      stored: count(sync.stored) ?? 0,
      own: count(sync.own) ?? 0,
      expected: count(sync.expected),
      syncedAt: typeof sync.syncedAt === 'string' ? sync.syncedAt : null,
      paused: raw.paused === true,
    },
  };
}

/** Junta as páginas do histórico sem repetir treino, do mais novo para o mais antigo. Em repetição, vale a primeira página. */
export function joinWorkouts(...pages: Workout[][]): Workout[] {
  return [...new Map(pages.flat().reverse().map((workout) => [workout.id, workout])).values()]
    .sort((a, b) => b.startTime.localeCompare(a.startTime));
}

/** Há treino lido de antes desta data: dela para cá, nada falta. */
export const reachesBefore = ({ workouts }: Pick<Training, 'workouts'>, date: Date) => workouts.some(({ startTime }) => startTime < date.toISOString());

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
export function previousTop({ workouts }: Pick<Training, 'workouts'>, workout: Workout, title: string) {
  for (const earlier of workouts) {
    if (earlier.startTime >= workout.startTime) continue;
    const top = earlier.exercises.filter((exercise) => exercise.title === title).map(topSet).find((set) => set !== null);
    if (top) return { set: top, startTime: earlier.startTime };
  }
  return null;
}

/** Até que dia os treinos do Hevy são conhecidos: depois dele, a falta de treino é desconhecida, e não zero. */
export const readUntil = ({ sync, fetchedAt }: Training) => localDateKey(new Date(sync?.syncedAt ?? fetchedAt));

/** Hoje e os seis dias anteriores, no horário local. */
export function lastSevenDays(training: Training, now = new Date()) {
  const { workouts, more } = training;
  const until = readUntil(training);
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
    /** Último dia lido do Hevy, quando não é hoje; `known` é falso se nenhum dia da janela foi lido. */
    staleSince: until < days[6].key ? until : null,
    known: until >= days[0].key || sessions.length > 0,
    /** Falso quando os treinos recebidos não cobrem a janela inteira. */
    complete: until >= days[6].key && (!more || workouts.some((workout) => keyOf(workout) < days[0].key)),
  };
}
