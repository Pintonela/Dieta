/** Rotinas criadas no Norbi: montar e editar à mão. */
import { DEFAULT_REST, MAX_REST } from './live-workout.ts';
import { readPlace } from './routine-groups.ts';
import { parseRoutine, type Routine, type RoutineSet } from './training.ts';
import { isDict } from './workouts.ts';

const EMPTY: RoutineSet = { type: 'normal', weightKg: null, reps: null, distanceMeters: null, durationSeconds: null, repsFrom: null, repsTo: null };
export const MAX_EXERCISES = 40;
export const MAX_SETS = 20;
export const newRoutine = (now = Date.now()): Routine => ({ id: `rotina-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`, title: '', exercises: [] });
/** Cópia de uma rotina do Hevy. O id vem da original: trazer de novo não cria outra. */
export const copyId = (hevyId: string) => `hevy-${hevyId}`;
export const copyRoutine = (routine: Routine): Routine => ({ ...routine, id: copyId(routine.id), exercises: routine.exercises.map((exercise) => ({ ...exercise, templateId: exercise.templateId ?? exercise.title, restSeconds: exercise.restSeconds ?? DEFAULT_REST, sets: exercise.sets?.length ? exercise.sets : [EMPTY] })) });

export const isOwnRoutine = ({ title, exercises }: Routine) => Boolean(title.trim()) && exercises.length > 0;
export function readOwnRoutine(raw: unknown): Routine | null {
  if (!isDict(raw) || typeof raw.id !== 'string') return null;
  const place = readPlace(raw.place);
  const routine = { ...parseRoutine(raw), ...(place ? { place } : {}) };
  return isOwnRoutine(routine) && routine.exercises.every(({ templateId, sets }) => templateId && sets?.length) ? routine : null;
}

const NO_REPS = ['duration', 'weight_duration', 'distance_duration', 'short_distance_weight'];
/** O que se combina neste exercício: repetições, tempo ou, no de distância, só as séries. */
export const goalOf = ({ type, sets }: Routine['exercises'][number]): 'reps' | 'tempo' | null => {
  if (type === 'short_distance_weight') return null;
  if (type) return NO_REPS.includes(type) ? 'tempo' : 'reps';
  return sets?.some(({ durationSeconds, reps, repsFrom, repsTo }) => durationSeconds !== null && reps === null && repsFrom === null && repsTo === null) ? 'tempo' : 'reps';
};

type Picked = { id: string; title: string; type: string | null };
export function addToRoutine(routine: Routine, { id, title, type }: Picked): Routine {
  if (routine.exercises.length >= MAX_EXERCISES) throw new Error(`Uma rotina aceita até ${MAX_EXERCISES} exercícios.`);
  const exercise = { templateId: id, title, restSeconds: DEFAULT_REST, ...(type ? { type } : {}), sets: [EMPTY, EMPTY, EMPTY] };
  const goal = goalOf(exercise);
  const set = goal === 'reps' ? { ...EMPTY, repsFrom: 8, repsTo: 12 } : goal === 'tempo' ? { ...EMPTY, durationSeconds: type === 'distance_duration' ? 600 : 30 } : EMPTY;
  return { ...routine, exercises: [...routine.exercises, { ...exercise, sets: type === 'distance_duration' ? [set] : [set, set, set] }] };
}
/** Outro exercício no mesmo lugar: mantém quantas séries e o descanso; a meta só fica se for do mesmo tipo. */
export function swapIn(routine: Routine, index: number, picked: Picked): Routine {
  const old = routine.exercises[index];
  if (!old) return routine;
  const [fresh] = addToRoutine({ ...routine, exercises: [] }, picked).exercises;
  const count = Math.max(1, workSets(old));
  const same = goalOf(old) === goalOf(fresh);
  // A carga era do exercício antigo.
  const sets = same ? (old.sets ?? []).map((set) => ({ ...set, weightKg: null })) : Array.from({ length: count }, () => fresh.sets![0]);
  return { ...routine, exercises: routine.exercises.map((exercise, position) => (position === index ? { ...fresh, restSeconds: old.restSeconds, sets } : exercise)) };
}
export const removeFrom = (routine: Routine, index: number): Routine => ({ ...routine, exercises: routine.exercises.filter((_, position) => position !== index) });
export function moveIn(routine: Routine, index: number, by: 1 | -1): Routine {
  const exercises = [...routine.exercises];
  if (!exercises[index] || !exercises[index + by]) return routine;
  [exercises[index], exercises[index + by]] = [exercises[index + by], exercises[index]];
  return { ...routine, exercises };
}

type Exercise = Routine['exercises'][number];
const edit = (routine: Routine, index: number, change: (exercise: Exercise) => Exercise): Routine => ({ ...routine, exercises: routine.exercises.map((exercise, position) => (position === index ? change(exercise) : exercise)) });
const isWork = ({ type }: RoutineSet) => type !== 'warmup';
export const workSets = ({ sets }: Exercise) => (sets ?? []).filter(isWork).length;
/** Soma repetindo a última série, ou tira a última. O aquecimento não muda. */
export const changeSets = (routine: Routine, index: number, by: 1 | -1) => edit(routine, index, (exercise) => {
  const sets = exercise.sets ?? [];
  const last = sets.findLastIndex(isWork);
  if (by === 1) return sets.length >= MAX_SETS ? exercise : { ...exercise, sets: [...sets, { ...(sets[last] ?? EMPTY), type: 'normal' }] };
  return workSets(exercise) <= 1 ? exercise : { ...exercise, sets: sets.filter((_, position) => position !== last) };
});
const editWork = (routine: Routine, index: number, change: (set: RoutineSet) => RoutineSet) => edit(routine, index, (exercise) => ({ ...exercise, sets: (exercise.sets ?? []).map((set) => (isWork(set) ? change(set) : set)) }));
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Meta que aparece no editor: a da primeira série válida. */
export function goalNumbers({ sets }: Exercise) {
  const first = sets?.find(isWork);
  return { from: first?.repsFrom ?? first?.reps ?? null, to: first?.repsTo ?? first?.reps ?? null, seconds: first?.durationSeconds ?? null };
}
/** A meta passa a valer para todas as séries válidas. O mínimo nunca passa do máximo. */
export function changeReps(routine: Routine, index: number, end: 'from' | 'to', by: 1 | -1): Routine {
  const { from, to } = goalNumbers(routine.exercises[index]);
  let [low, high] = [from ?? to ?? 8, to ?? from ?? 12];
  if (from !== null || to !== null) {
    if (end === 'from') low = clamp(low + by, 1, 100);
    else high = clamp(high + by, 1, 100);
  }
  if (low > high) [low, high] = end === 'from' ? [low, low] : [high, high];
  return editWork(routine, index, (set) => ({ ...set, reps: null, repsFrom: low, repsTo: high }));
}
export function changeSeconds(routine: Routine, index: number, by: 1 | -1): Routine {
  const seconds = goalNumbers(routine.exercises[index]).seconds;
  // De minuto em minuto quando já passa de dois minutos.
  const step = (seconds ?? 0) + (by === 1 ? 0 : -1) >= 120 ? 60 : 5;
  const next = seconds === null ? 30 : clamp(seconds + by * step, 5, 10_800);
  return editWork(routine, index, (set) => ({ ...set, durationSeconds: next }));
}
export const changeRest = (routine: Routine, index: number, by: 1 | -1) => edit(routine, index, (exercise) => ({ ...exercise, restSeconds: clamp((exercise.restSeconds ?? DEFAULT_REST) + by * 15, 0, MAX_REST) }));

/** Pronta para guardar; lança o que falta. */
export function checkRoutine(routine: Routine): Routine {
  const title = routine.title.trim().slice(0, 100);
  if (!title) throw new Error('Dê um nome para a rotina, como “Peito e tríceps”.');
  if (!routine.exercises.length) throw new Error('Adicione pelo menos um exercício.');
  return { ...routine, title };
}
