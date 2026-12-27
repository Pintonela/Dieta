/** Treino em andamento: fica no aparelho até ser guardado na nuvem. */
import type { CatalogExercise } from './training-catalog.ts';
import type { Routine, RoutineSet } from './training.ts';
import type { Area } from './body-care.ts';
import type { Best } from './load-advice.ts';
import { isDict, isZone, type SetDetail, type Training, WARM_SHARE } from './workouts.ts';

export type LiveField = 'weight' | 'reps' | 'distance' | 'duration';
/** Os números ficam como foram digitados; vazio é "não informado". */
export type LiveSet = { type: NonNullable<SetDetail['type']>; done: boolean; hint: string;
  /** Aquecimento ou preparatória: parte da carga da Série 1, em %. O app calcula os quilos até a pessoa escrever os dela (`manual`). */
  share?: number; manual?: boolean;
  /** Série back-off: quanto a carga cai em relação às pesadas, em %. */
  cut?: number;
  /** Carga que o app estimou pelo esforço, até a pessoa escrever a dela. */
  guess?: boolean;
  /** Esforço desta série, de 0 a 10. `undefined`: não respondido; `null`: a pessoa pulou. */
  rpe?: number | null;
  /** Meta de repetições da rotina: de, até. */
  goal?: [number | null, number | null];
} & Record<LiveField, string>;
export type LiveExercise = {
  templateId: string; title: string; fields: LiveField[]; restSeconds: number;
  /** Séries da última vez, para mostrar ao lado. */
  last: SetDetail[]; sets: LiveSet[];
  /** Quando foi a última vez. */
  lastOn?: string;
  /** Melhor marca antes deste treino. `undefined`: ainda não lida; `null`: não há. */
  best?: Best | null;
  /** Esforço da última série, de 0 a 10. `undefined`: ainda não perguntado; `null`: a pessoa pulou. */
  effort?: number | null;
  /** Área do corpo que este exercício cuida, e como a pessoa se sentiu depois dele. */
  care?: Area;
  felt?: 'bem' | 'pior';
  /** Alongamento ou mobilidade: só neles aparece "Está doendo ou piorou". */
  stretch?: boolean;
  /** Semana leve: menos séries, com a mesma carga. */
  light?: boolean;
  /** O peso é a ajuda da máquina, pelo tipo do exercício. */
  assisted?: boolean;
  /** Zona do cardio, de 1 a 5. Ausente: não informada. */
  zone?: number;
};
export type LiveWorkout = {
  version: 1; title: string; startedAt: string;
  /** Preenchido ao concluir: repetir o envio manda sempre o mesmo treino. */
  finishedAt: string | null;
  /** Instante em que o descanso acaba, em milissegundos. */
  restUntil: number | null;
  /** Quanto dura este descanso, em segundos, para o anel do cronômetro. */
  restTotal?: number;
  /** Quando a última série foi marcada: diz até quando o treino durou, se ele ficar aberto. */
  lastDoneAt?: number;
  exercises: LiveExercise[];
  /** Área que piorou, ou `geral` num exercício comum: o treino para até a pessoa ler o alerta. */
  worse?: Area | 'geral' | null;
};

export const FIELD_LABELS: Record<LiveField, string> = { weight: 'kg', reps: 'Repetições', distance: 'Metros', duration: 'Segundos' };
export const DEFAULT_REST = 90;
export const MAX_REST = 600;
const LIMITS: Record<LiveField, number> = { weight: 2000, reps: 10000, distance: 1000000, duration: 86400 };
const DAY_MS = 86_400_000;

const BY_TYPE: Record<string, LiveField[]> = {
  weight_reps: ['weight', 'reps'], bodyweight_reps: ['weight', 'reps'], bodyweight_assisted_reps: ['weight', 'reps'], reps_only: ['reps'],
  duration: ['duration'], weight_duration: ['weight', 'duration'], distance_duration: ['distance', 'duration'], short_distance_weight: ['weight', 'distance'],
};
const helpOf = (type: string | null | undefined) => (type === 'bodyweight_assisted_reps' ? { assisted: true } : {});
type Numbers = Pick<SetDetail, 'weightKg' | 'reps' | 'distanceMeters' | 'durationSeconds'>;

/** Pelo tipo do Hevy; sem ele, pelo que a rotina ou a última vez anotaram. */
function fieldsOf(type: string | null | undefined, known: (Numbers & Partial<Pick<RoutineSet, 'repsFrom' | 'repsTo'>>)[]): LiveField[] {
  if (type && BY_TYPE[type]) return BY_TYPE[type];
  const has = (test: (set: (typeof known)[number]) => unknown) => known.some((set) => test(set) !== null && test(set) !== undefined);
  const found: LiveField[] = [
    ...(has((set) => set.weightKg) ? ['weight' as const] : []),
    ...(has((set) => set.reps) || has((set) => set.repsFrom) || has((set) => set.repsTo) ? ['reps' as const] : []),
    ...(has((set) => set.distanceMeters) ? ['distance' as const] : []),
    ...(has((set) => set.durationSeconds) ? ['duration' as const] : []),
  ];
  return found.length && !(found.length === 1 && found[0] === 'weight') ? found : ['weight', 'reps'];
}

/** Séries da vez mais recente em que o exercício foi feito. */
function lastTime(training: Pick<Training, 'workouts'> | null, templateId: string, title: string): { last: SetDetail[]; lastOn?: string } {
  for (const workout of training?.workouts ?? []) {
    const found = workout.exercises.find((exercise) => (exercise.templateId ? exercise.templateId === templateId : exercise.title === title));
    if (found?.details?.length) return { last: found.details, lastOn: workout.startTime };
  }
  return { last: [] };
}

const typed = (value: number | null | undefined) => (value === null || value === undefined ? '' : String(Math.round(value * 100) / 100).replace('.', ','));
const emptySet = (): LiveSet => ({ type: 'normal', done: false, hint: '', weight: '', reps: '', distance: '', duration: '' });

const familyOf = ({ type }: { type: SetDetail['type'] }) => (type === 'warmup' || type === 'backoff' ? type : 'normal');
/** Cada tipo só se compara com o próprio: senão a série leve herdaria a carga cheia da última vez, ou a pesada herdaria a da back-off. */
function sameKind(sets: RoutineSet[], index: number, last: SetDetail[]) {
  const family = familyOf(sets[index]);
  const place = sets.slice(0, index).filter((set) => familyOf(set) === family).length;
  const same = last.filter((set) => familyOf(set) === family);
  // Sem uma pesada nesta posição porque a última vez fechou com back-off, vale a última pesada.
  return same[place] ?? (family === 'normal' && last.some(({ type }) => type === 'backoff') ? same.at(-1) : undefined);
}

/** A rotina manda; o que ela não diz vem da última vez, na mesma série. */
function prepareSet(target: RoutineSet | null, before: SetDetail | undefined): LiveSet {
  const range = target && (target.repsFrom !== null || target.repsTo !== null)
    ? [target.repsFrom, target.repsTo].filter((value, index, list) => value !== null && list.indexOf(value) === index).join(' a ') : '';
  return {
    type: target?.type ?? before?.type ?? 'normal', done: false, ...(target && (target.repsFrom ?? target.repsTo ?? target.reps) ? { goal: [target.repsFrom ?? target.repsTo ?? target.reps, target.repsTo ?? target.repsFrom ?? target.reps] as [number, number] } : {}), hint: range ? `Meta: ${range} repetições` : '',
    weight: typed(target?.weightKg ?? before?.weightKg), reps: typed(target?.reps ?? before?.reps),
    // Com tempo combinado, a distância é o resultado de hoje: não se copia a antiga.
    distance: typed(target?.distanceMeters ?? (target?.durationSeconds ? null : before?.distanceMeters)), duration: typed(target?.durationSeconds ?? before?.durationSeconds),
  };
}

/** Aquecimento e preparatórias, na ordem. 92,5 é o meio de "90 a 95%". */
export const LADDER: { share: number; reps: number }[] = [{ share: WARM_SHARE, reps: 6 }, { share: 60, reps: 3 }, { share: 80, reps: 1 }, { share: 92.5, reps: 1 }];
/** Pausa curta depois delas: não cansam. */
export const LADDER_REST = 45;

/** Nele, o peso é a ajuda: menos quilos é mais difícil. */
/** Exercício em que o peso é a ajuda da máquina, pelo nome. */
export const ASSISTED = /assist|gra?vi?tr?on/i;
export const TO_FAILURE = 'Vá até não conseguir mais uma repetição com boa técnica (0 na reserva, esforço 10 de 10).';
export const BEFORE_FAILURE = 'Aqui não vá até a falha: deixe 1 repetição na reserva. No limite, pare na última que sai com boa técnica.';
/** Sem apoio ou com a barra sobre o corpo: ali a falha pode machucar. */
const NO_FAILURE = /barbell|dumbbell.*press|press.*dumbbell|arnold|\bez.?bar|\bt.?bar|trap.?bar|\bclean\b|snatch|\bjerk|kettlebell|landmine|squat|deadlift|good morning|lunge|step.?up|hip thrust|pull.?up|chin.?up|push.?up|\bdips?\b/i;
const GUIDED = /smith|machine|assist|leg press|hack/i;
const isGuided = (title: string) => GUIDED.test(title) && !/barbell/i.test(title);
/** Exercício livre em que ninguém deve ir até a falha: vale no treino montado, na troca e durante o treino. */
export const stopsBefore = (title: string) => NO_FAILURE.test(title) && !isGuided(title);
const isAssisted = ({ title, assisted }: Pick<LiveExercise, 'title' | 'assisted'>) => Boolean(assisted) || ASSISTED.test(title);
const isWork = ({ type }: LiveSet) => type !== 'warmup';
/** Arredonda para o que existe na academia, sempre abaixo da carga de trabalho. */
function partOf(load: number, share: number, fineBelow = 10) {
  const exact = (load * share) / 100;
  const step = exact >= fineBelow ? 2.5 : 1;
  const near = Math.round(exact / step) * step;
  return Math.max(0, near < load ? near : Math.floor(exact));
}
/** Calcula os quilos pela Série 1. Sem carga nela, fica em branco: o app não inventa. */
function fillLadder(exercise: LiveExercise): LiveExercise {
  if (!exercise.sets.some(({ share }) => share)) return exercise;
  let load: number | null = null;
  try {
    load = numberOf(exercise.sets.find(isWork)?.weight ?? '', 'weight');
  } catch {
    // Número pela metade: espera a pessoa terminar.
  }
  return { ...exercise, sets: exercise.sets.map((set) => (set.share && !set.done && !set.manual ? { ...set, weight: load ? typed(partOf(load, set.share)) : '' } : set)) };
}
const ladderSet = ({ share, reps }: (typeof LADDER)[number]): LiveSet => ({ ...emptySet(), type: 'warmup', share, reps: String(reps) });

export const takesLadder = ({ title, assisted, fields, sets, care }: LiveExercise) => !care && !isAssisted({ title, assisted }) && fields.includes('weight') && fields.includes('reps') && sets.some(isWork) && sets.every(({ type, done }) => type !== 'warmup' && !done);
/** Para rotinas e exercícios avulsos. `full`: com o aquecimento; sem ele, só as preparatórias. */
export const addLadder = (live: LiveWorkout, index: number, full: boolean) => changeExercise(live, index, (exercise) =>
  (takesLadder(exercise) ? fillLadder({ ...exercise, sets: [...LADDER.slice(full ? 0 : 1).map(ladderSet), ...exercise.sets] }) : exercise));
/** O treino montado pelo app já diz quais séries vêm antes. */
export const withShares = (exercise: LiveExercise, shares: (number | undefined)[]) => fillLadder({ ...exercise, sets: exercise.sets.map((set, index) => {
  const step = LADDER.find(({ share }) => share === shares[index]);
  return step ? ladderSet(step) : set;
}) });

/** Uma explicação curta para cada tipo de série. */
export function hintOf(exercise: LiveExercise, set: LiveSet) {
  const { sets } = exercise;
  const free = stopsBefore(exercise.title) ? BEFORE_FAILURE : '';
  // Quem já tem uma reserva maior no treino (60+, dor) fica com ela.
  const kept = /Pare quando ainda sairiam/.test(set.hint) || set.hint.includes(BEFORE_FAILURE) ? set.hint : '';
  const said = (...parts: string[]) => parts.filter(Boolean).join(' ');
  if (set.type === 'backoff') return said(`${set.cut ? `${set.cut}% mais leve que as pesadas` : 'Mais leve que as pesadas'}: faça mais repetições, com boa técnica.`, free && (kept || free));
  if (set.guess) return said(`${set.share ? '' : 'Carga válida estimada pelo seu esforço. '}Mude se parecer leve ou pesada demais.`, set.share ? '' : set.hint || free);
  if (!set.share) return set.type === 'failure' && free ? kept || free : set.hint;
  const what = set.share === WARM_SHARE ? 'Bem leve e tranquilo, só para esquentar.' : `${set.share > 90 ? '90 a 95' : set.share}% da carga da Série 1. Acostuma o corpo com o peso, sem cansar.`;
  if (!sets.find(isWork)?.weight.trim() && isNew(exercise)) return `${set.share > 90 ? '90 a 95' : set.share}% da carga da Série 1. Escreva a carga da Série 1 ou ponha aqui um peso leve e diga como foi: o app calcula o resto.`;
  return sets.find(isWork)?.weight.trim() ? what : `${what} Escreva a carga da Série 1 e o app calcula esta.`;
}
/** A mesma série da última vez: aquecimento com aquecimento, válida com válida. */
export function lastOf({ sets, last }: LiveExercise, index: number): SetDetail | undefined {
  if (sets[index].share) return undefined;
  const family = familyOf(sets[index]);
  const place = sets.slice(0, index).filter((set) => familyOf(set) === family).length;
  return last.filter((set) => familyOf(set) === family)[place];
}

type Catalog = Pick<CatalogExercise, 'id' | 'type'>[];

export function startRoutine(routine: Routine, catalog: Catalog, training: Pick<Training, 'workouts'> | null, now = new Date()): LiveWorkout {
  const exercises = routine.exercises.flatMap(({ templateId, title, restSeconds, sets, type }): LiveExercise[] => {
    if (!templateId) return [];
    const { last, lastOn } = lastTime(training, templateId, title);
    return [{
      templateId, title, last, ...(lastOn ? { lastOn } : {}), restSeconds: restSeconds ?? DEFAULT_REST, ...helpOf(catalog.find(({ id }) => id === templateId)?.type ?? type),
      fields: fieldsOf(catalog.find(({ id }) => id === templateId)?.type ?? type, sets?.length ? sets : last),
      sets: sets?.length ? sets.map((set, index) => prepareSet(set, sameKind(sets, index, last))) : [prepareSet(null, last[0])],
    }];
  });
  if (!exercises.length) throw new Error('Esta rotina não tem exercícios para treinar.');
  return { ...startEmpty(now), title: routine.title.slice(0, 100), exercises };
}

export const startEmpty = (now = new Date()): LiveWorkout => ({ version: 1, title: 'Treino livre', startedAt: now.toISOString(), finishedAt: null, restUntil: null, exercises: [] });

const changeExercise = (live: LiveWorkout, index: number, change: (exercise: LiveExercise) => LiveExercise): LiveWorkout =>
  ({ ...live, exercises: live.exercises.map((exercise, position) => (position === index ? change(exercise) : exercise)) });
const changeSet = (live: LiveWorkout, index: number, set: number, change: (value: LiveSet) => LiveSet) =>
  changeExercise(live, index, (exercise) => ({ ...exercise, sets: exercise.sets.map((value, position) => (position === set ? change(value) : value)) }));

/** null quando está vazio; lança a explicação quando não é um número válido. */
function numberOf(value: string, field: LiveField) {
  const text = value.trim().replace(',', '.');
  if (!text) return null;
  const decimal = field === 'weight';
  if (!(decimal ? /^\d{1,4}(\.\d{1,2})?$/ : /^\d{1,7}$/).test(text) || Number(text) > LIMITS[field]) {
    throw new Error(decimal ? 'Escreva o peso só com números, como 20 ou 22,5.' : `${FIELD_LABELS[field]}: use um número inteiro.`);
  }
  return Number(text);
}

export const setField = (live: LiveWorkout, index: number, set: number, field: LiveField, value: string) => changeExercise(
  changeSet(live, index, set, (entry) => ({ ...entry, [field]: value, done: false, rpe: undefined, ...(field === 'weight' ? { guess: undefined, cut: undefined } : {}), ...(entry.share && field === 'weight' ? { manual: true } : {}) })), index, fillLadder);

const STEPS: Record<LiveField, number> = { weight: 2.5, reps: 1, distance: 50, duration: 5 };
export function stepField(live: LiveWorkout, index: number, set: number, field: LiveField, direction: 1 | -1) {
  let value = 0;
  const entry = live.exercises[index].sets[set];
  // Vazio, o primeiro toque já sugere a meta: contar de um em um até 8 cansa.
  if (field === 'reps' && !entry.reps.trim()) return setField(live, index, set, field, typed(entry.goal?.[0] ?? entry.goal?.[1] ?? 8));
  try {
    value = numberOf(live.exercises[index].sets[set][field], field) ?? 0;
  } catch {
    // Texto inválido recomeça do zero.
  }
  return setField(live, index, set, field, typed(Math.min(LIMITS[field], Math.max(0, value + STEPS[field] * direction))));
}

/**
 * Escala de esforço (RPE) ligada às repetições que ainda sairiam: Zourdos e colaboradores, 2016 (PubMed 26049792).
 */
export const EFFORTS: { value: number; label: string }[] = [
  { value: 10, label: 'Nenhuma' }, { value: 9.5, label: 'Talvez 1' }, { value: 9, label: '1' }, { value: 8.5, label: '1 ou 2' }, { value: 8, label: '2' },
  { value: 7.5, label: '2 ou 3' }, { value: 7, label: '3' }, { value: 6, label: '4' }, { value: 5, label: '5 ou mais' },
];
export const effortText = (effort: number) => `esforço ${String(effort).replace('.', ',')} de 10`;
/** Só faz sentido em séries de trabalho contadas em repetições. */
const lastWork = ({ fields, sets }: LiveExercise) => (fields.includes('reps') ? sets.findLastIndex(({ done, type }) => done && type !== 'warmup') : -1);
export const asksEffort = (exercise: LiveExercise) => exercise.sets.length > 0 && exercise.sets.every(({ done }) => done) && lastWork(exercise) >= 0;
export const setEffort = (live: LiveWorkout, index: number, effort: number | null | undefined) => changeExercise(live, index, (exercise) => ({ ...exercise, effort }));

/** Tocar de novo na mesma zona desmarca. */
export const setZone = (live: LiveWorkout, index: number, zone: number) => changeExercise(live, index, (exercise) => ({ ...exercise, zone: exercise.zone === zone ? undefined : zone }));

export const asksFeeling = ({ care, felt, sets }: LiveExercise) => Boolean(care) && !felt && sets.length > 0 && sets.every(({ done }) => done);
export const feltFine = (live: LiveWorkout, index: number) => changeExercise(live, index, (exercise) => ({ ...exercise, felt: 'bem' }));
/** Piorou: para o descanso, tira o que falta da sequência daquela área e levanta o alerta. */
export function feltWorse(live: LiveWorkout, index: number): LiveWorkout {
  const area = live.exercises[index].care;
  if (!area) {
    // Exercício comum: ficam só as séries feitas, sem pedir nota de esforço.
    return { ...live, restUntil: null, worse: 'geral', exercises: live.exercises.flatMap((exercise, position): LiveExercise[] => {
      if (position !== index) return [exercise];
      const sets = exercise.sets.filter(({ done }) => done);
      return sets.length ? [{ ...exercise, sets, effort: exercise.effort ?? null }] : [];
    }) };
  }
  return { ...live, restUntil: null, worse: area, exercises: live.exercises.flatMap((exercise, position): LiveExercise[] => {
    if (exercise.care !== area) return [exercise];
    const sets = exercise.sets.filter(({ done }) => done);
    return sets.length ? [{ ...exercise, sets, felt: position === index ? 'pior' : exercise.felt ?? 'bem' }] : [];
  }) };
}
export const readAlert = (live: LiveWorkout): LiveWorkout => ({ ...live, worse: null });

/** Marca a série e começa o descanso; desmarcar não mexe nele. */
export function toggleSet(live: LiveWorkout, index: number, set: number, now = Date.now()): LiveWorkout {
  const exercise = live.exercises[index];
  // Mexer nas séries pede a nota de esforço de novo: ela fala da última.
  const clean = changeExercise(live, index, (entry) => ({ ...entry, effort: undefined, felt: undefined }));
  if (exercise.sets[set].done) return changeSet(clean, index, set, (entry) => ({ ...entry, done: false, rpe: undefined }));
  readSet(exercise, exercise.sets[set]);
  const next = changeSet(clean, index, set, (entry) => ({ ...entry, done: true }));
  const over = next.exercises.every(({ sets }) => sets.every(({ done }) => done));
  const rest = exercise.sets[set].share ? Math.min(exercise.restSeconds, LADDER_REST) : exercise.restSeconds;
  return { ...next, restUntil: rest && !over ? now + rest * 1000 : null, restTotal: rest, lastDoneAt: late(live, now) ? live.lastDoneAt : now };
}

/** Valores de uma série pronta. Peso pode faltar (peso do corpo); repetições, tempo ou distância, não. */
function readSet({ fields }: LiveExercise, set: LiveSet) {
  const value = (field: LiveField) => (fields.includes(field) ? numberOf(set[field], field) : null);
  const read = { type: set.type, weightKg: value('weight'), reps: value('reps'), distanceMeters: value('distance'), durationSeconds: value('duration') };
  // Em cardio, basta o tempo ou a distância.
  const either = Boolean(read.distanceMeters || read.durationSeconds);
  const missing = fields.find((field) => field !== 'weight' && !value(field) && !(either && (field === 'distance' || field === 'duration')));
  if (missing) throw new Error(missing === 'reps' ? 'Escreva quantas repetições você fez.' : missing === 'duration' ? 'Escreva quantos segundos durou.' : 'Escreva quantos metros você fez.');
  return read;
}

export const setBest = (live: LiveWorkout, templateId: string, best: Best | null): LiveWorkout => ({ ...live, exercises: live.exercises.map((exercise) => (exercise.templateId === templateId && exercise.best === undefined ? { ...exercise, best } : exercise)) });

/** Números de uma série já marcada. */
export const numbersOf = (exercise: LiveExercise, set: LiveSet): SetDetail => ({ ...readSet(exercise, set), rpe: null });

/** Põe a carga nas séries de trabalho que faltam; aquecimento e preparatórias acompanham. */
export const applyLoad = (live: LiveWorkout, index: number, weight: number) => changeExercise(live, index, (exercise) => fillLadder({
  ...exercise, sets: exercise.sets.map((set) => (set.done ? set : set.type === 'normal' || set.type === 'failure' ? { ...set, weight: typed(weight), guess: undefined } : set.cut ? { ...set, weight: typed(cutOf(weight, set.cut)) } : set)),
}));

/** A série nova repete a anterior. */
export const addSet = (live: LiveWorkout, index: number) => changeExercise(live, index, (exercise) => {
  const previous = exercise.sets.at(-1);
  return { ...exercise, sets: [...exercise.sets, previous?.share ? emptySet() : previous ? { ...previous, type: previous.type === 'warmup' ? 'normal' : previous.type, done: false, rpe: undefined } : emptySet()] };
});
export const removeSet = (live: LiveWorkout, index: number, set: number) => changeExercise(live, index, (exercise) => ({ ...exercise, sets: exercise.sets.filter((_, position) => position !== set) }));
export const setKind = (live: LiveWorkout, index: number, set: number, type: LiveSet['type']) => changeSet(live, index, set, (entry) => ({
  ...entry, type, ...(entry.type === type ? {} : { share: undefined, manual: undefined, cut: undefined }),
  // Desfazer a back-off devolve a carga cheia.
  ...(entry.cut && type !== 'backoff' ? { weight: live.exercises[index].sets.find(({ type: kind }) => kind === 'normal' || kind === 'failure')?.weight ?? entry.weight } : {}),
}));

/** Quanto a carga cai na série back-off: quem começa cansa mais a técnica. Critério do profissional de educação física em 26/12/2026: 30% no início, 20 a 25% no intermediário e 15 a 20% no avançado. */
export const backoffCut = (level: string | null | undefined) => (level === 'avançado' ? 20 : level === 'intermediário' ? 25 : 30);
/** Vira back-off com a carga já calculada pela série mais pesada de antes. */
export function toBackoff(live: LiveWorkout, index: number, set: number, cut: number): LiveWorkout {
  const { sets, title, assisted } = live.exercises[index];
  if (isAssisted({ title, assisted })) throw new Error('Neste exercício o peso é a ajuda da máquina. Para ficar mais leve, aumente a ajuda.');
  const loads = sets.flatMap((entry, position) => {
    if (position > set || !['normal', 'failure'].includes(entry.type)) return [];
    try { return [numberOf(entry.weight, 'weight') ?? 0]; } catch { return []; }
  });
  const load = Math.max(0, ...loads);
  if (!load) throw new Error('Escreva primeiro a carga das séries pesadas. A back-off é calculada por ela.');
  return changeSet(live, index, set, (entry) => ({ ...entry, type: 'backoff', cut, weight: typed(cutOf(load, cut)), share: undefined, manual: undefined, guess: undefined }));
}
/** Da segunda para a terceira série pesada o rendimento costuma cair: é aí que o app oferece a back-off. */
export function offersBackoff({ title, assisted, sets, fields, care, stretch, light }: LiveExercise, set: number) {
  const heavy = sets.slice(0, set).filter(({ type, done }) => done && (type === 'normal' || type === 'failure'));
  return !isAssisted({ title, assisted }) && !care && !stretch && !light && fields.includes('weight') && fields.includes('reps') && sets[set]?.type === 'normal' && heavy.length >= 2 && heavy.some(({ weight }) => weight.trim());
}

/** Sem carga de trabalho anotada antes: o app precisa descobrir pela preparatória. */
const isNew = ({ last }: Pick<LiveExercise, 'last'>) => !last.some(({ type, weightKg }) => type !== 'warmup' && weightKg);
/** Série recém-feita que ainda pode receber a nota, enquanto há outra pela frente. A última do exercício tem o próprio cartão. */
export function pendingEffort(exercise: LiveExercise) {
  const { sets, fields, care, stretch } = exercise;
  if (care || stretch || !fields.includes('reps') || sets.every(({ done }) => done)) return -1;
  const at = sets.findLastIndex(({ done }) => done);
  if (at < 0 || sets[at].rpe !== undefined) return -1;
  return isWork(sets[at]) || (isNew(exercise) && !isAssisted(exercise) && fields.includes('weight') && !sets.some((set) => isWork(set) && set.done) && Boolean(sets[at].weight.trim())) ? at : -1;
}
/** Deixa de sobra, na carga estimada, repetições para não errar para cima. */
const SPARE = 2;
const CAUTION = 0.95;
/**
 * Exercício novo: a carga e o esforço da preparatória dizem quanto pôr em seguida.
 * Com 5 repetições ou mais de sobra a conta não é confiável: sobe 20% e pergunta de novo.
 * Perto do limite, usa a fórmula de Epley (carga × (1 + repetições / 30)).
 */
function guessLoads(exercise: LiveExercise, at: number): LiveExercise {
  const { sets } = exercise;
  const { weight: text, reps: count, rpe } = sets[at];
  const [weight, reps] = [numberOf(text, 'weight'), numberOf(count, 'reps')];
  if (!weight || !reps || !rpe || isWork(sets[at]) || !isNew(exercise) || isAssisted(exercise) || sets.some((set) => isWork(set) && (set.done || (set.weight.trim() && !set.guess)))) return exercise;
  const round = (value: number) => { const step = value >= 10 ? 2.5 : 1; return Math.max(step, Math.floor(value / step) * step); };
  const next = sets.findIndex((set, position) => position > at && !isWork(set) && !set.done);
  if (rpe <= 5 && next >= 0) return { ...exercise, sets: sets.map((set, position) => (position === next ? { ...set, weight: typed(round(weight * 1.2)), manual: true, guess: true } : set)) };
  const goal = sets.find(isWork)?.goal;
  const aim = goal?.[1] ?? goal?.[0] ?? 10;
  // Se a preparatória já foi difícil, a carga válida pode ficar abaixo dela.
  const load = round(rpe <= 5 ? weight * 1.2 : (weight * (1 + (reps + 10 - rpe) / 30) * CAUTION) / (1 + (aim + SPARE) / 30));
  return fillLadder({ ...exercise, sets: sets.map((set) => (set.done ? set : isWork(set) ? { ...set, weight: typed(set.cut ? cutOf(load, set.cut) : load), guess: true } : { ...set, manual: undefined, guess: undefined })) });
}
/** Carga da back-off: abaixo de 20 kg, de quilo em quilo, para a queda não fugir da faixa. */
const cutOf = (load: number, cut: number) => partOf(load, 100 - cut, 20);
export const rateSet = (live: LiveWorkout, index: number, set: number, rpe: number | null) => changeExercise(changeSet(live, index, set, (entry) => ({ ...entry, rpe })), index, (exercise) => guessLoads(exercise, set));

export type VolumeRow = { muscle: string; sets: number; load: number };
/** Volume do treino: séries feitas e carga vezes repetições, sem aquecimento. Peso do corpo e exercício assistido contam só nas séries. */
export function volumeOf({ exercises }: LiveWorkout, muscleOf: (exercise: { templateId: string; title: string }) => string | null) {
  const rows = new Map<string, VolumeRow>();
  let unknown = 0;
  for (const exercise of exercises) {
    const muscle = muscleOf(exercise);
    if (muscle === 'cardio' || exercise.care || exercise.stretch) continue;
    for (const set of exercise.sets) {
      if (!set.done || !isWork(set) || !exercise.fields.includes('reps')) continue;
      const { weightKg, reps } = readSet(exercise, set);
      if (!muscle) unknown += 1;
      const key = muscle ?? '';
      const row = rows.get(key) ?? { muscle: key, sets: 0, load: 0 };
      rows.set(key, { ...row, sets: row.sets + 1, load: row.load + (isAssisted(exercise) ? 0 : (weightKg ?? 0) * (reps ?? 0)) });
    }
  }
  const all = [...rows.values()].sort((a, b) => b.sets - a.sets || b.load - a.load);
  return { rows: all.filter(({ muscle }) => muscle), unknown, sets: all.reduce((sum, { sets }) => sum + sets, 0), load: Math.round(all.reduce((sum, { load }) => sum + load, 0)) };
}
export const setRest = (live: LiveWorkout, index: number, seconds: number) => changeExercise(live, index, (exercise) => ({ ...exercise, restSeconds: Math.min(MAX_REST, Math.max(0, seconds)) }));
export const removeExercise = (live: LiveWorkout, index: number): LiveWorkout => ({ ...live, exercises: live.exercises.filter((_, position) => position !== index) });

type Picked = Pick<CatalogExercise, 'id' | 'title' | 'type'>;
function pickedExercise({ id, title, type }: Picked, training: Pick<Training, 'workouts'> | null, count: number, restSeconds: number): LiveExercise {
  const { last, lastOn } = lastTime(training, id, title);
  return { templateId: id, title, last, ...helpOf(type), ...(lastOn ? { lastOn } : {}), restSeconds, fields: fieldsOf(type, last), sets: Array.from({ length: Math.max(1, count) }, (_, index) => prepareSet(null, last[index])) };
}

export const addExercise = (live: LiveWorkout, picked: Picked, training: Pick<Training, 'workouts'> | null): LiveWorkout =>
  ({ ...live, exercises: [...live.exercises, pickedExercise(picked, training, 3, DEFAULT_REST)] });

/** Séries já feitas ficam no exercício antigo; as que faltam passam para o novo. */
export function swapExercise(live: LiveWorkout, index: number, picked: Picked, training: Pick<Training, 'workouts'> | null): LiveWorkout {
  const old = live.exercises[index];
  if (!old) throw new Error('Este exercício não está mais no treino.');
  const done = old.sets.filter((set) => set.done);
  const left = old.sets.filter((set) => !set.done);
  const plain = pickedExercise(picked, training, left.filter(({ share }) => !share).length, old.restSeconds);
  // As séries de antes seguem com a carga do exercício novo.
  const ladder = LADDER.filter(({ share }) => left.some((set) => set.share === share));
  // A meta e a semana leve valem para o lugar no treino, e não para o exercício.
  const goals = left.filter(({ share }) => !share);
  const free = stopsBefore(picked.title);
  const hintOf = (hint: string) => (free ? hint.replace(TO_FAILURE, BEFORE_FAILURE) : hint);
  const kept: LiveExercise = plain.fields.includes('reps') && old.fields.includes('reps') && !old.stretch
    ? { ...plain, ...(old.light ? { light: true } : {}), sets: plain.sets.map((set, at) => (goals[at]?.goal ? { ...set, goal: goals[at].goal, hint: hintOf(goals[at].hint) } : set)) } : plain;
  const same = old.zone && plain.fields.includes('duration') ? { ...plain, zone: old.zone } : kept;
  const next = ladder.length && takesLadder(plain) ? fillLadder({ ...kept, sets: [...ladder.map(ladderSet), ...kept.sets] }) : same;
  return { ...live, exercises: live.exercises.flatMap((exercise, position) => (position !== index ? [exercise] : done.length ? [{ ...old, sets: done }, next] : [next])) };
}

export const doneCount = ({ sets }: LiveExercise) => sets.filter(({ done }) => done).length;
/** Primeiro exercício com série por fazer; sem nenhum, o último. */
export const currentExercise = ({ exercises }: LiveWorkout) => {
  const next = exercises.findIndex((exercise) => doneCount(exercise) < exercise.sets.length);
  return next < 0 ? exercises.length - 1 : next;
};

/** Hora do relógio em que o descanso acaba. */
export const restClock = (until: number) => { const date = new Date(until); return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`; };
export const restLeft = ({ restUntil }: Pick<LiveWorkout, 'restUntil'>, now: number) => (restUntil === null ? 0 : Math.max(0, Math.ceil((restUntil - now) / 1000)));
export const changeRest = (live: LiveWorkout, seconds: number, now = Date.now()): LiveWorkout => {
  const until = (live.restUntil ?? now) + seconds * 1000;
  return { ...live, restUntil: until > now ? until : null, restTotal: Math.max(live.restTotal ?? 0, Math.ceil((until - now) / 1000)) };
};
export const elapsedSeconds = ({ startedAt, finishedAt }: LiveWorkout, now: number) => Math.max(0, Math.floor(((finishedAt ? Date.parse(finishedAt) : now) - Date.parse(startedAt)) / 1000));
export function clock(seconds: number) {
  const [hours, minutes, rest] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60];
  return `${hours ? `${hours}:${String(minutes).padStart(2, '0')}` : minutes}:${String(rest).padStart(2, '0')}`;
}

const FORGOTTEN_MS = 2 * 3_600_000;
/** Série marcada muito depois da anterior: é a pessoa completando a anotação, e não o treino que durou até ali. */
const late = (live: LiveWorkout, now: number) => { const last = lastEnd(live); return last !== null && now - last > FORGOTTEN_MS; };
/** Tempo para guardar os pesos depois da última série. */
const AFTER_LAST_MS = 5 * 60_000;
const lastEnd = ({ startedAt, lastDoneAt }: LiveWorkout) => (lastDoneAt && lastDoneAt >= Date.parse(startedAt) ? lastDoneAt + AFTER_LAST_MS : null);
/** O fim saiu da última série, e não da hora de concluir. */
export const forgotten = (live: LiveWorkout) => live.finishedAt !== null && Date.parse(live.finishedAt) === lastEnd(live);

/** Congela o fim. Se passaram mais de 2 horas desde a última série, o treino ficou esquecido aberto. A pessoa pode corrigir a duração se esqueceu o treino aberto. */
export function finish(live: LiveWorkout, now = Date.now()): LiveWorkout {
  if (!live.exercises.some(doneCount)) throw new Error('Marque pelo menos uma série feita antes de concluir.');
  const start = Date.parse(live.startedAt);
  const end = late(live, now) ? lastEnd(live)! : now;
  return { ...live, restUntil: null, finishedAt: new Date(Math.min(start + DAY_MS, Math.max(end, start + 60_000))).toISOString() };
}
export function changeDuration(live: LiveWorkout, minutes: number, now = Date.now()): LiveWorkout {
  const start = Date.parse(live.startedAt);
  const end = Date.parse(live.finishedAt ?? new Date(now).toISOString()) + minutes * 60_000;
  return { ...live, finishedAt: new Date(Math.max(start + 60_000, Math.min(end, start + DAY_MS, Math.max(now, start + 60_000)))).toISOString() };
}
/** A duração digitada, em minutos. */
export const setDuration = (live: LiveWorkout, minutes: number, now = Date.now()) => changeDuration(live, minutes - elapsedSeconds(live, now) / 60, now);
/** O treino aberto ainda é o que foi enviado, sem nenhuma mudança depois. */
export const sameWorkout = (live: LiveWorkout | null, sent: LiveWorkout) => live !== null && live.finishedAt !== null && JSON.stringify(payloadOf(live)) === JSON.stringify(payloadOf(sent));
export const reopen = (live: LiveWorkout): LiveWorkout => ({ ...live, finishedAt: null });

/** Só o que foi marcado como feito é guardado, de qualquer exercício. */
export function payloadOf(live: LiveWorkout) {
  const exercises = live.exercises.flatMap((exercise) => {
    const rated = exercise.effort ? lastWork(exercise) : -1;
    const sets = exercise.sets.flatMap((set, index) => (set.done ? [{ ...readSet(exercise, set), ...(index === rated ? { rpe: exercise.effort! } : set.rpe ? { rpe: set.rpe } : {}) }] : []));
    return sets.length ? [{ templateId: exercise.templateId, title: exercise.title.trim().slice(0, 120) || 'Exercício sem nome', sets, ...(isZone(exercise.zone) ? { zone: exercise.zone } : {}) }] : [];
  });
  if (!live.finishedAt || !exercises.length) throw new Error('Marque pelo menos uma série feita antes de concluir.');
  return { title: live.title.trim().slice(0, 100) || 'Treino livre', startTime: live.startedAt, endTime: live.finishedAt, exercises };
}

/** Treino guardado no aparelho; null quando não há ou não dá para confiar no conteúdo. */
export function parseLive(content: string | null): LiveWorkout | null {
  try {
    const raw: unknown = JSON.parse(content ?? 'null');
    if (!isDict(raw) || raw.version !== 1 || typeof raw.startedAt !== 'string' || !Number.isFinite(Date.parse(raw.startedAt)) || !Array.isArray(raw.exercises)) return null;
    const valid = raw.exercises.every((exercise) => isDict(exercise) && typeof exercise.templateId === 'string' && Array.isArray(exercise.fields) && Array.isArray(exercise.last)
      && Array.isArray(exercise.sets) && exercise.sets.every((set) => isDict(set) && typeof set.weight === 'string' && typeof set.reps === 'string'));
    return valid ? raw as LiveWorkout : null;
  } catch {
    return null;
  }
}
