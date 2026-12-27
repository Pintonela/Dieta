/** Evolução por exercício e rotinas do Hevy, só leitura. */
import { localDateKey } from './orbe-state.ts';
import type { Point } from './progress.ts';
import { count, describeSet, isDict, parseSet, topSet, type SetDetail, type Workout } from './workouts.ts';

export type ExerciseSummary = { id: string; title: string; sessions: number; lastTime: string };
export type Session = { workoutId: string; startTime: string; workoutTitle: string; details: SetDetail[] | null };
export type ExerciseHistory = { title: string | null; more: boolean; sessions: Session[] };
export type RoutineSet = Omit<SetDetail, 'rpe'> & { repsFrom: number | null; repsTo: number | null };
export type Routine = {
  id: string;
  title: string;
  /** Grupo e posição que a pessoa escolheu. */
  place?: { group: string; at: number };
  exercises: { templateId: string | null; title: string; restSeconds: number | null; sets: RoutineSet[] | null; /** O que se anota, nas rotinas do Norbi. */ type?: string }[];
};

function parseList(body: string, field: string) {
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    raw = null;
  }
  if (!isDict(raw) || !Array.isArray(raw[field])) throw new Error('O servidor não respondeu como esperado. Tente de novo.');
  return { raw, list: (raw[field] as unknown[]).filter(isDict) };
}
const text = (value: unknown, fallback: string) => (typeof value === 'string' && value.trim() ? value : fallback);
const isTime = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));

export const exerciseKey = (exercise: { templateId?: string; title: string }) => exercise.templateId ?? exercise.title;

export const parseExercises = (body: string): ExerciseSummary[] =>
  parseList(body, 'exercises').list.flatMap(({ id, title, sessions, lastTime }) =>
    typeof id === 'string' && isTime(lastTime) ? [{ id, title: text(title, 'Exercício sem nome'), sessions: count(sessions) ?? 0, lastTime }] : []);

/** O mesmo exercício feito duas vezes no treino vira uma sessão só. */
function joinSessions(sessions: Session[]) {
  const joined = new Map<string, Session>();
  for (const session of sessions) {
    const known = joined.get(session.workoutId);
    const details = known?.details || session.details ? [...(known?.details ?? []), ...(session.details ?? [])] : null;
    joined.set(session.workoutId, { ...session, details });
  }
  return [...joined.values()].sort((a, b) => b.startTime.localeCompare(a.startTime));
}

export function parseHistory(body: string): ExerciseHistory {
  const { raw, list } = parseList(body, 'sessions');
  return {
    title: typeof raw.title === 'string' ? raw.title : null,
    more: raw.more === true,
    sessions: joinSessions(list.flatMap(({ workoutId, startTime, workoutTitle, setDetails }) =>
      typeof workoutId === 'string' && isTime(startTime)
        ? [{ workoutId, startTime, workoutTitle: text(workoutTitle, 'Treino sem nome'), details: Array.isArray(setDetails) ? setDetails.map(parseSet) : null }]
        : [])),
  };
}

/** Sem o histórico no servidor, usa os treinos que já estão no aparelho. */
export function exercisesOf(workouts: Workout[]): ExerciseSummary[] {
  const found = new Map<string, ExerciseSummary>();
  for (const workout of workouts) {
    for (const [id, title] of new Map(workout.exercises.map((exercise) => [exerciseKey(exercise), exercise.title]))) {
      const known = found.get(id);
      if (known) known.sessions += 1;
      else found.set(id, { id, title, sessions: 1, lastTime: workout.startTime });
    }
  }
  return [...found.values()];
}

export function historyOf(workouts: Workout[], id: string): ExerciseHistory {
  let title: string | null = null;
  const sessions = workouts.flatMap((workout) => workout.exercises.filter((exercise) => exerciseKey(exercise) === id).map((exercise) => {
    title ??= exercise.title;
    return { workoutId: workout.id, startTime: workout.startTime, workoutTitle: workout.title, details: exercise.details };
  }));
  return { title, more: true, sessions: joinSessions(sessions) };
}

/** Melhor série por uma medida, fora o aquecimento. Zero e ausente não contam como marca. */
const bestBy = (field: 'reps' | 'distanceMeters' | 'durationSeconds') => (details: SetDetail[] | null) =>
  (details ?? []).filter((set) => set.type !== 'warmup' && (set[field] ?? 0) > 0)
    .reduce<SetDetail | null>((best, set) => (!best || set[field]! > best[field]! ? set : best), null);

/** `explanation` completa a frase "Cada ponto é…". */
const MEASURES = [
  { label: 'Carga', unit: 'kg', explanation: 'a maior carga do dia', best: (details: SetDetail[] | null) => topSet({ title: '', sets: null, details }), value: (set: SetDetail) => set.weightKg! },
  { label: 'Distância', unit: 'km', explanation: 'a maior distância do dia', best: bestBy('distanceMeters'), value: (set: SetDetail) => set.distanceMeters! / 1000 },
  { label: 'Repetições', unit: 'repetições', explanation: 'a série com mais repetições do dia', best: bestBy('reps'), value: (set: SetDetail) => set.reps! },
  { label: 'Tempo', unit: 'min', explanation: 'a série mais longa do dia', best: bestBy('durationSeconds'), value: (set: SetDetail) => set.durationSeconds! / 60 },
];

export type Mark = { session: Session; set: SetDetail; value: number };
export const sessionDay = (session: { startTime: string }) => localDateKey(new Date(session.startTime));

/** Evolução pela medida que o exercício usa: carga, se houver em alguma sessão; senão distância, repetições ou tempo. */
export function progressOf({ sessions }: ExerciseHistory) {
  for (const { best, value, ...measure } of MEASURES) {
    // Da mais nova para a mais antiga, só sessões em que a medida foi registrada.
    const marks = sessions.flatMap((session): Mark[] => {
      const set = best(session.details);
      return set ? [{ session, set, value: value(set) }] : [];
    });
    if (!marks.length) continue;
    const byDay = new Map<string, number>();
    for (const mark of [...marks].reverse()) byDay.set(sessionDay(mark.session), Math.max(mark.value, byDay.get(sessionDay(mark.session)) ?? 0));
    const first = marks[marks.length - 1];
    return {
      ...measure,
      marks,
      latest: marks[0],
      first,
      /** Com valor igual, vale a vez mais recente. */
      record: marks.reduce((top, mark) => (mark.value > top.value ? mark : top)),
      difference: marks.length > 1 ? marks[0].value - first.value : null,
      points: [...byDay].map(([date, amount]): Point => ({ date, value: amount })),
    };
  }
  return null;
}

export const parseRoutine = (routine: Record<string, unknown>): Routine => ({
  id: String(routine.id),
  title: text(routine.title, 'Rotina sem nome'),
  exercises: (Array.isArray(routine.exercises) ? routine.exercises : []).filter(isDict).map((exercise) => ({
    templateId: typeof exercise.templateId === 'string' ? exercise.templateId : null,
    title: text(exercise.title, 'Exercício sem nome'),
    restSeconds: count(exercise.restSeconds),
    ...(typeof exercise.type === 'string' ? { type: exercise.type } : {}),
    sets: Array.isArray(exercise.sets) ? exercise.sets.filter(isDict).map((set) => {
      const { rpe: _, ...target } = parseSet(set);
      return { ...target, repsFrom: count(set.repsFrom), repsTo: count(set.repsTo) };
    }) : null,
  })),
});

export function parseRoutines(body: string): { more: boolean; routines: Routine[] } {
  const { raw, list } = parseList(body, 'routines');
  return { more: raw.more === true, routines: list.map(parseRoutine) };
}

/** Rotina lida para editar. `fingerprint` prova ao Worker o que a tela mostrou; `losses`, o que a gravação não preserva. */
export function parseRoutineDetail(body: string) {
  const { raw, list } = parseList(body, 'losses');
  if (list.length || !isDict(raw.routine) || typeof raw.fingerprint !== 'string') throw new Error('O servidor não respondeu como esperado. Tente de novo.');
  return { routine: parseRoutine(raw.routine), fingerprint: raw.fingerprint, losses: (raw.losses as unknown[]).map(String) };
}

function describeTarget({ repsFrom, repsTo, ...set }: RoutineSet) {
  if (repsFrom === null && repsTo === null) return describeSet({ ...set, rpe: null });
  const range = repsFrom === null ? `até ${repsTo}` : repsTo === null ? `${repsFrom} ou mais` : repsFrom === repsTo ? `${repsFrom}` : `${repsFrom} a ${repsTo}`;
  const load = describeSet({ ...set, reps: null, rpe: null });
  return load ? `${load} × ${range}` : `${range} repetições`;
}

/** Séries seguidas e iguais viram uma linha: "Séries 1 a 3". */
export function groupTargets(sets: RoutineSet[]) {
  const groups: { from: number; to: number; type: SetDetail['type']; target: string | null }[] = [];
  const warmups = sets.filter(({ type }) => type === 'warmup').length;
  sets.forEach((set, index) => {
    const target = describeTarget(set);
    const last = groups[groups.length - 1];
    // Aquecimento conta à parte: só as séries válidas levam número.
    const place = sets.slice(0, index + 1).filter(({ type }) => (type === 'warmup') === (set.type === 'warmup')).length;
    if (last && last.type === set.type && last.target === target) last.to = place;
    else groups.push({ from: place, to: place, type: set.type, target });
  });
  return groups.map(({ from, to, type, target }) => {
    const places = from === to ? String(from) : `${from} a ${to}`;
    return { label: type === 'warmup' ? (warmups === 1 ? 'Aquecimento' : `Aquecimento ${places}`) : `${from === to ? 'Série' : 'Séries'} ${places}`, type, target };
  });
}

/** O que dizer quando a leitura não veio, e se o botão deve entrar de novo ou tentar de novo. */
export function describeReadFailure(failure: 'login' | 'missing' | 'failed') {
  if (failure === 'login') return { message: 'Sua sessão terminou. Entre de novo para continuar.', action: 'Entrar de novo' };
  if (failure === 'missing') return { message: 'O servidor ainda não oferece esta parte dos treinos.', action: null };
  return { message: 'Não foi possível buscar agora.', action: 'Tentar de novo' };
}
